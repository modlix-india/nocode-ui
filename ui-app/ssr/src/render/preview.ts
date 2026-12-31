import { createHash } from 'node:crypto';
import logger from '../config/logger.js';
import { getConfig } from '../config/configLoader.js';
import type { ApplicationDefinition, PageDefinition } from '../api/client.js';
import type { SourceOptions } from './seoPaths.js';

/**
 * A page's social preview, apart from SEO (PLAT-1776).
 *
 * `page.properties.preview` holds the card a shared link to this page shows:
 * fixed fields (title, description, siteName, locale, image, twitter), and for
 * a page that shows one record per URL (`/blog/<slug>`, `/item/<key>`):
 * - `data`: where the record comes from. A server function, called without a
 *   sign-in as a visitor of the URL's own client and app, its inputs filled
 *   from the URL, and a map from its answer to the preview's fields. A field
 *   named `robots` stands before the page's own `seo.robots`.
 * - `card`: a background with text boxes at fixed positions, whose `{{field}}`s
 *   are that record's fields. The background, and a box's color and font, may
 *   name a field too. Drawn by the AI service per record and served
 *   from the shared URL itself, `?_card=<hash>`.
 *
 * Without data, or when the record cannot be found, the card is the app's
 * `properties.og` (`data.onMissing: "app"`, the default) or this page's fixed
 * fields over the app's (`"page"`).
 *
 * Tokens in `data.params`: `{{path}}` (the URL after the page name),
 * `{{pathParts.N}}` (the URL's parts from the page name on, so `pathParts.0` is
 * the page name and `pathParts.1` the first part after it), `{{query.x}}`,
 * `{{appCode}}` and `{{clientCode}}`.
 */

export interface PreviewText {
	value?: string;
	x?: number;
	y?: number;
	width?: number;
	height?: number;
	[key: string]: unknown;
}

export interface PreviewCard {
	background?: string;
	width?: number;
	height?: number;
	texts?: PreviewText[];
}

export interface PreviewData {
	/** `site` (default): a public record, read as the URL's client. `share` is phase 2 and not read yet. */
	context?: string;
	function?: string;
	/** `{ name: value }`, or the list the AppBuilder screen writes, `[{ name, value }]`. */
	params?: Record<string, unknown> | Array<{ name?: string; value?: unknown }>;
	/** `{ field: "answer.path" }`, or the list the AppBuilder screen writes, `[{ name, path }]`. */
	fields?: Record<string, unknown> | Array<{ name?: string; path?: unknown }>;
	onMissing?: 'app' | 'page';
}

export interface PreviewDef {
	title?: string;
	description?: string;
	siteName?: string;
	locale?: string;
	image?: { url?: string; alt?: string; width?: number | string; height?: number | string };
	twitter?: { card?: string; site?: string; creator?: string };
	data?: PreviewData;
	card?: PreviewCard;
}

export type PreviewLookup =
	/** The page has no record data: its fixed fields over the app's, as for any page. */
	| { kind: 'none' }
	| { kind: 'found'; fields: Record<string, string> }
	/** The function answered with nothing for this URL: the record is not there or not public. */
	| { kind: 'missing' }
	/** The function could not be asked (error, timeout, too large): same card as missing, never cached. */
	| { kind: 'unknown' };

const DATA_TIMEOUT_MS = 3000;
const CARD_TIMEOUT_MS = 8000;
const MAX_DATA_BYTES = 64 * 1024;
const MAX_FIELD_CHARS = 1000;
const TOKEN = /\{\{\s*([A-Za-z0-9_.\-]+)\s*\}\}/g;

/** Card pictures, by the hash of their card and text. A day; a changed text is a new hash. */
const CARD_CACHE_TTL = 24 * 60 * 60;
const CARD_CACHE_PREFIX = 'preview:card:';

/** The gateway every call goes through. Read lazily: tests run without a loaded config. */
function gateway(): string {
	try {
		return getConfig().gateway.url;
	} catch {
		return process.env.GATEWAY_URL ?? 'http://localhost:8080';
	}
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
	return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** A page property may be stored as a ComponentProperty (`{ value }`) or as the raw value. */
function unwrap(v: unknown): unknown {
	return isPlainObject(v) && 'value' in v && Object.keys(v).every(k => k === 'value' || k === 'location')
		? v.value
		: v;
}

export function previewOf(page: PageDefinition | null | undefined): PreviewDef | undefined {
	const p = unwrap((page?.properties as Record<string, unknown> | undefined)?.preview);
	return isPlainObject(p) ? (p as PreviewDef) : undefined;
}

/** A map from either form the definition allows: `{ k: v }` or `[{ <keyName>: k, <valueName>: v }]`. */
export function asPairs(value: unknown, keyName: string, valueName: string): Record<string, unknown> {
	if (isPlainObject(value)) return value;
	const out: Record<string, unknown> = {};
	if (Array.isArray(value))
		for (const row of value) {
			const k = isPlainObject(row) ? String(row[keyName] ?? '').trim() : '';
			if (k) out[k] = (row as Record<string, unknown>)[valueName];
		}
	return out;
}

/** The function and its namespace, from `Namespace.Name` (the namespace may itself have dots). */
function functionRef(name: unknown): { namespace: string; name: string } | undefined {
	if (typeof name !== 'string') return undefined;
	const n = name.trim();
	const dot = n.lastIndexOf('.');
	if (dot <= 0 || dot === n.length - 1) return undefined;
	return { namespace: n.slice(0, dot), name: n.slice(dot + 1) };
}

/** Whether this page reads a record per URL for its preview (`site` context with a function). */
export function declaresPreviewData(page: PageDefinition | null | undefined): boolean {
	const data = previewOf(page)?.data;
	if (!data || !functionRef(data.function)) return false;
	return (data.context ?? 'site') === 'site';
}

export interface UrlTokens {
	path: string;
	pathParts: string[];
	query: Record<string, string>;
	appCode: string;
	clientCode: string;
}

export function urlTokens(pageName: string, slug: string, search: URLSearchParams | null,
	codes: { appCode: string; clientCode: string }): UrlTokens {
	const query: Record<string, string> = {};
	search?.forEach((v, k) => {
		if (!k.startsWith('_')) query[k] = v;
	});
	return {
		path: slug,
		pathParts: [pageName, ...slug.split('/').filter(Boolean)],
		query,
		appCode: codes.appCode,
		clientCode: codes.clientCode,
	};
}

/** A dotted path into a value: `item.title`, `rows.0.name`. */
export function valueAt(source: unknown, path: string): unknown {
	let current: unknown = source;
	for (const part of path.split('.').filter(Boolean)) {
		if (Array.isArray(current) && /^\d+$/.test(part)) current = current[Number(part)];
		else if (isPlainObject(current) && Object.prototype.hasOwnProperty.call(current, part)) current = current[part];
		else return undefined;
	}
	return current;
}

function asText(v: unknown): string {
	if (v === undefined || v === null) return '';
	if (typeof v === 'string') return v;
	if (typeof v === 'number' || typeof v === 'boolean') return String(v);
	return '';
}

/** `{{token}}`s in a string replaced from `values`; a value that is exactly one token keeps its type. */
export function fillTokens(template: unknown, values: unknown): unknown {
	if (typeof template !== 'string') return template;
	const whole = /^\{\{\s*([A-Za-z0-9_.\-]+)\s*\}\}$/.exec(template.trim());
	if (whole) return valueAt(values, whole[1]) ?? '';
	return template.replace(TOKEN, (_, path: string) => asText(valueAt(values, path)));
}

/** A function answer is `[{ name, result }]`; the `output` event's result, else the first one's. */
function resultOf(body: unknown): unknown {
	if (!Array.isArray(body)) return body;
	const event = body.find(e => isPlainObject(e) && e.name === 'output') ?? body[0];
	return isPlainObject(event) && 'result' in event ? event.result : event;
}

/** The preview's fields from a function's answer, through `data.fields`, as trimmed text. */
export function mapFields(answer: unknown, fields: Record<string, unknown> | undefined): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [name, path] of Object.entries(fields ?? {})) {
		if (typeof path !== 'string' || !path.trim()) continue;
		const text = asText(valueAt(answer, path.trim())).replace(/\s+/g, ' ').trim();
		if (text) out[name] = text.slice(0, MAX_FIELD_CHARS);
	}
	return out;
}

/** The record behind this URL, for a page with preview data. Never throws. */
export async function lookupPreview(
	page: PageDefinition | null | undefined,
	tokens: UrlTokens,
	options: SourceOptions,
): Promise<PreviewLookup> {
	if (!declaresPreviewData(page)) return { kind: 'none' };
	const data = previewOf(page)!.data!;
	const ref = functionRef(data.function)!;

	const params: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(asPairs(data.params, 'name', 'value'))) params[k] = fillTokens(v, tokens);

	// Anonymous on purpose: what a crawler is told about a URL must not depend on who asked.
	const headers: Record<string, string> = {
		Accept: 'application/json',
		'Content-Type': 'application/json',
		appCode: options.appCode,
		clientCode: options.clientCode,
	};
	if (options.forwardedHost) headers['X-Forwarded-Host'] = options.forwardedHost;
	if (options.forwardedProto) headers['X-Forwarded-Proto'] = options.forwardedProto;
	if (options.forwardedPort) headers['X-Forwarded-Port'] = options.forwardedPort;

	const target = `/api/core/function/execute/${encodeURIComponent(ref.namespace)}/${encodeURIComponent(ref.name)}`;
	try {
		const response = await fetch(`${gateway()}${target}`, {
			method: 'POST',
			headers,
			body: JSON.stringify(params),
			signal: AbortSignal.timeout(DATA_TIMEOUT_MS),
		});
		if (response.status === 404) return { kind: 'missing' };
		if (!response.ok) {
			logger.warn('preview data function failed', { fn: data.function, status: response.status });
			return { kind: 'unknown' };
		}
		const text = await response.text();
		if (text.length > MAX_DATA_BYTES) {
			logger.warn('preview data answer too large', { fn: data.function, size: text.length });
			return { kind: 'unknown' };
		}
		const fields = text.trim() ? mapFields(resultOf(JSON.parse(text)), asPairs(data.fields, 'name', 'path')) : {};
		return Object.keys(fields).length ? { kind: 'found', fields } : { kind: 'missing' };
	} catch (error) {
		logger.warn('preview data error', { fn: data.function, error: String(error) });
		return { kind: 'unknown' };
	}
}

/**
 * The fields a card's boxes are filled from: the record's own, then this page's fixed preview
 * fields, then the app's card. So `{{siteName}}` on a card reads the site's name when the record
 * has none, the same value the card's og:site_name carries.
 */
export function cardFields(
	page: PageDefinition | null | undefined,
	application: ApplicationDefinition | null | undefined,
	record: Record<string, string>,
): Record<string, string> {
	const pv = previewOf(page) ?? {};
	const og = (application?.properties as Record<string, any> | undefined)?.og ?? {};
	const appTitle = asText((application?.properties as Record<string, any> | undefined)?.title);
	const first = (...values: unknown[]) => values.map(v => asText(v).trim()).find(Boolean) ?? '';
	const base: Record<string, string> = {
		title: first(pv.title, og.title, appTitle),
		description: first(pv.description, og.description),
		siteName: first(pv.siteName, og.siteName, appTitle),
	};
	for (const k of Object.keys(base)) if (!base[k]) delete base[k];
	return { ...base, ...record };
}

/** The card to draw for one record, or nothing when the page has no card (or no data). */
export function cardFor(def: PreviewDef | undefined, fields: Record<string, string>):
	{ card: PreviewCard; hash: string; width: number; height: number } | undefined {
	const card = def?.card;
	if (!def?.data || !isPlainObject(card) || !Array.isArray(card.texts) || !card.texts.length) return undefined;
	const texts = card.texts.map(t => asText(fillTokens(String(t?.value ?? ''), fields)).replace(/\s+/g, ' ').trim());
	// Nothing to write means no card: the record's own picture or the page's is better than a bare plate.
	if (!texts.some(Boolean)) return undefined;
	// The background, colours and fonts may name a field too, so a changed look is another picture.
	// A card without such fields keeps the hash it always had.
	const worn = [card.background, ...card.texts.flatMap(t => [t?.color, t?.font])]
		.filter((v): v is string => typeof v === 'string' && v.includes('{{'))
		.map(v => asText(fillTokens(v, fields)));
	const hash = createHash('sha1').update(JSON.stringify({ card, texts, ...(worn.length ? { worn } : {}) })).digest('hex').slice(0, 16);
	const width = Number(card.width) || 1200;
	const height = Number(card.height) || 630;
	return { card, hash, width, height };
}

/** The URL a crawler fetches the card from: the shared URL itself, with `_card`. */
export function cardUrl(pagePath: string, hash: string): string {
	return `${pagePath}${pagePath.includes('?') ? '&' : '?'}_card=${hash}`;
}

/** Ask the AI service to draw a card. Never throws; null when it could not. */
export async function drawCard(
	card: PreviewCard,
	fields: Record<string, string>,
	options: SourceOptions,
): Promise<Buffer | null> {
	try {
		const response = await fetch(`${gateway()}/api/ai/preview/render`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Accept: 'image/jpeg' },
			body: JSON.stringify({ card, fields, appCode: options.appCode, clientCode: options.clientCode }),
			signal: AbortSignal.timeout(CARD_TIMEOUT_MS),
		});
		if (!response.ok) {
			logger.warn('preview card draw failed', { status: response.status });
			return null;
		}
		return Buffer.from(await response.arrayBuffer());
	} catch (error) {
		logger.warn('preview card draw error', { error: String(error) });
		return null;
	}
}

export { CARD_CACHE_TTL, CARD_CACHE_PREFIX };
