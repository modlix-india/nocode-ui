import { formatMeasure, labelOf, toNumber, FormatOptions, currencyOf } from './reportFormat';
import { Axes, chartAxes, CMP_SUFFIX, OTHER_KEY, trendLine } from './reportTransform';
import {
	Bucket,
	ReportCatalog,
	ReportColumn,
	ReportSpec,
	ReportStyle,
	ReportSuccess,
	ReportView,
	ViewType,
} from './reportTypes';

/**
 * Turns a runner output (after the client transforms) into a chart.js config for every P1a
 * canvas view. Pure, so it is tested without a canvas.
 *
 * Colours come from the theme (`Theme.chart{Scheme}DataColor1..12`, the variables the Chart
 * component paints with) and are passed in already resolved, with the text and grid colours
 * read from the widget's own theme variables. Nothing here names a colour.
 */

export interface ChartTheme {
	palette: string[];
	text: string;
	muted: string;
	grid: string;
	/** The card background, for labels drawn inside coloured marks. */
	surface: string;
	font?: string;
	/** The theme's chart look (`Theme.reportChartLook`); empty or `default`: drawn as before. */
	look?: string;
	/** `Theme.reportPaletteSpread`: false takes the palette in order instead of spreading it. */
	spread?: boolean;
}

export interface ReportChartConfig {
	type: 'bar' | 'line' | 'pie' | 'doughnut' | 'scatter' | 'matrix' | 'treemap';
	data: { labels: string[]; datasets: any[] };
	options: any;
	/** Which lazy plugins and chart types the config needs (Chart/chartjs/lazyPlugins.ts). */
	needs: ChartNeeds;
}

export interface ChartNeeds {
	dataLabels: boolean;
	annotation: boolean;
	zoom?: boolean;
	matrix?: boolean;
	treemap?: boolean;
}

export interface ChartBuildOptions {
	locale?: string;
	/** Catalog default currency. */
	currency?: string;
	/** Smaller fonts, thinner marks (density compact, or a small tile). */
	compact?: boolean;
	/** Zoom and pan on the X axis (time charts, chartjs-plugin-zoom). */
	zoom?: boolean;
	/** The run compared periods: draw `<m>_cmp` as a ghost series named with this label. */
	compareLabel?: string;
	/** ADZ-2744: leave out a series with no value in any row (the source's `dropEmptySeries`). */
	dropEmptySeries?: boolean;
	/**
	 * ADZ-2815: per dimension key, every value it can take, in a fixed order (seriesKeysOf). A
	 * series or slice of a known value keeps its colour however many of them the rows hold
	 * (Meta stays Meta's colour when it is the only platform picked).
	 */
	seriesKeys?: Record<string, string[]>;
}

/**
 * ADZ-2815: for each group by of the spec whose catalog field lists its values (inline `labels`,
 * such as platform: META, GOOGLE), those values in a fixed (sorted) order, by the group's key.
 */
export function seriesKeysOf(
	spec: ReportSpec | undefined,
	catalog: ReportCatalog | undefined,
): Record<string, string[]> | undefined {
	const fields = catalog?.sources?.[spec?.source ?? '']?.fields;
	if (!spec?.groupBy?.length || !fields) return undefined;
	const out: Record<string, string[]> = {};
	for (const g of spec.groupBy) {
		const labels = fields[g.field]?.labels;
		if (g.bucket || !labels) continue;
		const keys = Object.keys(labels).sort();
		if (keys.length) out[g.as || g.field] = keys;
	}
	return Object.keys(out).length ? out : undefined;
}

/** A colour for a series or slice value: by its place among the known values when it is one. */
function keyedColor(
	theme: ChartTheme,
	style: ReportStyle | undefined,
	known: string[] | undefined,
	value: string,
	i: number,
	count: number,
): string {
	const at = known ? known.indexOf(value) : -1;
	return at >= 0
		? colorFor(theme, style, value, at, known!.length)
		: colorFor(theme, style, value, i, count);
}

const DAY_MS = 86400000;
const MONTH_SHORT = [
	'Jan',
	'Feb',
	'Mar',
	'Apr',
	'May',
	'Jun',
	'Jul',
	'Aug',
	'Sep',
	'Oct',
	'Nov',
	'Dec',
];

function isoDay(v: any): number | undefined {
	const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ''));
	return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
}

/**
 * ADZ-2815: the bucket of a run of dates (YYYY-MM-DD), from the usual gap between them: a function
 * source may pick its own grain (by day for a month, by month for a year). One date or none: DAY.
 */
export function datesGrain(values: any[]): Bucket {
	const days = values
		.map(isoDay)
		.filter((n): n is number => n !== undefined)
		.sort((a, b) => a - b);
	const gaps: number[] = [];
	for (let i = 1; i < days.length; i++)
		if (days[i] > days[i - 1]) gaps.push((days[i] - days[i - 1]) / DAY_MS);
	if (!gaps.length) return 'DAY';
	gaps.sort((a, b) => a - b);
	const g = gaps[Math.floor(gaps.length / 2)];
	if (g >= 300) return 'YEAR';
	if (g >= 80) return 'QUARTER';
	if (g >= 26) return 'MONTH';
	if (g >= 5) return 'WEEK';
	return 'DAY';
}

/**
 * ADZ-2815: a date as the runner words a bucket's start ("17 Nov", "Week of 17 Nov", "Nov 2026",
 * "Q4 2026", "2026"), so every chart writes its dates one way. Not a date: as it is.
 */
export function bucketLabel(v: any, grain: Bucket): string {
	const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ''));
	if (!m) return v === null || v === undefined ? '' : String(v);
	const y = m[1];
	const mo = Number(m[2]);
	const d = Number(m[3]);
	if (mo < 1 || mo > 12) return String(v);
	const mon = MONTH_SHORT[mo - 1];
	switch (grain) {
		case 'YEAR':
			return y;
		case 'QUARTER':
			return `Q${Math.floor((mo - 1) / 3) + 1} ${y}`;
		case 'MONTH':
			return `${mon} ${y}`;
		case 'WEEK':
			return `Week of ${d} ${mon}`;
		default:
			return `${d} ${mon}`;
	}
}

/**
 * ADZ-2815: a date axis the runner gave no labels for (a function source's `day`) is worded like
 * the runner's own bucket labels, by the bucket the column names or the rows show, instead of
 * ISO dates beside "5 Oct" on the next chart.
 */
function withDateLabels(out: ReportSuccess, view: ReportView): ReportSuccess {
	const x = chartAxes(out, view).x;
	const rows = out.rows ?? [];
	if (!x || !rows.length || (x.kind !== 'DATE' && x.format !== 'DATE')) return out;
	const lk = `${x.key}_label`;
	if (rows.some(r => r?.[lk] !== undefined && r?.[lk] !== null && r?.[lk] !== '')) return out;
	if (!rows.some(r => isoDay(r?.[x.key]) !== undefined)) return out;
	const named = (x as any).bucket as Bucket | undefined;
	const grain = named ?? datesGrain(rows.map(r => r?.[x.key]));
	return { ...out, rows: rows.map(r => ({ ...r, [lk]: bucketLabel(r?.[x.key], grain) })) };
}

/** Every number a dataset draws (a floating bar's two ends, a point's y). */
function drawnNumbers(d: any): number[] {
	const out: number[] = [];
	for (const v of d?.data ?? []) {
		const parts = Array.isArray(v) ? v : v && typeof v === 'object' ? [v.y] : [v];
		for (const p of parts) if (typeof p === 'number' && Number.isFinite(p)) out.push(p);
	}
	return out;
}

/**
 * ADZ-2815: value axis ticks that never repeat a label (₹1, ₹1, ₹0, ₹0 on an empty or tiny chart).
 * The step is rounded to the decimals the widget shows, or to whole numbers when every value drawn
 * on the axis is whole (counts, an empty chart); a label equal to the one below it is left out.
 */
function uniqueTicks(ticks: any, axisData: any[], style: ReportStyle, t: ViewType): any {
	const out = { ...ticks };
	if (!style.logScale && t !== 'STACKED_BAR_100') {
		const nf = style.numberFormat;
		const dec =
			nf?.decimals !== undefined && Number.isFinite(nf.decimals)
				? Math.max(0, Math.min(4, Math.round(nf.decimals)))
				: undefined;
		const whole = axisData.every(d => drawnNumbers(d).every(n => Number.isInteger(n)));
		const precision =
			nf?.style === 'percent'
				? dec !== undefined
					? dec + 2
					: undefined
				: (dec ?? (whole ? 0 : undefined));
		if (precision !== undefined) out.precision = precision;
	}
	const label = ticks.callback;
	if (typeof label === 'function')
		out.callback = function (this: any, v: any, i: number, all: any[]) {
			const s = label.call(this, v, i, all);
			if (i > 0 && all?.[i - 1] && label.call(this, all[i - 1].value, i - 1, all) === s)
				return null;
			return s;
		};
	return out;
}

export function withAlpha(color: string, alpha: number): string {
	const c = (color ?? '').trim();
	const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c);
	if (hex) {
		let h = hex[1];
		if (h.length === 3)
			h = h
				.split('')
				.map(x => x + x)
				.join('');
		const r = Number.parseInt(h.slice(0, 2), 16);
		const g = Number.parseInt(h.slice(2, 4), 16);
		const b = Number.parseInt(h.slice(4, 6), 16);
		return `rgba(${r}, ${g}, ${b}, ${alpha})`;
	}
	const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(c);
	if (rgb) return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${alpha})`;
	return c;
}

/**
 * A palette colour, honouring `style.seriesColors` ({measureOrSeries: paletteIndex}).
 * With `count` (how many series or slices share the chart) the picks are spread across the
 * palette rather than taken side by side: theme palettes run in families (several blues, then
 * reds), so neighbours look alike.
 */
export function colorFor(
	theme: ChartTheme,
	style: ReportStyle | undefined,
	key: string | undefined,
	i: number,
	count?: number,
): string {
	const p = theme.palette.filter(Boolean);
	if (!p.length) return theme.text;
	const pick = key !== undefined ? style?.seriesColors?.[key] : undefined;
	let idx = i;
	if (Number.isFinite(pick)) idx = Number(pick);
	else if (theme.spread !== false && count && count > 1 && count <= p.length)
		idx = Math.floor((i * p.length) / count);
	return p[((idx % p.length) + p.length) % p.length];
}

/** Long category labels are cut on the axis; the tooltip title keeps the full text. */
export const AXIS_LABEL_MAX = 18;
export function shortLabel(v: any): string {
	const s = v === null || v === undefined ? '' : String(v);
	return s.length > AXIS_LABEL_MAX ? s.slice(0, AXIS_LABEL_MAX - 1) + '\u2026' : s;
}

function num(v: any): number | null {
	const n = toNumber(v);
	return n === undefined ? null : n;
}

function niceCeil(v: number): number {
	if (!Number.isFinite(v) || v <= 0) return 1;
	const p = Math.pow(10, Math.floor(Math.log10(v)));
	for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
	return 10 * p;
}

/** BULLET / GAUGE target: a number, or a measure key read from the (single) row. */
export function targetValue(
	style: ReportStyle | undefined,
	row: Record<string, any> | undefined,
): number | undefined {
	const t = style?.target;
	if (t === undefined || t === null || t === '') return undefined;
	if (typeof t === 'number') return t;
	const asNum = toNumber(t);
	if (asNum !== undefined) return asNum;
	return toNumber(row?.[t]);
}

/** Gauge: the value and the scale end (target, else a round number above the value). */
export function gaugeParts(out: ReportSuccess, view: ReportView) {
	const { ys } = chartAxes(out, view);
	const row = out.rows[0] ?? {};
	const m = ys[0];
	// The runner leaves a null value out of the row: missing is "no value", drawn as empty.
	const raw = m ? toNumber(row[m.key]) : undefined;
	const value = raw ?? 0;
	const target = targetValue(view.style, row);
	const max = target && target > 0 ? Math.max(target, value) : niceCeil(value);
	return { value, max, target, column: m, row, missing: raw === undefined };
}

interface Pivot {
	labels: string[];
	xKeys: string[];
	sKeys: string[];
	sLabels: string[];
	cell: Map<string, Record<string, any>>;
}

function pivot(rows: Array<Record<string, any>>, x: ReportColumn, series: ReportColumn): Pivot {
	const xKeys: string[] = [];
	const xLabel = new Map<string, string>();
	const sKeys: string[] = [];
	const sLabel = new Map<string, string>();
	const cell = new Map<string, Record<string, any>>();
	for (const r of rows) {
		const xk = String(r[x.key]);
		const sk = String(r[series.key]);
		if (!xLabel.has(xk)) {
			xKeys.push(xk);
			xLabel.set(xk, labelOf(r, x.key));
		}
		if (!sLabel.has(sk)) {
			sKeys.push(sk);
			sLabel.set(sk, labelOf(r, series.key));
		}
		cell.set(xk + '\u0000' + sk, r);
	}
	return {
		labels: xKeys.map(k => xLabel.get(k)!),
		xKeys,
		sKeys,
		sLabels: sKeys.map(k => sLabel.get(k)!),
		cell,
	};
}

const BAR_FAMILY = new Set<ViewType>([
	'BAR',
	'HBAR',
	'GROUPED_BAR',
	'STACKED_BAR',
	'STACKED_BAR_100',
	'LOLLIPOP',
	'FUNNEL',
	'COMBO',
	'WATERFALL',
]);
const LINE_FAMILY = new Set<ViewType>(['LINE', 'SMOOTH_LINE', 'STEP_LINE', 'AREA', 'STACKED_AREA']);

function lineDataset(t: ViewType, color: string, style: ReportStyle | undefined, n: number) {
	const area = t === 'AREA' || t === 'STACKED_AREA' || !!style?.fill;
	return {
		type: 'line',
		borderColor: color,
		backgroundColor: area ? withAlpha(color, 0.2) : color,
		fill: area ? (t === 'STACKED_AREA' ? 'stack' : 'origin') : false,
		tension: t === 'SMOOTH_LINE' ? 0.4 : t === 'STEP_LINE' ? 0 : 0.2,
		stepped: t === 'STEP_LINE' ? 'middle' : false,
		pointRadius: n > 40 ? 0 : 3,
		pointHoverRadius: 5,
		borderWidth: 2,
	};
}

function barDataset(color: string, compact: boolean) {
	return {
		type: 'bar',
		backgroundColor: color,
		borderColor: color,
		borderRadius: compact ? 2 : 4,
		maxBarThickness: compact ? 28 : 48,
	};
}

/** Data label placement for chartjs-plugin-datalabels. */
export function dataLabelOptions(
	position: ReportStyle['dataLabels'],
	theme: ChartTheme,
	format: (v: any, ctx: any) => string,
	radial: boolean,
): any {
	if (!position || position === 'off') return { display: false };
	const base = {
		display: 'auto',
		clamp: true,
		font: { size: 11, weight: 600 },
		formatter: (v: any, ctx: any) => {
			// A floating bar (waterfall) is [start, end]: its label is the change.
			const raw = Array.isArray(v)
				? (toNumber(v[1]) ?? 0) - (toNumber(v[0]) ?? 0)
				: v && typeof v === 'object' && 'y' in v
					? v.y
					: v;
			return raw === null || raw === undefined ? '' : format(raw, ctx);
		},
	};
	if (position === 'inside')
		return { ...base, anchor: 'center', align: 'center', color: theme.surface };
	if (position === 'end')
		return { ...base, anchor: 'end', align: 'start', color: theme.surface, offset: 2 };
	return {
		...base,
		anchor: 'end',
		align: radial ? 'end' : 'end',
		offset: radial ? 6 : 2,
		color: theme.text,
	};
}

/** Reference lines for chartjs-plugin-annotation, on the value axis of their measure. */
export function referenceLineAnnotations(
	lines: ReportStyle['referenceLines'],
	theme: ChartTheme,
	valueAxis: string,
	axisOf: (measure?: string) => string,
	format: (v: number, measure?: string) => string,
): Record<string, any> {
	const out: Record<string, any> = {};
	(lines ?? []).forEach((l, i) => {
		const v = toNumber(l?.value);
		if (v === undefined) return;
		const scaleID = l.measure ? axisOf(l.measure) : valueAxis;
		out[`ref${i}`] = {
			type: 'line',
			scaleID,
			value: v,
			borderColor: theme.muted,
			borderWidth: 1.5,
			borderDash: [6, 4],
			label: {
				display: true,
				content: `${l.label ? l.label + ': ' : ''}${format(v, l.measure)}`,
				position: 'end',
				backgroundColor: theme.surface,
				color: theme.text,
				font: { size: 11 },
				padding: 3,
			},
		};
	});
	return out;
}

export function buildChartConfig(
	given: ReportSuccess,
	view: ReportView,
	theme: ChartTheme,
	opts?: ChartBuildOptions,
): ReportChartConfig {
	const out = withDateLabels(given, view);
	const t = view.type;
	const style = view.style ?? {};
	const compact = !!opts?.compact || style.density === 'compact';
	const axes: Axes = chartAxes(out, view);
	const { x, ys, series } = axes;
	const rows = out.rows ?? [];
	const fmtOpts: FormatOptions = {
		locale: opts?.locale,
		currency: opts?.currency,
		numberFormat: style.numberFormat,
	};
	const colByKey = new Map(out.columns.map(c => [c.key, c]));
	const fmt = (
		col: ReportColumn | undefined,
		v: any,
		row?: Record<string, any>,
		compactAxis = false,
	) =>
		formatMeasure(
			v,
			col,
			row,
			compactAxis && !style.numberFormat ? { ...fmtOpts, compact: true } : fmtOpts,
		);

	const radial = t === 'PIE' || t === 'DOUGHNUT' || t === 'GAUGE';
	if ((t === 'HEATMAP' || t === 'TREEMAP') && x && ys.length)
		return t === 'HEATMAP'
			? heatmapConfig(out, axes, style, theme, compact, fmt)
			: treemapConfig(out, axes, style, theme, compact, fmt);
	let type: ReportChartConfig['type'] = 'bar';
	if (LINE_FAMILY.has(t)) type = 'line';
	else if (t === 'PIE') type = 'pie';
	else if (t === 'DOUGHNUT' || t === 'GAUGE') type = 'doughnut';
	else if (t === 'SCATTER') type = 'scatter';
	// ADZ-2651: a LINE view whose style names bar series draws those as columns on the left axis and
	// the other measures as lines on the right axis (the runner's COMBO takes exactly 2 measures).
	const barKeys = new Set<string>(t === 'LINE' && !series ? (style.barSeries ?? []) : []);
	const mixed = barKeys.size > 0 && ys.some(m => barKeys.has(m.key));
	if (mixed) type = 'bar';

	let labels: string[] = [];
	let datasets: any[] = [];
	const needs: ChartNeeds = {
		dataLabels: !!style.dataLabels && style.dataLabels !== 'off',
		annotation: false,
	};

	if (t === 'GAUGE') {
		const g = gaugeParts(out, view);
		datasets = [
			{
				label: g.column?.label ?? g.column?.key ?? '',
				data: [g.value, Math.max(0, g.max - g.value)],
				backgroundColor: [colorFor(theme, style, g.column?.key, 0), theme.grid],
				borderWidth: 0,
				circumference: 180,
				rotation: 270,
				cutout: '72%',
				_column: g.column,
				_rows: [g.row, g.row],
			},
		];
		labels = [g.column?.label ?? '', ''];
		const options = baseOptions(theme, true, compact);
		options.plugins.legend.display = false;
		options.plugins.tooltip = { enabled: false };
		options.plugins.datalabels = { display: false };
		return {
			type,
			data: { labels, datasets },
			options,
			needs: { dataLabels: false, annotation: false },
		};
	}

	if (!ys.length || (!x && t !== 'SCATTER')) {
		return {
			type,
			data: { labels, datasets },
			options: baseOptions(theme, radial, compact),
			needs,
		};
	}

	if (t === 'FUNNEL') return funnelConfig(out, axes, style, theme, compact, fmt);

	if (t === 'PIE' || t === 'DOUGHNUT') {
		const m = ys[0];
		labels = rows.map(r => labelOf(r, x!.key));
		datasets = [
			{
				label: m.label ?? m.key,
				data: rows.map(r => num(r[m.key])),
				backgroundColor: rows.map((r, i) =>
					keyedColor(
						theme,
						style,
						opts?.seriesKeys?.[x!.key],
						String(r[x!.key]),
						i,
						rows.length,
					),
				),
				borderColor: theme.surface,
				borderWidth: 1,
				_column: m,
				_rows: rows,
				_xKeys: rows.map(r => r[x!.key]),
			},
		];
	} else if (t === 'SCATTER') {
		const [mx, my] = ys;
		const groups = series ? pivot(rows, x ?? series, series) : undefined;
		const point = (r: Record<string, any>) => ({
			x: num(r[mx.key]),
			y: num(r[my?.key ?? mx.key]),
		});
		if (groups && series) {
			datasets = groups.sKeys.map((sk, i) => {
				const rs = rows.filter(r => String(r[series.key]) === sk);
				const c = keyedColor(
					theme,
					style,
					opts?.seriesKeys?.[series.key],
					sk,
					i,
					groups.sKeys.length,
				);
				return {
					label: groups.sLabels[i],
					data: rs.map(point),
					backgroundColor: c,
					borderColor: c,
					pointRadius: compact ? 3 : 5,
					_rows: rs,
					_column: my ?? mx,
				};
			});
		} else {
			const c = colorFor(theme, style, my?.key, 0);
			datasets = [
				{
					label: `${mx.label ?? mx.key} / ${my?.label ?? my?.key ?? ''}`,
					data: rows.map(point),
					backgroundColor: c,
					borderColor: c,
					pointRadius: compact ? 3 : 5,
					_rows: rows,
					_column: my ?? mx,
				},
			];
		}
	} else if (series && (ys.length === 1 || t.startsWith('STACKED') || t === 'GROUPED_BAR')) {
		// Pivot: one dataset per series value, X in first-seen order.
		const m = ys[0];
		const p = pivot(rows, x!, series);
		labels = p.labels;
		let values = p.sKeys.map(sk =>
			p.xKeys.map(xk => {
				const r = p.cell.get(xk + '\u0000' + sk);
				return r ? num(r[m.key]) : null;
			}),
		);
		if (t === 'STACKED_BAR_100') {
			const totals = p.xKeys.map((_, xi) =>
				values.reduce((a, s) => a + Math.abs(s[xi] ?? 0), 0),
			);
			values = values.map(s =>
				s.map((v, xi) => (v === null || !totals[xi] ? null : (100 * v) / totals[xi])),
			);
		}
		datasets = p.sKeys.map((sk, i) => {
			const color = keyedColor(
				theme,
				style,
				opts?.seriesKeys?.[series.key],
				sk,
				i,
				p.sKeys.length,
			);
			const rs = p.xKeys.map(xk => p.cell.get(xk + '\u0000' + sk) ?? { [series.key]: sk });
			const shape =
				type === 'line'
					? lineDataset(t, color, style, labels.length)
					: barDataset(color, compact);
			return {
				...shape,
				label: p.sLabels[i],
				data: values[i],
				_column: t === 'STACKED_BAR_100' ? { ...m, format: 'PERCENT' } : m,
				_rawColumn: m,
				_rows: rs,
				_seriesKey: sk,
				_xKeys: p.xKeys,
			};
		});
	} else if (t === 'WATERFALL') {
		const m = ys[0];
		let acc = 0;
		const ranges: Array<[number, number]> = [];
		const colors: string[] = [];
		const up = colorFor(theme, style, 'increase', 0, 2);
		const down = colorFor(theme, style, 'decrease', 1, 2);
		for (const r of rows) {
			const v = num(r[m.key]) ?? 0;
			ranges.push([acc, acc + v]);
			colors.push(v < 0 ? down : up);
			acc += v;
		}
		const totalRow = { [x!.key]: OTHER_KEY, [`${x!.key}_label`]: 'Total', [m.key]: acc };
		ranges.push([0, acc]);
		colors.push(theme.muted || up);
		labels = [...rows.map(r => labelOf(r, x!.key)), 'Total'];
		datasets = [
			{
				...barDataset(up, compact),
				label: m.label ?? m.key,
				data: ranges,
				backgroundColor: colors,
				borderColor: colors,
				borderSkipped: false,
				_column: m,
				_rows: [...rows, totalRow],
				_xKeys: [...rows.map(r => r[x!.key]), OTHER_KEY],
				_waterfall: true,
			},
		];
	} else {
		const rs = rows;
		labels = rs.map(r => labelOf(r, x!.key));
		const formats = new Set(ys.map(m => m.format ?? 'NUMBER'));
		const twoAxes =
			t === 'COMBO' ||
			mixed ||
			(ys.length > 1 && formats.size > 1 && !t.startsWith('STACKED'));
		datasets = ys.map((m, i) => {
			const color = colorFor(theme, style, m.key, i, ys.length);
			const asLine = mixed
				? !barKeys.has(m.key)
				: type === 'line' || (t === 'COMBO' && i > 0);
			let shape: any = asLine
				? lineDataset(type === 'line' ? t : 'LINE', color, style, labels.length)
				: barDataset(color, compact);
			if (t === 'LOLLIPOP') shape = { ...shape, maxBarThickness: 3, borderRadius: 0 };
			const onSecond = mixed
				? asLine
				: twoAxes &&
					i > 0 &&
					(t === 'COMBO' || (m.format ?? 'NUMBER') !== (ys[0].format ?? 'NUMBER'));
			return {
				...shape,
				label: m.label ?? m.key,
				data: rs.map(r => num(r[m.key])),
				_column: m,
				_rows: rs,
				_xKeys: rs.map(r => r[x!.key]),
				...(onSecond ? { yAxisID: 'y1' } : {}),
				// Combo: the line is drawn over the bars. Elsewhere the legend keeps the y order.
				...(t === 'COMBO' || mixed ? { order: asLine ? 0 : 1 } : {}),
			};
		});
		if (t === 'LOLLIPOP') {
			datasets.push(
				...ys.map((m, i) => {
					const color = colorFor(theme, style, m.key, i, ys.length);
					return {
						type: 'line',
						label: m.label ?? m.key,
						data: rs.map(r => num(r[m.key])),
						showLine: false,
						pointRadius: compact ? 4 : 6,
						pointHoverRadius: 7,
						backgroundColor: color,
						borderColor: color,
						_column: m,
						_rows: rs,
						_xKeys: rs.map(r => r[x!.key]),
						_marker: true,
					};
				}),
			);
		}
	}

	// After the colours are given, so the series that stay keep theirs.
	if (opts?.dropEmptySeries && !radial && t !== 'SCATTER' && t !== 'WATERFALL')
		datasets = datasets.filter(d => d.data.some((v: any) => v !== null && v !== undefined));

	if (opts?.compareLabel && !radial && t !== 'SCATTER' && t !== 'WATERFALL')
		datasets.push(...ghostDatasets(datasets, series, opts.compareLabel, labels.length));

	if (style.trendLine && !radial && t !== 'SCATTER' && datasets[0]) {
		const first = datasets[0];
		datasets.push({
			type: 'line',
			label: `Trend (${first.label})`,
			data: trendLine(first.data),
			borderColor: theme.muted,
			backgroundColor: theme.muted,
			borderDash: [4, 4],
			borderWidth: 1.5,
			pointRadius: 0,
			pointHoverRadius: 0,
			fill: false,
			tension: 0,
			yAxisID: first.yAxisID,
			_column: first._column,
			_trend: true,
			datalabels: { display: false },
		});
	}

	const options = baseOptions(theme, radial, compact);
	// HBAR lies down by nature; "swap axes" turns any bar or line view over.
	const natural = t === 'HBAR';
	const swappable = (BAR_FAMILY.has(t) || LINE_FAMILY.has(t)) && t !== 'COMBO';
	const horizontal = natural !== (swappable && !!style.swapAxes);
	if (horizontal) {
		options.indexAxis = 'y';
		// Index mode reads the pointer along x by default; a lying-down chart must read along y,
		// or the tooltip shows the row whose bar spans the pointer's x (LZT-2953).
		if (options.interaction) options.interaction.axis = 'y';
	}

	// Tooltips list every measure of the row, also the ones not drawn.
	const allMeasures = out.columns.filter(c => c.kind === 'MEASURE' && !c.hidden);
	options.plugins.tooltip = {
		callbacks: {
			label: (ctx: any) => {
				const ds = ctx.dataset ?? {};
				const row = ds._rows?.[ctx.dataIndex];
				let raw = t === 'SCATTER' ? ctx.raw?.y : ctx.raw;
				if (Array.isArray(raw)) raw = (toNumber(raw[1]) ?? 0) - (toNumber(raw[0]) ?? 0);
				const v = fmt(ds._column, raw, row);
				if (t === 'STACKED_BAR_100' && ds._rawColumn && row)
					return `${ds.label}: ${v} (${fmt(ds._rawColumn, row[ds._rawColumn.key], row)})`;
				return radial ? `${ctx.label}: ${v}` : `${ds.label}: ${v}`;
			},
			afterBody: (items: any[]) => {
				const first = items?.[0];
				if (!first || series) return [];
				const ds = first.dataset ?? {};
				const row = ds._rows?.[first.dataIndex];
				if (!row) return [];
				const drawn = new Set(
					(first.chart?.data?.datasets ?? [])
						.map((d: any) => d._column?.key)
						.filter(Boolean),
				);
				return allMeasures
					.filter(c => !drawn.has(c.key))
					.map(c => `${c.label ?? c.key}: ${fmt(c, row[c.key], row)}`);
			},
		},
	};

	const legend = style.legend;
	// ADZ-2815: a chart split by a dimension names its series even when one is left (one platform).
	const drawnSets = datasets.filter(d => !d._marker && !d._trend).length;
	options.plugins.legend.display =
		legend === 'none'
			? false
			: radial ||
				datasets.filter(d => !d._marker).length > 1 ||
				(!!series && t !== 'SCATTER' && drawnSets === 1);
	if (legend && legend !== 'none') options.plugins.legend.position = legend;
	if (t === 'LOLLIPOP')
		options.plugins.legend.labels.filter = (item: any, data: any) =>
			!data.datasets[item.datasetIndex]?._marker;

	const valueAxis = horizontal ? 'x' : 'y';
	const catAxis = horizontal ? 'y' : 'x';
	const firstCol = datasets[0]?._column ?? ys[0];

	if (needs.dataLabels) {
		options.plugins.datalabels = dataLabelOptions(
			style.dataLabels,
			theme,
			(v, ctx) => {
				const ds = ctx?.dataset ?? {};
				if (ds._trend) return '';
				return fmt(ds._column ?? firstCol, v, ds._rows?.[ctx?.dataIndex], true);
			},
			radial,
		);
	} else {
		options.plugins.datalabels = { display: false };
	}

	if (!radial) {
		const grid = style.gridlines ?? 'y';
		const showValueGrid = grid === 'both' || grid === (horizontal ? 'x' : 'y');
		const showCatGrid = grid === 'both' || grid === (horizontal ? 'y' : 'x');
		const stacked = t === 'STACKED_BAR' || t === 'STACKED_BAR_100' || t === 'STACKED_AREA';
		const tickFmt = (col: ReportColumn | undefined) => (v: any) =>
			fmt(
				col,
				v,
				col?.format === 'MONEY' ? { currency: currencyOf(col, rows[0]) } : undefined,
				true,
			);
		const font = { size: compact ? 10 : 12 };
		const catScale: any =
			t === 'SCATTER'
				? {
						type: 'linear',
						ticks: { color: theme.muted, font, callback: tickFmt(ys[0]) },
						grid: { display: showCatGrid, color: theme.grid },
						border: { color: theme.grid },
						...(style.xTitle
							? { title: { display: true, text: style.xTitle, color: theme.muted } }
							: {}),
					}
				: {
						stacked,
						ticks: {
							color: theme.muted,
							font,
							autoSkip: true,
							maxRotation: 45,
							callback(this: any, v: any) {
								return shortLabel(
									this?.getLabelForValue ? this.getLabelForValue(v) : v,
								);
							},
						},
						grid: { display: showCatGrid, color: theme.grid },
						border: { color: theme.grid },
						...(style.xTitle
							? { title: { display: true, text: style.xTitle, color: theme.muted } }
							: {}),
					};
		const valueScale: any = {
			type: style.logScale ? 'logarithmic' : 'linear',
			stacked,
			beginAtZero: style.logScale ? false : style.beginAtZero !== false,
			...(t === 'STACKED_BAR_100' ? { max: 100 } : {}),
			// Labels drawn past the end of a bar need room, or the longest bar's label is cut off.
			...(needs.dataLabels && style.dataLabels === 'outside' && t !== 'STACKED_BAR_100'
				? { grace: '10%' }
				: {}),
			ticks: uniqueTicks(
				{
					color: theme.muted,
					font,
					callback: tickFmt(t === 'SCATTER' ? (ys[1] ?? ys[0]) : firstCol),
				},
				datasets.filter(d => d.yAxisID !== 'y1' && !d._trend),
				style,
				t,
			),
			grid: { display: showValueGrid, color: theme.grid },
			border: { display: false },
			...(style.yTitle
				? { title: { display: true, text: style.yTitle, color: theme.muted } }
				: {}),
		};
		options.scales = horizontal
			? { [catAxis]: catScale, [valueAxis]: valueScale }
			: { x: catScale, y: valueScale };
		const second = datasets.find(d => d.yAxisID === 'y1' && !d._trend);
		if (second) {
			// The second value axis: on the right of a vertical chart, along the top of a
			// horizontal one (so a count is not flattened against an amount).
			const id = horizontal ? 'x1' : 'y1';
			options.scales[id] = {
				type: style.logScale ? 'logarithmic' : 'linear',
				position: horizontal ? 'top' : 'right',
				beginAtZero: style.logScale ? false : style.beginAtZero !== false,
				ticks: uniqueTicks(
					{ color: theme.muted, font, callback: tickFmt(second._column) },
					datasets.filter(d => d.yAxisID === 'y1' && !d._trend),
					style,
					t,
				),
				grid: { display: false },
				border: { display: false },
			};
			if (horizontal)
				datasets.forEach(d => {
					if (d.yAxisID === 'y1') d.xAxisID = 'x1';
					delete d.yAxisID;
				});
		}
		const lines = style.referenceLines?.filter(l => toNumber(l?.value) !== undefined) ?? [];
		if (lines.length) {
			needs.annotation = true;
			const axisOf = (measure?: string) => {
				const ds = datasets.find(d => d._column?.key === measure);
				if (ds?.yAxisID === 'y1') return 'y1';
				return ds?.xAxisID === 'x1' ? 'x1' : valueAxis;
			};
			options.plugins.annotation = {
				annotations: referenceLineAnnotations(
					lines,
					theme,
					valueAxis,
					axisOf,
					(v, measure) =>
						fmt(measure ? colByKey.get(measure) : firstCol, v, rows[0], true),
				),
			};
		}
	}

	if (opts?.zoom && !radial && t !== 'SCATTER' && labels.length > 2) {
		needs.zoom = true;
		options.plugins.zoom = zoomOptions(horizontal ? 'y' : 'x');
	}

	return { type, data: { labels, datasets }, options, needs };
}

/**
 * Zoom and pan along the category axis (chartjs-plugin-zoom 2.2): Ctrl + wheel or pinch zooms;
 * pan starts off and is switched on once zoomed (ReportChart), so a finger on a phone still
 * scrolls the page over an unzoomed chart.
 */
export function zoomOptions(mode: 'x' | 'y') {
	return {
		limits: { [mode]: { minRange: 2 } },
		pan: { enabled: false, mode },
		zoom: {
			wheel: { enabled: true, modifierKey: 'ctrl' },
			pinch: { enabled: true },
			mode,
		},
	};
}

/**
 * Compare (CONTRACT 8.3): one ghost series per drawn measure that has `<m>_cmp` values, in a
 * faded version of the measure's colour (dashed for lines), named "<measure> (<period>)".
 * A pivot (one dataset per series value) gets none: twice the series would not read.
 */
export function ghostDatasets(
	datasets: any[],
	series: ReportColumn | undefined,
	compareLabel: string,
	n: number,
): any[] {
	if (series && datasets.some(d => d._seriesKey !== undefined)) return [];
	const out: any[] = [];
	for (const d of datasets) {
		if (d._marker || d._trend || d._ghost || !d._column || !Array.isArray(d._rows)) continue;
		const ck = d._column.key + CMP_SUFFIX;
		if (!d._rows.some((r: any) => r?.[ck] !== undefined)) continue;
		const color = Array.isArray(d.borderColor) ? d.borderColor[0] : d.borderColor;
		const line = d.type === 'line';
		out.push({
			...d,
			label: `${d.label} (${compareLabel.toLowerCase()})`,
			data: d._rows.slice(0, n).map((r: any) => num(r?.[ck])),
			backgroundColor: line ? withAlpha(color, 0.12) : withAlpha(color, 0.3),
			borderColor: withAlpha(color, line ? 0.55 : 0.5),
			...(line ? { borderDash: [5, 4], pointRadius: 0, fill: false } : {}),
			_column: { ...d._column, key: ck },
			_ghost: true,
			datalabels: { display: false },
		});
	}
	return out;
}

type Fmt = (
	col: ReportColumn | undefined,
	v: any,
	row?: Record<string, any>,
	compactAxis?: boolean,
) => string;

/** HEATMAP (chartjs-chart-matrix 3.1): X by the first group by, Y by the second, shade by value. */
function heatmapConfig(
	out: ReportSuccess,
	axes: Axes,
	style: ReportStyle,
	theme: ChartTheme,
	compact: boolean,
	fmt: Fmt,
): ReportChartConfig {
	const { x, ys, series } = axes;
	const m = ys[0];
	const rows = out.rows ?? [];
	const ycol = series ?? x!;
	const p = pivot(rows, x!, ycol);
	const max = Math.max(0, ...rows.map(r => Math.abs(num(r[m.key]) ?? 0))) || 1;
	const base = colorFor(theme, style, m.key, 0);
	const font = { size: compact ? 10 : 12 };
	const options = baseOptions(theme, false, compact);
	options.interaction = { mode: 'nearest', intersect: true };
	options.plugins.legend.display = false;
	options.plugins.datalabels = { display: false };
	options.plugins.tooltip = {
		callbacks: {
			title: (items: any[]) => {
				const r = items?.[0]?.dataset?._rows?.[items[0].dataIndex];
				return r ? `${labelOf(r, x!.key)} / ${labelOf(r, ycol.key)}` : '';
			},
			label: (ctx: any) => {
				const r = ctx.dataset?._rows?.[ctx.dataIndex];
				return `${m.label ?? m.key}: ${fmt(m, ctx.raw?.v, r)}`;
			},
		},
	};
	const cat = (labels: string[]) => ({
		type: 'category',
		labels,
		offset: true,
		grid: { display: false },
		border: { display: false },
		ticks: {
			color: theme.muted,
			font,
			callback(this: any, v: any) {
				return shortLabel(this?.getLabelForValue ? this.getLabelForValue(v) : v);
			},
		},
	});
	options.scales = { x: cat(p.labels), y: cat(p.sLabels) };
	return {
		type: 'matrix',
		data: {
			labels: p.labels,
			datasets: [
				{
					label: m.label ?? m.key,
					data: rows.map(r => ({
						x: labelOf(r, x!.key),
						y: labelOf(r, ycol.key),
						v: num(r[m.key]),
					})),
					backgroundColor: (ctx: any) => {
						const v = Math.abs(toNumber(ctx?.raw?.v) ?? 0);
						// Square root: one huge cell must not wash every other cell out.
						return withAlpha(base, 0.1 + 0.9 * Math.sqrt(v / max));
					},
					borderColor: theme.surface,
					borderWidth: 1,
					width: ({ chart }: any) =>
						Math.max(
							1,
							(chart?.chartArea?.width ?? 0) / Math.max(1, p.xKeys.length) - 2,
						),
					height: ({ chart }: any) =>
						Math.max(
							1,
							(chart?.chartArea?.height ?? 0) / Math.max(1, p.sKeys.length) - 2,
						),
					_column: m,
					_rows: rows,
					_perRowSeries: !!series,
				},
			],
		},
		options,
		needs: { dataLabels: false, annotation: false, matrix: true },
	};
}

/**
 * TREEMAP (chartjs-chart-treemap 4.2): areas by the measure, nested by the second group by.
 * 4.2 reads the rows from `tree` and replaces `data` with its laid out rectangles; `tree` is
 * passed on every config so a new run (react-chartjs-2 assigns onto the old dataset) lays out
 * the new rows, never the first ones.
 */
/** The share of the step before, rounded to one decimal; undefined for the first step or after 0. */
export function pctOfPrevious(values: number[], i: number): number | undefined {
	if (i <= 0) return undefined;
	const prev = values[i - 1];
	if (!prev) return undefined;
	return Math.round((values[i] * 1000) / prev) / 10;
}

/**
 * FUNNEL (LZT-2976): a real funnel. The rows keep their order (the steps as the source or the
 * spec's sort gives them, never re-sorted by value); each step is a bar centred on the middle
 * line, as wide as its value, and the plugin `reportFunnel` (reportFunnelPlugin.ts) fills the
 * tapered sides between one step and the next and writes each step's name, value and share of
 * the step before on it. A bar opens its row like any other mark (Open, Keep, Exclude).
 */
function funnelConfig(
	out: ReportSuccess,
	axes: Axes,
	style: ReportStyle,
	theme: ChartTheme,
	compact: boolean,
	fmt: Fmt,
): ReportChartConfig {
	const { x, ys } = axes;
	const m = ys[0];
	const rows = out.rows ?? [];
	const values = rows.map(r => Math.max(0, num(r[m.key]) ?? 0));
	const max = Math.max(0, ...values);
	const half = max > 0 ? max / 2 : 1;
	// LZT-2976 round 2: a source can say per level what its share is of (`<measure>_pct` with
	// `<measure>_pctOf`, e.g. 51 % of "messaged") and which levels are drop offs
	// (`<measure>_kind` = drop): those are drawn hatched in the theme's muted colour.
	const cols = new Set(out.columns.map(c => c.key));
	const pctKey = cols.has(`${m.key}_pct`) ? `${m.key}_pct` : undefined;
	const ofKey = `${m.key}_pctOf`;
	const kinds = rows.map(r => String(r[`${m.key}_kind`] ?? ''));
	const drop = kinds.map(k => k === 'drop');
	const shown = drop.filter(d => !d).length;
	let pos = 0;
	const colors = rows.map((r, i) =>
		drop[i] ? theme.muted : colorFor(theme, style, String(r[x!.key]), pos++, shown),
	);
	const labels = rows.map(r => labelOf(r, x!.key));
	const steps = rows.map((r, i) => {
		const share = pctKey ? toNumber(r[pctKey]) : undefined;
		const of = pctKey ? String(r[ofKey] ?? '').trim() : '';
		return {
			name: labels[i],
			value: fmt(m, r[m.key], r),
			pct: pctKey ? (of ? share : undefined) : pctOfPrevious(values, i),
			...(of ? { pctOf: of } : {}),
			...(drop[i] ? { drop: true } : {}),
		};
	});
	const options = baseOptions(theme, false, compact);
	options.indexAxis = 'y';
	options.interaction = { mode: 'index', intersect: false, axis: 'y' };
	options.plugins.legend.display = false;
	options.plugins.datalabels = { display: false };
	options.plugins.tooltip = {
		callbacks: {
			title: (items: any[]) => (items?.[0] ? labels[items[0].dataIndex] : ''),
			label: (ctx: any) => {
				const st = steps[ctx.dataIndex];
				if (!st) return '';
				const pct =
					st.pct === undefined ? '' : ` (${st.pct}% of ${st.pctOf || 'the step before'})`;
				return `${m.label ?? m.key}: ${st.value}${pct}`;
			},
		},
	};
	options.scales = {
		x: { type: 'linear', min: -half, max: half, display: false, grid: { display: false } },
		y: { display: false, grid: { display: false } },
	};
	options.plugins.reportFunnel = {
		steps,
		colors,
		text: theme.text,
		surface: theme.surface,
		muted: theme.muted,
		font: theme.font,
		compact,
		labels: style.dataLabels !== 'off',
	};
	return {
		type: 'bar',
		data: {
			labels,
			datasets: [
				{
					label: m.label ?? m.key,
					data: values.map(v => [-v / 2, v / 2]),
					backgroundColor: colors.map((c, i) => (drop[i] ? withAlpha(c, 0.22) : c)),
					borderColor: colors,
					borderWidth: drop.map(d => (d ? 1.5 : 0)),
					borderRadius: compact ? 2 : 4,
					borderSkipped: false,
					barPercentage: 0.7,
					categoryPercentage: 1,
					_column: m,
					_rows: rows,
					_xKeys: rows.map(r => r[x!.key]),
					_funnel: true,
				},
			],
		},
		options,
		needs: { dataLabels: false, annotation: false },
	};
}

function treemapConfig(
	out: ReportSuccess,
	axes: Axes,
	style: ReportStyle,
	theme: ChartTheme,
	compact: boolean,
	fmt: Fmt,
): ReportChartConfig {
	const { x, ys, series } = axes;
	const m = ys[0];
	const rows = out.rows ?? [];
	const tree: Array<Record<string, any>> = rows.map(r => ({
		...r,
		__g0: labelOf(r, x!.key),
		...(series ? { __g1: labelOf(r, series.key) } : {}),
		__v: Math.max(0, num(r[m.key]) ?? 0),
	}));
	const tops = [...new Set(tree.map(r => r.__g0))];
	const topIndex = new Map(tops.map((g, i) => [g, i]));
	const keyOf = new Map(tree.map(r => [r.__g0, String(r[x!.key])]));
	const colorOf = (g: string) =>
		colorFor(theme, style, keyOf.get(g), topIndex.get(g) ?? 0, tops.length);
	const leafOf = (raw: any): any => {
		const d = raw?._data ?? {};
		return Array.isArray(d.children) && d.children.length ? d.children[0] : d;
	};
	const groupOf = (raw: any): string => {
		const leaf = leafOf(raw);
		return String(leaf?.__g0 ?? raw?.g ?? '');
	};
	const options = baseOptions(theme, true, compact);
	options.plugins.legend.display = false;
	options.plugins.datalabels = { display: false };
	options.plugins.tooltip = {
		callbacks: {
			title: () => '',
			label: (ctx: any) => {
				const raw = ctx.raw ?? {};
				const leaf = leafOf(raw);
				const name = raw.g ?? leaf?.__g1 ?? leaf?.__g0 ?? '';
				return `${name}: ${fmt(m, raw.v, leaf)}`;
			},
		},
	};
	return {
		type: 'treemap',
		data: {
			labels: [],
			datasets: [
				{
					label: m.label ?? m.key,
					tree,
					data: tree,
					key: '__v',
					groups: series ? ['__g0', '__g1'] : ['__g0'],
					spacing: 1,
					borderWidth: 1,
					borderColor: theme.surface,
					backgroundColor: (ctx: any) => {
						if (ctx?.type !== 'data') return 'transparent';
						const c = colorOf(groupOf(ctx.raw));
						return series && ctx.raw?.l === 0 ? withAlpha(c, 0.35) : c;
					},
					labels: {
						display: true,
						color: theme.surface,
						font: { size: compact ? 10 : 12 },
						overflow: 'fit',
						formatter: (ctx: any) => {
							const raw = ctx?.raw ?? {};
							return [String(raw.g ?? ''), fmt(m, raw.v, leafOf(raw), true)];
						},
					},
					captions: {
						display: !!series,
						color: theme.text,
						font: { size: compact ? 10 : 12, weight: 600 },
					},
					_column: m,
					_rows: tree,
					_treemap: true,
					_leafOf: leafOf,
				},
			],
		},
		options,
		needs: { dataLabels: false, annotation: false, treemap: true },
	};
}

function baseOptions(theme: ChartTheme, radial: boolean, compact: boolean): any {
	return {
		responsive: true,
		maintainAspectRatio: false,
		animation: { duration: 300 },
		color: theme.text,
		font: theme.font ? { family: theme.font } : undefined,
		layout: { padding: compact ? 2 : 6 },
		...(radial ? {} : { interaction: { mode: 'index', intersect: false } }),
		plugins: {
			legend: {
				display: true,
				position: 'bottom',
				labels: {
					color: theme.text,
					boxWidth: compact ? 8 : 10,
					boxHeight: compact ? 8 : 10,
					usePointStyle: true,
					font: { size: compact ? 10 : 12 },
				},
			},
		},
	};
}
