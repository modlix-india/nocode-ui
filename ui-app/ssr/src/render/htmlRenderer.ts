import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolveCodesFromRequest, applyHostingGate, extractPageName, extractPagePath, getAuthToken } from '../resolver/codeResolver.js';
import {
	fetchAllPageData,
	fetchApplication,
	type PageDefinition,
	type ApplicationDefinition,
	type ThemeDefinition,
	type HeadTagCollection,
	type SeoValue,
} from '../api/client.js';
import { assignmentSetCookie, isDesignUrl, resolveRoute } from '../resolver/pageRouting.js';
import { getCachedData, setCachedData, generateAppCacheKey, generateCacheKey, getCachedHtml, setCachedHtml, getCachedGzippedHtml, admitPathEntry, getRedisClient } from '../cache/redis.js';
import { derivedNodes, isoInstant, jsonLdNodes, jsonLdScripts, type Crumb } from './structuredData.js';
import { lookupPath, pathCacheKey, MAX_PATH_ENTRIES, type PathHead, type PathLookup, type SourceOptions } from './seoPaths.js';
import {
	cardFields,
	cardFor,
	cardUrl,
	declaresPreviewData,
	drawCard,
	lookupPreview,
	previewOf,
	urlTokens,
	CARD_CACHE_PREFIX,
	CARD_CACHE_TTL,
	type PreviewDef,
	type PreviewLookup,
} from './preview.js';
import { modlixNotFoundHtml } from './notFoundPage.js';
import { getConfig } from '../config/configLoader.js';
import logger from '../config/logger.js';
import { loadManifest, getCriticalChunks } from '../util/manifestLoader.js';
import { noscriptBlock } from './noscriptText.js';
import { startupHintTags, startupScriptPreloads } from './startupHints.js';
import { botCacheSuffix, renderTargetFor, serverRenderPage, variesByUserAgent } from './serverRender.js';
import { documentForBot } from './botDocument.js';
import { requestedLanguage } from './requestedLanguage.js';
import { SIGNED_IN_CSS, SIGNED_IN_DROP_SCRIPT, SIGNED_IN_FLAG_SCRIPT } from './signedInGuard.js';
// Key compression removed - doesn't help gzipped transfer size (only 14% savings)
// and adds 10-20ms CPU overhead that hurts TTFB/FBBT

// Load manifest at startup
const assetManifest = loadManifest();
if (assetManifest) {
	logger.info('Asset manifest loaded successfully', {
		applicationChunks: assetManifest.preload.application.length,
		styleChunks: assetManifest.preload.applicationStyle.length,
	});
} else {
	logger.warn('Asset manifest not found or invalid - preload optimization disabled');
}

interface CDNConfig {
	hostName: string;
	stripAPIPrefix: boolean;
	replacePlus: boolean;
	resizeOptionsType: string;
	/** Local development only; see `clientBundleUrl` in configLoader.ts. */
	clientBundleUrl?: string;
}

interface CachedPageData {
	application: ApplicationDefinition;
	page: PageDefinition;
	theme: ThemeDefinition | null;
	/** Which theme `theme` is, so the client can tell whether it matches its own. */
	themeName?: string;
	codes: { appCode: string; clientCode: string };
	pageName: string;
	cachedAt: number;
}

/**
 * The visitor's selected theme, from the cookie the client writes.
 *
 * The name must match IndexHTMLService.THEME_COOKIE_PREFIX and the client's
 * themeSelection.ts. One cookie per app, because a single host can serve several
 * apps under /appCode/clientCode/page and they do not share a theme.
 */
function readThemeCookie(header: string | undefined, appCode: string): string | undefined {
	if (!header) return undefined;

	const match = new RegExp(String.raw`(?:^|;\s*)mlxTheme_` + appCode + '=([^;]*)').exec(header);
	if (!match) return undefined;

	try {
		return decodeURIComponent(match[1]) || undefined;
	} catch {
		// Not a value we wrote. Treat it as absent rather than keying the cache on
		// something malformed.
		return undefined;
	}
}

/**
 * Convert camelCase to kebab-case (e.g., defaultSrc -> default-src)
 */
function camelToKebab(str: string): string {
	return str.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
}

/**
 * CSP directives that should include the CDN URL
 */
const CSP_DIRECTIVES_FOR_CDN = [
	'default-src',
	'script-src',
	'style-src',
	'img-src',
	'font-src',
	'connect-src',
	'media-src',
];

/**
 * Process CSP value (can be string or object with directives)
 * Handles both formats:
 * - Already kebab-case: { "default-src": "'self'" }
 * - camelCase: { "defaultSrc": "'self'" } -> converts to "default-src"
 * Also adds CDN URL to relevant directives
 */
/**
 * Directives the analytics snippet needs: a.js is a script, and it posts its events back to the
 * same host (`/i`, fetch or sendBeacon).
 */
const CSP_DIRECTIVES_FOR_ANALYTICS = ['default-src', 'script-src', 'connect-src'];

/**
 * The analytics host's origin when this document carries the snippet (generateAnalyticsSnippet),
 * so the app's own policy cannot block what the platform itself put on the page. Without it every
 * app whose CSP predates analytics refused a.js; that went unseen while cached pages were sent with
 * no policy at all.
 */
function analyticsOriginFor(application: ApplicationDefinition | null | undefined): string | undefined {
	const host = getConfig().analytics.ingestionHost;
	if (!host || !application?.properties?.analytics?.enabled) return undefined;
	try {
		return new URL(host).origin;
	} catch {
		return undefined;
	}
}

/**
 * The page editor's preview canvases: each edit session mints a draft host
 * `t-<32 hex><env suffix>.modlix.com` (client components/util/draftToken.ts), so no app can list
 * it ahead of time. The editor pages (sitezump.ai/editPage, the app builder) frame it, and an app's
 * own `frame-src` blocked every canvas once cached pages were sent with the app's policy too.
 * Platform hosts, like the CDN; allowed for framing only (see withPlatformFrames).
 */
const PLATFORM_FRAME_SOURCES = ['https://*.modlix.com'];

/**
 * Adds the platform's frame sources to `frame-src`. Without one, framing falls back to
 * `child-src`, then `default-src`; a `frame-src` copied from that fallback plus these hosts widens
 * what the page may frame and nothing else, where adding them to `default-src` would let it load
 * scripts and styles from them too.
 */
function withPlatformFrames(directives: Array<[string, string]>): Array<[string, string]> {
	const has = (name: string) => directives.find(([d]) => d === name);
	const add = (value: string) =>
		[value, ...PLATFORM_FRAME_SOURCES.filter(s => !value.split(/\s+/).includes(s))].join(' ').trim();
	const frame = has('frame-src');
	if (frame) return directives.map(([d, v]) => (d === 'frame-src' ? [d, add(v)] : [d, v]));
	const fallback = has('child-src') ?? has('default-src');
	// No fallback at all means framing is unrestricted already: nothing to add.
	if (!fallback) return directives;
	// 'none' allows nothing, so it cannot be widened by appending: the copy starts empty.
	const base = fallback[1].trim() === "'none'" ? '' : fallback[1];
	return [...directives, ['frame-src', add(base)]];
}

export function processCSP(
	csp: string | Record<string, string> | undefined,
	cdnHostName?: string,
	analyticsOrigin?: string,
): string | null {
	if (!csp) return null;

	const cdnUrl = cdnHostName ? `https://${cdnHostName}` : null;

	if (typeof csp === 'string') {
		// For string CSP, we can't easily inject CDN - return as-is
		return csp;
	}

	const directives = Object.entries(csp).map(([directive, value]): [string, string] => {
		// Convert camelCase to kebab-case if needed
		const kebabDirective = directive.includes('-') ? directive : camelToKebab(directive);

		// Add CDN URL to relevant directives if not already present
		let finalValue = value;
		if (cdnUrl && CSP_DIRECTIVES_FOR_CDN.includes(kebabDirective)) {
			if (!value.includes(cdnHostName!)) {
				finalValue = `${value} ${cdnUrl}`;
			}
		}
		if (
			analyticsOrigin &&
			CSP_DIRECTIVES_FOR_ANALYTICS.includes(kebabDirective) &&
			!finalValue.includes(analyticsOrigin)
		) {
			finalValue = `${finalValue} ${analyticsOrigin}`;
		}

		return [kebabDirective, finalValue];
	});

	return withPlatformFrames(directives)
		.map(([d, v]) => `${d} ${v}`)
		.join('; ');
}

/**
 * The webpack dev server's bundle evaluates its modules with `eval` (eval source maps), which an
 * app's CSP without 'unsafe-eval' blocks, so a page served with the local bundle
 * (CLIENT_BUNDLE_URL) gets it added to script-src (default-src when there is none). Only then:
 * production bundles never eval, and their policy is sent exactly as the app wrote it.
 */
function allowDevBundleEval(csp: string): string {
	if (!getConfig().cdn.clientBundleUrl) return csp;
	const parts = csp.split(';').map(p => p.trim()).filter(Boolean);
	const name = parts.some(p => p.startsWith('script-src ')) ? 'script-src' : 'default-src';
	return parts
		.map(p => (p.startsWith(`${name} `) && !p.includes("'unsafe-eval'") ? `${p} 'unsafe-eval'` : p))
		.join('; ');
}

/**
 * Generate ETag from page data
 */
function generateETag(data: CachedPageData): string {
	const content = JSON.stringify({
		app: data.application?.id,
		page: data.page?.id,
		pageName: data.pageName,
		cachedAt: data.cachedAt,
	});
	return `"${createHash('md5').update(content).digest('hex').slice(0, 16)}"`;
}

/**
 * Escape HTML special characters
 */
// Map security.appCodeSuffix to the authzump beacon host:
//   ""        -> "authzump.ai"
//   ".dev"    -> "dev.authzump.ai"
//   ".stage"  -> "stage.authzump.ai"
//   ".local"  -> "authzump.local.modlix.com"
//
// Local is deliberately not "local.authzump.ai". Local hosts are <app>.local.modlix.com
// (dnsmasq wildcards that suffix to 127.0.0.1 on a developer machine); the .ai names
// belong to the deployed environments only. "local.authzump.ai" does resolve, to prod-lb,
// where it is a stray vhost carrying appCode "nothing", so pointing the beacon there
// silently broke all local SSO.
//
// Must stay in step with IndexHTMLService.deriveBeaconHost in nocode-saas/ui.
const LOCAL_ENV = 'local';

function deriveBeaconHost(appCodeSuffix: string | undefined | null): string {
	if (!appCodeSuffix) return 'authzump.ai';
	const trimmed = appCodeSuffix.startsWith('.') ? appCodeSuffix.slice(1) : appCodeSuffix;
	const dotIdx = trimmed.indexOf('.');
	const env = dotIdx >= 0 ? trimmed.slice(0, dotIdx) : trimmed;
	if (!env) return 'authzump.ai';
	return env === LOCAL_ENV ? `authzump.${env}.modlix.com` : `${env}.authzump.ai`;
}

function escapeHtml(str: string | undefined | null): string {
	if (!str || typeof str !== 'string') {
		return '';
	}
	return str
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

/**
 * Critical CSS for initial render
 */
const CRITICAL_CSS = `
body { margin: 0; }
.comp { box-sizing: border-box; position: relative; }
/* The ROOT page only. Every rule in this block outlives the first paint, because
   nothing removes the <style>, and the client's own PageCss never writes a
   min-height, so a single-class .compPage rule went on applying to every NESTED
   page too. A SubPage pane is a .compPage inside the shell's .compPage, so 100vh
   forced each pane to a full viewport below the shell header and pushed the
   document down by the header's height: a scrollbar on workspace, org and docs,
   which lock their height, and only on the environments serving this block.
   The cookie-consent overlay is a second .compPage straight under #app (after the
   real page, before Messages), so the rule must also stop at the FIRST page: with
   100vh on the overlay too, every page with the consent banner showed a second,
   empty screen below it (QA-0067). #app opens with <style>/<link> nodes, so it is
   :first-of-type (the first div), not :first-child. */
#app > div.comp.compPage:first-of-type { min-height: 100vh; }
.compGrid { display: flex; flex-direction: column; }
.compTable { display: flex; flex-direction: row; }
.compTableColumns { display: table; border-spacing: 0; width: 100%; }
.compTableColumn, .compTableHeaderColumn { display: table-cell; vertical-align: middle; }
.compMessages { position: fixed; top: 10px; right: 10px; z-index: 10000; }
._noAnchorGrid { }
._ROWLAYOUT { flex-direction: row; }
._SINGLECOLUMNLAYOUT { flex-direction: column; }
._ROWCOLUMNLAYOUT { flex-direction: column; }
._TWOCOLUMNSLAYOUT { display: grid; grid-template-columns: 1fr; }
._THREECOLUMNSLAYOUT { display: grid; grid-template-columns: 1fr; }
._FOURCOLUMNSLAYOUT { display: grid; grid-template-columns: 1fr; }
._FIVECOLUMNSLAYOUT { display: grid; grid-template-columns: 1fr; }
@media screen and (min-width: 641px) {
	._TWOCOLUMNSLAYOUT, ._THREECOLUMNSLAYOUT, ._FOURCOLUMNSLAYOUT, ._FIVECOLUMNSLAYOUT {
		grid-template-columns: 1fr 1fr;
	}
}
@media screen and (min-width: 1025px) {
	._TWOCOLUMNSLAYOUT { grid-template-columns: 1fr 1fr; }
	._THREECOLUMNSLAYOUT { grid-template-columns: 1fr 1fr 1fr; }
	._FOURCOLUMNSLAYOUT { grid-template-columns: 1fr 1fr 1fr 1fr; }
	._FIVECOLUMNSLAYOUT { grid-template-columns: 1fr 1fr 1fr 1fr 1fr; }
	._ROWCOLUMNLAYOUT { flex-direction: row; }
}
`;

/**
 * A head-tag collection as it is really stored: a map keyed by generated id.
 *
 * Every consumer but this one already knew that. Java iterates `.values()`, the
 * React client does `Object.entries`, and the appbuilder Settings pane writes a
 * map. SSR declared an array and used `for...of`, which throws
 * `TypeError: not iterable` on an object -- and the throw is caught up in the
 * request handler, so an app that had ever saved a head tag served a bare 500
 * with nothing in it pointing here.
 *
 * `order` sorts ascending, matching Java's `MapWithOrderComparator`. A
 * non-numeric order sorts as 0 rather than throwing, which is the one place
 * this is deliberately laxer than Java (that one raises NumberFormatException).
 */
export function headTagValues<T extends { order?: number | string }>(
	collection: HeadTagCollection<T> | undefined
): T[] {
	if (!collection) return [];
	const values = Array.isArray(collection) ? [...collection] : Object.values(collection);
	return values
		.filter((v): v is T => !!v && typeof v === 'object')
		.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
}

/** Trim one side's slashes with string ops; the regex forms backtrack. */
function trimSlashes(value: string, side: 'start' | 'end'): string {
	let from = 0;
	let to = value.length;
	if (side === 'start') while (from < to && value[from] === '/') from++;
	else while (to > from && value[to - 1] === '/') to--;
	return value.slice(from, to);
}

/**
 * Resolve a stored URL to an absolute one.
 *
 * Stored image values are root-relative files-API paths, and there is no
 * `getSrcUrl` on this side -- `cdn.hostName` here only ever addresses script and
 * preload tags. Facebook, X and Slack all reject a relative `og:image`, so a
 * value that is not already absolute is resolved against the configured
 * canonical base. With no base configured there is nothing honest to prepend,
 * so the tag is dropped rather than emitted broken.
 */
function absolutise(value: string, canonicalBase: string): string {
	const v = value.trim();
	if (!v) return '';
	const lower = v.toLowerCase();
	if (lower.startsWith('http://') || lower.startsWith('https://') || v.startsWith('//')) return v;
	// A data: URI is self-contained but no consumer accepts one for og:image,
	// and it would blow the document up besides. Treated as unusable.
	if (lower.startsWith('data:')) return '';
	if (!canonicalBase) return '';
	return `${trimSlashes(canonicalBase, 'end')}/${trimSlashes(v, 'start')}`;
}

/** Page SEO keys that are plain `name=` metas, and the attribute each emits under. */
const PLAIN_META_KEYS: Array<[string, string]> = [
	['description', 'description'],
	['keywords', 'keywords'],
	['robots', 'robots'],
	['author', 'author'],
	// The HTML attribute is hyphenated; the stored key is not. The client makes
	// the same translation, so the two agree on what lands in the document.
	['applicationName', 'application-name'],
	['generator', 'generator'],
];

/** Page SEO keys that map to a `twitter:` name, in emission order. */
const TWITTER_KEYS: Array<[string, string]> = [
	['twitterCard', 'twitter:card'],
	['twitterSite', 'twitter:site'],
	['twitterCreator', 'twitter:creator'],
];

/** ogp.me's `article` type-specific properties, emitted only for `og:type=article`. */
const ARTICLE_KEYS: Array<[string, string]> = [
	['articlePublishedTime', 'article:published_time'],
	['articleModifiedTime', 'article:modified_time'],
	['articleAuthor', 'article:author'],
	['articleSection', 'article:section'],
	['articleTag', 'article:tag'],
];

export interface MetaRenderContext {
	pageName?: string;
	appCode?: string;
	clientCode?: string;
	/** The slug after the page name, for a page that declares `seo.paths` (render/seoPaths.ts). */
	path?: string;
	/** That slug's own head values, which beat the page's. */
	pathHead?: PathHead;
	/**
	 * A page behind sign in: its own `permission`, or the login page standing in for one.
	 * Always noindex, nofollow, whatever its `seo.robots` says, and no canonical or JSON-LD.
	 */
	signedIn?: boolean;
	/** The not found page, answered with 404: noindex, no canonical, no JSON-LD. */
	notFound?: boolean;
	/** A non-default language asked for with `?lang=` (requestedLanguage.ts): `<html lang>` and a self canonical. */
	lang?: string;
	/** The record behind this URL, for a page with `preview.data` (render/preview.ts, PLAT-1776). */
	preview?: PreviewLookup;
	/** That record's drawn card: served from this URL with `?_card=<hash>`. */
	card?: { hash: string; width: number; height: number };
}

/** Whether the page needs an authority to view, which makes it a signed in page. */
export function hasPermission(page: PageDefinition | null | undefined): boolean {
	const p = page?.permission;
	return typeof p === 'string' && p.trim() !== '';
}

/** A BCP 47 language tag, as far as hreflang and `<html lang>` need one. */
const LANGUAGE_TAG = /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/;

/** The document's language: the app's default when it is a usable tag, `en` otherwise. */
function htmlLang(application: ApplicationDefinition | null): string {
	const lang = (application?.defaultLanguage ?? '').toString().trim();
	return LANGUAGE_TAG.test(lang) ? lang : 'en';
}

/**
 * hreflang alternates for an app written in two or more languages: the keys of its `languages`
 * and `translations`. The default language is the canonical URL itself; every other one is the
 * canonical with `?lang=<code>`; `x-default` is the canonical.
 */
export function hreflangAlternates(
	application: ApplicationDefinition | null,
	canonical: string,
): Array<[string, string]> {
	if (!canonical) return [];
	const keys = (o: unknown) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o) : []);
	const langs = [...new Set([...keys(application?.languages), ...keys(application?.translations)])]
		.filter(l => LANGUAGE_TAG.test(l))
		.sort();
	if (langs.length < 2) return [];
	const fallback = (application?.defaultLanguage ?? '').toString().trim();
	const main = langs.includes(fallback) ? fallback : langs.includes('en') ? 'en' : langs[0];
	const join = canonical.includes('?') ? '&' : '?';
	return [
		...langs.map(l => [l, l === main ? canonical : `${canonical}${join}lang=${encodeURIComponent(l)}`] as [string, string]),
		['x-default', canonical],
	];
}

/** Each slug segment as it goes in a URL. */
function encodePath(path: string): string {
	return path.split('/').map(encodeURIComponent).join('/');
}

/** The default page is the site's root, whichever of `/`, `/index` or `/<defaultPage>` asked. */
function isHomePage(ctx: MetaRenderContext, application: ApplicationDefinition | null): boolean {
	return !ctx.path && (!ctx.pageName || ctx.pageName === 'index' || ctx.pageName === application?.properties?.defaultPage);
}

function canonicalBaseOf(application: ApplicationDefinition | null): string {
	return trimSlashes((application?.properties?.og?.canonicalBase ?? '').toString().trim(), 'end');
}

/** First non-blank candidate, trimmed. The whole fallback chain is built on it. */
function firstOf(...candidates: Array<string | number | undefined | null>): string {
	for (const c of candidates) {
		const v = (c ?? '').toString().trim();
		if (v) return v;
	}
	return '';
}

/**
 * Everything the head needs to say about this page, with inheritance already
 * applied: the page's own `properties.seo` first, the application's
 * `properties.og` behind it, and the title chain the `<title>` tag uses behind
 * that.
 */
export interface ResolvedOg {
	charset: string;
	title: string;
	type: string;
	image: string;
	imageAlt: string;
	imageType: string;
	imageWidth: string;
	imageHeight: string;
	url: string;
	description: string;
	siteName: string;
	locale: string;
	localeAlternate: string[];
	determiner: string;
	twitterCard: string;
	twitterSite: string;
	twitterCreator: string;
	fbAppId: string;
	article: Array<[string, string]>;
	plain: Array<[string, string]>;
	/**
	 * `<link rel="canonical">`: the same URL as og:url, but only for a page that wants to be
	 * indexed. A signed in page and the not found page get none.
	 */
	canonical: string;
	/** False when there is nothing worth a card, so no og block is emitted. */
	present: boolean;
}

export function resolveOg(
	page: PageDefinition | null,
	application: ApplicationDefinition | null,
	ctx: MetaRenderContext = {}
): ResolvedOg {
	const seo = page?.properties?.seo;
	const og = application?.properties?.og;
	const appTitle = application?.properties?.title;
	// Only text: `jsonLd`, `paths` and `strictPaths` live under `seo` too and are not metas.
	const s = (key: string): string => {
		const v = (seo?.[key] as SeoValue | undefined)?.value as unknown;
		return typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
	};
	// A `seo.paths` entry speaks for its own URL, so each of its values beats the page's.
	const ph = ctx.pathHead ?? {};

	// The page's own social preview (PLAT-1776), apart from `seo`. A page that reads a record per
	// URL and could not find one shows the app's card by default (`onMissing: "app"`): neither
	// this page's preview nor its older `seo.og*` keys, which describe the page rather than the
	// record. `onMissing: "page"` keeps them.
	const declared = previewOf(page);
	const lookup = ctx.preview ?? { kind: 'none' };
	const noRecord = declaresPreviewData(page) && (lookup.kind === 'missing' || lookup.kind === 'unknown');
	const appOnly = noRecord && (declared?.data?.onMissing ?? 'app') !== 'page';
	const pv: PreviewDef = appOnly ? {} : declared ?? {};
	const rec: Record<string, string> = lookup.kind === 'found' ? lookup.fields : {};
	// The older page level card keys under `seo`, read below `preview` so live pages keep their cards.
	const sOg = (key: string): string => (appOnly ? '' : s(key));
	const t = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');

	const canonicalBase = canonicalBaseOf(application);

	// A page reached at its own path, expressed against the canonical origin
	// rather than the host that happened to ask. The HTML cache key carries no
	// host, so one cached document is served to every domain the app answers on,
	// and a host-derived value would be whichever host missed the cache first.
	const path = isHomePage(ctx, application)
		? '/'
		: `/${ctx.pageName}${ctx.path ? `/${encodePath(ctx.path)}` : ''}`;

	const card = !appOnly && ctx.card ? ctx.card : undefined;
	const cardImage = card ? absolutise(cardUrl(path, card.hash), canonicalBase) : '';
	const image = cardImage || absolutise(firstOf(rec.image, ph.image, t(pv.image?.url), sOg('ogImage'), og?.image?.url), canonicalBase);
	// A picture from the record or the path's own head (a blog post's `image`) is not the page's or the
	// app's picture, so their alt, type and size do not describe it: it carries only what came with it.
	const ownImage = !cardImage && !!firstOf(rec.image, ph.image);
	const title = firstOf(
		rec.title,
		ph.title,
		t(pv.title),
		sOg('ogTitle'),
		og?.title,
		appOnly ? '' : page?.properties?.title?.name?.value,
		appTitle,
	);
	const description = firstOf(
		rec.description,
		ph.description,
		t(pv.description),
		sOg('ogDescription'),
		sOg('description'),
		og?.description,
	);

	// The page's own `ogUrl` names the page, so it does not stand for any one of its paths.
	const ownUrl = absolutise(firstOf(ph.canonical, ctx.path ? '' : s('ogUrl')), canonicalBase);
	const url = firstOf(ownUrl, canonicalBase ? `${canonicalBase}${path}` : '');
	const robots = ctx.signedIn ? 'noindex, nofollow' : ctx.notFound ? 'noindex' : '';

	return {
		// The encoding declaration has to be in the document's first 1024 bytes
		// and is a lone attribute rather than a name plus content, so it is
		// emitted separately from everything else here.
		charset: firstOf(s('charset'), 'utf-8'),
		title,
		// A page with its own preview has no type of its own: every card is a website card.
		type: declared && !appOnly ? 'website' : firstOf(sOg('ogType'), og?.type, 'website'),
		image,
		...(cardImage
			? {
					imageAlt: title,
					imageType: 'image/jpeg',
					imageWidth: String(card!.width),
					imageHeight: String(card!.height),
				}
			: ownImage
			? {
					imageAlt: firstOf(rec.image ? rec.imageAlt : '', title),
					imageType: rec.image ? firstOf(rec.imageType) : '',
					imageWidth: rec.image ? firstOf(rec.imageWidth) : '',
					imageHeight: rec.image ? firstOf(rec.imageHeight) : '',
				}
			: {
					imageAlt: firstOf(t(pv.image?.alt), sOg('ogImageAlt'), og?.image?.alt),
					imageType: firstOf(sOg('ogImageType'), og?.image?.type),
					imageWidth: firstOf(t(pv.image?.width), sOg('ogImageWidth'), og?.image?.width),
					imageHeight: firstOf(t(pv.image?.height), sOg('ogImageHeight'), og?.image?.height),
				}),
		url,
		description,
		siteName: firstOf(rec.siteName, t(pv.siteName), sOg('ogSiteName'), og?.siteName, appTitle),
		locale: firstOf(t(pv.locale), sOg('ogLocale'), og?.locale),
		localeAlternate: (og?.localeAlternate ?? []).map(a => (a ?? '').toString().trim()).filter(Boolean),
		determiner: firstOf(sOg('ogDeterminer'), og?.determiner),
		// X reads og:* for everything except the card layout, which only
		// twitter:card selects. Defaulted from whether an image resolved,
		// because summary_large_image with no image renders as a blank plate.
		twitterCard: firstOf(
			cardImage ? 'summary_large_image' : '',
			t(pv.twitter?.card),
			sOg('twitterCard'),
			og?.twitter?.card,
			image ? 'summary_large_image' : 'summary',
		),
		twitterSite: firstOf(t(pv.twitter?.site), sOg('twitterSite'), og?.twitter?.site),
		twitterCreator: firstOf(t(pv.twitter?.creator), sOg('twitterCreator'), og?.twitter?.creator),
		fbAppId: firstOf(og?.fbAppId),
		article: ARTICLE_KEYS.map(([key, tag]) => [tag, sOg(key)] as [string, string]).filter(e => !!e[1]),
		plain: PLAIN_META_KEYS.map(([key, name]) => {
			// A signed in page is never indexed, whatever its own robots says (PLAT-1549).
			if (key === 'robots' && robots) return [name, robots] as [string, string];
			// The record may say it too: one page serves records that are open and records that are not.
			if (key === 'robots' && rec.robots) return [name, rec.robots] as [string, string];
			const value =
				key === 'description' ? firstOf(ph.description, s(key), description) : s(key);
			return [name, value] as [string, string];
		}).filter(e => !!e[1]),
		canonical: ctx.signedIn || ctx.notFound ? '' : url,
		// Nothing to say at all means nothing is said. A card built from an empty
		// title and no image is worse than no card: the consumer then falls back
		// to the page's own <title>, which is usually right.
		present: !!(title || image || description),
	};
}

/** Collects `<meta>` tags, refusing a property that has already been said. */
class MetaSink {
	readonly tags: string[] = [];
	// ogp.me gives the first tag precedence on a conflict, but LinkedIn and
	// Teams do not document that they follow it, so a document is never given
	// two of the same property to choose between.
	private readonly seen = new Set<string>();

	add(attr: 'name' | 'property', key: string, value: string): void {
		const v = (value ?? '').toString().trim();
		if (!v || this.seen.has(key)) return;
		this.seen.add(key);
		this.tags.push(`<meta ${attr}="${escapeHtml(key)}" content="${escapeHtml(v)}">`);
	}

	/** For ogp.me's repeated properties, which are meant to appear more than once. */
	addRepeated(attr: 'name' | 'property', key: string, value: string): void {
		this.tags.push(`<meta ${attr}="${escapeHtml(key)}" content="${escapeHtml(value)}">`);
	}

	has(key: string): boolean {
		return this.seen.has(key);
	}

	claim(key: string): void {
		this.seen.add(key);
	}

	raw(tag: string): void {
		this.tags.push(tag);
	}
}

/** The og block, in the order ogp.me lays it out. */
function emitOg(sink: MetaSink, r: ResolvedOg): void {
	if (!r.present) return;

	// The four required properties come first.
	sink.add('property', 'og:title', r.title);
	sink.add('property', 'og:type', r.type);

	if (r.image) {
		sink.add('property', 'og:image', r.image);
		// ogp.me: "Put structured properties after you declare their root tag.
		// Whenever another root element is parsed, that structured property is
		// considered to be done." So these sit directly under og:image; moved
		// below og:site_name they would attach to nothing.
		if (r.image.toLowerCase().startsWith('https://')) {
			sink.add('property', 'og:image:secure_url', r.image);
		}
		sink.add('property', 'og:image:alt', r.imageAlt);
		sink.add('property', 'og:image:type', r.imageType);
		sink.add('property', 'og:image:width', r.imageWidth);
		sink.add('property', 'og:image:height', r.imageHeight);
	}

	sink.add('property', 'og:url', r.url);

	sink.add('property', 'og:description', r.description);
	sink.add('property', 'og:site_name', r.siteName);
	sink.add('property', 'og:locale', r.locale);
	// The one repeated property in the set: ogp.me says to put multiple versions
	// of the same tag on the page, so this deliberately bypasses the dedupe.
	if (r.localeAlternate.length) sink.claim('og:locale:alternate');
	for (const alt of r.localeAlternate) sink.addRepeated('property', 'og:locale:alternate', alt);
	sink.add('property', 'og:determiner', r.determiner);

	if (r.type === 'article') {
		for (const [tag, value] of r.article) sink.add('property', tag, value);
	}

	sink.add('name', 'twitter:card', r.twitterCard);
	sink.add('name', 'twitter:site', r.twitterSite);
	sink.add('name', 'twitter:creator', r.twitterCreator);
	sink.add('property', 'fb:app_id', r.fbAppId);
}

/**
 * Application-level head metas, last and never duplicating.
 *
 * These are the free-form escape hatch. The typed blocks above are the ones the
 * product can preview, so they win, and an entry here that names something
 * already said is dropped rather than appended.
 */
function emitAppMetas(sink: MetaSink, application: ApplicationDefinition | null): void {
	for (const m of headTagValues(application?.properties?.metas)) {
		if (m.charset) continue; // already emitted, and only one is legal

		const property = m.property?.trim();
		const name = m.name?.trim();
		const httpEquiv = (m['http-equiv'] ?? m.httpEquiv)?.trim();

		const key = property || name || httpEquiv;
		if (!key || sink.has(key)) continue;
		sink.claim(key);

		const attrs: string[] = [];
		if (name) attrs.push(`name="${escapeHtml(name)}"`);
		if (property) attrs.push(`property="${escapeHtml(property)}"`);
		if (httpEquiv) attrs.push(`http-equiv="${escapeHtml(httpEquiv)}"`);
		// `order` is bookkeeping, not an attribute. The React client emits it as
		// a literal `<meta order="1">`; this one does not.
		if (m.content) attrs.push(`content="${escapeHtml(m.content)}"`);
		if (attrs.length > 0) sink.raw(`<meta ${attrs.join(' ')}>`);
	}
}

/**
 * Resolve and emit the document head's metadata.
 *
 * A page's own `properties.seo` wins, the application's `properties.og` fills
 * the gaps, and the free-form `properties.metas` comes last for anything
 * neither covers. ogp.me makes og:title, og:type, og:image and og:url all
 * required, so all four are emitted whenever there is anything to say at all.
 */
export function generateMetaTags(
	page: PageDefinition | null,
	application: ApplicationDefinition | null,
	ctx: MetaRenderContext = {}
): string {
	const resolved = resolveOg(page, application, ctx);
	const sink = new MetaSink();

	sink.raw(`<meta charset="${escapeHtml(resolved.charset)}">`);
	sink.raw('<meta name="viewport" content="width=device-width, initial-scale=1">');

	emitOg(sink, resolved);

	// `robots`, `author`, `applicationName` and `generator` have been authored by
	// the page editor's SEO panel since it existed and were never rendered, so
	// the panel promised something it did not deliver.
	for (const [name, value] of resolved.plain) sink.add('name', name, value);

	emitAppMetas(sink, application);

	// The URL this document is the original of (PLAT-1550). Built like og:url, from the
	// configured origin and the full path of a `seo.paths` page, so each post names its own.
	if (resolved.canonical) {
		const alternates = hreflangAlternates(application, resolved.canonical);
		// A `?lang=` copy is the original of itself, or its hreflang pair is ignored.
		const self = ctx.lang ? alternates.find(([l]) => l === ctx.lang)?.[1] : undefined;
		sink.raw(`<link rel="canonical" href="${escapeHtml(self ?? resolved.canonical)}">`);
		for (const [lang, href] of alternates) {
			sink.raw(`<link rel="alternate" hreflang="${escapeHtml(lang)}" href="${escapeHtml(href)}">`);
		}
	}

	return sink.tags.join('\n\t\t');
}

/**
 * The page's JSON-LD blocks (PLAT-1548): the app's `structuredData`, the page's `seo.jsonLd`,
 * a `seo.paths` entry's `jsonLd`, then the derived BreadcrumbList and WebPage. None on a signed
 * in page or the not found page: neither is something an answer engine should cite.
 */
export function generateStructuredData(
	page: PageDefinition | null,
	application: ApplicationDefinition | null,
	ctx: MetaRenderContext = {}
): string {
	if (ctx.signedIn || ctx.notFound || hasPermission(page)) return '';

	const authored = [
		...jsonLdNodes(application?.properties?.structuredData),
		...jsonLdNodes(page?.properties?.seo?.jsonLd),
		...jsonLdNodes(ctx.pathHead?.jsonLd),
	];

	const resolved = resolveOg(page, application, ctx);
	const base = canonicalBaseOf(application);
	const crumbs: Crumb[] = [];
	if (base) {
		crumbs.push({ name: firstOf(application?.properties?.title, 'Home'), url: `${base}/` });
		if (!isHomePage({ ...ctx, path: undefined }, application) && ctx.pageName) {
			crumbs.push({
				name: firstOf(page?.properties?.title?.name?.value, ctx.pageName),
				url: `${base}/${ctx.pageName}`,
			});
		}
		if (ctx.path) {
			crumbs.push({
				name: firstOf(ctx.pathHead?.title, ctx.path.split('/').pop()),
				url: firstOf(resolved.url, `${base}/${ctx.pageName}/${encodePath(ctx.path)}`),
			});
		}
	}

	const derived = derivedNodes({
		authored,
		crumbs,
		url: resolved.url,
		name: resolved.title,
		description: resolved.description,
		// The page definition's update time says nothing about one post among its paths; an
		// entry's own jsonLd carries that post's dates.
		dateModified: ctx.path ? undefined : isoInstant(page?.updatedAt),
	});

	return jsonLdScripts([...authored, ...derived]);
}

/**
 * Generate external links HTML (fonts, stylesheets)
 */
export function generateExternalLinks(application: ApplicationDefinition | null): string {
	const links: string[] = [];
	const externalLinks = application?.properties?.links || {};

	for (const [, link] of Object.entries(externalLinks)) {
		// Skip links without href
		if (!link.href || typeof link.href !== 'string') {
			continue;
		}
		const rel = link.rel || 'stylesheet';
		links.push(`<link rel="${escapeHtml(rel)}" href="${escapeHtml(link.href)}">`);
	}

	// The app's PWA manifest, served by the ui shell. Relative and under /api/, like the icon
	// links: nginx forwards only /api/ paths, and the gateway cuts whatever comes before.
	const manifest = application?.properties?.manifest;
	if (manifest && typeof manifest === 'object' && Object.keys(manifest).length) {
		links.push('<link rel="manifest" href="api/manifest/manifest.json">');
	}

	return links.join('\n\t\t');
}

/**
 * The analytics beacon, as one script tag, held back until consent.
 *
 * The script itself is served by the engine that receives its events, so there is no vendor
 * stub here and no copy of the wire format. The previous arrangement transcribed the same
 * minified blob into this file and into IndexHTMLService.java, and the two had begun to
 * drift; now both emit a tag and the engine owns the client.
 *
 * Returns '' when analytics is off for the app or no host is configured — the rendered page
 * then carries nothing at all, rather than a script that would load and measure nobody.
 */
function generateAnalyticsSnippet(
	application: ApplicationDefinition | null,
	ingestionHost: string,
): string {
	if (!ingestionHost) return '';

	const a = application?.properties?.analytics;
	if (!a?.enabled) return '';

	const host = ingestionHost.endsWith('/') ? ingestionHost.slice(0, -1) : ingestionHost;
	const attr = (v: unknown, dflt: boolean) => String(v === undefined || v === null ? dflt : v !== false);

	return (
		// A queue, so an event fired before the async script arrives is not lost.
		'<script>window.mlx=window.mlx||function(){(window.mlx.q=window.mlx.q||[]).push(arguments)};</script>' +
		// Held back until the visitor grants analytics: a `text/plain` script is neither
		// fetched nor run, so a visitor who chose only the necessary cookies causes no request
		// to the analytics host at all. The client (`activateConsentedScripts`) swaps this for
		// a live tag the moment analytics is granted, and at start on a later visit when the
		// stored choice grants it.
		'<script type="text/plain" data-mlx-consent="analytics" data-mlx-beacon="ssr"' +
		` data-src="${escapeHtml(host)}/a.js"` +
		` data-autocapture="${attr(a.autocapture, true)}"` +
		` data-pageviews="${attr(a.capturePageviews, true)}"` +
		` data-pageleaves="${attr(a.capturePageleaves, true)}"` +
		// On unless the app says otherwise: one extra event per page view, where a heatmap
		// is one per click, and nothing it records is about the person.
		` data-scroll="${attr(a.captureScroll, true)}"` +
		// Off unless the app asks: every click becomes an event, where autocapture records
		// only the labelled ones.
		` data-heatmaps="${attr(a.heatmaps?.enabled, false)}"` +
		// Unconditional. There is no application setting that turns consent off:
		// one set wrong, once, measures people who were never asked, and nothing
		// about that state looks wrong from the outside.
		' data-consent="required"></script>'
	);
}

/**
 * Generate external scripts HTML
 */
function generateExternalScripts(application: ApplicationDefinition | null): string {
	const scripts: string[] = [];
	// Same keyed-map shape as `metas`, and the same `for...of` throw before this
	// went through `headTagValues`. See its comment.
	const externalScripts = headTagValues(application?.properties?.scripts);

	for (const script of externalScripts) {
		// Skip scripts without src
		if (!script.src || typeof script.src !== 'string') {
			continue;
		}
		scripts.push(`<script src="${escapeHtml(script.src)}" defer></script>`);
	}

	return scripts.join('\n\t\t');
}

/**
 * Extract and sort code parts by placement
 */
interface CodePart {
	place: 'BEFORE_HEAD' | 'AFTER_HEAD' | 'BEFORE_BODY' | 'AFTER_BODY';
	order: number;
	part: string;
}

function extractCodeParts(
	application: ApplicationDefinition | null,
	place: CodePart['place']
): string {
	const codeParts = application?.properties?.codeParts || {};

	// Filter and sort code parts for the specified placement
	const parts = Object.values(codeParts)
		.filter((part: any) => part.place === place)
		.sort((a: any, b: any) => (a.order || 0) - (b.order || 0))
		.map((part: any) => part.part || '');

	return parts.join('\n\t\t');
}

/**
 * Generate the complete HTML page
 */
function generateHtml(
	data: CachedPageData | null,
	// `urlType` is part of the object every caller already passes; it was the
	// TYPE here that hid it, which is why the draft marker never reached the
	// shell. Taking it off `codes` rather than adding a parameter means none of
	// the six call sites can forget it -- the way they all did.
	codes: { appCode: string; clientCode: string; urlType?: string },
	pageName: string,
	cdn: CDNConfig,
	error?: string,
	/** The width the page is server-rendered at; the browser's first render must use it. */
	deviceWidth?: number,
	/** What the request made of the page: its path entry, signed in or not found. */
	head: Pick<MetaRenderContext, 'path' | 'pathHead' | 'signedIn' | 'notFound' | 'lang' | 'preview' | 'card'> = {}
): string {
	// The client reads this to know which surface it is on, and SSR is the only
	// thing that writes the shell on this path -- IndexHTMLService never runs
	// here, so without this a draft host gets drafted content, a draft-keyed
	// cache entry and no banner.
	const draftAttr = codes.urlType === 'DRAFT' ? ' data-draft="true"' : '';
	// A local dev server bundle (CLIENT_BUNDLE_URL) replaces the CDN's: one index.js, no chunks to
	// preload and no CDN host for the client to rewrite asset URLs to.
	const devBundle = cdn.clientBundleUrl;
	const cdnUrl = devBundle ?? `https://${cdn.hostName}/js/dist/`;
	const application = data?.application || null;
	const page = data?.page || null;
	const theme = data?.theme || null;
	// The theme this document wears, for the app's `mlxThemeGround` code part: its
	// rules paint `html` by this mark, so a page that names its own theme never
	// shows the visitor's theme ground. The client keeps it current after that.
	const themeAttr = data?.themeName ? ` data-mlx-theme="${escapeHtml(data.themeName)}"` : '';

	// Get page title
	const pageTitle =
		head.pathHead?.title ||
		page?.properties?.title?.name?.value ||
		application?.properties?.title ||
		'Modlix';

	// Bootstrap data for client hydration
	// Which theme `theme` is. Without it the client cannot tell whether this
	// bootstrap matches its own resolution, and taking a mismatched one applies
	// the wrong theme permanently rather than for a frame.
	const themeName = data?.themeName;

	const bootstrapData = data
		? {
				application,
				pageDefinition: { [pageName]: page },
				theme,
				themeName,
				/**
				 * The page routing chose, which is not necessarily the one named in
				 * the URL. The client reads this instead of deriving the name from
				 * the location, so it does not discard this bootstrap and refetch.
				 *
				 * Only the resolved name appears here, and deliberately so: it is
				 * exactly what the HTML cache is keyed by, so every visitor served
				 * this cached document belongs under it. Which rule fired, and which
				 * arm of a split they drew, are per-visitor and would be baked in for
				 * whoever happened to miss the cache first.
				 */
				resolvedPageName: pageName,
				...(deviceWidth ? { deviceWidth } : {}),
				urlDetails: {
					pageName,
					appCode: codes.appCode,
					clientCode: codes.clientCode,
				},
		  }
		: null;

	// `pageName` here is the page actually served, which is what the canonical
	// URL has to name: a routing split that resolved to a variant still belongs
	// under the URL the visitor asked for, and that is the name this carries.
	const metaCtx: MetaRenderContext = {
		pageName,
		appCode: codes.appCode,
		clientCode: codes.clientCode,
		...head,
		// Also from the definition itself, so the legacy object cache's copies say it too.
		signedIn: head.signedIn || hasPermission(page),
	};
	const metaTags = generateMetaTags(page, application, metaCtx);
	const structuredData = generateStructuredData(page, application, metaCtx);
	const externalLinks = generateExternalLinks(application);
	const externalScripts = generateExternalScripts(application);
	const analyticsSnippet = generateAnalyticsSnippet(
		application,
		getConfig().analytics.ingestionHost,
	);

	// Extract code parts for different placements
	const beforeHeadParts = extractCodeParts(application, 'BEFORE_HEAD');
	const afterHeadParts = extractCodeParts(application, 'AFTER_HEAD');
	const beforeBodyParts = extractCodeParts(application, 'BEFORE_BODY');
	const afterBodyParts = extractCodeParts(application, 'AFTER_BODY');

	// Get entrypoint scripts from manifest (with fallback to legacy bundles)
	const entrypointScripts = devBundle
		? ['index.js']
		: assetManifest?.entrypoints?.index || ['vendors.js', 'index.js'];

	// Every script the first render needs, named here: the entry and ALL of the chunks index.tsx
	// imports before rendering (asset-manifest `preload`, webpack's own chunk groups), the ones
	// beyond the two named chunks at Low priority (startupHints.ts says why).
	const criticalChunks = devBundle
		? { application: [] as string[], applicationStyle: [] as string[] }
		: getCriticalChunks(assetManifest, Infinity);
	const scriptPreloadTags = startupScriptPreloads(cdnUrl, entrypointScripts, [
		...criticalChunks.application,
		...criticalChunks.applicationStyle,
	]);

	// Font and icon hosts and the page's style JSON (startupHints.ts). Not
	// for a local dev bundle, whose build version is not the manifest's.
	const startupHints = devBundle
		? ''
		: startupHintTags({
				assetBase: cdn.hostName ? `https://${cdn.hostName}/js/dist` : '',
				buildVersion: assetManifest?.buildVersion,
				page,
				application,
		  });

	return `<!DOCTYPE html>
<html lang="${escapeHtml(head.lang ?? htmlLang(application))}"${draftAttr}${themeAttr}>
	<head>
		${beforeHeadParts ? `${beforeHeadParts}\n\t\t` : ''}${metaTags}
		<title>${escapeHtml(pageTitle)}</title>
		${structuredData}

		<!-- Resource hints -->
		${devBundle ? '' : `<link rel="dns-prefetch" href="https://${cdn.hostName}">
		<link rel="preconnect" href="https://${cdn.hostName}" crossorigin="anonymous">`}

		<!-- Preload the scripts, styles and data the first render needs -->
		${scriptPreloadTags}
		${startupHints}

		<!-- Critical CSS -->
		<style id="criticalCss">${CRITICAL_CSS}${SIGNED_IN_CSS}</style>

		<!-- External stylesheets (fonts, etc.) -->
		${externalLinks}
		${analyticsSnippet}
		${afterHeadParts ? `\n\t\t${afterHeadParts}` : ''}
	</head>
	<body>
		${beforeBodyParts ? `${beforeBodyParts}\n\t\t` : ''}<!-- Bootstrap data for client hydration -->
		<script>
			${SIGNED_IN_FLAG_SCRIPT}
			${bootstrapData ? `window.__APP_BOOTSTRAP__ = ${JSON.stringify(removeCodeParts(bootstrapData))};` : ''}
			window.domainAppCode = '${escapeHtml(codes.appCode)}';
			window.domainClientCode = '${escapeHtml(codes.clientCode)}';
			// Read by the client's themeSelection.ts to name the theme cookie and the
			// personalization row. Separate from domainAppCode because getHref.ts
			// overwrites that one with a hardcoded value on import, and because a
			// domain-mapped host has no app code in its path for the client to parse:
			// without this stamp a theme the visitor picks here is never remembered.
			window.__mlxAppCode = '${escapeHtml(codes.appCode)}';
			window.cdnPrefix = '${devBundle ? '' : escapeHtml(cdn.hostName)}';
			window.cdnStripAPIPrefix = ${cdn.stripAPIPrefix};
			window.cdnReplacePlus = ${cdn.replacePlus};
			${cdn.resizeOptionsType ? `window.cdnResizeOptionsType = '${escapeHtml(cdn.resizeOptionsType)}';` : ''}
			window.__SOCIAL_LOGIN_HOST__ = '${escapeHtml(deriveBeaconHost(getConfig().security.appCodeSuffix))}';
			${application?.properties?.sso3 === true ? `window.__SSO_BEACON_HOST__ = '${escapeHtml(deriveBeaconHost(getConfig().security.appCodeSuffix))}';` : ''}
		</script>

		<!-- Main app container -->
		<div id="app">${error ? `<div style="padding:20px;color:#721c24;background:#f8d7da;border:1px solid #f5c6cb;border-radius:4px;margin:20px;">${escapeHtml(error)}</div>` : ''}</div>
		${SIGNED_IN_DROP_SCRIPT}
		${error ? '' : noscriptBlock(page)}

		<!-- Application style from style service, for the resolved theme -->
		<link rel="stylesheet" id="mlxAppStyle" href="/${escapeHtml(codes.appCode)}/${escapeHtml(codes.clientCode)}/page/api/ui/style${themeName ? `?theme=${encodeURIComponent(themeName)}` : ''}" />

		<!-- External scripts from application -->
		${externalScripts}

		<!-- Client JS bundles -->
		${entrypointScripts.map(script => `<script src="${cdnUrl}${script}" defer></script>`).join('\n\t\t')}
		${afterBodyParts ? `\n\t\t${afterBodyParts}` : ''}
	</body>
</html>`;
}

function removeCodeParts(def: any) : any {

	console.log(def.application?.properties?.codeParts);

	if (!def.application?.properties?.codeParts) return def;

	delete def.application.properties.codeParts;

	return def;
}

/**
 * Set response headers
 */
const SHARED_CACHE_CONTROL = 'public, max-age=300, s-maxage=1800, stale-while-revalidate=3600';

/**
 * A response that carries a Set-Cookie must never be stored by a shared cache.
 *
 * The HTML body is the same for everyone who resolves to this page, so the body
 * itself is perfectly cacheable — but replaying its Set-Cookie to the next
 * visitor would pin the whole internet into one arm of a split. Only the first
 * request from a given visitor draws, so only that one response is uncacheable;
 * every one after it carries the cookie, draws nothing, and is public again.
 */
function cacheControlFor(drewAssignment: boolean): string {
	return drewAssignment ? 'private, no-store' : SHARED_CACHE_CONTROL;
}

/** A crawler may get a different copy of a page than a person (serverRender.for), so say so. */
function varyFor(base: string): string {
	return variesByUserAgent() ? `${base}, User-Agent` : base;
}

function setResponseHeaders(
	res: ServerResponse,
	isAuthenticated: boolean,
	fromCache: boolean,
	etag: string | null,
	application: ApplicationDefinition | null,
	cdnHostName?: string,
	drewAssignment: boolean = false,
): void {
	res.setHeader('Content-Type', 'text/html; charset=utf-8');

	// Cache headers
	if (isAuthenticated) {
		res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
		res.setHeader('Pragma', 'no-cache');
		res.setHeader('Expires', '0');
	} else {
		res.setHeader('Cache-Control', cacheControlFor(drewAssignment));
		res.setHeader('Vary', varyFor('Authorization, Cookie'));
	}

	// ETag
	if (etag) {
		res.setHeader('ETag', etag);
	}

	// Cache status
	res.setHeader('X-Cache-Status', fromCache ? 'HIT' : 'MISS');

	setSecurityPolicyHeaders(res, application, cdnHostName);
}

/**
 * The app's Content-Security-Policy headers. Its own function because every response carrying a
 * page needs them: the HTML cache hits used to return before setResponseHeaders ran, so a page
 * served from the cache, which is most anonymous traffic, went out with no CSP at all.
 */
function setSecurityPolicyHeaders(
	res: ServerResponse,
	application: ApplicationDefinition | null | undefined,
	cdnHostName?: string,
): void {
	if (!application?.properties) return;

	const analyticsOrigin = analyticsOriginFor(application);
	const csp = processCSP(application.properties.csp, cdnHostName, analyticsOrigin);
	if (csp) {
		res.setHeader('Content-Security-Policy', allowDevBundleEval(csp));
	}

	const cspReport = processCSP(application.properties.cspReport, cdnHostName, analyticsOrigin);
	if (cspReport) {
		res.setHeader('Content-Security-Policy-Report-Only', cspReport);
	}
}

interface FetchedPage {
	application: ApplicationDefinition | null;
	page: PageDefinition | null;
	theme?: ThemeDefinition | null;
	themeName?: string;
	resolvedPageName: string;
}

/** Whether the app's page `role` came back in place of the page that was asked for. */
function isStandIn(data: FetchedPage, role: 'notFoundPage' | 'loginPage'): boolean {
	const standIn = data.application?.properties?.[role];
	const name = data.page?.name;
	return !!standIn && !!name && name === standIn && data.resolvedPageName !== standIn;
}

/**
 * The ui service read an unknown page name as the app's notFoundPage (crates/ui engine.rs
 * `page_read`). Only the definition's own name tells the two apart.
 */
export function isNotFoundStandIn(data: FetchedPage): boolean {
	return isStandIn(data, 'notFoundPage');
}

/** The app's login page, served to an anonymous visitor in place of a page with a permission. */
export function isLoginStandIn(data: FetchedPage): boolean {
	return isStandIn(data, 'loginPage');
}

/** A not found answer may sit in a shared cache briefly; the page may be published any minute. */
const NOT_FOUND_CACHE_CONTROL = 'public, max-age=60';

/** The app's own not found page, rendered in full, with 404. Never stored in the HTML cache. */
function sendAppNotFound(
	res: ServerResponse,
	data: FetchedPage,
	codes: { appCode: string; clientCode: string; urlType?: string },
	pageName: string,
	cdn: CDNConfig,
	isAuthenticated: boolean,
): void {
	const result: CachedPageData = {
		application: data.application!,
		page: data.page!,
		theme: (data.theme ?? null) as ThemeDefinition | null,
		themeName: data.themeName,
		codes,
		pageName,
		cachedAt: Date.now(),
	};
	const html = generateHtml(result, codes, pageName, cdn, undefined, undefined, { notFound: true });
	setResponseHeaders(res, isAuthenticated, false, null, data.application, cdn.hostName);
	if (!isAuthenticated) res.setHeader('Cache-Control', NOT_FOUND_CACHE_CONTROL);
	res.writeHead(404);
	res.end(html);
}

/** Modlix's own friendly not found page, for an app without one (or no app at all), with 404. */
function sendModlixNotFound(
	res: ServerResponse,
	codes: { appCode: string; clientCode: string },
	url: URL,
	isAuthenticated: boolean,
): void {
	const prefix = `/${codes.appCode}/${codes.clientCode}/page`;
	const home = url.pathname === prefix || url.pathname.startsWith(`${prefix}/`) ? `${prefix}/` : '/';
	res.setHeader('Content-Type', 'text/html; charset=utf-8');
	res.setHeader('Cache-Control', isAuthenticated ? 'private, no-store' : NOT_FOUND_CACHE_CONTROL);
	res.setHeader('X-Cache-Status', 'MISS');
	res.writeHead(404);
	res.end(modlixNotFoundHtml(home));
}

/**
 * Handle page request - main entry point for SSR
 */
export async function handlePageRequest(
	req: IncomingMessage,
	res: ServerResponse
): Promise<void> {
	const url = new URL(req.url || '/', `http://${req.headers.host}`);

	// Convert IncomingMessage to Request-like object for resolver
	const headers = new Headers();
	for (const [key, value] of Object.entries(req.headers)) {
		if (value) {
			if (Array.isArray(value)) {
				value.forEach((v) => headers.append(key, v));
			} else {
				headers.set(key, value);
			}
		}
	}

	const request = {
		url: url.toString(),
		headers,
	} as Request;

	// The billing hosting gate may serve another app (the SYSTEM paused page) for a client that owes.
	const codes = await applyHostingGate(await resolveCodesFromRequest(request));
	const urlPageName = extractPageName(url.pathname);
	// Everything after the page name; only a page declaring `seo.paths` makes anything of it.
	const urlPath = extractPagePath(url.pathname);
	const authToken = getAuthToken(request);
	const isAuthenticated = !!authToken;

	// The gateway set this from the resolved hostname before the request reached
	// us, and it is the only trustworthy signal of which surface this is: SSR
	// talks to the gateway server to server, so the original host is not
	// recoverable downstream.
	// The surface comes from resolving the hostname, NOT from an inbound header.
	// An x-draft on the incoming request is caller-supplied and is ignored: the
	// gateway is the only thing allowed to decide this, and codes.urlType comes
	// from the same security-service lookup the gateway itself uses.
	const isDraft = codes.urlType === 'DRAFT';

	// The visitor's selected theme. A cookie rather than localStorage precisely so
	// that this server can see it: the pre-rendered HTML carries the theme in its
	// bootstrap, and getting it wrong here means the client throws that away and
	// refetches on every load.
	//
	// Cached per theme. Apps have one or two, so this multiplies the entry count by
	// one or two, and the alternative is serving every visitor the default.
	const cookieTheme = readThemeCookie(req.headers.cookie, codes.appCode);


	logger.info('SSR page request', {
		url: url.pathname,
		appCode: codes.appCode,
		clientCode: codes.clientCode,
		pageName: urlPageName,
		isAuthenticated,
	});

	// Get CDN config
	const config = getConfig();
	const cdn: CDNConfig = {
		hostName: config.cdn.hostName,
		stripAPIPrefix: config.cdn.stripAPIPrefix,
		replacePlus: config.cdn.replacePlus,
		resizeOptionsType: config.cdn.resizeOptionsType,
		clientBundleUrl: config.cdn.clientBundleUrl,
	};

	if (!cdn.hostName && !cdn.clientBundleUrl) {
		logger.error('CDN hostName not configured');
		res.writeHead(500, { 'Content-Type': 'text/html' });
		res.end(generateHtml(null, codes, urlPageName, cdn, 'CDN hostName not configured. Check ssr.cdn.hostName in config server.'));
		return;
	}

	const fetchOptions = {
		appCode: codes.appCode,
		clientCode: codes.clientCode,
		authToken,
		// Let the gateway resolve the surface from the host, as it does for a
		// direct browser request.
		forwardedHost: headers.get('x-forwarded-host') ?? url.host,
		forwardedProto: headers.get('x-forwarded-proto') ?? url.protocol.replace(':', ''),
		forwardedPort: headers.get('x-forwarded-port') ?? url.port,
	};

	// The application definition must be in hand before anything else, because it
	// carries the routing rules and routing decides which page this request
	// renders -- which is what every cache key below is built from.
	//
	// Before page routing there was only one such decision, index -> defaultPage,
	// and it was taken after the page had already been fetched. That is why the
	// cache used to be probed twice, once on the URL's name and again on the
	// resolved one. Deciding first collapses both into a single lookup.
	//
	// Cached for anonymous visitors only: the ui service varies the definition by
	// whether the caller is authenticated, so a signed-in copy must not be shared
	// -- and authenticated requests never reach the HTML cache anyway.
	const appCacheKey = generateAppCacheKey(codes.appCode, codes.clientCode, isDraft);
	let application: ApplicationDefinition | null;
	if (isAuthenticated) {
		application = await fetchApplication(fetchOptions);
	} else {
		application = await getCachedData<ApplicationDefinition>(appCacheKey);
		if (!application) {
			application = await fetchApplication(fetchOptions);
			if (application) await setCachedData(appCacheKey, application, config.cache.ttlSeconds);
		}
	}

	const route = resolveRoute(application, url, req.headers, urlPageName, isAuthenticated);
	const actualPageName = route.pageName;
	// `?lang=<code>` in a language the app has, other than its default: drawn in that language
	// (the client reads the same parameter), so it is cached apart and labelled as such.
	const pageLang = requestedLanguage(application, url.searchParams);

	// A visitor drawn into a split for the first time. The cookie is set whether
	// the HTML that follows comes from cache or not: the body is identical for
	// everyone who resolves to this page, but the assignment is theirs alone.
	const drewAssignment = !!route.assignments;
	if (route.assignments) {
		res.setHeader(
			'Set-Cookie',
			assignmentSetCookie(
				route.assignments,
				config.routing.assignmentCookieMaxAgeSeconds,
				fetchOptions.forwardedProto === 'https',
			),
		);
	}

	if (actualPageName !== urlPageName) {
		logger.info('Page routing resolved', {
			requested: urlPageName,
			resolved: actualPageName,
			rule: route.resolution.ruleKey,
			variant: route.resolution.variantKey,
		});
	}

	// A record's preview card picture (PLAT-1776): the shared URL with `?_card=<hash>`, which the
	// og:image of that URL names. Served before the HTML cache, which knows nothing of pictures.
	const cardParam = url.searchParams.get('_card');
	if (cardParam !== null) {
		await serveCard(res, cardParam, {
			application,
			pageName: actualPageName,
			urlPageName,
			urlPath,
			search: url.searchParams,
			codes,
			fetchOptions,
			cookieTheme,
		});
		return;
	}

	// Draw the page itself (render/serverRender.ts) for anonymous visitors only: a signed-in
	// visitor's page is never cached and the client renders it fresh (it skips hydration when it
	// holds a token). The width is part of the key: its markup is resolved for that width.
	// `serverRender.for` decides who: everyone, or only crawlers, whose copy (botDocument.ts) is
	// cached apart from a person's (`:bot` reads the HTML only, `:botjs` runs scripts).
	const renderTarget = renderTargetFor(req.headers, isAuthenticated);
	const renderWidth = renderTarget?.width;
	const renderBot = renderTarget?.bot;
	const renderSurface = renderWidth
		? `${req.headers['x-forwarded-host'] ?? url.host}${
				url.pathname.startsWith(`/${codes.appCode}/${codes.clientCode}/page`) ? '/page' : ''
			}${botCacheSuffix(renderBot)}`
		: undefined;

	const htmlCacheKey = generateCacheKey(
		codes.appCode,
		codes.clientCode,
		actualPageName,
		isDraft,
		cookieTheme,
		renderWidth,
		renderSurface,
		pageLang,
	);

	// A page asked for as-is, for somebody looking at their own heatmap. It renders the page
	// NAMED rather than the arm routing would serve, and its HTML carries a marker telling the
	// beacon not to count the visit — so it must never be stored under the key a real visitor
	// reads from, or that marker would switch measurement off for everyone on that page.
	// Neither read nor written: reading a normal copy would serve the routed arm and defeat
	// the whole request.
	const isDesign = isDesignUrl(url);

	// Check HTML cache for non-authenticated requests (fastest path)
	if (!isAuthenticated && !isDesign) {
		// Check if client accepts gzip
		const acceptEncoding = req.headers['accept-encoding'] || '';
		const supportsGzip = acceptEncoding.includes('gzip');

		// A page that declares `seo.paths` is stored under a key per path and never under its bare
		// key (render/seoPaths.ts), so a miss on the bare key is followed by this URL's path key.
		// Every other page hits on the first, exactly as before.
		for (const cacheKey of [htmlCacheKey, pathCacheKey(htmlCacheKey, urlPath)]) {
			if (supportsGzip) {
				// Try to serve pre-compressed content (fastest TTFB!)
				const cachedGzipped = await getCachedGzippedHtml(cacheKey);
				if (cachedGzipped) {
					logger.info('HTML cache hit (pre-compressed)', {
						cacheKey,
						pageName: actualPageName,
						size: cachedGzipped.length
					});

					// Set headers for pre-compressed response
					res.setHeader('Content-Type', 'text/html; charset=utf-8');
					res.setHeader('Content-Encoding', 'gzip');
					res.setHeader('Cache-Control', cacheControlFor(drewAssignment));
					res.setHeader('Vary', varyFor('Authorization, Cookie, Accept-Encoding'));
					res.setHeader('X-Cache-Status', 'HIT-HTML-GZIP');
					setSecurityPolicyHeaders(res, application, cdn.hostName);

					res.writeHead(200);
					res.end(cachedGzipped);
					return;
				}
			}

			// Fallback: serve uncompressed HTML (let Nginx compress)
			const cachedHtml = await getCachedHtml(cacheKey);
			if (cachedHtml) {
				logger.info('HTML cache hit', { cacheKey, pageName: actualPageName });

				// Set headers for cached response
				res.setHeader('Content-Type', 'text/html; charset=utf-8');
				res.setHeader('Cache-Control', cacheControlFor(drewAssignment));
				res.setHeader('Vary', varyFor('Authorization, Cookie'));
				res.setHeader('X-Cache-Status', 'HIT-HTML');
				setSecurityPolicyHeaders(res, application, cdn.hostName);

				res.writeHead(200);
				res.end(cachedHtml);
				return;
			}
		}

		// Fallback: legacy object cache
		const cached = await getCachedData<CachedPageData>(htmlCacheKey);
		if (cached) {
			logger.info('Cache hit', { cacheKey: htmlCacheKey, pageName: actualPageName });
			const etag = generateETag(cached);

			// Check If-None-Match for conditional request
			const ifNoneMatch = req.headers['if-none-match'];
			if (ifNoneMatch === etag) {
				res.writeHead(304);
				res.end();
				return;
			}

			setResponseHeaders(res, isAuthenticated, true, etag, cached.application, cdn.hostName, drewAssignment);
			res.writeHead(200);
			res.end(generateHtml(cached, codes, cached.pageName, cdn));
			return;
		}
	}

	// Fetch from backend. The application is handed in rather than refetched: it
	// is already loaded above, and it is what routing was decided from, so the
	// page and the rules that chose it come from the same definition.
	logger.info('Fetching page data from backend', { pageName: actualPageName });
	let data = await fetchAllPageData(actualPageName, fetchOptions, cookieTheme, application);
	let servedPageName = actualPageName;

	// A rule can name a page that has since been deleted, or was never published.
	// Falling back to the URL's own name keeps the live page working while the
	// definition is wrong, rather than taking it down with a 404 naming a page no
	// visitor ever asked for. Only worth trying when routing actually changed the
	// name, and only when the app itself came back.
	if (data.application && (!data.page || isNotFoundStandIn(data)) && actualPageName !== urlPageName) {
		logger.warn('Routed page missing, falling back to the requested page', {
			requested: urlPageName,
			resolved: actualPageName,
			rule: route.resolution.ruleKey,
		});
		const fallback = await fetchAllPageData(urlPageName, fetchOptions, cookieTheme, application);
		if (fallback.page && !isNotFoundStandIn(fallback)) {
			data = fallback;
			servedPageName = fallback.resolvedPageName;
		}
	}

	// Nothing to serve at all: no app, or no page and no notFoundPage to stand in for it.
	if (!data.application || !data.page) {
		logger.warn('Page not found', { pageName: servedPageName, appCode: codes.appCode });
		sendModlixNotFound(res, codes, url, isAuthenticated);
		return;
	}

	// The ui service answers a page name it does not know with the app's notFoundPage
	// definition and a 200. That page is still what the visitor sees, but the status says
	// what it is, and it is never cached: unknown names are unbounded.
	if (isNotFoundStandIn(data)) {
		logger.info('Unknown page, answering 404 with the app\'s not found page', {
			requested: servedPageName,
			notFoundPage: data.page.name,
		});
		sendAppNotFound(res, data, codes, servedPageName, cdn, isAuthenticated);
		return;
	}

	// A page behind sign in: its own `permission`, or the app's login page standing in for it
	// for an anonymous visitor. That stand in is the page working as designed, not a 404; it is
	// served noindex like the page it stands for (PLAT-1549).
	const signedIn = hasPermission(data.page) || isLoginStandIn(data);

	// The rest of the path, for a page that declares `seo.paths` (PLAT-1546). Not asked for a
	// signed in page: what it serves is the login page, and none of it is indexed.
	const lookup: PathLookup = signedIn ? { kind: 'none' } : await lookupPath(data.page, urlPath, fetchOptions);
	if (lookup.kind === 'missing') {
		const nfName = data.application.properties?.notFoundPage;
		const nf = nfName ? await fetchAllPageData(nfName, fetchOptions, cookieTheme, data.application) : null;
		logger.info('Unknown path, answering 404', { pageName: servedPageName, path: urlPath, notFoundPage: nfName });
		if (nf?.application && nf.page) {
			// Bootstrapped under the not found page's own name, so the client never files it
			// as the definition of the page whose slug was unknown.
			sendAppNotFound(res, nf, codes, nf.page.name || nfName!, cdn, isAuthenticated);
		} else {
			sendModlixNotFound(res, codes, url, isAuthenticated);
		}
		return;
	}
	// The record behind this URL, for a page whose social preview reads one (PLAT-1776). Not for a
	// signed in page: its records are not public, and a crawler is shown the login page.
	const previewLookup: PreviewLookup = signedIn
		? { kind: 'none' }
		: await lookupPreview(data.page, urlTokens(urlPageName, urlPath, url.searchParams, codes), fetchOptions);
	const recordCard =
		previewLookup.kind === 'found'
			? cardFor(previewOf(data.page), cardFields(data.page, data.application, previewLookup.fields))
			: undefined;
	const head: Pick<MetaRenderContext, 'path' | 'pathHead' | 'signedIn' | 'lang' | 'preview' | 'card'> = {
		signedIn,
		...(pageLang ? { lang: pageLang } : {}),
		...(lookup.kind === 'found' ? { path: urlPath, pathHead: lookup.head } : {}),
		// The source did not answer: the URL is still this path's, only without its own values.
		...(lookup.kind === 'unknown' ? { path: urlPath } : {}),
		// A record per URL makes the URL its own document, like a `seo.paths` page.
		...(previewLookup.kind !== 'none' && urlPath ? { path: urlPath } : {}),
		...(previewLookup.kind !== 'none' ? { preview: previewLookup } : {}),
		...(recordCard ? { card: { hash: recordCard.hash, width: recordCard.width, height: recordCard.height } } : {}),
	};

	// Build result
	const result: CachedPageData = {
		application: data.application,
		page: data.page,
		theme: data.theme as ThemeDefinition | null,
		themeName: data.themeName,
		codes,
		pageName: servedPageName,
		cachedAt: Date.now(),
	};

	// Generate HTML once
	let generatedHtml = generateHtml(result, codes, servedPageName, cdn, undefined, renderWidth, head);

	// The page drawn into #app, for the browser to hydrate. Shell-wrapped pages still render in
	// the browser only (their shell loads separately). On any failure the document goes out as
	// generated, which is today's behaviour. The <noscript> copy is dropped when the page itself
	// is in the HTML, so a crawler does not read the text twice.
	let renderMissed = false;
	if (renderWidth && !isDesign && result.page?.properties?.wrapShell === false) {
		// The URL as the visitor sees it (scheme included), which is what the browser's first
		// render reads; behind a proxy that does not send X-Full-URL, rebuild it from X-Forwarded-*.
		const forwardedProto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0];
		const fullUrl =
			(req.headers['x-full-url'] as string | undefined) ??
			`${forwardedProto ?? url.protocol.replace(':', '')}://${req.headers['x-forwarded-host'] ?? url.host}${url.pathname}${url.search}`;
		const drawn = await serverRenderPage(generatedHtml, fullUrl, renderWidth);
		if (drawn)
			generatedHtml = generatedHtml
				.replace(/<noscript>[\s\S]*?<\/noscript>/, '')
				.replace('<div id="app"></div>', () => `<div id="app">${drawn}</div>`);
		else renderMissed = true;
	}
	// A crawler's copy: the text near the top, the bootstrap after it or gone (botDocument.ts).
	if (renderBot) generatedHtml = documentForBot(generatedHtml, renderBot);

	// Cache HTML for unauthenticated requests (primary cache).
	//
	// Keyed on the page actually served, which after a fallback is not the page
	// routing picked -- storing it under the missing name would serve the wrong
	// document the moment that name starts resolving again.
	const pageCacheKey =
		servedPageName === actualPageName
			? htmlCacheKey
			: generateCacheKey(codes.appCode, codes.clientCode, servedPageName, isDraft, cookieTheme, renderWidth, renderSurface, pageLang);
	// A page that declares `seo.paths` is stored per path only (even its own bare URL, under the
	// empty path), so a cached copy of one path can never answer for another. A path whose
	// source did not answer is not stored, nor one past the page's entry cap.
	const pathed = lookup.kind !== 'none' || previewLookup.kind !== 'none';
	const servedCacheKey = pathed ? pathCacheKey(pageCacheKey, urlPath) : pageCacheKey;
	const storable =
		!isAuthenticated &&
		!isDesign &&
		lookup.kind !== 'unknown' &&
		// A record whose function did not answer gets the app's card this time, and the next try asks again.
		previewLookup.kind !== 'unknown' &&
		// A crawler's copy that could not be drawn (busy, slow) is not kept: the next one draws.
		!(renderBot && renderMissed) &&
		(!pathed || (await admitPathEntry(pageCacheKey, servedCacheKey, MAX_PATH_ENTRIES, config.cache.ttlSeconds)));
	if (storable) {
		// Cache the rendered HTML (fast serving)
		await setCachedHtml(servedCacheKey, generatedHtml, config.cache.ttlSeconds);
		logger.info('Cached HTML', {
			cacheKey: servedCacheKey,
			pageName: servedPageName,
			htmlSize: generatedHtml.length,
			ttl: config.cache.ttlSeconds
		});

		// Also cache the object data (for cache warming and debugging). Not per path: it is the
		// same definition for every path, and the legacy probe reads only the bare key.
		if (!pathed) await setCachedData(servedCacheKey + ':data', result, config.cache.ttlSeconds);
	}

	// Analyze key frequencies (debug mode only - set ANALYZE_KEYS=true in env)
	if (process.env.ANALYZE_KEYS === 'true') {
		analyzeKeyFrequencies(data);
	}

	// Generate response
	const etag = generateETag(result);
	setResponseHeaders(res, isAuthenticated, false, etag, data.application, cdn.hostName, drewAssignment);

	logger.info('SSR page rendered', {
		pageName: servedPageName,
		appCode: codes.appCode,
		fromCache: false,
		htmlSize: generatedHtml.length,
		cdnHostName: cdn.hostName,
	});

	res.writeHead(200);
	res.end(generatedHtml);
}

/**
 * A record's preview card picture (PLAT-1776), for `?_card=<hash>` on the shared URL.
 *
 * The page's definition, the record and the card are read again rather than trusted from the
 * URL: the hash only says which picture a crawler was told about, and the picture served is
 * always the current one for this URL. Drawn by the AI service and kept a day under its own
 * hash. When there is no card to draw (no record, no card, a failure), the app's own card
 * picture is answered with a redirect, and failing that a 404.
 */
async function serveCard(
	res: ServerResponse,
	requested: string,
	ctx: {
		application: ApplicationDefinition | null;
		pageName: string;
		urlPageName: string;
		urlPath: string;
		search: URLSearchParams;
		codes: { appCode: string; clientCode: string };
		fetchOptions: SourceOptions & Record<string, unknown>;
		cookieTheme: string | undefined;
	},
): Promise<void> {
	// The cache is a help, never a requirement: a Redis that is down or refuses us must not
	// stop a card from being drawn.
	const redis = getRedisClient();
	const kept = async (hash: string): Promise<Buffer | null> => {
		try {
			return await redis.getBuffer(CARD_CACHE_PREFIX + hash);
		} catch {
			return null;
		}
	};
	const keep = async (hash: string, picture: Buffer): Promise<void> => {
		try {
			await redis.setex(CARD_CACHE_PREFIX + hash, CARD_CACHE_TTL, picture);
		} catch {
			// not kept; the next request draws it again
		}
	};
	const hashOk = /^[0-9a-f]{16}$/.test(requested);
	const send = (picture: Buffer, hash: string) => {
		res.setHeader('Content-Type', 'image/jpeg');
		res.setHeader('Cache-Control', 'public, max-age=86400');
		res.setHeader('ETag', `"${hash}"`);
		res.setHeader('X-Cache-Status', 'CARD');
		res.writeHead(200);
		res.end(picture);
	};
	const fallback = () => {
		const og = ctx.application?.properties?.og;
		const target = absolutise(String(og?.image?.url ?? ''), canonicalBaseOf(ctx.application));
		if (target) {
			res.writeHead(302, { Location: target, 'Cache-Control': 'public, max-age=300' });
		} else {
			res.writeHead(404, { 'Content-Type': 'text/plain', 'Cache-Control': 'public, max-age=300' });
		}
		res.end();
	};

	try {
		if (hashOk) {
			const cached = await kept(requested);
			if (cached?.length) return send(cached, requested);
		}

		const data = await fetchAllPageData(ctx.pageName, ctx.fetchOptions as any, ctx.cookieTheme, ctx.application);
		if (!data.page || hasPermission(data.page) || !declaresPreviewData(data.page)) return fallback();
		const found = await lookupPreview(
			data.page,
			urlTokens(ctx.urlPageName, ctx.urlPath, ctx.search, ctx.codes),
			ctx.fetchOptions,
		);
		if (found.kind !== 'found') return fallback();
		const fields = cardFields(data.page, data.application ?? ctx.application, found.fields);
		const planned = cardFor(previewOf(data.page), fields);
		if (!planned) return fallback();

		const cached = await kept(planned.hash);
		if (cached?.length) return send(cached, planned.hash);

		const picture = await drawCard(planned.card, fields, ctx.fetchOptions);
		if (!picture?.length) return fallback();
		await keep(planned.hash, picture);
		return send(picture, planned.hash);
	} catch (error) {
		logger.warn('preview card failed', { page: ctx.pageName, error: String(error) });
		if (!res.headersSent) fallback();
	}
}

/**
 * Analyze key frequencies in the data structure
 */
function analyzeKeyFrequencies(data: any): void {
	const keyFrequency = new Map<string, number>();

	function traverse(obj: any): void {
		if (!obj || typeof obj !== 'object') return;

		if (Array.isArray(obj)) {
			for (const item of obj) {
				traverse(item);
			}
			return;
		}

		for (const key of Object.keys(obj)) {
			keyFrequency.set(key, (keyFrequency.get(key) || 0) + 1);
			traverse(obj[key]);
		}
	}

	traverse({ application: data.application, page: data.page, theme: data.theme });

	// Sort by frequency
	const sorted = Array.from(keyFrequency.entries())
		.sort((a, b) => b[1] - a[1])
		.slice(0, 50); // Top 50 keys

	logger.info('Key frequency analysis (top 50)', {
		totalUniqueKeys: keyFrequency.size,
		topKeys: sorted.map(([key, count]) => `${key}: ${count}`).join(', ')
	});

	// Check user's hypothesis
	const highFreqKeys = ['statementName', 'name', 'namespace', 'position', 'parameterMap',
		'expression', 'type', 'value', 'key', 'order', 'top', 'left', 'steps', 'dependentStatements'];
	const mediumFreqKeys = ['createdAt', 'updatedAt', 'createdBy', 'updatedBy', 'id',
		'version', 'clientCode', 'appCode', 'properties', 'eventFunctions', 'message'];

	logger.info('Hypothesis validation', {
		highFrequency: highFreqKeys.map(k => `${k}: ${keyFrequency.get(k) || 0}`).join(', '),
		mediumFrequency: mediumFreqKeys.map(k => `${k}: ${keyFrequency.get(k) || 0}`).join(', ')
	});
}
