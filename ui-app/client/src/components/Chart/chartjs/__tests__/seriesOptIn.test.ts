/**
 * @jest-environment jsdom
 */
import {
	anySeries,
	applySeriesToData,
	applySeriesToOptions,
	buildTooltipTexts,
	hoverCrosshairPlugin,
	rowIndexByLabel,
	seriesWanted,
	toggleLegend,
	validExtraLines,
} from '../seriesOptIn';
import { buildChartJsOptions } from '../configBuilder';
import { transformToChartJsData } from '../dataTransformer';
import { propertiesDefinition } from '../../chartProperties';
import { ChartData, ChartProperties, ChartType, DataSetStyle, PointType } from '../../types/common';
import RepetetiveArray from '../../../../util/RepetetiveArray';

const theme = { lineColor: '#999999', textColor: '#151719' };

const NEW_PROPS = [
	'dashedDataSets',
	'hoverCrosshair',
	'legendLook',
	'yAxisTickPrefix',
	'yAxisTickCompact',
	'tooltipValuePath',
	'tooltipExtraLines',
];

// Spend bars, platform leads line, CRM qualified line: the Analytics left chart.
const mixedData = () => ({
	labels: ['2026-11-01', '2026-11-02', '2026-11-03'],
	datasets: [
		{
			label: 'Spend',
			type: 'bar',
			data: [47902, 30000, 52000],
			backgroundColor: ['rgba(0,150,136,0.3)', 'rgba(0,150,136,0.3)', 'rgba(0,150,136,0.3)'],
			borderColor: ['#009688', '#009688', '#009688'],
		},
		{
			label: 'Platform leads',
			type: 'line',
			data: [45, 30, 50],
			borderColor: '#E65100',
			yAxisID: 'y1',
		},
		{
			label: 'CRM qualified',
			type: 'line',
			data: [28, 20, 31],
			borderColor: '#6D28D9',
			yAxisID: 'y1',
		},
	],
});

const baseOptions = () => ({
	indexAxis: 'x',
	plugins: { legend: { display: true, position: 'top', labels: {} }, tooltip: { mode: 'index' } },
	scales: { x: { ticks: {} }, y: { ticks: { display: true } }, y1: { ticks: {} } },
});

describe('series extras leave existing charts unchanged', () => {
	test('the new properties default to off', () => {
		const byName = new Map(propertiesDefinition.map(p => [p.name, p]));
		for (const n of NEW_PROPS) expect(byName.has(n)).toBe(true);
		expect(byName.get('hoverCrosshair')!.defaultValue).toBe(false);
		expect(byName.get('legendLook')!.defaultValue).toBe('default');
		expect(byName.get('yAxisTickCompact')!.defaultValue).toBe(false);
		for (const n of [
			'dashedDataSets',
			'yAxisTickPrefix',
			'tooltipValuePath',
			'tooltipExtraLines',
		])
			expect(byName.get(n)!.defaultValue).toBeUndefined();
	});

	test('nothing set: data and options come back as the same objects', () => {
		const data = mixedData();
		const options = baseOptions();
		const unset = [
			undefined,
			{},
			{
				dashedDataSets: '',
				hoverCrosshair: false,
				legendLook: 'default',
				yAxisTickPrefix: '',
				yAxisTickCompact: false,
				tooltipValuePath: ['', ''],
				tooltipExtraLines: [{ label: 'x', path: '' }, null as any],
			},
			{ dashedDataSets: '0,x', legendLook: 'nonsense' },
		];
		for (const p of unset) {
			const w = seriesWanted(p as any);
			expect(anySeries(w)).toBe(false);
			expect(applySeriesToData(data, p as any, 'bar')).toBe(data);
			expect(applySeriesToOptions(options, p as any, theme)).toBe(options);
		}
	});

	test('a default chart built end to end is unchanged by the extras', () => {
		const props = mockProperties();
		const chartData = mockChartData();
		const data = transformToChartJsData(props, chartData, ['Spend', 'Leads']);
		const options = buildChartJsOptions(props, chartData, 'bar');
		expect(applySeriesToData(data, props as any, 'bar')).toBe(data);
		expect(applySeriesToOptions(options, props as any, theme)).toBe(options);
		// And nothing the extras would set is there by default.
		expect((data.datasets[1] as any).borderDash).toBeUndefined();
		expect((options as any).interaction).toBeUndefined();
		expect((options as any).plugins.hoverCrosshair).toBeUndefined();
		expect((options as any).plugins.legend.align).toBeUndefined();
		expect((options as any).scales.y.ticks.callback).toBeUndefined();
		expect((options as any).plugins.tooltip.callbacks).toBeUndefined();
	});

	test('the crosshair plugin draws nothing for a chart without it', () => {
		const ctx = mockCtx();
		const chart: any = fakeChart(ctx, undefined);
		(hoverCrosshairPlugin as any).afterDatasetsDraw(chart);
		expect(ctx.calls).toHaveLength(0);
		chart.options.plugins.hoverCrosshair = {};
		(hoverCrosshairPlugin as any).afterDatasetsDraw(chart);
		expect(ctx.calls).toHaveLength(0);
	});
});

describe('dashedDataSets', () => {
	test('only the named data sets get a dash', () => {
		const out = applySeriesToData(mixedData(), { dashedDataSets: '3' }, 'bar');
		expect(out.datasets[2].borderDash).toEqual([6, 4]);
		expect(out.datasets[1].borderDash).toBeUndefined();
		expect(out.datasets[0].borderDash).toBeUndefined();
		expect(out.datasets[0].hoverBackgroundColor).toBeUndefined();
	});

	test('a number and a list both work', () => {
		const a = applySeriesToData(mixedData(), { dashedDataSets: 2 as any }, 'bar');
		expect(a.datasets[1].borderDash).toEqual([6, 4]);
		const b = applySeriesToData(mixedData(), { dashedDataSets: '2, 3' }, 'bar');
		expect(b.datasets.map((d: any) => !!d.borderDash)).toEqual([false, true, true]);
	});
});

describe('hoverCrosshair', () => {
	test('index hover, plugin options, bar hover colour', () => {
		const p = { hoverCrosshair: true };
		const o = applySeriesToOptions(baseOptions(), p, theme);
		expect(o.interaction).toEqual({ mode: 'index', intersect: false, axis: 'x' });
		expect(o.plugins.hoverCrosshair).toEqual({
			enabled: true,
			color: '#999999',
			horizontal: false,
		});
		const d = applySeriesToData(mixedData(), p, 'bar');
		expect(d.datasets[0].hoverBackgroundColor).toEqual(['#009688', '#009688', '#009688']);
		// Lines keep their own hover look.
		expect(d.datasets[1].hoverBackgroundColor).toBeUndefined();
	});

	test('a gradient bar keeps its hover colour', () => {
		const data = mixedData();
		(data.datasets[0] as any).borderColor = 'url(#gradient_1)';
		const d = applySeriesToData(data, { hoverCrosshair: true }, 'bar');
		expect(d.datasets[0].hoverBackgroundColor).toBeUndefined();
	});

	test('horizontal charts follow the y axis', () => {
		const o = applySeriesToOptions(
			{ ...baseOptions(), indexAxis: 'y' },
			{ hoverCrosshair: true },
			theme,
		);
		expect(o.interaction.axis).toBe('y');
		expect(o.plugins.hoverCrosshair.horizontal).toBe(true);
	});

	test('the plugin draws a dashed line at the hovered x', () => {
		const ctx = mockCtx();
		const chart: any = fakeChart(ctx, { enabled: true, color: '#999999' });
		(hoverCrosshairPlugin as any).afterDatasetsDraw(chart);
		const names = ctx.calls.map(c => c[0]);
		expect(names).toContain('setLineDash');
		expect(ctx.calls).toContainEqual(['moveTo', 120, 20]);
		expect(ctx.calls).toContainEqual(['lineTo', 120, 200]);
		expect(ctx.strokeStyle).toBe('#999999');
	});

	test('nothing hovered: nothing drawn', () => {
		const ctx = mockCtx();
		const chart: any = fakeChart(ctx, { enabled: true }, []);
		(hoverCrosshairPlugin as any).afterDatasetsDraw(chart);
		expect(ctx.calls).toHaveLength(0);
	});
});

describe('legendLook toggles', () => {
	const items = () => [
		{
			text: 'Spend',
			datasetIndex: 0,
			hidden: false,
			fillStyle: '#009688',
			fontColor: '#333333',
		},
		{ text: 'Platform leads', datasetIndex: 1, hidden: false, strokeStyle: '#E65100' },
		{
			text: 'CRM qualified',
			datasetIndex: 2,
			hidden: true,
			fillStyle: '#6D28D9',
			strokeStyle: '#6D28D9',
			fontColor: '#333333',
		},
	];

	test('start aligned, a mark per series, hidden ones dimmed not struck', () => {
		const opts = baseOptions() as any;
		opts.plugins.legend.labels.generateLabels = () => items();
		opts.plugins.legend.onClick = 'keep';
		const o = applySeriesToOptions(opts, { legendLook: 'toggles' }, theme);
		expect(o.plugins.legend.align).toBe('start');
		expect(o.plugins.legend.onClick).toBe('keep');
		expect(o.plugins.legend.labels.usePointStyle).toBe(true);
		const data = applySeriesToData(mixedData(), { dashedDataSets: '3' }, 'bar');
		const out = o.plugins.legend.labels.generateLabels({ data, config: { type: 'bar' } });
		expect(out[0].pointStyle).toBe('rectRounded');
		expect(out[1]).toMatchObject({ pointStyle: 'line', lineDash: [] });
		expect(out[2]).toMatchObject({ pointStyle: 'line', lineDash: [3, 2], hidden: false });
		expect(out[2].fontColor).toBe('rgba(51, 51, 51, 0.35)');
		expect(out[2].strokeStyle).toBe('rgba(109, 40, 217, 0.35)');
		expect(out[1].hidden).toBe(false);
		expect(out[0].fontColor).toBe('#333333');
	});

	test('a hidden legend stays hidden', () => {
		const opts = baseOptions() as any;
		opts.plugins.legend = { display: false };
		const o = applySeriesToOptions(opts, { legendLook: 'toggles' }, theme);
		expect(o.plugins.legend).toEqual({ display: false });
	});

	test('falls back to the chart.js default label maker', () => {
		const legend = toggleLegend({ labels: {} }, theme);
		const chart: any = {
			data: mixedData(),
			config: { type: 'bar' },
			constructor: {
				defaults: { plugins: { legend: { labels: { generateLabels: () => items() } } } },
			},
		};
		expect(legend.labels.generateLabels(chart)).toHaveLength(3);
	});
});

describe('value axis ticks', () => {
	test('prefix and compact numbers on the left axis only', () => {
		const o = applySeriesToOptions(
			baseOptions(),
			{ yAxisTickPrefix: '₹', yAxisTickCompact: true, numberLocale: 'en-US' },
			theme,
		);
		const f = o.scales.y.ticks.callback;
		expect(f(64000)).toBe('₹64K');
		expect(f(0)).toBe('₹0');
		expect(f(-1500)).toBe('-₹1.5K');
		expect(o.scales.y.ticks.display).toBe(true);
		expect(o.scales.y1.ticks.callback).toBeUndefined();
	});

	test('prefix alone keeps full numbers in the locale', () => {
		const o = applySeriesToOptions(
			baseOptions(),
			{ yAxisTickPrefix: '₹', numberLocale: 'en-IN' },
			theme,
		);
		expect(o.scales.y.ticks.callback(4500000)).toBe('₹45,00,000');
	});

	test('an axis with its own tick writer keeps it; a horizontal chart formats x', () => {
		const own = () => 'own';
		const opts = baseOptions() as any;
		opts.scales.y.ticks.callback = own;
		const o = applySeriesToOptions(opts, { yAxisTickCompact: true }, theme);
		expect(o.scales.y.ticks.callback).toBe(own);
		const h = applySeriesToOptions(
			{ ...baseOptions(), indexAxis: 'y' },
			{ yAxisTickPrefix: '$' },
			theme,
		);
		expect(h.scales.x.ticks.callback(5)).toBe('$5');
	});
});

describe('tooltip extras', () => {
	const rows = [
		{ d: '2026-11-01', spend: '₹47,902', qual: '28 (62%)', cpl: '₹1,064' },
		{ d: '2026-11-02', spend: '₹30,000', qual: null, cpl: '' },
		{ d: '2026-11-03', spend: '₹52,000', qual: '31 (62%)', cpl: '₹1,040' },
	];
	const texts = () =>
		buildTooltipTexts(
			[rows.map(r => r.spend), [], rows.map(r => r.qual)],
			validExtraLines([{ label: 'CPL', path: 'Data.cpl' }]),
			[rows.map(r => r.cpl)],
			[0, 1, 2],
		);

	test('texts line up with the chart positions, empty ones fall back', () => {
		const t = texts();
		expect(t.values[0]).toEqual(['₹47,902', '₹30,000', '₹52,000']);
		expect(t.values[1]).toEqual([]);
		expect(t.values[2]).toEqual(['28 (62%)', undefined, '31 (62%)']);
		expect(t.extra).toEqual([{ label: 'CPL', values: ['₹1,064', undefined, '₹1,040'] }]);
	});

	test('rows map to sorted labels by x', () => {
		expect(rowIndexByLabel(['c', 'a', 'b'], ['a', 'b', 'c'])).toEqual([2, 0, 1]);
		expect(rowIndexByLabel([1, 2], ['1', '2'])).toEqual([0, 1]);
		expect(rowIndexByLabel(['a', 'b'], undefined)).toEqual([0, 1]);
	});

	test('label and footer callbacks', () => {
		const o = applySeriesToOptions(
			baseOptions(),
			{
				tooltipValuePath: ['Data.spend', '', 'Data.qual'],
				tooltipExtraLines: [{ label: 'CPL', path: 'Data.cpl' }],
			},
			theme,
			texts(),
		);
		const { label, footer } = o.plugins.tooltip.callbacks;
		const ctx = (datasetIndex: number, dataIndex: number) => ({
			datasetIndex,
			dataIndex,
			dataset: { label: mixedData().datasets[datasetIndex].label },
		});
		expect(label(ctx(0, 0))).toBe('Spend: ₹47,902');
		expect(label(ctx(2, 0))).toBe('CRM qualified: 28 (62%)');
		// No text: undefined, so chart.js writes its own default line.
		expect(label(ctx(1, 0))).toBeUndefined();
		expect(label(ctx(2, 1))).toBeUndefined();
		expect(footer([{ dataIndex: 0 }])).toEqual(['CPL: ₹1,064']);
		expect(footer([{ dataIndex: 1 }])).toEqual([]);
		expect(o.plugins.tooltip.mode).toBe('index');
		expect(o.plugins.tooltip.footerFont).toEqual({ weight: 'normal' });
	});

	test('an existing tooltipLabel callback still answers where there is no text', () => {
		const opts = baseOptions() as any;
		opts.plugins.tooltip.callbacks = { label: () => 'custom', title: () => '' };
		const o = applySeriesToOptions(
			opts,
			{ tooltipValuePath: ['Data.spend'] },
			theme,
			buildTooltipTexts([rows.map(r => r.spend)], [], [], [0, 1, 2]),
		);
		const cb = o.plugins.tooltip.callbacks;
		expect(cb.label({ datasetIndex: 1, dataIndex: 0, dataset: {} })).toBe('custom');
		expect(cb.label({ datasetIndex: 0, dataIndex: 0, dataset: { label: 'S' } })).toBe(
			'S: ₹47,902',
		);
		expect(cb.title()).toBe('');
		expect(cb.footer).toBeUndefined();
	});

	test('without the evaluated texts the options are left alone', () => {
		const options = baseOptions();
		expect(applySeriesToOptions(options, { tooltipValuePath: ['Data.spend'] }, theme)).toBe(
			options,
		);
	});

	test('multi valued property format is understood', () => {
		const w = seriesWanted({
			tooltipValuePath: { a: { key: 'a', order: 1, property: { value: 'Data.spend' } } },
		});
		expect(w.tooltip).toBe(true);
	});
});

// ---------------------------------------------------------------- helpers

function mockProperties(overrides: Partial<ChartProperties> = {}): ChartProperties {
	return {
		hideGrid: false,
		colorScheme: '_primary',
		chartType: ChartType.Regular,
		data: [],
		dataSetColors: ['#FF0000'],
		dataSetPointType: [PointType.Circle],
		xAxisType: 'derived',
		xAxisStartPosition: 'bottom',
		xAxisLabelsSort: 'none',
		yAxisType: 'derived',
		yAxisStartPosition: 'left',
		yAxisLabelsSort: 'none',
		stackedAxis: 'none',
		animationTime: 0,
		animationTimingFunction: 'easeLinear',
		preNormalization: 'none',
		tooltipPosition: 'top',
		tooltipData: 'allDataSets',
		tooltipTrigger: 'hoverOnAxis',
		radarType: 'polygon',
		radialType: 'circle',
		padding: 0,
		focusDataSetOnHover: false,
		gradientSpace: 'userSpaceOnUse',
		hideXAxisLine: false,
		hideYAxisLine: false,
		secondaryAxisDataSets: '2',
		legendLook: 'default',
		hoverCrosshair: false,
		yAxisTickCompact: false,
		...overrides,
	};
}

function rep<T>(v: T, n: number): RepetetiveArray<T> {
	const r = new RepetetiveArray<T>();
	for (let i = 0; i < n; i++) r.push(v);
	return r;
}

function mockChartData(): ChartData {
	const set = (style: DataSetStyle, ys: number[], color: string) => ({
		data: ys.map((y, i) => ({ x: ['a', 'b', 'c'][i], y })),
		isHidden: false,
		dataColors: rep(color, 3),
		dataStrokeColors: rep(color, 3),
		fillOpacity: rep(1, 3),
		strokeOpacity: rep(1, 3),
		pointType: rep(PointType.Circle, 3),
		pointSize: rep(3, 3),
		dataSetStyle: style,
	});
	return {
		dataSetData: [
			set(DataSetStyle.Bar, [10, 20, 30], '#009688'),
			set(DataSetStyle.Line, [1, 2, 3], '#E65100'),
		],
		xUniqueData: ['a', 'b', 'c'],
		yUniqueData: [1, 2, 3, 10, 20, 30],
		xAxisType: 'ordinal',
		yAxisType: 'value',
		actualXAxisType: 'ordinal',
		actualYAxisType: 'value',
		yDataIsActuallyOrdinal: false,
		axisInverted: false,
		hasBar: true,
		hasHorizontalBar: false,
		gradients: new Map(),
	};
}

interface MockCtx {
	calls: any[][];
	[k: string]: any;
}

function mockCtx(): MockCtx {
	const calls: any[][] = [];
	return new Proxy({ calls } as any, {
		get(target: any, prop: string) {
			if (prop in target) return target[prop];
			return (...args: any[]) => {
				calls.push([prop, ...args]);
				return undefined;
			};
		},
		set(target: any, prop: string, value: any) {
			target[prop] = value;
			return true;
		},
	});
}

function fakeChart(ctx: any, crosshair: any, active?: any[]) {
	const el = { getProps: () => ({ x: 120, y: 80 }) };
	const list = active ?? [{ datasetIndex: 0, index: 1, element: el }];
	return {
		ctx,
		chartArea: { top: 20, bottom: 200, left: 30, right: 300 },
		options: { plugins: crosshair === undefined ? {} : { hoverCrosshair: crosshair } },
		tooltip: { getActiveElements: () => list },
		getActiveElements: () => list,
	};
}
