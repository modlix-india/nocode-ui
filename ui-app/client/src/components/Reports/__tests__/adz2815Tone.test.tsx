/**
 * ADZ-2815 (a): a KPI change is coloured by which way is good for its measure, not by the arrow:
 * a lower cost per lead is good (success colour), more spend is neither (no colour), fewer leads is
 * bad (error colour). A `better` hint on the catalog field or the derived measure wins; without one
 * the shape decides (money over a count = a cost, less is better; money alone = neutral).
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('../../../context/StoreContext', () => ({
	getDataFromPath: () => undefined,
	setData: () => undefined,
}));
jest.mock('../ui/ReportChart', () => ({
	__esModule: true,
	default: React.forwardRef(() => <div className="fakeChart" />),
}));

import { deltaTone, measureBetter } from '../reportTone';
import { REPORT_VARS, reportCss } from '../reportStyle';
import { ReportCatalog, ReportSpec } from '../reportTypes';
import { ReportWidgetView } from '../ui/ReportWidgetView';

const catalog: ReportCatalog = {
	sources: {
		performance: {
			kind: 'STORAGE',
			storage: 'metricDaily',
			fields: {
				metricDate: { kind: 'DATE', label: 'Day' },
				spend: { kind: 'MEASURE', label: 'Spend', format: 'MONEY', fns: ['SUM'] },
				leads: { kind: 'MEASURE', label: 'Platform leads', format: 'NUMBER', fns: ['SUM'] },
				clicks: { kind: 'MEASURE', label: 'Clicks', format: 'NUMBER', fns: ['SUM'] },
				impressions: {
					kind: 'MEASURE',
					label: 'Impressions',
					format: 'NUMBER',
					fns: ['SUM'],
				},
				revenue: {
					kind: 'MEASURE',
					label: 'Revenue',
					format: 'MONEY',
					fns: ['SUM'],
					better: 'UP',
				},
			},
		},
		queue: {
			kind: 'FUNCTION',
			function: 'X.q',
			columns: {
				cpl: { kind: 'MEASURE', format: 'MONEY', better: 'DOWN' },
				spend: { kind: 'MEASURE', format: 'MONEY' },
				n: { kind: 'MEASURE', format: 'NUMBER' },
			},
		},
	},
};
const SUMS = [
	{ fn: 'SUM' as const, field: 'spend', as: 'spend' },
	{ fn: 'SUM' as const, field: 'leads', as: 'leads' },
	{ fn: 'SUM' as const, field: 'clicks', as: 'clicks' },
	{ fn: 'SUM' as const, field: 'impressions', as: 'impressions' },
	{ fn: 'SUM' as const, field: 'revenue', as: 'revenue' },
];
const perf = (
	y: string,
	derived: ReportSpec['derived'] = [],
	measures: ReportSpec['measures'] = SUMS,
): ReportSpec => ({
	v: 1,
	source: 'performance',
	measures,
	derived,
	filters: [{ field: 'metricDate', period: 'LAST_7_DAYS' }],
	compare: { to: 'PREVIOUS_PERIOD' },
	view: { type: 'KPI', y: [y] },
});
// A KPI tile takes up to 3 measures.
const TWO = SUMS.slice(0, 2);
const CPL = [
	{ as: 'costPerLead', label: 'Cost per lead', ratio: ['spend', 'leads'] as [string, string] },
];
const CPM = [
	{ as: 'cpm', label: 'CPM', ratio: ['spend', 'impressions'] as [string, string], scale: 1000 },
];
const CTR = [{ as: 'ctr', label: 'CTR', percent: ['clicks', 'impressions'] as [string, string] }];

describe('measureBetter', () => {
	test('a cost per unit (money over a count) is better lower', () => {
		expect(measureBetter(perf('costPerLead', CPL), catalog, 'costPerLead')).toBe('DOWN');
		expect(measureBetter(perf('cpm', CPM), catalog, 'cpm')).toBe('DOWN');
	});
	test('spend alone is neutral; counts and percents are better higher', () => {
		expect(measureBetter(perf('spend'), catalog, 'spend')).toBe('NONE');
		expect(measureBetter(perf('leads'), catalog, 'leads')).toBe('UP');
		expect(measureBetter(perf('ctr', CTR), catalog, 'ctr')).toBe('UP');
	});
	test('a hint wins: on the catalog field, the derived measure, a function column', () => {
		expect(measureBetter(perf('revenue'), catalog, 'revenue')).toBe('UP');
		const hinted = [{ ...CPL[0], better: 'NONE' as const }];
		expect(measureBetter(perf('costPerLead', hinted), catalog, 'costPerLead')).toBe('NONE');
		const fn: ReportSpec = { v: 1, source: 'queue', view: { type: 'KPI', y: ['cpl'] } };
		expect(measureBetter(fn, catalog, 'cpl')).toBe('DOWN');
		expect(measureBetter(fn, catalog, 'spend')).toBe('NONE');
		expect(measureBetter(fn, catalog, 'n')).toBe('UP');
	});
});

test('deltaTone', () => {
	expect(deltaTone('down', 'DOWN')).toBe('good');
	expect(deltaTone('up', 'DOWN')).toBe('bad');
	expect(deltaTone('up', 'UP')).toBe('good');
	expect(deltaTone('down', 'UP')).toBe('bad');
	expect(deltaTone('up', 'NONE')).toBe('neutral');
	expect(deltaTone('flat', 'UP')).toBe('neutral');
});

test('the colours are the theme success and error colours', () => {
	expect(REPORT_VARS.find(v => v.cp === '--rp-success')?.dv).toBe('<successColor>');
	const css = reportCss('.x');
	expect(css).toContain('._rpDelta._good { color: var(--rp-success); }');
	expect(css).toContain('._rpDelta._bad { color: var(--rp-error); }');
	// The arrow alone no longer colours a change red.
	expect(css).not.toContain('._rpDelta._down {');
});

describe('KPI tiles', () => {
	let root: Root;
	let host: HTMLDivElement;
	beforeEach(() => {
		jest.useFakeTimers();
		host = document.createElement('div');
		document.body.appendChild(host);
		root = createRoot(host);
	});
	afterEach(() => {
		act(() => root.unmount());
		host.remove();
		jest.useRealTimers();
	});
	const transport = (key: string, format: string, pct: number) =>
		({
			async call() {
				return [
					{
						name: 'output',
						result: {
							result: {
								ok: true,
								columns: [
									{ key, kind: 'MEASURE', format, currency: 'INR', label: key },
									{ key: `${key}_cmp`, kind: 'MEASURE', format, compareOf: key },
									{
										key: `${key}_delta_pct`,
										kind: 'MEASURE',
										format: 'PERCENT',
										deltaOf: key,
									},
								],
								rows: [
									{ [key]: 60, [`${key}_cmp`]: 100, [`${key}_delta_pct`]: pct },
								],
							},
						},
					},
				];
			},
			async loadDoc() {
				return {};
			},
			async saveDoc() {
				return;
			},
		}) as any;
	async function delta(spec: ReportSpec, key: string, format: string, pct: number) {
		act(() =>
			root.render(
				<ReportWidgetView
					transport={transport(key, format, pct)}
					runFunction="X.reportRun"
					catalog={catalog}
					spec={spec}
					name="T"
				/>,
			),
		);
		for (let i = 0; i < 8; i++)
			await act(async () => {
				jest.advanceTimersByTime(300);
				await Promise.resolve();
			});
		return host.querySelector('._rpDelta')?.className ?? '';
	}
	test('a lower cost per lead is good, not red', async () => {
		const c = await delta(perf('costPerLead', CPL, TWO), 'costPerLead', 'MONEY', -40);
		expect(c).toContain('_down');
		expect(c).toContain('_good');
	});
	test('a higher cost per lead is bad', async () => {
		expect(await delta(perf('costPerLead', CPL, TWO), 'costPerLead', 'MONEY', 25)).toContain(
			'_bad',
		);
	});
	test('more spend is neither good nor bad', async () => {
		const c = await delta(perf('spend', [], TWO), 'spend', 'MONEY', 853);
		expect(c).toContain('_neutral');
		expect(c).not.toMatch(/_good|_bad/);
	});
	test('fewer leads is bad, more leads is good', async () => {
		expect(await delta(perf('leads', [], TWO), 'leads', 'NUMBER', -52)).toContain('_bad');
		expect(await delta(perf('leads', [], TWO), 'leads', 'NUMBER', 12)).toContain('_good');
	});
});
