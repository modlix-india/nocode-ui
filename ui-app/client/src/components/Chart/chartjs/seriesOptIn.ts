import type { Chart as ChartJS, Plugin } from 'chart.js';
import { parsePositions, withAlpha } from './chartLook';

/**
 * Opt-in series extras for interactive charts (ADZ-2504): a dashed line for chosen data sets,
 * a hover crosshair, a toggle style legend, extra tooltip text from the data rows, and a value
 * axis tick format (prefix, compact numbers).
 *
 * Every one is off unless its property is set. With none set, `applySeriesToData` and
 * `applySeriesToOptions` hand back the very objects they were given, and the crosshair plugin
 * (registered once, like the look plugin) returns at once for a chart whose options carry no
 * `plugins.hoverCrosshair`. So every existing chart draws exactly as before.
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
}

/** Row texts for the tooltip, already lined up with the chart's x positions. */
export interface TooltipTexts {
	/** [data set][x position]; undefined: the plain value. */
	values: Array<Array<string | undefined>>;
	extra: Array<{ label: string; values: Array<string | undefined> }>;
}

export interface SeriesTheme {
	/** Crosshair colour: the theme axis or text colour. */
	lineColor?: string;
	/** Legend text colour, for dimming a hidden series. */
	textColor?: string;
}

export interface SeriesWanted {
	dashed: boolean;
	crosshair: boolean;
	legend: boolean;
	ticks: boolean;
	tooltip: boolean;
}

const DASH = [6, 4];
const LEGEND_DASH = [3, 2];
const DIM = 0.35;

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
		tooltip: hasValuePaths(p) || validExtraLines(p?.tooltipExtraLines).length > 0,
	};
}

export function anySeries(w: SeriesWanted): boolean {
	return w.dashed || w.crosshair || w.legend || w.ticks || w.tooltip;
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
 * data row for data set d (empty: no expression), `extraRows[l]` one per row for extra line l.
 */
export function buildTooltipTexts(
	valueRows: any[][],
	extraLines: TooltipExtraLine[],
	extraRows: any[][],
	rowOf: number[],
): TooltipTexts {
	const align = (rows: any[] | undefined) =>
		rowOf.map(r => (Array.isArray(rows) ? text(rows[r]) : undefined));
	return {
		values: valueRows.map(rows => (rows?.length ? align(rows) : [])),
		extra: extraLines.map((l, i) => ({
			label: String(l.label ?? ''),
			values: align(extraRows[i]),
		})),
	};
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
): any {
	const w = seriesWanted(p);
	if (!w.crosshair && !w.legend && !w.ticks && !(w.tooltip && texts)) return options;
	const next: any = { ...options, plugins: { ...(options?.plugins ?? {}) } };
	const horizontal = options?.indexAxis === 'y';

	if (w.crosshair) {
		next.interaction = {
			...(options?.interaction ?? {}),
			mode: 'index',
			intersect: false,
			axis: horizontal ? 'y' : 'x',
		};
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

	if (w.tooltip && texts) {
		const tooltip = options?.plugins?.tooltip ?? {};
		const callbacks = tooltip.callbacks ?? {};
		const ownLabel = callbacks.label;
		const ownFooter = callbacks.footer;
		const hasValues = texts.values.some(v => v.some(t => t !== undefined));
		const out: any = { ...callbacks };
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
