/**
 * Font packs: the `<link>` tags an application's definition asks for.
 *
 * Split out of App.tsx so it can be tested. Importing App.tsx under Jest drags
 * in the whole component tree, whose module graph is circular there -- the same
 * constraint Tree's style artifact test records.
 *
 * Two things happen here that did not before, both measured on dev:
 *
 *  - Packs are marked as added. The guard used to read `addedKeySet` without
 *    ever writing to it, and this runs twice during boot, so every pack landed
 *    in the head twice: 54 stylesheet links, 21 distinct, 33 duplicate
 *    requests, one family fetched four times.
 *  - Google Fonts families are merged into ONE request. Each `<link>` is
 *    render-blocking and costs its own DNS, TLS and round trip; this app was
 *    making 34 of them before anything could paint.
 *
 * And one limit: Google answers 403 to a css2 request past about 4.5 KB, so an
 * app with many packs had NO Google fonts at all. Terms for the same family are
 * now merged into one (weights and axes unioned), and the request is split into
 * several links, each under `GOOGLE_FONTS_MAX_HREF` characters.
 */

/** Packs already applied, so a second boot pass does not re-add them. */
const addedPacks = new Set<string>();

/** Google Fonts `family=` terms the app's packs ask for, as written. */
const googleFontFamilies = new Set<string>();
/** The Google Fonts stylesheets in the head, in request order. */
let googleFontLinks: HTMLLinkElement[] = [];

const GOOGLE_CSS2 = 'https://fonts.googleapis.com/css2?';
const DISPLAY_SWAP = '&display=swap';

/**
 * Longest href we put in one Google Fonts request.
 *
 * Google answers 403 to a css2 request past about 4.5 KB (measured on the theme
 * lab site, about 134 family terms in one link). An app that collects many
 * themes collects their packs too, so past this size the request is split.
 */
export const GOOGLE_FONTS_MAX_HREF = 4000;

/**
 * Axes Google lets a family term leave out, with the value it then means.
 * A term with no axes at all is the regular (400) upright face.
 */
const AXIS_DEFAULTS: Record<string, string> = { ital: '0', wght: '400' };

type ParsedTerm = { name: string; axes: string[]; tuples: string[][] };

/** `Name`, `Name:wght@400;700` or `Name:ital,wght@0,400;1,700`; undefined for anything else. */
function parseFamilyTerm(term: string): ParsedTerm | undefined {
	const colon = term.indexOf(':');
	const name = (colon < 0 ? term : term.slice(0, colon)).trim();
	if (!name) return undefined;
	if (colon < 0) return { name, axes: [], tuples: [] };

	const spec = term.slice(colon + 1);
	const at = spec.indexOf('@');
	if (at < 0) return undefined;
	const axes = spec.slice(0, at).split(',');
	if (axes.some(a => !/^[A-Za-z]{4}$/.test(a)) || new Set(axes).size !== axes.length)
		return undefined;
	const tuples = spec
		.slice(at + 1)
		.split(';')
		.map(t => t.split(','));
	if (
		!tuples.length ||
		tuples.some(t => t.length !== axes.length || t.some(v => parseAxisValue(v) === undefined))
	)
		return undefined;
	return { name, axes, tuples };
}

/** `400` -> [400, 400]; `100..900` -> [100, 900]. */
function parseAxisValue(v: string): [number, number] | undefined {
	const m = /^(-?\d+(?:\.\d+)?)(?:\.\.(-?\d+(?:\.\d+)?))?$/.exec(v.trim());
	if (!m) return undefined;
	const lo = Number(m[1]);
	const hi = m[2] === undefined ? lo : Number(m[2]);
	return lo <= hi ? [lo, hi] : undefined;
}

/** Google's axis order: alphabetical, lower-case (registered) axes before upper-case ones. */
function compareAxes(a: string, b: string): number {
	const au = a[0] === a[0].toUpperCase();
	const bu = b[0] === b[0].toUpperCase();
	if (au !== bu) return au ? 1 : -1;
	return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * One column's values with points inside a range dropped and overlapping
 * ranges joined: Google refuses a term whose values overlap.
 */
function mergeAxisValues(values: string[]): string[] {
	const spans = values
		.map(v => parseAxisValue(v)!)
		.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
	const out: Array<[number, number, boolean]> = [];
	for (const [lo, hi] of spans) {
		const isRange = lo !== hi;
		const last = out[out.length - 1];
		if (last && lo <= last[1] && (isRange || last[2])) {
			// Inside or overlapping the previous range (or a range starting on a point).
			if (hi > last[1]) last[1] = hi;
			last[2] = last[2] || isRange;
			continue;
		}
		if (last && !isRange && !last[2] && lo === last[0]) continue;
		out.push([lo, hi, isRange]);
	}
	return out.map(([lo, hi, isRange]) => (isRange ? `${lo}..${hi}` : `${lo}`));
}

/**
 * The terms for ONE family folded into a single term: the union of its axes
 * (sorted as Google requires) and of its value tuples, sorted and without
 * overlaps. Google answers 400 to a family asked for twice in one request, and
 * every duplicate term is wasted length.
 *
 * A family whose terms cannot be merged safely (an axis left out that has no
 * known default, or a term this does not understand) keeps its terms as they
 * were.
 */
function mergeFamilyTerms(terms: string[]): string[] {
	if (terms.length < 2) return terms;
	const parsed = terms.map(parseFamilyTerm);
	if (parsed.some(p => !p)) return terms;
	const ps = parsed as ParsedTerm[];

	const axes = Array.from(new Set(ps.flatMap(p => p.axes))).sort(compareAxes);
	if (!axes.length) return [terms[0]];
	for (const p of ps)
		for (const a of axes) if (!p.axes.includes(a) && !(a in AXIS_DEFAULTS)) return terms;

	const tuples: string[][] = [];
	for (const p of ps) {
		const rows = p.tuples.length ? p.tuples : [[]];
		for (const row of rows)
			tuples.push(
				axes.map(a => {
					const i = p.axes.indexOf(a);
					return i < 0 ? AXIS_DEFAULTS[a] : row[i].trim();
				}),
			);
	}

	// Group by every column but the last, then merge that last column.
	const groups = new Map<string, { head: string[]; last: string[] }>();
	for (const t of tuples) {
		const head = t.slice(0, -1);
		const key = head.map(v => parseAxisValue(v)!.join('..')).join(',');
		const g = groups.get(key) ?? { head, last: [] };
		g.last.push(t[t.length - 1]);
		groups.set(key, g);
	}
	const merged: string[][] = [];
	for (const { head, last } of groups.values())
		for (const v of mergeAxisValues(last)) merged.push([...head, v]);

	merged.sort((a, b) => {
		for (let i = 0; i < a.length; i++) {
			const [alo, ahi] = parseAxisValue(a[i])!;
			const [blo, bhi] = parseAxisValue(b[i])!;
			if (alo !== blo) return alo - blo;
			if (ahi !== bhi) return ahi - bhi;
		}
		return 0;
	});

	return [`${ps[0].name}:${axes.join(',')}@${merged.map(t => t.join(',')).join(';')}`];
}

/** Every family once: terms naming the same family are merged into one. */
export function mergeGoogleFontFamilies(terms: Iterable<string>): string[] {
	const byFamily = new Map<string, string[]>();
	for (const raw of terms) {
		const term = raw.trim();
		if (!term) continue;
		const colon = term.indexOf(':');
		const key = (colon < 0 ? term : term.slice(0, colon)).replace(/\+/g, ' ').trim();
		const list = byFamily.get(key) ?? [];
		if (!list.includes(term)) list.push(term);
		byFamily.set(key, list);
	}
	return Array.from(byFamily.values())
		.flatMap(mergeFamilyTerms)
		.sort();
}

/** The href's length as the browser sends it (a space goes out as %20). */
function sentLength(href: string): number {
	return encodeURI(href).length;
}

/**
 * The Google Fonts stylesheet hrefs for these terms: merged per family, then
 * packed in order into as few requests as fit under `maxHref` characters each.
 * A small app gets exactly one request, as before.
 */
export function googleFontHrefs(
	terms: Iterable<string>,
	maxHref: number = GOOGLE_FONTS_MAX_HREF,
): string[] {
	const hrefs: string[] = [];
	let current: string[] = [];
	const hrefOf = (fs: string[]) =>
		GOOGLE_CSS2 + fs.map(f => `family=${f}`).join('&') + DISPLAY_SWAP;

	for (const term of mergeGoogleFontFamilies(terms)) {
		if (current.length && sentLength(hrefOf([...current, term])) > maxHref) {
			hrefs.push(hrefOf(current));
			current = [];
		}
		current.push(term);
	}
	if (current.length) hrefs.push(hrefOf(current));
	return hrefs;
}

/**
 * Every Google Fonts family the app wants, in as few stylesheets as Google
 * will serve.
 *
 * The css2 endpoint takes repeated `family=` parameters, so a page that wants
 * seventeen families can ask for them in a single request instead of seventeen.
 * Each separate `<link>` is render-blocking and costs its own DNS, TLS and round
 * trip before anything paints; measured on dev, this app was making 34 of them.
 * But Google refuses a request past about 4.5 KB, so an app with many packs
 * gets several requests, each under `GOOGLE_FONTS_MAX_HREF`.
 *
 * `display=swap` is forced on: without it a slow font hides the text it applies
 * to rather than showing a fallback, which is the worst possible failure for a
 * marketing page.
 */
function setGoogleFontFamilies(): void {
	if (!googleFontFamilies.size) return;

	const hrefs = googleFontHrefs(googleFontFamilies);

	hrefs.forEach((href, i) => {
		let link = googleFontLinks[i];
		if (!link) {
			link = document.createElement('link');
			link.rel = 'stylesheet';
			const prev = googleFontLinks[i - 1];
			if (prev?.parentNode) prev.parentNode.insertBefore(link, prev.nextSibling);
			else document.head.appendChild(link);
			googleFontLinks.push(link);
		}
		// Reassigned rather than added to: a later pack adds families to the
		// same requests instead of opening one more per pack.
		if (link.href !== href) link.href = href;
	});

	// Merging can make the list shorter than it was.
	for (const extra of googleFontLinks.splice(hrefs.length)) extra.remove();
}

/**
 * Tell the browser to open the font connections before it knows it needs them.
 *
 * gstatic serves the font FILES and is a different origin from the stylesheet,
 * so it is only discovered after the CSS parses -- a whole round trip later.
 * `crossorigin` is required on that one and the hint is silently ignored
 * without it, because fonts are fetched in CORS mode.
 */
function preconnectFontHosts(): void {
	for (const [host, cors] of [
		['https://fonts.googleapis.com', false],
		['https://fonts.gstatic.com', true],
	] as Array<[string, boolean]>) {
		if (document.head.querySelector(`link[rel="preconnect"][href="${host}"]`)) continue;
		const l = document.createElement('link');
		l.rel = 'preconnect';
		l.href = host;
		if (cors) l.crossOrigin = 'anonymous';
		document.head.insertBefore(l, document.head.firstChild);
	}
}

export function processFontPacks(fontPacks: any) {
	if (!fontPacks) return;

	let sawGoogleFont = false;

	Object.entries(fontPacks)
		.sort((a: any[], b: any[]) => (a[1]?.order ?? 0) - (b[1]?.order ?? 0))
		.forEach(([key, fontPack]: [string, any]) => {
			const setKey = `FONT_${key}`;
			// This guard used to read the set without ever writing to it, and
			// this function is called twice during boot, so every pack landed in
			// the head twice. Measured on dev: 54 stylesheet links, 21 distinct,
			// 33 of them duplicate requests -- one family asked for four times.
			if (addedPacks.has(setKey)) return;
			addedPacks.add(setKey);

			const div = document.createElement('div');
			div.innerHTML = (fontPack.code ?? '').trim();

			Array.from(div.children).forEach(cp => {
				const families = googleFontFamiliesOf(cp);
				if (families.length) {
					// Folded into the one combined request below rather than
					// appended as its own render-blocking link.
					for (const f of families) googleFontFamilies.add(f);
					sawGoogleFont = true;
					return;
				}
				document.head.appendChild(cp);
			});
		});

	if (sawGoogleFont) {
		preconnectFontHosts();
		setGoogleFontFamilies();
	}
}

/**
 * The `family=...` value of a Google Fonts stylesheet link, or undefined for
 * anything else.
 *
 * Anything that is not a plain Google Fonts css2 stylesheet is left alone: the
 * icon packs point at jsdelivr and cdnjs, and a pack is free to carry a
 * `@font-face` block of its own. Only the requests that CAN be merged are.
 */
function googleFontFamiliesOf(node: Element): string[] {
	if (node.tagName !== 'LINK') return [];
	const link = node as HTMLLinkElement;
	if ((link.getAttribute('rel') ?? '').toLowerCase() !== 'stylesheet') return [];

	const href = link.getAttribute('href') ?? '';
	if (!href.includes('fonts.googleapis.com/css2')) return [];

	try {
		// A link may already carry several families; those are folded in
		// individually rather than treated as one opaque value.
		return new URL(href, window.location.href).searchParams.getAll('family');
	} catch {
		/* an href we cannot parse is one we should not rewrite */
		return [];
	}
}

/** Testing seam: drop all state between cases. */
export function resetFontPacksForTests(): void {
	addedPacks.clear();
	googleFontFamilies.clear();
	googleFontLinks = [];
}
