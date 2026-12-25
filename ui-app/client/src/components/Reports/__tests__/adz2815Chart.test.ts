/**
 * ADZ-2815 charts:
 * (c) a value axis never repeats a tick label (₹1, ₹1 ... ₹0, ₹0 on an empty or tiny chart);
 * (d) a series of a known value (platform META / GOOGLE) keeps its colour however many series the
 *     rows hold, and a split chart keeps its legend with one series left;
 * (e) a date axis without runner labels (a function source's ISO `day`) is worded like the runner's
 *     bucket labels ("5 Oct", "Oct 2026"), not "2026-10-05".
 */
import {
	bucketLabel,
	buildChartConfig,
	ChartTheme,
	datesGrain,
	seriesKeysOf,
} from '../reportChartConfig';
import { ReportCatalog, ReportSpec, ReportSuccess, ReportView } from '../reportTypes';

const theme: ChartTheme = {
	palette: ['#b1', '#b2', '#b3', '#b4', '#o1', '#o2'],
	text: 'rgb(10, 10, 10)',
	muted: 'rgb(90, 90, 90)',
	grid: 'rgb(200, 200, 200)',
	surface: 'rgb(255, 255, 255)',
};

/** The labels chart.js would draw for these tick values. */
function drawn(scale: any, values: number[]): string[] {
	const ticks = values.map(value => ({ value }));
	return values
		.map((v, i) => scale.ticks.callback.call({}, v, i, ticks))
		.filter((s: any) => s !== null && s !== undefined);
}

describe('(c) unique ticks', () => {
	const cpl = (rows: Array<Record<string, any>>): ReportSuccess => ({
		ok: true,
		columns: [
			{ key: 'day', kind: 'DATE', label: 'Day' },
			{ key: 'day_label', hidden: true },
			{
				key: 'cpl',
				kind: 'MEASURE',
				format: 'MONEY',
				currency: 'INR',
				label: 'Cost per lead',
			},
		],
		rows,
	});
	const view: ReportView = {
		type: 'LINE',
		x: 'day',
		y: ['cpl'],
		style: { numberFormat: { style: 'full', decimals: 0 } },
	};
	test('a whole number format rounds the step to whole numbers', () => {
		const c = buildChartConfig(
			cpl([{ day: '2026-10-05', day_label: '5 Oct', cpl: 0.4 }]),
			view,
			theme,
			{
				locale: 'en-IN',
			},
		);
		expect(c.options.scales.y.ticks.precision).toBe(0);
	});
	test('a label equal to the one below it is left out', () => {
		const c = buildChartConfig(cpl([]), view, theme, { locale: 'en-IN' });
		// chart.js' own steps on an empty axis: 0, 0.2 ... 1.
		const labels = drawn(c.options.scales.y, [0, 0.2, 0.4, 0.6, 0.8, 1]);
		expect(new Set(labels).size).toBe(labels.length);
		expect(labels).toEqual(['₹0', '₹1']);
	});
	test('whole counts (or no values at all) get whole steps without a number format', () => {
		const counts: ReportSuccess = {
			ok: true,
			columns: [
				{ key: 'd', kind: 'DIMENSION', label: 'D' },
				{ key: 'n', kind: 'MEASURE', format: 'NUMBER', label: 'Leads' },
			],
			rows: [
				{ d: 'a', n: 0 },
				{ d: 'b', n: 1 },
			],
		};
		const c = buildChartConfig(counts, { type: 'BAR', x: 'd', y: ['n'] }, theme);
		expect(c.options.scales.y.ticks.precision).toBe(0);
		const frac = { ...counts, rows: [{ d: 'a', n: 0.25 }] };
		expect(
			buildChartConfig(frac, { type: 'BAR', x: 'd', y: ['n'] }, theme).options.scales.y.ticks
				.precision,
		).toBeUndefined();
	});
	test('the second axis gets the same care', () => {
		const two: ReportSuccess = {
			ok: true,
			columns: [
				{ key: 'd', kind: 'DIMENSION', label: 'D' },
				{ key: 'spend', kind: 'MEASURE', format: 'MONEY', currency: 'INR', label: 'Spend' },
				{ key: 'leads', kind: 'MEASURE', format: 'NUMBER', label: 'Leads' },
			],
			rows: [{ d: 'a', spend: 0, leads: 0 }],
		};
		const c = buildChartConfig(two, { type: 'BAR', x: 'd', y: ['spend', 'leads'] }, theme);
		expect(c.options.scales.y1.ticks.precision).toBe(0);
		const labels = drawn(c.options.scales.y1, [0, 0.5, 1]);
		expect(new Set(labels).size).toBe(labels.length);
	});
});

describe('(d) a platform keeps its colour', () => {
	const catalog: ReportCatalog = {
		sources: {
			performance: {
				kind: 'STORAGE',
				fields: {
					metricDate: { kind: 'DATE', label: 'Day' },
					platform: {
						kind: 'DIMENSION',
						label: 'Platform',
						labels: { META: 'Meta', GOOGLE: 'Google Ads' },
					},
				},
			},
		},
	};
	const spec: ReportSpec = {
		v: 1,
		source: 'performance',
		measures: [{ fn: 'SUM', field: 'spend', as: 'spend' }],
		groupBy: [
			{ field: 'metricDate', bucket: 'DAY', as: 'day' },
			{ field: 'platform', as: 'platform' },
		],
		view: { type: 'LINE', x: 'day', y: ['spend'], style: { legend: 'top' } },
	};
	const out = (platforms: string[]): ReportSuccess => ({
		ok: true,
		columns: [
			{ key: 'day', kind: 'DATE', label: 'Day' },
			{ key: 'day_label', hidden: true },
			{ key: 'platform', kind: 'DIMENSION', label: 'Platform' },
			{ key: 'platform_label', hidden: true },
			{ key: 'spend', kind: 'MEASURE', format: 'MONEY', currency: 'INR' },
		],
		rows: platforms.map(p => ({
			day: '2026-10-05',
			day_label: '5 Oct',
			platform: p,
			platform_label: p === 'META' ? 'Meta' : 'Google Ads',
			spend: 10,
		})),
	});
	const colours = (platforms: string[]) => {
		const c = buildChartConfig(out(platforms), spec.view, theme, {
			seriesKeys: seriesKeysOf(spec, catalog),
		});
		return {
			by: Object.fromEntries(c.data.datasets.map((d: any) => [d._seriesKey, d.borderColor])),
			legend: c.options.plugins.legend.display,
		};
	};
	test('the known values come from the catalog field, in a fixed order', () => {
		expect(seriesKeysOf(spec, catalog)).toEqual({ platform: ['GOOGLE', 'META'] });
	});
	test('Meta alone, Meta with Google, in either row order: the same colour', () => {
		const both = colours(['GOOGLE', 'META']);
		expect(both.by.META).not.toBe(both.by.GOOGLE);
		expect(colours(['META', 'GOOGLE']).by).toEqual(both.by);
		expect(colours(['META']).by.META).toBe(both.by.META);
		expect(colours(['GOOGLE']).by.GOOGLE).toBe(both.by.GOOGLE);
	});
	test('one platform left still has its legend', () => {
		expect(colours(['META']).legend).toBe(true);
		expect(colours(['GOOGLE', 'META']).legend).toBe(true);
	});
	test('without a list of values, colours are as before', () => {
		const c = buildChartConfig(out(['META']), spec.view, theme);
		expect(c.data.datasets[0].borderColor).toBe('#b1');
	});
});

describe('(e) one date wording', () => {
	const series = (days: string[]): ReportSuccess => ({
		ok: true,
		columns: [
			{ key: 'day', kind: 'DATE', label: 'Day' },
			{ key: 'spend', kind: 'MEASURE', format: 'MONEY', currency: 'INR' },
		],
		rows: days.map(day => ({ day, spend: 1 })),
	});
	const view: ReportView = { type: 'LINE', x: 'day', y: ['spend'] };
	test('daily ISO dates read like the runner labels', () => {
		const c = buildChartConfig(series(['2026-10-05', '2026-10-06', '2026-10-07']), view, theme);
		expect(c.data.labels).toEqual(['5 Oct', '6 Oct', '7 Oct']);
	});
	test('a function that picked months (first row = the range start) reads as months', () => {
		const c = buildChartConfig(
			series(['2024-01-15', '2024-02-01', '2024-03-01', '2024-04-01']),
			view,
			theme,
		);
		expect(c.data.labels).toEqual(['Jan 2024', 'Feb 2024', 'Mar 2024', 'Apr 2024']);
	});
	test('runner labels are kept as they are', () => {
		const out = series(['2026-10-05']);
		out.rows[0].day_label = 'Week of 5 Oct';
		expect(buildChartConfig(out, view, theme).data.labels).toEqual(['Week of 5 Oct']);
	});
	test('grain and labels', () => {
		expect(datesGrain(['2026-10-05', '2026-10-12', '2026-10-19'])).toBe('WEEK');
		expect(datesGrain(['2026-01-01', '2026-04-01', '2026-07-01'])).toBe('QUARTER');
		expect(datesGrain(['2024-01-01', '2025-01-01'])).toBe('YEAR');
		expect(datesGrain(['2026-10-05'])).toBe('DAY');
		expect(bucketLabel('2026-10-05', 'WEEK')).toBe('Week of 5 Oct');
		expect(bucketLabel('2026-10-01', 'QUARTER')).toBe('Q4 2026');
		expect(bucketLabel('2026-10-01', 'YEAR')).toBe('2026');
		expect(bucketLabel('not a date', 'DAY')).toBe('not a date');
	});
});
