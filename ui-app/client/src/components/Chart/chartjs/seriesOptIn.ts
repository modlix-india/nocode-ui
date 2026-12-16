import type { Chart as ChartJS, Plugin } from 'chart.js';
import { isDark, parseColor, parsePositions, resolveIndex, withAlpha } from './chartLook';

/**
 * Opt-in series extras for interactive charts (ADZ-2504): a dashed line for chosen data sets,
 * a hover crosshair, a toggle style legend, extra tooltip text from the data rows, and a value
 * axis tick format (prefix, compact numbers). ADZ-2597 added shaded x ranges drawn behind the
 * data sets (`shadedRanges`) and a tooltip title taken from the data row (`tooltipTitlePath`).
 *
 * Every one is off unless its property is set. With none set, `applySeriesToData` and
 * `applySeriesToOptions` hand back the very objects they were given, and the crosshair plugin
 * and the shaded range plugin (registered once, like the look plugin) return at once for a chart
 * whose options carry no `plugins.hoverCrosshair` or `plugins.shadedRanges`. So every existing chart draws exactly as before.
 */

export type LegendLook = 'default' | 'toggles';

export interface TooltipExtraLine {
	/** The text before the value, e.g. "CPL". */
	label?: string;
	/** Expression into the data row, e.g. "Data.cplText". */
	path: string;
}

export interface SeriesOptInProperties {
	/** Data set positions (1 for the first, comma separated) whose line is drawn dashed. */
	dashedDataSets?: string | number;
	/** A dashed vertical line at the hovered x, every series at that x highlighted. */
	hoverCrosshair?: boolean;
	legendLook?: LegendLook | string;
	/** Text before every value axis tick, e.g. a currency sign. */
	yAxisTickPrefix?: string;
	/** Value axis ticks as compact numbers (64K, 1.2M, or 1L in en-IN). */
	yAxisTickCompact?: boolean;
	numberLocale?: string;
	/** Per data set, an expression into the row whose text is the tooltip value. */
	tooltipValuePath?: any;
	/** Lines added under the tooltip's series lines, each a label and a row expression. */
	tooltipExtraLines?: TooltipExtraLine[];
	/** An expression into the row whose text is the tooltip title, e.g. "Data.dayText". */
	tooltipTitlePath?: any;
	/** X ranges drawn as a light band behind the data sets. */
	shadedRanges?: ShadedRange[];
	/** Charts with the same name share one hovered x position (chartSync.ts). Empty: none. */
	syncGroup?: string;
	/** A click pins the shared position on every chart of the sync group. */
	syncPinOnClick?: boolean;
}

export interface ShadedRange {
	/** The first x of the band: a label, or a position (0 for the first, -1 for the last). */
	from?: number | string;
	/** The last x of the band, same forms. Empty: the last x. An empty `from` is the first x. */
	to?: number | string;
	/** Theme chart palette position (1 to 12) for the fill. Empty: the chart text colour. */
	paletteIndex?: number;
	/** A colour for the fill, used when no paletteIndex is given. */
	color?: string;
	/** The fill opacity, 0 to 1. Empty: a light wash. */
	opacity?: number;
	/** A small tag at the top of the band, e.g. "Not final". */
	label?: string;
}

/** Row texts for the tooltip, already lined up with the chart's x positions. */
export interface TooltipTexts {
	/** [data set][x position]; undefined: the plain value. */
	values: Array<Array<string | undefined>>;
	extra: Array<{ label: string; values: Array<string | undefined> }>;
	/** [x position]; undefined: the chart's own title (the x label). */
	title?: Array<string | undefined>;
}

export interface SeriesTheme {
	/** Crosshair colour: the theme axis or text colour. */
	lineColor?: string;
	/** Legend text colour, for dimming a hidden series. */
	textColor?: string;
	/** Theme.chart{Scheme}DataColor1..12, for a shaded range's paletteIndex. */
	palette?: string[];
}

export interface SeriesWanted {
	dashed: boolean;
	crosshair: boolean;
	legend: boolean;
	ticks: boolean;
	tooltip: boolean;
	bands: boolean;
	sync: boolean;
}

const DASH = [6, 4];
const LEGEND_DASH = [3, 2];
const DIM = 0.35;
/** Shaded range fill opacity: the text colour wash, or a palette colour. */
const BAND_ALPHA = 0.08;
const BAND_PALETTE_ALPHA = 0.14;

function filled(v: any): boolean {
	return v !== undefined && v !== null && v !== '';
}

export function validRanges(ranges: any): ShadedRange[] {
	if (!Array.isArray(ranges)) return [];
	return ranges.filter(r => r && typeof r === 'object' && (filled(r.from) || filled(r.to)));
}

/** The tooltip title expression, when one is set. */
export function titlePathOf(p: any): string | undefined {
	const v = p?.tooltipTitlePath;
	if (Array.isArray(v)) return v.map(pathOf).find(Boolean);
	if (v && typeof v === 'object' && !('value' in v) && !('property' in v))
		return Object.values(v).map(pathOf).find(Boolean);
	return pathOf(v);
}

export function validExtraLines(lines: any): TooltipExtraLine[] {
	if (!Array.isArray(lines)) return [];
	return lines.filter(l => l && typeof l.path === 'string' && l.path.trim() !== '');
}

function hasValuePaths(p: any): boolean {
	const v = p?.tooltipValuePath;
	if (!v) return false;
	if (typeof v === 'string') return v.trim() !== '';
	if (Array.isArray(v)) return v.some(e => pathOf(e));
	if (typeof v === 'object') return Object.values(v).some(e => pathOf(e));
	return false;
}

function pathOf(e: any): string | undefined {
	const s = typeof e === 'string' ? e : (e?.property?.value ?? e?.value);
	return typeof s === 'string' && s.trim() !== '' ? s : undefined;
}

/** Which extras are set. All false: every function here is a no-op. */
export function seriesWanted(p: SeriesOptInProperties | undefined): SeriesWanted {
	return {
		dashed: parsePositions(p?.dashedDataSets).length > 0,
		crosshair: p?.hoverCrosshair === true,
		legend: p?.legendLook === 'toggles',
		ticks: !!(p?.yAxisTickPrefix && String(p.yAxisTickPrefix) !== '') || !!p?.yAxisTickCompact,
		tooltip:
			hasValuePaths(p) ||
			validExtraLines(p?.tooltipExtraLines).length > 0 ||
			titlePathOf(p) !== undefined,
		bands: validRanges(p?.shadedRanges).length > 0,
		sync: typeof p?.syncGroup === 'string' && p.syncGroup.trim() !== '',
	};
}

export function anySeries(w: SeriesWanted): boolean {
	return w.dashed || w.crosshair || w.legend || w.ticks || w.tooltip || w.bands || w.sync;
}

// ---------------------------------------------------------------- tooltip texts

/**
 * For each x position on the chart, the data row it came from. Rows map by their x value
 * (sorted labels move them); a position no row claims keeps its own number.
 */
export function rowIndexByLabel(labels: any[] | undefined, rowXs: any[] | undefined): number[] {
	const out: number[] = [];
	const ls = Array.isArray(labels) ? labels : [];
	const xs = Array.isArray(rowXs) ? rowXs : [];
	ls.forEach((l, k) => {
		let at = xs.findIndex(x => x === l);
		if (at < 0)
			at = xs.findIndex(x => x !== undefined && x !== null && String(x) === String(l));
		out.push(at >= 0 ? at : k);
	});
	return out;
}

function text(v: any): string | undefined {
	if (v === undefined || v === null) return undefined;
	if (typeof v === 'object') return undefined;
	const s = String(v);
	return s === '' ? undefined : s;
}

/**
 * Lines the row values up with the chart's x positions. `valueRows[d]` holds one value per
 * data row for data set d (empty: no expression), `extraRows[l]` one per row for extra line l,
 * `titleRows` one per row for the tooltip title (empty: no title expression).
 */
export function buildTooltipTexts(
	valueRows: any[][],
	extraLines: TooltipExtraLine[],
	extraRows: any[][],
	rowOf: number[],
	titleRows?: any[],
): TooltipTexts {
	const align = (rows: any[] | undefined) =>
		rowOf.map(r => (Array.isArray(rows) ? text(rows[r]) : undefined));
	const out: TooltipTexts = {
		values: valueRows.map(rows => (rows?.length ? align(rows) : [])),
		extra: extraLines.map((l, i) => ({
			label: String(l.label ?? ''),
			values: align(extraRows[i]),
		})),
	};
	if (titleRows?.length) out.title = align(titleRows);
	return out;
}

// ---------------------------------------------------------------- shaded ranges

/** What the shaded range plugin reads from `options.plugins.shadedRanges`. */
export interface ShadedRangesPluginOptions {
	enabled: boolean;
	horizontal: boolean;
	/** The theme chart text colour; empty: the chart's own CSS text colour at draw time. */
	textColor?: string;
	ranges: Array<{
		/** Positions on a category axis (0 based, inclusive). */
		fromIndex: number;
		toIndex: number;
		/** The values as given, for a value or time axis. */
		from?: number | string;
		to?: number | string;
		/** The fill; empty: the chart text colour at `alpha`, worked out when drawn. */
		fill?: string;
		alpha: number;
		label?: string;
	}>;
}

/** A label or a position as a position; negative positions count from the end (-1: the last). */
function rangeIndex(x: any, labels: any[]): number | undefined {
	const at = resolveIndex(x, labels);
	if (at === undefined) return undefined;
	if (at < 0 && !labels.some(l => l === x || String(l) === String(x))) return labels.length + at;
	return at;
}

/** The shaded ranges resolved against the chart's labels and the theme palette. */
export function resolveShadedRanges(
	ranges: any,
	labels: any[] | undefined,
	theme: SeriesTheme,
): ShadedRangesPluginOptions['ranges'] {
	const ls = Array.isArray(labels) ? labels : [];
	const last = Math.max(ls.length - 1, 0);
	const base = theme.textColor || undefined;
	const out: ShadedRangesPluginOptions['ranges'] = [];
	for (const r of validRanges(ranges)) {
		let a = filled(r.from) ? rangeIndex(r.from, ls) : 0;
		let b = filled(r.to) ? rangeIndex(r.to, ls) : filled(r.from) ? last : a;
		if (a === undefined && b === undefined) continue;
		if (a === undefined) a = b!;
		if (b === undefined) b = a;
		if (a > b) [a, b] = [b, a];
		const idx = Number(r.paletteIndex);
		const fromPalette = Number.isFinite(idx) && idx >= 1 ? theme.palette?.[idx - 1] : undefined;
		const own = typeof r.color === 'string' && r.color.trim() ? r.color.trim() : undefined;
		const color = fromPalette || own || base;
		const op = Number(r.opacity);
		const alpha =
			filled(r.opacity) && Number.isFinite(op) && op >= 0 && op <= 1
				? op
				: fromPalette || own
					? BAND_PALETTE_ALPHA
					: BAND_ALPHA;
		out.push({
			fromIndex: a,
			toIndex: b,
			from: r.from,
			to: r.to,
			fill: color ? withAlpha(color, alpha) : undefined,
			alpha,
			label: filled(r.label) ? String(r.label) : undefined,
		});
	}
	return out;
}

// ---------------------------------------------------------------- data

function plainColor(c: any): boolean {
	return typeof c === 'string' && !c.startsWith('url(') && c !== 'transparent';
}

/**
 * The chart data with the dashes and the hover colour applied; the same object when neither
 * `dashedDataSets` nor `hoverCrosshair` is set.
 */
export function applySeriesToData(
	data: any,
	p: SeriesOptInProperties | undefined,
	chartJsType: string,
): any {
	const w = seriesWanted(p);
	if ((!w.dashed && !w.crosshair) || !Array.isArray(data?.datasets)) return data;
	const dashed = new Set(parsePositions(p?.dashedDataSets));
	return {
		...data,
		datasets: data.datasets.map((ds: any, i: number) => {
			let next = ds;
			if (dashed.has(i)) next = { ...next, borderDash: DASH };
			const isBar = (ds.type ?? chartJsType) === 'bar';
			if (w.crosshair && isBar) {
				// The hovered bar takes its full (stroke) colour; the rest keep their fill.
				const stroke = ds.borderColor;
				const full = Array.isArray(stroke)
					? stroke.every(plainColor)
						? stroke
						: undefined
					: plainColor(stroke)
						? stroke
						: undefined;
				if (full !== undefined) next = { ...next, hoverBackgroundColor: full };
			}
			return next;
		}),
	};
}

// ---------------------------------------------------------------- options

function tickFormatter(prefix: string, compact: boolean, locale?: string) {
	let fmt: Intl.NumberFormat;
	try {
		fmt = new Intl.NumberFormat(
			locale || undefined,
			compact
				? { notation: 'compact', maximumFractionDigits: 1 }
				: { maximumFractionDigits: 2 },
		);
	} catch {
		fmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
	}
	return (value: any) => {
		const n = Number(value);
		if (!Number.isFinite(n)) return value;
		const s = fmt.format(Math.abs(n));
		return (n < 0 ? '-' : '') + prefix + s;
	};
}

/**
 * Legend click for the toggle look: a series is shown or hidden at once. chart.js' own click
 * (`chart.hide`) keeps drawing the series while it fades out, already on the axis that no
 * longer counts it, so for that second it runs past the top of the chart. Here hidden means
 * not drawn: the axis rescales without it and only its legend entry is dimmed. Legend items
 * that are not a data set (pie and doughnut slices) keep chart.js' own click.
 */
export function toggleSeriesOnClick(this: any, e: any, item: any, legend: any): void {
	const chart = legend?.chart;
	const i = item?.datasetIndex;
	if (!chart || typeof i !== 'number' || !chart.data?.datasets?.[i]) {
		const C = chart?.constructor as any;
		const own =
			C?.overrides?.[chart?.config?.type]?.plugins?.legend?.onClick ??
			C?.defaults?.plugins?.legend?.onClick;
		if (typeof own === 'function') own.call(this, e, item, legend);
		return;
	}
	chart.setDatasetVisibility(i, !chart.isDatasetVisible(i));
	chart.update();
}

/** The legend with toggle looks: start aligned, a mark per series, hidden ones dimmed. */
export function toggleLegend(legend: any, theme: SeriesTheme): any {
	const labels = legend?.labels ?? {};
	const own = labels.generateLabels;
	return {
		...(legend ?? {}),
		// A click handler set by the page (or the no-op of disableLegendInteraction) stays.
		onClick: legend?.onClick ?? toggleSeriesOnClick,
		align: 'start',
		labels: {
			...labels,
			usePointStyle: true,
			generateLabels: (chart: any) => {
				const base =
					own ??
					(chart?.constructor as any)?.defaults?.plugins?.legend?.labels?.generateLabels;
				const items: any[] = typeof base === 'function' ? base(chart) : [];
				const chartType = chart?.config?.type;
				return items.map(it => {
					const ds = chart?.data?.datasets?.[it.datasetIndex];
					if (!ds) return it;
					const isLine = (ds.type ?? chartType) === 'line';
					const next: any = { ...it };
					if (isLine) {
						next.pointStyle = 'line';
						next.lineWidth = 2;
						next.lineDash = Array.isArray(ds.borderDash) ? LEGEND_DASH : [];
					} else {
						next.pointStyle = 'rectRounded';
						next.lineDash = [];
					}
					if (it.hidden) {
						// Dimmed rather than struck through; the click still toggles it back.
						next.hidden = false;
						const fade = (c: any) => (typeof c === 'string' ? withAlpha(c, DIM) : c);
						next.fillStyle = fade(it.fillStyle);
						next.strokeStyle = fade(it.strokeStyle);
						next.fontColor = fade(
							typeof it.fontColor === 'string' ? it.fontColor : theme.textColor,
						);
					}
					return next;
				});
			},
		},
	};
}

/** The options with the opted-in extras merged in; the same object when none is set. */
export function applySeriesToOptions(
	options: any,
	p: SeriesOptInProperties | undefined,
	theme: SeriesTheme,
	texts?: TooltipTexts,
	labels?: any[],
): any {
	const w = seriesWanted(p);
	if (!w.crosshair && !w.legend && !w.ticks && !(w.tooltip && texts) && !w.bands && !w.sync)
		return options;
	const next: any = { ...options, plugins: { ...(options?.plugins ?? {}) } };
	const horizontal = options?.indexAxis === 'y';

	if (w.sync) {
		next.plugins.syncHover = {
			enabled: true,
			group: String(p?.syncGroup).trim(),
			pin: p?.syncPinOnClick === true,
		};
	}

	if (w.crosshair || w.sync) {
		next.interaction = {
			...(options?.interaction ?? {}),
			mode: 'index',
			intersect: false,
			axis: horizontal ? 'y' : 'x',
		};
	}

	if (w.crosshair) {
		next.plugins.hoverCrosshair = {
			enabled: true,
			color: theme.lineColor || theme.textColor || 'rgba(0, 0, 0, 0.45)',
			horizontal,
		};
	}

	if (w.legend && options?.plugins?.legend?.display !== false)
		next.plugins.legend = toggleLegend(options?.plugins?.legend, theme);

	if (w.ticks && options?.scales) {
		const key = horizontal ? 'x' : 'y';
		const axis = options.scales[key];
		// An axis that already writes its own ticks (ordinal values) keeps them.
		if (axis && typeof axis.ticks?.callback !== 'function') {
			next.scales = {
				...options.scales,
				[key]: {
					...axis,
					ticks: {
						...(axis.ticks ?? {}),
						callback: tickFormatter(
							String(p?.yAxisTickPrefix ?? ''),
							!!p?.yAxisTickCompact,
							p?.numberLocale?.trim(),
						),
					},
				},
			};
		}
	}

	if (w.bands) {
		const ranges = resolveShadedRanges(p?.shadedRanges, labels, theme);
		if (ranges.length) {
			const bands: ShadedRangesPluginOptions = {
				enabled: true,
				horizontal,
				textColor: theme.textColor || undefined,
				ranges,
			};
			next.plugins.shadedRanges = bands;
		}
	}

	if (w.tooltip && texts) {
		const tooltip = options?.plugins?.tooltip ?? {};
		const callbacks = tooltip.callbacks ?? {};
		const ownLabel = callbacks.label;
		const ownFooter = callbacks.footer;
		const ownTitle = callbacks.title;
		const hasValues = texts.values.some(v => v.some(t => t !== undefined));
		const hasTitle = !!texts.title?.some(t => t !== undefined);
		const out: any = { ...callbacks };
		if (hasTitle)
			out.title = function (this: any, items: any[]) {
				const idx = items?.[0]?.dataIndex;
				const t = idx === undefined ? undefined : texts.title![idx];
				if (t !== undefined) return t;
				// No text for this row: the chart's own title (the x label, or the page's).
				return typeof ownTitle === 'function' ? ownTitle.call(this, items) : undefined;
			};
		if (hasValues)
			out.label = function (this: any, ctx: any) {
				const t = texts.values[ctx.datasetIndex]?.[ctx.dataIndex];
				if (t !== undefined) return `${ctx.dataset?.label ?? ''}: ${t}`;
				return typeof ownLabel === 'function' ? ownLabel.call(this, ctx) : undefined;
			};
		if (texts.extra.length)
			out.footer = function (this: any, items: any[]) {
				const own =
					typeof ownFooter === 'function' ? ownFooter.call(this, items) : undefined;
				const idx = items?.[0]?.dataIndex;
				const lines: string[] = [];
				if (own !== undefined && own !== '')
					lines.push(...(Array.isArray(own) ? own : [own]));
				if (idx !== undefined)
					for (const e of texts.extra) {
						const v = e.values[idx];
						if (v !== undefined) lines.push(e.label ? `${e.label}: ${v}` : v);
					}
				return lines;
			};
		next.plugins.tooltip = {
			...tooltip,
			footerMarginTop: tooltip.footerMarginTop ?? 8,
			footerFont: tooltip.footerFont ?? { weight: 'normal' },
			callbacks: out,
		};
	}

	return next;
}

// ---------------------------------------------------------------- crosshair plugin

interface CrosshairOptions {
	enabled?: boolean;
	color?: string;
	horizontal?: boolean;
}

function crosshairOf(chart: ChartJS): CrosshairOptions | undefined {
	const o = (chart.options as any)?.plugins?.hoverCrosshair;
	return o && typeof o === 'object' && o.enabled ? (o as CrosshairOptions) : undefined;
}

/**
 * Registered once with the other chart.js pieces. A chart without `plugins.hoverCrosshair`
 * in its options is left alone.
 */
export const hoverCrosshairPlugin: Plugin = {
	id: 'hoverCrosshair',
	afterDatasetsDraw(chart: ChartJS) {
		const o = crosshairOf(chart);
		if (!o) return;
		const active: any[] =
			(chart as any).tooltip?.getActiveElements?.() ?? chart.getActiveElements?.() ?? [];
		const el = active?.[0]?.element;
		if (!el) return;
		const { x, y } = el.getProps ? el.getProps(['x', 'y'], true) : el;
		const { ctx, chartArea } = chart;
		ctx.save();
		ctx.strokeStyle = o.color ?? 'rgba(0, 0, 0, 0.45)';
		ctx.lineWidth = 1;
		ctx.setLineDash([4, 4]);
		ctx.beginPath();
		if (o.horizontal) {
			if (!Number.isFinite(y)) return ctx.restore();
			ctx.moveTo(chartArea.left, y);
			ctx.lineTo(chartArea.right, y);
		} else {
			if (!Number.isFinite(x)) return ctx.restore();
			ctx.moveTo(x, chartArea.top);
			ctx.lineTo(x, chartArea.bottom);
		}
		ctx.stroke();
		ctx.restore();
	},
};

// ---------------------------------------------------------------- shaded range plugin

function bandsOf(chart: ChartJS): ShadedRangesPluginOptions | undefined {
	const o = (chart.options as any)?.plugins?.shadedRanges;
	return o && typeof o === 'object' && o.enabled && o.ranges?.length
		? (o as ShadedRangesPluginOptions)
		: undefined;
}

/** The pixel span [start, end] of a range on the index axis, before clipping. */
function bandSpan(
	scale: any,
	r: ShadedRangesPluginOptions['ranges'][number],
	count: number,
): [number, number] | undefined {
	if (scale.type === 'category') {
		const a = scale.getPixelForValue(r.fromIndex);
		const b = scale.getPixelForValue(r.toIndex);
		if (!Number.isFinite(a) || !Number.isFinite(b)) return undefined;
		// A column is one step wide: the band reaches half a step past each end.
		const step =
			count > 1
				? Math.abs(scale.getPixelForValue(1) - scale.getPixelForValue(0))
				: Math.abs(scale.right - scale.left) || Math.abs(scale.bottom - scale.top);
		const lo = Math.min(a, b);
		const hi = Math.max(a, b);
		return [lo - step / 2, hi + step / 2];
	}
	// A value or time axis: the values as given.
	const v = (x: any) => {
		if (!filled(x)) return undefined;
		const n = Number(x);
		if (Number.isFinite(n)) return n;
		const t = Date.parse(String(x));
		return Number.isFinite(t) ? t : undefined;
	};
	const from = v(r.from);
	const to = v(r.to);
	const a = from === undefined ? undefined : scale.getPixelForValue(from);
	const b = to === undefined ? undefined : scale.getPixelForValue(to);
	if (a === undefined && b === undefined) return undefined;
	const start = a ?? b!;
	const end = b ?? a!;
	if (!Number.isFinite(start) || !Number.isFinite(end)) return undefined;
	return [Math.min(start, end), Math.max(start, end)];
}

/**
 * The chart text colour: the theme's, or else the colour the theme's CSS gives the chart
 * (`.comp.compChart`), read from the canvas. The axis colour is not used: it is too light for text.
 */
function bandTextColor(chart: ChartJS, o: ShadedRangesPluginOptions): string {
	if (o.textColor) return o.textColor;
	try {
		const c = (chart as any).canvas;
		const css = c && typeof getComputedStyle === 'function' ? getComputedStyle(c).color : '';
		if (css) return css;
	} catch {
		// No DOM (tests, server): the neutral below.
	}
	return 'rgba(0, 0, 0, 0.6)';
}

/**
 * The surface the chart sits on: the first ancestor of the canvas with a solid background, so a
 * band tag reads as a cut out of the page in the theme's own colours. None found: by the text
 * colour, white under dark text and black under light.
 */
function bandSurface(chart: ChartJS, text: string): string {
	try {
		let el: any = (chart as any).canvas;
		for (let i = 0; el && i < 15; i++, el = el.parentElement) {
			const bg = getComputedStyle(el).backgroundColor;
			const c = parseColor(bg);
			if (c && c[3] >= 0.5) return bg;
		}
	} catch {
		// No DOM (tests, server): by the text colour below.
	}
	return isDark(text) ? '#FFFFFF' : '#000000';
}

function bandRects(
	chart: ChartJS,
	o: ShadedRangesPluginOptions,
): Array<{ x: number; y: number; w: number; h: number; label?: string; fill: string }> {
	const { chartArea } = chart;
	const scale: any = o.horizontal ? chart.scales.y : chart.scales.x;
	if (!scale || !chartArea) return [];
	const count = Array.isArray(chart.data?.labels) ? chart.data.labels.length : 0;
	const text = bandTextColor(chart, o);
	const out: Array<{ x: number; y: number; w: number; h: number; label?: string; fill: string }> =
		[];
	for (const r of o.ranges) {
		const span = bandSpan(scale, r, count);
		if (!span) continue;
		if (o.horizontal) {
			const top = Math.max(span[0], chartArea.top);
			const bottom = Math.min(span[1], chartArea.bottom);
			if (bottom <= top) continue;
			out.push({
				x: chartArea.left,
				y: top,
				w: chartArea.right - chartArea.left,
				h: bottom - top,
				label: r.label,
				fill: r.fill ?? withAlpha(text, r.alpha),
			});
		} else {
			const left = Math.max(span[0], chartArea.left);
			const right = Math.min(span[1], chartArea.right);
			if (right <= left) continue;
			out.push({
				x: left,
				y: chartArea.top,
				w: right - left,
				h: chartArea.bottom - chartArea.top,
				label: r.label,
				fill: r.fill ?? withAlpha(text, r.alpha),
			});
		}
	}
	return out;
}

const TAG_PAD = 8;
const TAG_HEIGHT = 14;

export interface BandTag {
	text: string;
	/** Centre of the tag. */
	cx: number;
	cy: number;
	w: number;
	h: number;
}

/**
 * Where a band's tag goes: centred at the top of the band, then moved left, right, up or down
 * so the whole tag stays inside the chart area (a narrow band at an edge would clip it). A tag
 * wider than the whole area is shortened with an ellipsis; when not even that fits, undefined.
 */
export function fitBandTag(
	label: string,
	band: { x: number; y: number; w: number },
	area: { left: number; right: number; top: number; bottom: number },
	measure: (t: string) => number,
): BandTag | undefined {
	const maxW = area.right - area.left;
	let text = label;
	let w = measure(text) + TAG_PAD;
	if (w > maxW) {
		let cut = label;
		while (cut.length && measure(cut.trimEnd() + '\u2026') + TAG_PAD > maxW)
			cut = cut.slice(0, -1);
		if (!cut.trim()) return undefined;
		text = cut.trimEnd() + '\u2026';
		w = measure(text) + TAG_PAD;
	}
	const h = TAG_HEIGHT;
	const clamp = (v: number, lo: number, hi: number) =>
		hi < lo ? lo : Math.min(Math.max(v, lo), hi);
	const cx = clamp(band.x + band.w / 2, area.left + w / 2, area.right - w / 2);
	const cy = clamp(band.y + 4 + h / 2, area.top + h / 2, area.bottom - h / 2);
	return { text, cx, cy, w, h };
}

/**
 * Registered once with the other chart.js pieces. The bands are filled before the data sets
 * (so bars and lines sit on top of them) and their tags drawn after, so a tall bar never hides
 * one. A chart without `plugins.shadedRanges` in its options is left alone.
 */
export const shadedRangesPlugin: Plugin = {
	id: 'shadedRanges',
	beforeDatasetsDraw(chart: ChartJS) {
		const o = bandsOf(chart);
		if (!o) return;
		const { ctx } = chart;
		ctx.save();
		for (const b of bandRects(chart, o)) {
			ctx.fillStyle = b.fill;
			ctx.fillRect(b.x, b.y, b.w, b.h);
		}
		ctx.restore();
	},
	afterDatasetsDraw(chart: ChartJS) {
		const o = bandsOf(chart);
		if (!o) return;
		const rects = bandRects(chart, o).filter(b => b.label);
		if (!rects.length) return;
		const { ctx } = chart;
		const f: any = (chart.options as any)?.font ?? (chart as any).constructor?.defaults?.font;
		const text = bandTextColor(chart, o);
		const surface = bandSurface(chart, text);
		ctx.save();
		ctx.font = `500 10px ${f?.family || 'sans-serif'}`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		const measure = (t: string) => ctx.measureText(t).width;
		for (const b of rects) {
			const tag = fitBandTag(b.label!, b, chart.chartArea, measure);
			if (!tag) continue;
			ctx.fillStyle = withAlpha(surface, 0.85);
			ctx.fillRect(tag.cx - tag.w / 2, tag.cy - tag.h / 2, tag.w, tag.h);
			ctx.fillStyle = text;
			ctx.fillText(tag.text, tag.cx, tag.cy + 0.5);
		}
		ctx.restore();
	},
};
