import { Chart, registerables } from 'chart.js';
import { buildChartConfig, ChartTheme, pctOfPrevious } from '../reportChartConfig';
import { luminance, readableOn, reportFunnelPlugin, stepDetail } from '../reportFunnelPlugin';
import { ReportSuccess, ReportView } from '../reportTypes';

/**
 * LZT-2976: FUNNEL draws a real funnel (centred bars, tapered sides, each step's name, value and
 * share of the step before), in the rows' own order, for every report that uses the view.
 */

Chart.register(...registerables, reportFunnelPlugin);

const theme: ChartTheme = {
	palette: ['#111111', '#eeeeee', '#333333', '#cccccc'],
	text: 'rgb(240, 240, 240)',
	muted: 'rgb(90, 90, 90)',
	grid: 'rgb(200, 200, 200)',
	surface: 'rgb(20, 20, 20)',
};

const steps: ReportSuccess = {
	ok: true,
	columns: [
		{ key: 'stage', kind: 'DIMENSION', label: 'Step' },
		{ key: 'key', kind: 'DIMENSION', label: 'Step key', hidden: true },
		{ key: 'deals', kind: 'MEASURE', label: 'Deals', format: 'NUMBER' },
	],
	rows: [
		{ stage: 'Deals messaged', key: 'MESSAGED', deals: 200 },
		{ stage: 'Deals delivered', key: 'DELIVERED', deals: 180 },
		{ stage: 'Deals read', key: 'READ', deals: 90 },
		{ stage: 'Deals replied', key: 'REPLIED', deals: 30 },
	],
};

const view: ReportView = { type: 'FUNNEL', x: 'stage', y: ['deals'] };

function stubCanvas() {
	const canvas = document.createElement('canvas');
	canvas.width = 400;
	canvas.height = 300;
	const calls: { op: string; args: any[] }[] = [];
	const noop = () => undefined;
	const ctx: any = new Proxy(
		{
			canvas,
			measureText: (t: string) => ({ width: String(t).length * 6 }),
			getLineDash: () => [],
			createLinearGradient: () => ({ addColorStop: noop }),
			fillText: (...args: any[]) => calls.push({ op: 'fillText', args }),
			moveTo: (...args: any[]) => calls.push({ op: 'moveTo', args }),
		},
		{
			get(target: any, key) {
				if (key in target) return target[key];
				return noop;
			},
			set(target: any, key, value) {
				target[key] = value;
				return true;
			},
		},
	);
	(canvas as any).getContext = () => ctx;
	document.body.appendChild(canvas);
	return { canvas, calls };
}

test('steps keep their order (never sorted by value) and are centred on the middle line', () => {
	const shuffled: ReportSuccess = {
		...steps,
		rows: [steps.rows[2], steps.rows[0], steps.rows[1]],
	};
	const c = buildChartConfig(shuffled, view, theme, { locale: 'en-US' });
	expect(c.type).toBe('bar');
	expect(c.data.labels).toEqual(['Deals read', 'Deals messaged', 'Deals delivered']);
	expect(c.data.datasets[0].data).toEqual([
		[-45, 45],
		[-100, 100],
		[-90, 90],
	]);
	expect(c.options.indexAxis).toBe('y');
	expect(c.options.scales.x).toMatchObject({ min: -100, max: 100, display: false });
	expect(c.options.scales.y.display).toBe(false);
	expect(c.data.datasets[0]._xKeys).toEqual(['Deals read', 'Deals messaged', 'Deals delivered']);
	expect(c.data.datasets[0]._rows[0].key).toBe('READ');
});

test('each step carries its value and the share of the step before; the tooltip says it', () => {
	const c = buildChartConfig(steps, view, theme, { locale: 'en-US' });
	const f = c.options.plugins.reportFunnel;
	expect(f.steps).toEqual([
		{ name: 'Deals messaged', value: '200', pct: undefined },
		{ name: 'Deals delivered', value: '180', pct: 90 },
		{ name: 'Deals read', value: '90', pct: 50 },
		{ name: 'Deals replied', value: '30', pct: 33.3 },
	]);
	expect(stepDetail(f.steps[0])).toBe('200');
	expect(stepDetail(f.steps[1])).toBe('180 · 90% of previous');
	const label = c.options.plugins.tooltip.callbacks.label({ dataIndex: 2 });
	expect(label).toBe('Deals: 90 (50% of the step before)');
	expect(c.options.plugins.legend.display).toBe(false);
	expect(c.options.interaction).toMatchObject({ mode: 'index', intersect: false, axis: 'y' });
});

test('share of previous: none for the first step or after an empty step', () => {
	expect(pctOfPrevious([10, 5], 0)).toBeUndefined();
	expect(pctOfPrevious([10, 5], 1)).toBe(50);
	expect(pctOfPrevious([0, 0], 1)).toBeUndefined();
	expect(pctOfPrevious([3, 1], 1)).toBe(33.3);
});

test('no rows or all zero: still a valid axis, nothing divides by zero', () => {
	const empty = buildChartConfig({ ...steps, rows: [] }, view, theme);
	expect(empty.options.scales.x).toMatchObject({ min: -1, max: 1 });
	const zero = buildChartConfig(
		{ ...steps, rows: steps.rows.map(r => ({ ...r, deals: 0 })) },
		view,
		theme,
	);
	expect(zero.data.datasets[0].data[0]).toEqual([-0, 0]);
	expect(zero.options.plugins.reportFunnel.steps[1].pct).toBeUndefined();
});

test('labels off leaves the steps unlabelled', () => {
	const c = buildChartConfig(steps, { ...view, style: { dataLabels: 'off' } }, theme);
	expect(c.options.plugins.reportFunnel.labels).toBe(false);
});

test('label colour: whichever of the theme text and surface reads better on the bar', () => {
	expect(luminance('#ffffff')).toBeCloseTo(1);
	expect(luminance('rgb(0, 0, 0)')).toBe(0);
	expect(luminance('var(--x)')).toBeUndefined();
	expect(readableOn('#eeeeee', 'rgb(240, 240, 240)', 'rgb(20, 20, 20)')).toBe('rgb(20, 20, 20)');
	expect(readableOn('#111111', 'rgb(240, 240, 240)', 'rgb(20, 20, 20)')).toBe(
		'rgb(240, 240, 240)',
	);
});

test('renders on chart.js: tapered sides between steps and a name and value on each step', () => {
	const cfg = buildChartConfig(steps, view, theme, { locale: 'en-US' });
	const { canvas, calls } = stubCanvas();
	const chart = new Chart(canvas, {
		type: cfg.type,
		data: cfg.data,
		options: { ...cfg.options, responsive: false, animation: false },
	} as any);
	const bars = chart.getDatasetMeta(0).data.map((b: any) => b.getProps(['x', 'base'], true));
	// centred: each bar runs as far left of the middle as right of it
	const mid = (chart.scales.x as any).getPixelForValue(0);
	for (const b of bars) expect(Math.abs(b.x - mid - (mid - b.base))).toBeLessThan(1);
	// narrowing: each step no wider than the one before
	const widths = bars.map(b => Math.abs(b.x - b.base));
	for (let i = 1; i < widths.length; i++) expect(widths[i]).toBeLessThanOrEqual(widths[i - 1]);
	// 3 tapered sides (one between each pair of steps) and the step names written
	expect(calls.filter(c => c.op === 'moveTo').length).toBeGreaterThanOrEqual(3);
	const texts = calls.filter(c => c.op === 'fillText').map(c => String(c.args[0]));
	for (const name of ['Deals messaged', 'Deals delivered', 'Deals read', 'Deals replied'])
		expect(texts.some(t => t.includes(name))).toBe(true);
	expect(texts.some(t => t.includes('90% of previous'))).toBe(true);
	chart.destroy();
});

/** LZT-2976 round 2: every level in one funnel, drop levels and their own "% of" from the source. */
const levels: ReportSuccess = {
	ok: true,
	columns: [
		{ key: 'stage', kind: 'DIMENSION', label: 'Step' },
		{ key: 'key', kind: 'DIMENSION', label: 'Step key', hidden: true },
		{ key: 'deals', kind: 'MEASURE', label: 'Deals', format: 'NUMBER' },
		{ key: 'deals_pct', kind: 'MEASURE', label: '%', hidden: true },
		{ key: 'deals_pctOf', kind: 'DIMENSION', label: '% of', hidden: true },
		{ key: 'deals_kind', kind: 'DIMENSION', label: 'Level kind', hidden: true },
	],
	rows: [
		{
			stage: 'Deals messaged',
			key: 'MESSAGED',
			deals: 120,
			deals_pctOf: '',
			deals_kind: 'main',
		},
		{
			stage: 'Not delivered by Meta',
			key: 'NOT_DELIVERED',
			deals: 5,
			deals_pct: 4.1,
			deals_pctOf: 'messaged',
			deals_kind: 'drop',
		},
		{
			stage: 'Invalid numbers',
			key: 'INVALID',
			deals: 51,
			deals_pct: 42.5,
			deals_pctOf: 'messaged',
			deals_kind: 'drop',
		},
		{
			stage: 'Deals delivered',
			key: 'DELIVERED',
			deals: 61,
			deals_pct: 50.8,
			deals_pctOf: 'messaged',
			deals_kind: 'main',
		},
		{
			stage: 'Deals not read',
			key: 'NOT_READ',
			deals: 18,
			deals_pct: 15,
			deals_pctOf: 'messaged',
			deals_kind: 'drop',
		},
		{
			stage: 'Deals read',
			key: 'READ',
			deals: 43,
			deals_pct: 70.4,
			deals_pctOf: 'delivered',
			deals_kind: 'main',
		},
		{
			stage: 'Deals replied',
			key: 'REPLIED',
			deals: 16,
			deals_pct: 37.2,
			deals_pctOf: 'read',
			deals_kind: 'main',
		},
		{
			stage: 'STOP',
			key: 'REPLY:STOP',
			deals: 6,
			deals_pct: 37.5,
			deals_pctOf: 'replied',
			deals_kind: 'reply',
		},
		{
			stage: 'Other replies',
			key: 'REPLY_OTHER',
			deals: 9,
			deals_pct: 56.2,
			deals_pctOf: 'replied',
			deals_kind: 'reply',
		},
	],
};

test('levels keep the source order, may widen again, and carry the share the source gives', () => {
	const c = buildChartConfig(levels, view, theme, { locale: 'en-US' });
	expect(c.data.labels).toEqual(levels.rows.map(r => r.stage));
	const widths = (c.data.datasets[0].data as number[][]).map(([a, b]) => b - a);
	expect(widths).toEqual([120, 5, 51, 61, 18, 43, 16, 6, 9]);
	const st = c.options.plugins.reportFunnel.steps;
	expect(st[0].pct).toBeUndefined();
	expect(stepDetail(st[2])).toBe('51 · 42.5% of messaged');
	expect(stepDetail(st[5])).toBe('43 · 70.4% of delivered');
	expect(stepDetail(st[7])).toBe('6 · 37.5% of replied');
	expect(c.options.plugins.tooltip.callbacks.label({ dataIndex: 1 })).toBe(
		'Deals: 5 (4.1% of messaged)',
	);
	// every level opens its own row (its key goes into the link)
	expect(c.data.datasets[0]._rows.map((r: any) => r.key)).toContain('REPLY:STOP');
});

test('drop levels are hatched in the muted colour; the main path keeps the palette', () => {
	const c = buildChartConfig(levels, view, theme, { locale: 'en-US' });
	const st = c.options.plugins.reportFunnel.steps;
	expect(st.map((s: any) => !!s.drop)).toEqual([
		false,
		true,
		true,
		false,
		true,
		false,
		false,
		false,
		false,
	]);
	const ds = c.data.datasets[0];
	expect(ds.borderColor[1]).toBe(theme.muted);
	expect(ds.backgroundColor[1]).toBe('rgba(90, 90, 90, 0.22)');
	expect(ds.borderWidth).toEqual([0, 1.5, 1.5, 0, 1.5, 0, 0, 0, 0]);
	for (const i of [0, 3, 5, 6, 7, 8]) expect(theme.palette).toContain(ds.backgroundColor[i]);
	// hatching is drawn: diagonal strokes inside the drop levels
	const { canvas, calls } = stubCanvas();
	const chart = new Chart(canvas, {
		type: c.type,
		data: c.data,
		options: { ...c.options, responsive: false, animation: false },
	} as any);
	expect(calls.filter(x => x.op === 'moveTo').length).toBeGreaterThan(8);
	chart.destroy();
});
