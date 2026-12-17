import type React from 'react';
import { DateTime } from 'luxon';
import {
	Bucket,
	CatalogLink,
	ReportCatalog,
	ReportFilter,
	ReportPeriod,
	ReportSpec,
} from './reportTypes';

/**
 * Click-through (CONTRACT 8.0): row links, "View all", KPI count links. A link is an app relative
 * path template; placeholders are filled from the clicked row, the run's single selected filter
 * values and its resolved period. Links are UI navigation only: the target page applies its own
 * access rules.
 */

export interface LinkContext {
	/** The clicked row (row key placeholders). */
	row?: Record<string, any>;
	/** `{filter.<field>}`: the single selected value per field. */
	filters?: Record<string, any>;
	/** `{period.from}` / `{period.to}`. */
	period?: ReportPeriod;
	/** `{filters.<field>}`: every selected value per field, joined with commas. */
	lists?: Record<string, any[]>;
	/** IANA zone of `{period.fromEpoch}` / `{period.toEpoch}` (the catalog's `timeZone`). */
	timeZone?: string;
	/**
	 * Row key -> its date bucket (from the spec's group by), for `{<key>.fromEpoch}` /
	 * `{<key>.toEpoch}`: the clicked bucket's first and last second, inside the run's period.
	 */
	buckets?: Record<string, Bucket>;
}

const BUCKET_SUFFIX = /^(.+)\.(fromEpoch|toEpoch)$/;

/**
 * The row a chart mark's "Open" fills its link from: the clicked row plus `_measure`, the measure
 * the clicked line or bar draws, so one link can open different lists per series (Won and lost).
 */
export function markRow(t: { row: Record<string, any>; measure?: string }): Record<string, any> {
	return t.measure ? { ...t.row, _measure: t.measure } : t.row;
}

/**
 * The Open entries of a chart mark's menu: one per mark on the clicked spot whose link differs
 * (LZT-2936: Won and lost meeting at one point opens the won deals and the lost deals, each its
 * own entry named after its line). A single link keeps the plain "Open".
 */
export function markOpens(
	t: { row: Record<string, any>; measure?: string; label?: string; spot?: any[] },
	href: (row: Record<string, any>) => string | undefined,
): { label: string; href: string }[] {
	const out: { label: string; href: string; name?: string }[] = [];
	for (const m of t.spot?.length ? t.spot : [t]) {
		const h = href(markRow(m));
		if (h && !out.some(o => o.href === h))
			out.push({ label: 'Open', href: h, name: m.label ?? m.measure });
	}
	if (out.length < 2) return out.map(({ label, href }) => ({ label, href }));
	// Two lines with the same legend name still get entries a person can tell apart.
	const names = out.map(o => o.name ?? '');
	return out.map((o, i) => ({
		label: !o.name
			? `Open ${i + 1}`
			: names.indexOf(o.name) === names.lastIndexOf(o.name)
				? `Open ${o.name}`
				: `Open ${o.name} ${i + 1}`,
		href: o.href,
	}));
}

/** The row key a placeholder reads: `week` for `week.fromEpoch` (LZT-2936), else the name. */
export function rowKeyOf(name: string): string {
	const m = BUCKET_SUFFIX.exec(name);
	return m ? m[1] : name;
}

/** Last day of the bucket that starts on `start` (YYYY-MM-DD). */
function bucketEnd(start: string, bucket: Bucket, zone: string | undefined): string | undefined {
	const d = DateTime.fromISO(start, { zone: zone || 'utc' });
	if (!d.isValid) return undefined;
	const len = {
		DAY: { days: 1 },
		WEEK: { weeks: 1 },
		MONTH: { months: 1 },
		QUARTER: { months: 3 },
		YEAR: { years: 1 },
	}[bucket];
	return d.plus(len).minus({ days: 1 }).toISODate() ?? undefined;
}

/**
 * `{week.fromEpoch}` / `{week.toEpoch}` for a row whose `week` is the bucket's start date: the
 * bucket's range cut to the run's period, so the link opens exactly the rows the mark counts.
 */
function bucketEpoch(key: string, end: boolean, ctx: LinkContext): string | undefined {
	const start = day(ctx.row?.[key]);
	const bucket = ctx.buckets?.[key];
	if (!start || !bucket) return undefined;
	let d = end ? bucketEnd(start, bucket, ctx.timeZone) : start;
	const from = day(ctx.period?.from);
	const to = day(ctx.period?.to);
	if (d && !end && from && from > d) d = from;
	if (d && end && to && to < d) d = to;
	return epochOf(d, ctx.timeZone, end);
}

const PLACEHOLDER = /\{([^{}]*)\}/g;

function isEmpty(v: any) {
	return v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
}

function day(v: any): string | undefined {
	const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v ?? ''));
	return m ? m[1] : undefined;
}

/** A filter's values: `values`, or the single `value` a catalog default may carry. */
function valuesOf(f: ReportFilter): any[] {
	if (f.values) return f.values;
	const one = (f as { value?: any }).value;
	return isEmpty(one) ? [] : [one];
}

/** True for a placeholder that reads the row (anything but `filter.`, `filters.` and `period.`). */
export function isRowKey(name: string): boolean {
	return (
		!name.startsWith('filter.') && !name.startsWith('filters.') && !name.startsWith('period.')
	);
}

/**
 * Epoch seconds of the start of `from` / the last second of `to` (a YYYY-MM-DD day) in the zone,
 * the pair a page that filters by a date range takes (the LeadZump Deals page `datePair`).
 */
function epochOf(
	d: string | undefined,
	zone: string | undefined,
	end: boolean,
): string | undefined {
	// An open end of the period (the run had none, as with "All time") is the earliest moment, or
	// the end of today: the pair never comes out half empty, which a date range page rejects.
	const t = d
		? DateTime.fromISO(d, { zone: zone || 'utc' })
		: DateTime.now().setZone(zone || 'utc');
	if (!t.isValid) return undefined;
	if (!d && !end) return '0';
	return String(Math.floor((end ? t.endOf('day') : t.startOf('day')).toSeconds()));
}

/** The placeholder names in a template, in order. */
export function placeholdersOf(path: string | undefined): string[] {
	return [...String(path ?? '').matchAll(PLACEHOLDER)].map(m => m[1].trim());
}

function valueOf(name: string, ctx: LinkContext): any {
	if (name.startsWith('filter.')) return ctx.filters?.[name.slice('filter.'.length)];
	if (name.startsWith('filters.')) {
		const l = ctx.lists?.[name.slice('filters.'.length)];
		return l?.length ? l.join(',') : undefined;
	}
	if (name === 'period.from') return day(ctx.period?.from);
	if (name === 'period.to') return day(ctx.period?.to);
	if (name === 'period.fromEpoch') return epochOf(day(ctx.period?.from), ctx.timeZone, false);
	if (name === 'period.toEpoch') return epochOf(day(ctx.period?.to), ctx.timeZone, true);
	if (name.startsWith('period.')) return undefined;
	const b = BUCKET_SUFFIX.exec(name);
	if (b) return bucketEpoch(b[1], b[2] === 'toEpoch', ctx);
	return name ? ctx.row?.[name] : undefined;
}

const OPTIONAL = /\[([^[\]]*)\]/g;

function fillOne(path: string, ctx: LinkContext): { text: string; empty: boolean } {
	let empty = false;
	const text = path.replace(PLACEHOLDER, (_, raw: string) => {
		const v = valueOf(raw.trim(), ctx);
		if (isEmpty(v) || typeof v === 'object') {
			empty = true;
			return '';
		}
		return encodeURIComponent(String(v));
	});
	return { text, empty };
}

/**
 * The template with every placeholder filled (URI encoded); unknown or empty ones become ''.
 * A part in square brackets, like `[&product={filter.productId}]`, is left out whole when any
 * placeholder in it is empty, so a page that treats `product=` as a value is not handed one.
 */
export function fillLink(path: string, ctx: LinkContext): string {
	const kept = String(path ?? '').replace(OPTIONAL, (_, inner: string) => {
		const r = fillOne(inner, ctx);
		return r.empty ? '' : r.text;
	});
	return fillOne(kept, ctx).text;
}

/**
 * A row's link, or undefined when the row lacks a key the template needs (an aggregated row
 * has no case id, so a chart bar of "cases by RM" is not a link to one case).
 */
export function rowLinkOf(
	link: CatalogLink | undefined,
	row: Record<string, any> | undefined,
	ctx?: Omit<LinkContext, 'row'>,
): string | undefined {
	if (!link?.path || !row) return undefined;
	const names = placeholdersOf(link.path).filter(isRowKey).map(rowKeyOf);
	if (names.some(n => isEmpty(row[n]))) return undefined;
	return fillLink(link.path, { ...ctx, row });
}

/**
 * Field -> value for every field the run narrows to exactly one value: EQ with one value, IN
 * with one value, and (function sources) a set parameter, a list parameter with one value
 * included (a quick filter on a param whose catalog default is a list, LZT-3046). Dashboard
 * quick filters are already in the effective spec, so they count too.
 */
export function singleValues(spec: ReportSpec | undefined): Record<string, any> {
	const out: Record<string, any> = {};
	for (const [k, v] of Object.entries(spec?.params ?? {})) {
		const one = Array.isArray(v) && v.length === 1 ? v[0] : v;
		if (!isEmpty(one) && typeof one !== 'object') out[k] = one;
	}
	const seen = new Map<string, number>();
	for (const f of spec?.filters ?? []) seen.set(f.field, (seen.get(f.field) ?? 0) + 1);
	for (const f of spec?.filters ?? ([] as ReportFilter[])) {
		if (f.period || (seen.get(f.field) ?? 0) > 1) continue;
		const vs = valuesOf(f);
		if ((f.op === 'EQ' || f.op === 'IN') && vs.length === 1 && !isEmpty(vs[0]))
			out[f.field] = vs[0];
	}
	return out;
}

/**
 * Field -> every value the run narrows the field to (EQ or IN, one or many), for `{filters.<field>}`.
 * Period filters and fields filtered twice are left out, like `singleValues`. A function source's
 * list parameter (a quick filter on it, one or several picks, LZT-3046) counts too, unless a
 * filter names the same field; an empty list leaves the placeholder empty, like no filter.
 */
export function listValues(spec: ReportSpec | undefined): Record<string, any[]> {
	const out: Record<string, any[]> = {};
	const seen = new Map<string, number>();
	for (const f of spec?.filters ?? []) seen.set(f.field, (seen.get(f.field) ?? 0) + 1);
	for (const f of spec?.filters ?? ([] as ReportFilter[])) {
		if (f.period || (seen.get(f.field) ?? 0) > 1) continue;
		if (f.op === 'EQ' || f.op === 'IN') {
			const vs = valuesOf(f).filter(v => !isEmpty(v) && typeof v !== 'object');
			if (vs.length) out[f.field] = vs;
		}
	}
	for (const [k, v] of Object.entries(spec?.params ?? {})) {
		if (!Array.isArray(v) || seen.has(k)) continue;
		const vs = v.filter(x => !isEmpty(x) && typeof x !== 'object');
		if (vs.length) out[k] = vs;
	}
	return out;
}

/** The count link of a KPI: the default widget's, else its segment's. */
export function countLinkOf(
	catalog: ReportCatalog | undefined,
	spec: ReportSpec | undefined,
	defaultId?: string,
): CatalogLink | undefined {
	if (!catalog || !spec) return undefined;
	const def = defaultId ? catalog.defaults?.find(d => d.id === defaultId) : undefined;
	if (def?.countLink?.path) return def.countLink;
	const seg = spec.segment ? catalog.sources?.[spec.source]?.segments?.[spec.segment] : undefined;
	return seg?.countLink?.path ? seg.countLink : undefined;
}

/** The link of a chart mark ("Open" in its menu): the default widget's `markLink`, else the source's row link. */
export function markLinkOf(
	catalog: ReportCatalog | undefined,
	source: { link?: CatalogLink } | undefined,
	defaultId?: string,
): CatalogLink | undefined {
	const def = defaultId ? catalog?.defaults?.find(d => d.id === defaultId) : undefined;
	return def?.markLink?.path ? def.markLink : source?.link;
}

/**
 * A column's own link (`sources.<s>.columns.<key>.link`): a figure in a table cell opens it, so the
 * figures of one row ("Overdue now", "Done in the period") can open different views. Only an app
 * relative path (one leading /) counts.
 */
export function columnLinkOf(
	source: { columns?: Record<string, any> } | undefined,
	key: string,
): CatalogLink | undefined {
	const l = source?.columns?.[key]?.link;
	const p = l?.path;
	return typeof p === 'string' && p.startsWith('/') && !p.startsWith('//') ? l : undefined;
}

export type Navigator = (path: string, newTab?: boolean) => void;

/** Opens an app relative path the way the Navigate step does (functions/Navigate.ts). */
export const openInApp: Navigator = (path, newTab) => {
	import('../../functions/navigateTo').then(
		m => m.navigateTo(path, newTab ? { target: '_blank' } : undefined),
		() => {},
	);
};

/** Props for an element that opens a link on click or Enter / Space (keyboard accessible). */
export function linkProps(
	href: string | undefined,
	navigate: Navigator,
	label?: string,
): React.HTMLAttributes<HTMLElement> & { role?: string; tabIndex?: number } {
	if (!href) return {};
	return {
		role: 'link',
		tabIndex: 0,
		title: label,
		'aria-label': label,
		onClick: (e: React.MouseEvent) => {
			e.stopPropagation();
			navigate(href, !!(e.metaKey || e.ctrlKey));
		},
		onKeyDown: (e: React.KeyboardEvent) => {
			if (e.key !== 'Enter' && e.key !== ' ') return;
			e.preventDefault();
			e.stopPropagation();
			navigate(href, !!(e.metaKey || e.ctrlKey));
		},
	};
}
