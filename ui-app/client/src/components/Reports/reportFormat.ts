import { NumberFormatStyle, ReportColumn, CatalogSource, ReportSuccess } from './reportTypes';

/**
 * Value formatting for report widgets, all through Intl.
 *
 * - The locale is the tenant's, from the catalog (`locale`, e.g. "en-IN"); compact numbers then
 *   come out as the locale writes them (1.5L, 4.5Cr for en-IN; 150K, 45M for en-US). There is
 *   no country constant here: an empty locale is the browser's.
 * - Money is always shown in the currency the runner names, on the column (`currency`) or, when
 *   a result was split by currency, on the row (the runner adds a `currency` column then). A
 *   money value with no known currency is a plain number rather than a guessed currency.
 * - `numberFormat` is the widget's `view.style.numberFormat`: compact, full or percent, with
 *   0 to 4 decimals. Percent multiplies a plain ratio by 100; a PERCENT column (already 0 to
 *   100, from a `percent` derived measure or "% of total") is shown as it is.
 */

export const EMPTY_VALUE = '-';

export interface FormatOptions {
	/** BCP 47 locale from the catalog. Empty: the browser's. */
	locale?: string;
	/** The widget's number format; without one, `compact` below decides. */
	numberFormat?: NumberFormatStyle;
	/** Short form for big numbers when no number format is set (KPI tiles, axes). */
	compact?: boolean;
	/** IANA zone for DATE values (catalog `timeZone`). */
	timeZone?: string;
	/** The catalog's default currency, for money the runner named no currency for. */
	currency?: string;
}

export function toNumber(v: any): number | undefined {
	if (v === null || v === undefined || v === '') return undefined;
	const n = typeof v === 'number' ? v : Number(v);
	return Number.isFinite(n) ? n : undefined;
}

export function currencyOf(column: ReportColumn | undefined, row?: Record<string, any>) {
	const c = row?.currency ?? column?.currency;
	return typeof c === 'string' && /^[A-Za-z]{3}$/.test(c) ? c.toUpperCase() : undefined;
}

function clampDecimals(d: number | undefined): number | undefined {
	if (d === undefined || d === null || !Number.isFinite(d)) return undefined;
	return Math.max(0, Math.min(4, Math.round(d)));
}

function intl(locale: string | undefined, o: Intl.NumberFormatOptions, n: number): string {
	try {
		return new Intl.NumberFormat(locale || undefined, o).format(n);
	} catch {
		try {
			return new Intl.NumberFormat(undefined, o).format(n);
		} catch {
			return String(n);
		}
	}
}

interface Resolved {
	style: 'compact' | 'full' | 'percent';
	decimals?: number;
}

function resolveStyle(opts?: FormatOptions): Resolved {
	const nf = opts?.numberFormat;
	if (nf?.style) return { style: nf.style, decimals: clampDecimals(nf.decimals) };
	return { style: opts?.compact ? 'compact' : 'full', decimals: clampDecimals(nf?.decimals) };
}

function digits(r: Resolved, n: number, fallbackMax: number): Intl.NumberFormatOptions {
	if (r.decimals !== undefined)
		return r.style === 'compact'
			? { maximumFractionDigits: r.decimals }
			: { minimumFractionDigits: r.decimals, maximumFractionDigits: r.decimals };
	// A small ratio (CTR 0.0234, CONTRACT 8.7 R5) keeps 3 significant digits instead of
	// rounding to 0.02 or 0; values from 0.1 up are shown as before.
	if (n !== 0 && Math.abs(n) < 0.1) return { maximumSignificantDigits: 3 };
	if (r.style === 'compact') return { maximumFractionDigits: Math.abs(n) >= 1000 ? 1 : 2 };
	return { maximumFractionDigits: fallbackMax };
}

export function formatNumber(value: any, opts?: FormatOptions): string {
	const n = toNumber(value);
	if (n === undefined) return EMPTY_VALUE;
	const r = resolveStyle(opts);
	if (r.style === 'percent') return formatPercent(n * 100, opts);
	return intl(
		opts?.locale,
		{
			notation: r.style === 'compact' ? 'compact' : 'standard',
			...digits(r, n, 2),
		},
		n,
	);
}

export function formatMoney(value: any, currency: string | undefined, opts?: FormatOptions) {
	const n = toNumber(value);
	if (n === undefined) return EMPTY_VALUE;
	const r = resolveStyle(opts);
	if (!currency || r.style === 'percent') return formatNumber(n, opts);
	return intl(
		opts?.locale,
		{
			style: 'currency',
			currency,
			notation: r.style === 'compact' ? 'compact' : 'standard',
			minimumFractionDigits: 0,
			...digits(r, n, Math.abs(n) >= 1000 ? 0 : 2),
		},
		n,
	);
}

/** A value already in percent units (0 to 100). */
export function formatPercent(value: any, opts?: FormatOptions) {
	const n = toNumber(value);
	if (n === undefined) return EMPTY_VALUE;
	const d = clampDecimals(opts?.numberFormat?.decimals);
	return intl(
		opts?.locale,
		{
			style: 'percent',
			...(d !== undefined
				? { minimumFractionDigits: d, maximumFractionDigits: d }
				: { maximumFractionDigits: 1 }),
		},
		n / 100,
	);
}

export function formatDate(value: any, opts?: FormatOptions) {
	if (value === null || value === undefined || value === '') return EMPTY_VALUE;
	const s = String(value);
	const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(s);
	const d = new Date(dateOnly ? s + 'T00:00:00Z' : s);
	if (Number.isNaN(d.getTime())) return s;
	try {
		return new Intl.DateTimeFormat(opts?.locale || undefined, {
			day: 'numeric',
			month: 'short',
			year: 'numeric',
			// A bare date is a calendar day: show it as written, in UTC.
			timeZone: dateOnly ? 'UTC' : opts?.timeZone || undefined,
		}).format(d);
	} catch {
		return d.toDateString();
	}
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * A run's days as plain words: `23 to 29 Nov`, `28 Oct to 3 Nov`, `28 Dec 2025 to 3 Jan 2026`,
 * `29 Nov` for one day. Bare YYYY-MM-DD dates are calendar days (the runner resolves them in the
 * catalog's zone), so they are read as written. Undefined when either end is missing or not a date.
 */
export function periodRangeText(from?: string, to?: string): string | undefined {
	const p = (s?: string) => {
		const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s ?? '');
		if (!m) return undefined;
		const mo = Number(m[2]);
		if (mo < 1 || mo > 12) return undefined;
		return { y: m[1], m: MONTHS[mo - 1], d: String(Number(m[3])) };
	};
	const a = p(from);
	const b = p(to);
	if (!a || !b) return undefined;
	if (a.y === b.y && a.m === b.m && a.d === b.d) return `${b.d} ${b.m}`;
	if (a.y === b.y && a.m === b.m) return `${a.d} to ${b.d} ${b.m}`;
	if (a.y === b.y) return `${a.d} ${a.m} to ${b.d} ${b.m}`;
	return `${a.d} ${a.m} ${a.y} to ${b.d} ${b.m} ${b.y}`;
}

/**
 * The line a compared tile carries (ADZ-2412): the days shown and the days they are compared
 * with, `23 to 29 Nov, against 16 to 22 Nov`. Undefined unless both periods have both ends.
 */
export function comparePeriodsText(
	period?: { from?: string; to?: string },
	compare?: { from?: string; to?: string },
): string | undefined {
	const a = periodRangeText(period?.from, period?.to);
	const b = periodRangeText(compare?.from, compare?.to);
	return a && b ? `${a}, against ${b}` : undefined;
}

/**
 * ADZ-2838: the result's columns with the catalog's `whole` on them: a measure over a field (or a function
 * source's column) that is a count of things. An average keeps its decimals. The compare column follows.
 */
export function markWhole(
	out: ReportSuccess,
	source: Pick<CatalogSource, 'fields' | 'columns'> | undefined,
	measures: ReadonlyArray<{ fn?: string; field?: string; as?: string }> | undefined,
): ReportSuccess {
	const isWhole = (key: string): boolean => {
		const m = measures?.find(x => x.as === key);
		if (m) return m.fn !== 'AVG' && !!m.field && source?.fields?.[m.field]?.whole === true;
		return source?.columns?.[key]?.whole === true;
	};
	if (!out.columns.some(c => isWhole(c.key))) return out;
	return {
		...out,
		columns: out.columns.map(c =>
			isWhole(c.key) || isWhole(c.compareOf ?? '') || isWhole(c.key.replace(/_cmp$/, ''))
				? { ...c, whole: true }
				: c,
		),
	};
}

/** One measure value as text, honouring the column format and the widget's number format. */
export function formatMeasure(
	value: any,
	column: ReportColumn | undefined,
	row?: Record<string, any>,
	opts?: FormatOptions,
): string {
	switch (column?.format) {
		case 'MONEY':
			return formatMoney(
				value,
				currencyOf(column, row) ?? currencyOf({ key: '', currency: opts?.currency }),
				opts,
			);
		case 'PERCENT':
			return formatPercent(value, opts);
		default:
			return formatNumber(column?.whole ? wholeOf(value, opts) : value, opts);
	}
}

/** A `whole` count rounded, unless the widget asks for decimals or a percent itself. */
function wholeOf(value: any, opts?: FormatOptions) {
	const n = toNumber(value);
	const nf = opts?.numberFormat;
	if (n === undefined || nf?.style === 'percent' || (nf?.decimals ?? 0) > 0) return value;
	return Math.round(n);
}

/** One cell, as text. Dimensions with a lookup show `<key>_label` (CONTRACT section 3). */
export function formatCell(
	row: Record<string, any>,
	column: ReportColumn,
	opts?: FormatOptions,
): string {
	if (column.kind === 'MEASURE') return formatMeasure(row[column.key], column, row, opts);
	const label = row[`${column.key}_label`];
	if (label !== undefined && label !== null && label !== '') return String(label);
	const v = row[column.key];
	if (column.format === 'DATE' || column.kind === 'DATE') return formatDate(v, opts);
	if (column.format === 'MONEY' || column.format === 'NUMBER' || column.format === 'PERCENT')
		return formatMeasure(v, column, row, opts);
	if (v === null || v === undefined || v === '') return EMPTY_VALUE;
	return typeof v === 'object' ? JSON.stringify(v) : String(v);
}

/** Columns a person sees: not hidden, not a `_label` companion. */
export function visibleColumns(out: Pick<ReportSuccess, 'columns'>): ReportColumn[] {
	const keys = new Set(out.columns.map(c => c.key));
	return out.columns.filter(
		c =>
			!c.hidden &&
			!(c.key.endsWith('_label') && keys.has(c.key.substring(0, c.key.length - 6))),
	);
}

/** Measures drawn and listed: not the compare companions (`<m>_cmp`, `<m>_delta_pct`). */
export function measureColumns(out: Pick<ReportSuccess, 'columns'>) {
	return visibleColumns(out).filter(c => c.kind === 'MEASURE' && c.role !== 'compare');
}

export function dimensionColumns(out: Pick<ReportSuccess, 'columns'>) {
	return visibleColumns(out).filter(c => c.kind !== 'MEASURE' && c.role !== 'compare');
}

/** "Updated 10:42", in the viewer's clock (24 hour). */
export function updatedLabel(refreshedAt: string | number | Date | undefined): string {
	if (!refreshedAt) return '';
	const d = refreshedAt instanceof Date ? refreshedAt : new Date(refreshedAt);
	if (Number.isNaN(d.getTime())) return '';
	const hh = String(d.getHours()).padStart(2, '0');
	const mm = String(d.getMinutes()).padStart(2, '0');
	return `Updated ${hh}:${mm}`;
}

/** The text for a row's dimension value: its label when the runner resolved one. */
export function labelOf(row: Record<string, any>, key: string): string {
	const l = row[`${key}_label`];
	if (l !== undefined && l !== null && l !== '') return String(l);
	const v = row[key];
	return v === undefined || v === null || v === '' ? EMPTY_VALUE : String(v);
}
