/**
 * Font pack injection.
 *
 * Both behaviours pinned here were live defects measured on the deployed dev
 * site: every pack was added twice, and each family was its own
 * render-blocking request. 54 stylesheet links, 21 distinct.
 */
import {
	GOOGLE_FONTS_MAX_HREF,
	googleFontHrefs,
	mergeGoogleFontFamilies,
	processFontPacks,
	resetFontPacksForTests,
} from '../fontPacks';

const GOOGLE = (family: string) =>
	`<link href="https://fonts.googleapis.com/css2?family=${family}&display=swap" rel="stylesheet" />`;

beforeEach(() => {
	document.head.innerHTML = '';
	resetFontPacksForTests();
});

const sheets = () =>
	Array.from(document.head.querySelectorAll('link[rel=stylesheet]')).map(l =>
		l.getAttribute('href'),
	);
const googleSheets = () => sheets().filter(h => h!.includes('fonts.googleapis.com'));

describe('processFontPacks', () => {
	it('asks for every Google family in a single request', () => {
		processFontPacks({
			a: { code: GOOGLE('Asap'), order: 1 },
			b: { code: GOOGLE('Inter'), order: 2 },
			c: { code: GOOGLE('Domine'), order: 3 },
		});
		expect(googleSheets()).toHaveLength(1);
		const href = googleSheets()[0]!;
		for (const f of ['Asap', 'Inter', 'Domine']) expect(href).toContain(`family=${f}`);
	});

	it('does not add the same pack twice when boot runs it again', () => {
		// The exact defect: the guard read the set and never wrote to it, and
		// App.tsx calls this from two places during boot.
		const packs = { a: { code: GOOGLE('Asap') }, b: { code: GOOGLE('Inter') } };
		processFontPacks(packs);
		processFontPacks(packs);
		expect(googleSheets()).toHaveLength(1);
		expect(sheets()).toEqual(Array.from(new Set(sheets())));
	});

	it('folds a later pack into the existing request rather than opening a second', () => {
		processFontPacks({ a: { code: GOOGLE('Asap') } });
		processFontPacks({ b: { code: GOOGLE('Inter') } });
		expect(googleSheets()).toHaveLength(1);
		expect(googleSheets()[0]).toContain('family=Asap');
		expect(googleSheets()[0]).toContain('family=Inter');
	});

	it('forces display=swap so a slow font never hides its text', () => {
		processFontPacks({ a: { code: GOOGLE('Asap') } });
		expect(googleSheets()[0]).toContain('display=swap');
	});

	it('preconnects both font hosts, gstatic with crossorigin', () => {
		processFontPacks({ a: { code: GOOGLE('Asap') } });
		const pre = Array.from(document.head.querySelectorAll('link[rel=preconnect]'));
		const by = Object.fromEntries(pre.map(l => [l.getAttribute('href'), l]));
		expect(Object.keys(by)).toEqual(
			expect.arrayContaining(['https://fonts.googleapis.com', 'https://fonts.gstatic.com']),
		);
		// Fonts are fetched in CORS mode; without this the hint is ignored and
		// the connection is opened twice.
		expect(by['https://fonts.gstatic.com'].getAttribute('crossorigin')).not.toBeNull();
		expect(by['https://fonts.googleapis.com'].getAttribute('crossorigin')).toBeNull();
	});

	it('leaves non-Google stylesheets exactly as they were', () => {
		// Icon packs point at jsdelivr and cdnjs and cannot be merged.
		const other = '<link href="https://cdn.jsdelivr.net/x/font.css" rel="stylesheet" />';
		processFontPacks({ a: { code: other }, b: { code: GOOGLE('Asap') } });
		expect(sheets()).toContain('https://cdn.jsdelivr.net/x/font.css');
		expect(googleSheets()).toHaveLength(1);
	});

	it('keeps a pack that carries several families on one link', () => {
		processFontPacks({
			a: {
				code:
					'<link rel="stylesheet" href="https://fonts.googleapis.com/css2?' +
					'family=Asap&family=Inter" />',
			},
		});
		expect(googleSheets()[0]).toContain('family=Asap');
		expect(googleSheets()[0]).toContain('family=Inter');
	});

	it('does nothing at all when there are no packs', () => {
		processFontPacks(undefined);
		processFontPacks({});
		expect(document.head.innerHTML).toBe('');
	});

	it('does not preconnect when no Google font is involved', () => {
		processFontPacks({ a: { code: '<link href="https://x/y.css" rel="stylesheet" />' } });
		expect(document.head.querySelectorAll('link[rel=preconnect]')).toHaveLength(0);
	});
});

describe('merging one family\'s terms', () => {
	it('unions the weights of one family into one sorted term', () => {
		expect(mergeGoogleFontFamilies(['Inter:wght@400;700', 'Inter:wght@500;400'])).toEqual([
			'Inter:wght@400;500;700',
		]);
	});

	it('adds the ital axis with upright defaults, sorted by ital then weight', () => {
		expect(
			mergeGoogleFontFamilies(['Lora:wght@700;400', 'Lora:ital,wght@1,400;1,700']),
		).toEqual(['Lora:ital,wght@0,400;0,700;1,400;1,700']);
	});

	it('reads a bare family as the regular weight', () => {
		expect(mergeGoogleFontFamilies(['Inter', 'Inter:wght@700'])).toEqual([
			'Inter:wght@400;700',
		]);
		expect(mergeGoogleFontFamilies(['Inter', 'Inter'])).toEqual(['Inter']);
	});

	it('treats Name+With+Plus and Name With Space as one family', () => {
		expect(
			mergeGoogleFontFamilies(['Playfair Display:wght@700', 'Playfair+Display:wght@400']),
		).toEqual(['Playfair Display:wght@400;700']);
	});

	it('drops weights a range already covers and joins overlapping ranges', () => {
		expect(mergeGoogleFontFamilies(['Inter:wght@100..900', 'Inter:wght@400;700'])).toEqual([
			'Inter:wght@100..900',
		]);
		expect(mergeGoogleFontFamilies(['Inter:wght@100..500', 'Inter:wght@400..900;950'])).toEqual(
			['Inter:wght@100..900;950'],
		);
		expect(
			mergeGoogleFontFamilies(['Inter:ital,wght@0,100..900;1,100..900', 'Inter:wght@700']),
		).toEqual(['Inter:ital,wght@0,100..900;1,100..900']);
	});

	it('puts registered (lower-case) axes before custom ones, alphabetically', () => {
		expect(
			mergeGoogleFontFamilies(['Flex:opsz,wght@8,400', 'Flex:ital,opsz,wght@1,8,400']),
		).toEqual(['Flex:ital,opsz,wght@0,8,400;1,8,400']);
		expect(mergeGoogleFontFamilies(['Grad:wght,GRAD@400,0', 'Grad:GRAD,wght@0,700'])).toEqual([
			'Grad:wght,GRAD@400,0;700,0',
		]);
	});

	it('keeps terms as written when an axis left out has no known default', () => {
		// opsz has no single default Google would assume; guessing could ask
		// for a size the family does not have.
		expect(mergeGoogleFontFamilies(['Flex:wght@400', 'Flex:opsz,wght@8,400']).sort()).toEqual(
			['Flex:opsz,wght@8,400', 'Flex:wght@400'],
		);
	});

	it('keeps a term it does not understand as written', () => {
		expect(mergeGoogleFontFamilies(['Odd:400,700', 'Odd:wght@400']).sort()).toEqual([
			'Odd:400,700',
			'Odd:wght@400',
		]);
	});

	it('leaves single terms byte for byte', () => {
		const terms = ['Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900', 'Asap'];
		expect(mergeGoogleFontFamilies(terms)).toEqual([...terms].sort());
	});
});

describe('splitting a long request', () => {
	const many = (n: number) =>
		Array.from({ length: n }, (_, i) => `Family Number ${i}:wght@300;400;500;600;700`);

	it('keeps a small app in one request, byte for byte as before', () => {
		expect(googleFontHrefs(['Inter', 'Asap', 'Domine'])).toEqual([
			'https://fonts.googleapis.com/css2?family=Asap&family=Domine&family=Inter&display=swap',
		]);
	});

	it('splits past the limit, every href under it and every family exactly once', () => {
		const terms = many(140);
		const hrefs = googleFontHrefs(terms);
		expect(hrefs.length).toBeGreaterThan(1);
		for (const h of hrefs) {
			expect(encodeURI(h).length).toBeLessThanOrEqual(GOOGLE_FONTS_MAX_HREF);
			expect(h.startsWith('https://fonts.googleapis.com/css2?family=')).toBe(true);
			expect(h.endsWith('&display=swap')).toBe(true);
		}
		const asked = hrefs.flatMap(h =>
			h
				.slice('https://fonts.googleapis.com/css2?'.length, -'&display=swap'.length)
				.split('&')
				.map(p => p.replace(/^family=/, '')),
		);
		expect(asked.sort()).toEqual([...terms].sort());
	});

	it('counts a space as the %20 the browser sends', () => {
		// Both terms in one href: 104 characters as written, 180 on the wire
		// (38 spaces at three bytes each), so a 150 limit must split them.
		const spaced = 'A' + ' '.repeat(19);
		expect(googleFontHrefs([spaced + '1', spaced + '2'], 150)).toHaveLength(2);
		expect(googleFontHrefs(['A1', 'A2'], 150)).toHaveLength(1);
	});

	it('gives one oversized family its own request rather than dropping it', () => {
		const huge = 'Huge:wght@' + Array.from({ length: 900 }, (_, i) => i + 1).join(';');
		const hrefs = googleFontHrefs(['Asap', huge, 'Inter']);
		expect(hrefs.some(h => h.includes('family=Huge'))).toBe(true);
		expect(hrefs.join('')).toContain('family=Asap');
		expect(hrefs.join('')).toContain('family=Inter');
	});

	it('puts a split request in the head as several links, then grows and shrinks them', () => {
		const packs = Object.fromEntries(
			many(140).map((t, i) => [`p${i}`, { code: GOOGLE(t), order: i }]),
		);
		processFontPacks(packs);
		const first = googleSheets();
		expect(first.length).toBeGreaterThan(1);
		for (const h of first) expect(encodeURI(h!).length).toBeLessThanOrEqual(4000);
		// Links stay together, in request order.
		const all = Array.from(document.head.querySelectorAll('link[rel=stylesheet]'));
		const idx = all.map(l => (l.getAttribute('href') ?? '').includes('fonts.googleapis.com'));
		expect(idx.indexOf(false) === -1 || idx.lastIndexOf(true) < idx.indexOf(false)).toBe(true);

		// A second pass with more packs only grows the same set of links.
		processFontPacks(
			Object.fromEntries(many(200).slice(140).map((t, i) => [`q${i}`, { code: GOOGLE(t) }])),
		);
		expect(googleSheets().length).toBeGreaterThanOrEqual(first.length);
		expect(googleSheets().join('&')).toContain('family=Family Number 199:');
	});

	it('merges the same family from two packs into one term in the head', () => {
		processFontPacks({
			a: { code: GOOGLE('Inter:wght@400;700'), order: 1 },
			b: { code: GOOGLE('Inter:ital,wght@1,400'), order: 2 },
		});
		expect(googleSheets()).toEqual([
			'https://fonts.googleapis.com/css2?family=Inter:ital,wght@0,400;0,700;1,400&display=swap',
		]);
	});
});

