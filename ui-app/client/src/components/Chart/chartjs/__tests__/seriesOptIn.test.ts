/**
 * @jest-environment jsdom
 */
import {
	anySeries,
	applySeriesToData,
	applySeriesToOptions,
	buildTooltipTexts,
	hoverCrosshairPlugin,
	fitBandTag,
	resolveShadedRanges,
	rowIndexByLabel,
	seriesWanted,
	shadedRangesPlugin,
	titlePathOf,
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
	'tooltipTitlePath',
	'shadedRanges',
	'syncGroup',
	'syncPinOnClick',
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
			'tooltipTitlePath',
			'shadedRanges',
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
				tooltipTitlePath: '',
				shadedRanges: [],
			},
			{ shadedRanges: [{ label: 'no range' }, null as any] as any, tooltipTitlePath: '  ' },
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
		expect((options as any).plugins.shadedRanges).toBeUndefined();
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

	test('the shaded range plugin draws nothing for a chart without it', () => {
		const ctx = mockCtx();
		const chart: any = bandChart(ctx, undefined);
		(shadedRangesPlugin as any).beforeDatasetsDraw(chart);
		(shadedRangesPlugin as any).afterDatasetsDraw(chart);
		expect(ctx.calls).toHaveLength(0);
		chart.options.plugins.shadedRanges = { enabled: true, ranges: [] };
		(shadedRangesPlugin as any).beforeDatasetsDraw(chart);
		expect(ctx.calls).toHaveLength(0);
	});
});

describe('shadedRanges', () => {
	const labels = ['1 Dec', '2 Dec', '3 Dec', '4 Dec', '5 Dec', '6 Dec', '7 Dec'];
	const palTheme = { ...theme, palette: ['#009688', '#E65100', '#6D28D9'] };

	test('ranges resolve by label, by position and from the end', () => {
		const r = resolveShadedRanges(
			[
				{ from: -3, to: -1, label: 'Not final' },
				{ from: '2 Dec', to: '3 Dec', paletteIndex: 2 },
				{ from: 5 },
				{ to: 1, color: '#FF0000', opacity: 0.3 },
				{ from: 'nope', to: 'nope either' },
			],
			labels,
			palTheme,
		);
		expect(r.map(x => [x.fromIndex, x.toIndex])).toEqual([
			[4, 6],
			[1, 2],
			[5, 6],
			[0, 1],
		]);
		// No colour asked: a light wash of the chart text colour.
		expect(r[0].fill).toBe('rgba(21, 23, 25, 0.08)');
		expect(r[0].label).toBe('Not final');
		expect(r[1].fill).toBe('rgba(230, 81, 0, 0.14)');
		expect(r[1].label).toBeUndefined();
		expect(r[3].fill).toBe('rgba(255, 0, 0, 0.3)');
	});

	test('the options carry the plugin options only when set', () => {
		const o = applySeriesToOptions(
			baseOptions(),
			{ shadedRanges: [{ from: -3, to: -1, label: 'Not final' }] },
			palTheme,
			undefined,
			labels,
		);
		expect(o.plugins.shadedRanges).toMatchObject({
			enabled: true,
			horizontal: false,
			textColor: '#151719',
			ranges: [{ fromIndex: 4, toIndex: 6, label: 'Not final' }],
		});
		// Nothing else changes.
		expect(o.scales).toEqual(baseOptions().scales);
		expect(o.plugins.tooltip).toEqual(baseOptions().plugins.tooltip);
		expect(o.interaction).toBeUndefined();
	});

	test('the band is filled behind the data sets, across the range only', () => {
		const ctx = mockCtx();
		const o = applySeriesToOptions(
			baseOptions(),
			{ shadedRanges: [{ from: -3, to: -1, label: 'Not final' }] },
			theme,
			undefined,
			labels,
		);
		const chart: any = bandChart(ctx, o.plugins.shadedRanges, labels);
		(shadedRangesPlugin as any).beforeDatasetsDraw(chart);
		const rects = ctx.calls.filter(c => c[0] === 'fillRect');
		// 7 columns of 40px from x 30: columns 4..6 span 190..310, clipped at the right edge 310.
		expect(rects).toEqual([['fillRect', 190, 20, 120, 180]]);
		expect(ctx.fills).toEqual(['rgba(21, 23, 25, 0.08)']);
		// The tag goes on after the data sets, at the top of the band.
		const after = mockCtx();
		chart.ctx = after;
		(shadedRangesPlugin as any).afterDatasetsDraw(chart);
		expect(after.calls).toContainEqual(['fillText', 'Not final', 250, 31.5]);
	});

	test('a band outside the chart area draws nothing; no label, no tag', () => {
		const ctx = mockCtx();
		const opts = {
			enabled: true,
			horizontal: false,
			textColor: '#151719',
			ranges: [
				{ fromIndex: 20, toIndex: 22, fill: 'red' },
				{ fromIndex: 0, toIndex: 0, fill: 'blue' },
			],
		};
		const chart: any = bandChart(ctx, opts, labels);
		(shadedRangesPlugin as any).beforeDatasetsDraw(chart);
		expect(ctx.calls.filter(c => c[0] === 'fillRect')).toEqual([['fillRect', 30, 20, 40, 180]]);
		const after = mockCtx();
		chart.ctx = after;
		(shadedRangesPlugin as any).afterDatasetsDraw(chart);
		expect(after.calls).toHaveLength(0);
	});

	test('no theme text colour: the chart CSS text colour is used when drawing', () => {
		const r = resolveShadedRanges([{ from: 0, label: 'All' }], labels, {
			lineColor: '#CCCCCC',
		});
		// The axis colour is too light for text, so nothing is fixed until the chart draws.
		expect(r[0].fill).toBeUndefined();
		const card = document.createElement('div');
		card.style.backgroundColor = 'rgb(250, 250, 250)';
		const canvas = document.createElement('canvas');
		canvas.style.color = 'rgb(40, 40, 40)';
		card.appendChild(canvas);
		document.body.appendChild(card);
		const ctx = mockCtx();
		const chart: any = bandChart(ctx, { enabled: true, horizontal: false, ranges: r }, labels);
		chart.canvas = canvas;
		(shadedRangesPlugin as any).beforeDatasetsDraw(chart);
		expect(ctx.fills).toEqual(['rgba(40, 40, 40, 0.08)']);
		const after = mockCtx();
		chart.ctx = after;
		(shadedRangesPlugin as any).afterDatasetsDraw(chart);
		// The tag sits on the surface colour behind the chart, its text in the text colour.
		expect(after.calls.some(c => c[0] === 'fillText' && c[1] === 'All')).toBe(true);
		expect(after.fills).toEqual(['rgba(250, 250, 250, 0.85)']);
		expect(after.fillStyle).toBe('rgb(40, 40, 40)');
		card.remove();
	});

	test('a tag never runs past the chart area: moved in, or shortened', () => {
		const area = { left: 30, right: 310, top: 20, bottom: 200 };
		const measure = (t: string) => t.length * 6;
		// Right edge: a 20px band at the end; "Not final" (62px wide) moves left to fit.
		const right = fitBandTag('Not final', { x: 290, y: 20, w: 20 }, area, measure)!;
		expect(right.text).toBe('Not final');
		expect(right.cx + right.w / 2).toBe(310);
		// Left edge: moved right.
		const left = fitBandTag('Not final', { x: 30, y: 20, w: 10 }, area, measure)!;
		expect(left.cx - left.w / 2).toBe(30);
		// A wide band keeps the tag centred.
		expect(fitBandTag('Not final', { x: 100, y: 20, w: 100 }, area, measure)!.cx).toBe(150);
		// Wider than the whole area: shortened with an ellipsis, still inside.
		const narrow = { left: 0, right: 40, top: 0, bottom: 100 };
		const short = fitBandTag('Not final yet', { x: 30, y: 0, w: 10 }, narrow, measure)!;
		expect(short.text).toBe('Not\u2026');
		expect(short.w).toBeLessThanOrEqual(40);
		expect(short.cx - short.w / 2).toBeGreaterThanOrEqual(0);
		expect(short.cx + short.w / 2).toBeLessThanOrEqual(40);
		// Not even one letter fits: no tag.
		expect(
			fitBandTag('Not final', { x: 0, y: 0, w: 5 }, { ...narrow, right: 10 }, measure),
		).toBeUndefined();
		// A horizontal band at the bottom: the tag moves up into the area.
		const low = fitBandTag('Not final', { x: 30, y: 195, w: 280 }, area, measure)!;
		expect(low.cy + low.h / 2).toBe(200);
	});

	test('the plugin draws a clamped tag for a narrow band at the right edge', () => {
		const ctx = mockCtx();
		const many = Array.from({ length: 30 }, (_, i) => String(i + 1));
		const opts = {
			enabled: true,
			horizontal: false,
			textColor: '#151719',
			ranges: [{ fromIndex: 27, toIndex: 29, fill: 'red', alpha: 0.08, label: 'Not final' }],
		};
		const chart: any = bandChart(ctx, opts, many);
		// 30 columns of 40px would run far past 310: shrink the columns to fit the area.
		chart.scales.x.getPixelForValue = (i: number) => 30 + 280 / 60 + (i * 280) / 30;
		(shadedRangesPlugin as any).afterDatasetsDraw(chart);
		const text = ctx.calls.find(c => c[0] === 'fillText')!;
		expect(text[1]).toBe('Not final');
		// 62px wide tag, its right edge on the area's right edge.
		expect(text[2]).toBe(310 - 31);
		const rect = ctx.calls.find(c => c[0] === 'fillRect')!;
		expect(rect[1] + rect[3]).toBe(310);
	});

	test('a horizontal chart shades rows', () => {
		const ctx = mockCtx();
		const opts = {
			enabled: true,
			horizontal: true,
			textColor: '#151719',
			ranges: [{ fromIndex: 1, toIndex: 1, fill: 'red' }],
		};
		const chart: any = bandChart(ctx, opts, ['a', 'b', 'c'], true);
		(shadedRangesPlugin as any).beforeDatasetsDraw(chart);
		expect(ctx.calls.filter(c => c[0] === 'fillRect')).toEqual([['fillRect', 30, 80, 280, 60]]);
	});
});

describe('tooltipTitlePath', () => {
	const rows = [
		{ d: '2026-12-01', day: 'Mon 1 Dec' },
		{ d: '2026-12-02', day: '' },
		{ d: '2026-12-03', day: 'Wed 3 Dec' },
	];

	test('the path is read from a string, a list or the multi valued format', () => {
		expect(titlePathOf({ tooltipTitlePath: 'Data.day' })).toBe('Data.day');
		expect(titlePathOf({ tooltipTitlePath: ['', 'Data.day'] })).toBe('Data.day');
		expect(
			titlePathOf({ tooltipTitlePath: { a: { key: 'a', property: { value: 'Data.day' } } } }),
		).toBe('Data.day');
		expect(titlePathOf({})).toBeUndefined();
		expect(seriesWanted({ tooltipTitlePath: 'Data.day' }).tooltip).toBe(true);
	});

	test('the title comes from the row; an empty row keeps the chart title', () => {
		const t = buildTooltipTexts(
			[],
			[],
			[],
			[0, 1, 2],
			rows.map(r => r.day),
		);
		expect(t.title).toEqual(['Mon 1 Dec', undefined, 'Wed 3 Dec']);
		const o = applySeriesToOptions(baseOptions(), { tooltipTitlePath: 'Data.day' }, theme, t);
		const { title, label, footer } = o.plugins.tooltip.callbacks;
		expect(title([{ dataIndex: 0 }])).toBe('Mon 1 Dec');
		expect(title([{ dataIndex: 2 }])).toBe('Wed 3 Dec');
		// No text: undefined, so chart.js writes the x label as before.
		expect(title([{ dataIndex: 1 }])).toBeUndefined();
		expect(label).toBeUndefined();
		expect(footer).toBeUndefined();
	});

	test('a page title callback still answers where the row has no text', () => {
		const opts = baseOptions() as any;
		opts.plugins.tooltip.callbacks = { title: () => 'page title' };
		const o = applySeriesToOptions(
			opts,
			{ tooltipTitlePath: 'Data.day' },
			theme,
			buildTooltipTexts(
				[],
				[],
				[],
				[0, 1, 2],
				rows.map(r => r.day),
			),
		);
		expect(o.plugins.tooltip.callbacks.title([{ dataIndex: 1 }])).toBe('page title');
		expect(o.plugins.tooltip.callbacks.title([{ dataIndex: 0 }])).toBe('Mon 1 Dec');
	});

	test('without a title path the title callback is untouched', () => {
		const t = buildTooltipTexts([['a', 'b', 'c']], [], [], [0, 1, 2]);
		expect(t.title).toBeUndefined();
		const o = applySeriesToOptions(baseOptions(), { tooltipValuePath: ['Data.x'] }, theme, t);
		expect(o.plugins.tooltip.callbacks.title).toBeUndefined();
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
	const fills: string[] = [];
	return new Proxy({ calls, fills } as any, {
		get(target: any, prop: string) {
			if (prop in target) return target[prop];
			if (prop === 'measureText') return (t: string) => ({ width: t.length * 6 });
			return (...args: any[]) => {
				calls.push([prop, ...args]);
				if (prop === 'fillRect' && target.fillStyle !== undefined)
					fills.push(target.fillStyle);
				return undefined;
			};
		},
		set(target: any, prop: string, value: any) {
			target[prop] = value;
			return true;
		},
	});
}

/** A chart with a category index axis of 40px columns starting at the area's left (or top). */
function bandChart(ctx: any, bands: any, labels: any[] = ['a', 'b', 'c'], horizontal = false) {
	const chartArea = { top: 20, bottom: 200, left: 30, right: 310 };
	const scale = {
		type: 'category',
		left: chartArea.left,
		right: chartArea.right,
		top: chartArea.top,
		bottom: chartArea.bottom,
		getPixelForValue: (i: number) =>
			(horizontal ? chartArea.top + 30 : chartArea.left + 20) + i * (horizontal ? 60 : 40),
	};
	return {
		ctx,
		chartArea,
		data: { labels },
		options: { plugins: bands === undefined ? {} : { shadedRanges: bands } },
		scales: horizontal ? { y: scale } : { x: scale },
	};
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
