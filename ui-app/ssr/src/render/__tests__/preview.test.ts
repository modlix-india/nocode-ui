import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import { generateMetaTags, resolveOg } from '../htmlRenderer.js';
import {
	cardFields,
	cardFor,
	cardUrl,
	declaresPreviewData,
	fillTokens,
	lookupPreview,
	mapFields,
	urlTokens,
	type PreviewDef,
} from '../preview.js';
import type { ApplicationDefinition, PageDefinition } from '../../api/client.js';

/** A page's own social preview, apart from SEO, with a record per URL (PLAT-1776). */

const BASE = 'https://kiran.modlix.com';

function app(): ApplicationDefinition {
	return {
		name: 'kiran',
		appCode: 'kiran',
		clientCode: 'SYSTEM',
		properties: {
			title: 'Kiran Grandhi',
			og: {
				title: 'Kiran Grandhi: Principal Engineer',
				description: 'The site',
				siteName: 'Kiran Grandhi',
				type: 'profile',
				canonicalBase: BASE,
				image: { url: '/api/files/static/file/SYSTEM/kiran/og.png', width: 1200, height: 630 },
			},
		} as any,
	};
}

const CARD = {
	background: '/api/files/static/file/SYSTEM/kiran/preview/blog-bg.jpg',
	width: 1200,
	height: 630,
	texts: [{ value: '{{title}}', x: 72, y: 190, width: 1056, height: 190 }],
};

function blog(preview: PreviewDef, seo: Record<string, { value: string }> = {}): PageDefinition {
	return {
		name: 'blog',
		rootComponent: 'root',
		componentDefinition: {},
		properties: { title: { name: { value: 'Blog' } }, seo, preview } as any,
	};
}

const DATA = {
	function: 'Kiran.GetPost',
	params: { slug: '{{path}}' },
	fields: { title: 'post.title', description: 'post.summary', image: 'post.cover' },
};

function contentOf(html: string, key: string): string | undefined {
	const re = new RegExp(`<meta (?:property|name)="${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" content="([^"]*)">`);
	return re.exec(html)?.[1];
}

describe('preview tokens and fields', () => {
	it('fills URL tokens: path, parts from the page name, query, codes', () => {
		const t = urlTokens('item', 'LZ-864/x', new URLSearchParams('tab=a&_card=1'), { appCode: 'lz', clientCode: 'SYSTEM' });
		assert.equal(fillTokens('{{pathParts.1}}', t), 'LZ-864');
		assert.equal(fillTokens('{{pathParts.0}}', t), 'item');
		assert.equal(fillTokens('{{path}}', t), 'LZ-864/x');
		assert.equal(fillTokens('{{query.tab}}-{{clientCode}}', t), 'a-SYSTEM');
		assert.equal(fillTokens('{{query._card}}', t), '', 'renderer params are not the record\'s');
		assert.equal(fillTokens(7, t), 7);
	});

	it('maps a function answer to fields by dotted path, as text', () => {
		const answer = { post: { title: '  The   screen ', summary: 'S', tags: ['a'], n: 3, o: { x: 1 } } };
		assert.deepEqual(mapFields(answer, { title: 'post.title', n: 'post.n', tag: 'post.tags.0', o: 'post.o', gone: 'post.nope' }), {
			title: 'The screen',
			n: '3',
			tag: 'a',
		});
	});

	it('reads only site context pages with a Namespace.Name function', () => {
		assert.equal(declaresPreviewData(blog({ data: DATA })), true);
		assert.equal(declaresPreviewData(blog({ data: { ...DATA, context: 'share' } })), false);
		assert.equal(declaresPreviewData(blog({ data: { ...DATA, function: 'nodot' } })), false);
		assert.equal(declaresPreviewData(blog({ title: 'x' })), false);
	});
});

describe('the card', () => {
	it('needs data and some text; the hash follows the text', () => {
		assert.equal(cardFor({ card: CARD }, { title: 'A' }), undefined, 'no data, no card');
		assert.equal(cardFor({ data: DATA, card: CARD }, {}), undefined, 'nothing to write, no card');
		const a = cardFor({ data: DATA, card: CARD }, { title: 'A' })!;
		const b = cardFor({ data: DATA, card: CARD }, { title: 'B' })!;
		assert.match(a.hash, /^[0-9a-f]{16}$/);
		assert.notEqual(a.hash, b.hash);
		assert.equal(a.hash, cardFor({ data: DATA, card: CARD }, { title: 'A', other: 'x' })!.hash);
		const look = { ...CARD, background: '{{bg}}' };
		const c = cardFor({ data: DATA, card: look }, { title: 'A', bg: '/api/files/static/1.jpg' })!;
		const d = cardFor({ data: DATA, card: look }, { title: 'A', bg: '/api/files/static/2.jpg' })!;
		assert.notEqual(c.hash, d.hash, 'another background is another picture');
		assert.equal(cardUrl('/blog/x', a.hash), `/blog/x?_card=${a.hash}`);
	});
});

describe('card fields', () => {
	it('the record first, then the page\'s fixed fields, then the app\'s card', () => {
		const f = cardFields(blog({ data: DATA, description: 'page text' }), app(), { title: 'Post' });
		assert.deepEqual(f, { title: 'Post', description: 'page text', siteName: 'Kiran Grandhi' });
	});
});

describe('resolveOg with a page preview', () => {
	const ctx = (extra: object) => ({ pageName: 'blog', path: 'the-screen-is-data', ...extra });

	it('a found record beats the page, which beats the app, field by field', () => {
		const r = resolveOg(
			blog({ data: DATA, siteName: 'Notes', description: 'page text' }),
			app(),
			ctx({ preview: { kind: 'found', fields: { title: 'The screen is data' } } }),
		);
		assert.equal(r.title, 'The screen is data');
		assert.equal(r.description, 'page text');
		assert.equal(r.siteName, 'Notes');
		assert.equal(r.image, `${BASE}/api/files/static/file/SYSTEM/kiran/og.png`);
		assert.equal(r.url, `${BASE}/blog/the-screen-is-data`);
	});

	it('has no type of its own: website, even when the app says profile', () => {
		const r = resolveOg(blog({ title: 'x' }, { ogType: { value: 'article' } }), app(), { pageName: 'blog' });
		assert.equal(r.type, 'website');
		assert.equal(resolveOg(blog(undefined as any), app(), { pageName: 'blog' }).type, 'profile');
	});

	it('the drawn card is the image, served from the URL itself', () => {
		const r = resolveOg(
			blog({ data: DATA, card: CARD }),
			app(),
			ctx({ preview: { kind: 'found', fields: { title: 'T' } }, card: { hash: 'abcdef0123456789', width: 1200, height: 630 } }),
		);
		assert.equal(r.image, `${BASE}/blog/the-screen-is-data?_card=abcdef0123456789`);
		assert.equal(r.imageWidth, '1200');
		assert.equal(r.imageType, 'image/jpeg');
		assert.equal(r.twitterCard, 'summary_large_image');
	});

	it('a record\'s own picture keeps its caption as alt and none of the site card\'s size', () => {
		const r = resolveOg(
			blog({ data: DATA }),
			app(),
			ctx({
				preview: {
					kind: 'found',
					fields: { title: 'Opus, Sonnet, Haiku', image: '/api/files/static/file/SYSTEM/kiran/blog/cover-v1.png', imageAlt: 'The routing' },
				},
			}),
		);
		assert.equal(r.image, `${BASE}/api/files/static/file/SYSTEM/kiran/blog/cover-v1.png`);
		assert.equal(r.imageAlt, 'The routing');
		assert.equal(r.imageWidth, '');
		assert.equal(r.imageHeight, '');
		assert.equal(r.twitterCard, 'summary_large_image');
		const noCaption = resolveOg(
			blog({ data: DATA }),
			app(),
			ctx({ preview: { kind: 'found', fields: { title: 'T', image: '/x.png' } } }),
		);
		assert.equal(noCaption.imageAlt, 'T');
	});

	it('a record says itself whether search engines may keep it', () => {
		const seo = { robots: { value: 'index, follow' } };
		const plain = (fields: Record<string, string>, more = {}) =>
			resolveOg(blog({ data: DATA }, seo), app(), ctx({ preview: { kind: 'found', fields }, ...more })).plain.filter(([k]) => k === 'robots');
		assert.deepEqual(plain({ title: 'T', robots: 'noindex, nofollow' }), [['robots', 'noindex, nofollow']]);
		assert.deepEqual(plain({ title: 'T' }), [['robots', 'index, follow']]);
		assert.deepEqual(plain({ title: 'T', robots: 'index, follow' }, { signedIn: true }), [['robots', 'noindex, nofollow']]);
	});

	it('no record: the app\'s card by default, not the page\'s or its old seo keys', () => {
		for (const kind of ['missing', 'unknown'] as const) {
			const r = resolveOg(
				blog({ data: DATA, title: 'Page title', card: CARD }, { ogTitle: { value: 'old seo title' } }),
				app(),
				ctx({ preview: { kind } }),
			);
			assert.equal(r.title, 'Kiran Grandhi: Principal Engineer', kind);
			assert.equal(r.description, 'The site');
			assert.equal(r.type, 'profile');
			assert.equal(r.image, `${BASE}/api/files/static/file/SYSTEM/kiran/og.png`);
		}
	});

	it('no record with onMissing page: this page\'s fields over the app\'s', () => {
		const r = resolveOg(
			blog({ data: { ...DATA, onMissing: 'page' }, title: 'Page title' }),
			app(),
			ctx({ preview: { kind: 'missing' } }),
		);
		assert.equal(r.title, 'Page title');
		assert.equal(r.description, 'The site');
	});

	it('a page with no preview keeps its seo og keys (nothing live changes)', () => {
		const r = resolveOg(blog(undefined as any, { ogTitle: { value: 'old seo title' } }), app(), { pageName: 'blog' });
		assert.equal(r.title, 'old seo title');
	});

	it('preview fields beat the old seo og keys', () => {
		const r = resolveOg(blog({ title: 'new' }, { ogTitle: { value: 'old' } }), app(), { pageName: 'blog' });
		assert.equal(r.title, 'new');
	});

	it('emits the record card in the head', () => {
		const html = generateMetaTags(
			blog({ data: DATA, card: CARD }),
			app(),
			ctx({ preview: { kind: 'found', fields: { title: 'Hello', description: 'D' } }, card: { hash: '0123456789abcdef', width: 1200, height: 630 } }),
		);
		assert.equal(contentOf(html, 'og:title'), 'Hello');
		assert.equal(contentOf(html, 'og:type'), 'website');
		assert.equal(contentOf(html, 'og:image'), `${BASE}/blog/the-screen-is-data?_card=0123456789abcdef`);
		assert.equal(contentOf(html, 'og:description'), 'D');
	});
});

describe('lookupPreview', () => {
	const realFetch = globalThis.fetch;
	afterEach(() => {
		globalThis.fetch = realFetch;
	});
	const opts = { appCode: 'kiran', clientCode: 'SYSTEM', forwardedHost: 'kiran.modlix.com' };
	const tokens = urlTokens('blog', 'the-screen-is-data', null, { appCode: 'kiran', clientCode: 'SYSTEM' });

	function answer(status: number, body: unknown) {
		const calls: Array<{ url: string; init: any }> = [];
		globalThis.fetch = (async (url: string, init: any) => {
			calls.push({ url, init });
			return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
		}) as any;
		return calls;
	}

	it('calls the function anonymously as the URL\'s client, params from the URL', async () => {
		const calls = answer(200, [{ name: 'output', result: { post: { title: 'T', summary: 'S' } } }]);
		const r = await lookupPreview(blog({ data: DATA }), tokens, opts);
		assert.deepEqual(r, { kind: 'found', fields: { title: 'T', description: 'S' } });
		assert.match(calls[0].url, /\/api\/core\/function\/execute\/Kiran\/GetPost$/);
		assert.equal(calls[0].init.method, 'POST');
		assert.deepEqual(JSON.parse(calls[0].init.body), { slug: 'the-screen-is-data' });
		assert.equal(calls[0].init.headers.clientCode, 'SYSTEM');
		assert.equal(calls[0].init.headers.appCode, 'kiran');
		assert.equal(calls[0].init.headers.Authorization, undefined);
		assert.equal(calls[0].init.headers['X-Forwarded-Host'], 'kiran.modlix.com');
	});

	it('nothing mapped is missing; a failure or a bad answer is unknown', async () => {
		answer(200, [{ name: 'output', result: { post: null } }]);
		assert.equal((await lookupPreview(blog({ data: DATA }), tokens, opts)).kind, 'missing');
		answer(404, '');
		assert.equal((await lookupPreview(blog({ data: DATA }), tokens, opts)).kind, 'missing');
		answer(403, { message: 'no' });
		assert.equal((await lookupPreview(blog({ data: DATA }), tokens, opts)).kind, 'unknown');
		answer(200, 'not json');
		assert.equal((await lookupPreview(blog({ data: DATA }), tokens, opts)).kind, 'unknown');
		answer(200, 'x'.repeat(70 * 1024));
		assert.equal((await lookupPreview(blog({ data: DATA }), tokens, opts)).kind, 'unknown');
	});

	it('reads params and fields in the list form the AppBuilder screen writes', async () => {
		const calls = answer(200, [{ name: 'output', result: { post: { title: 'T' } } }]);
		const listForm = {
			function: 'Kiran.GetPost',
			params: [{ name: 'slug', value: '{{path}}' }],
			fields: [{ name: 'title', path: 'post.title' }],
		};
		assert.deepEqual(await lookupPreview(blog({ data: listForm }), tokens, opts), { kind: 'found', fields: { title: 'T' } });
		assert.deepEqual(JSON.parse(calls[0].init.body), { slug: 'the-screen-is-data' });
	});

	it('a page without data is not asked', async () => {
		const calls = answer(200, {});
		assert.equal((await lookupPreview(blog({ title: 'x' }), tokens, opts)).kind, 'none');
		assert.equal(calls.length, 0);
	});
});
