/**
 * ADZ-2412: a KPI tile that compares with an earlier period names both periods under the change,
 * `23 to 29 Nov, against 16 to 22 Nov`, from the run's own `period` and `comparePeriod`, so the words
 * match the arithmetic shown. No line without a comparison or without both ends of both periods.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('../ui/ReportChart', () => ({
	__esModule: true,
	default: React.forwardRef(() => <div className="fakeChart" />),
}));

import { FIXTURE_CATALOG, fixtureTransport } from '../fixtures/reportFixtures';
import { clearCatalogCache, ReportTransport } from '../reportApi';
import { comparePeriodsText, periodRangeText } from '../reportFormat';
import { ReportSpec } from '../reportTypes';
import { ReportWidgetView } from '../ui/ReportWidgetView';

describe('periodRangeText', () => {
	test('same month, two months, two years, one day', () => {
		expect(periodRangeText('2026-11-23', '2026-11-29')).toBe('23 to 29 Nov');
		expect(periodRangeText('2026-10-28', '2026-11-03')).toBe('28 Oct to 3 Nov');
		expect(periodRangeText('2025-12-28', '2026-01-03')).toBe('28 Dec 2025 to 3 Jan 2026');
		expect(periodRangeText('2026-11-29', '2026-11-29')).toBe('29 Nov');
	});
	test('missing or bad ends give nothing', () => {
		expect(periodRangeText(undefined, '2026-11-29')).toBeUndefined();
		expect(periodRangeText('2026-13-01', '2026-11-29')).toBeUndefined();
		expect(
			comparePeriodsText({ from: '2026-11-23', to: '2026-11-29' }, undefined),
		).toBeUndefined();
	});
	test('the line', () => {
		expect(
			comparePeriodsText(
				{ from: '2026-11-23', to: '2026-11-29' },
				{ from: '2026-11-16', to: '2026-11-22' },
			),
		).toBe('23 to 29 Nov, against 16 to 22 Nov');
	});
});

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
	jest.useFakeTimers();
	host = document.createElement('div');
	document.body.appendChild(host);
	root = createRoot(host);
	clearCatalogCache();
});
afterEach(() => {
	act(() => root.unmount());
	host.remove();
	jest.useRealTimers();
});
async function settle(ms = 300, n = 8) {
	for (let i = 0; i < n; i++)
		await act(async () => {
			jest.advanceTimersByTime(ms);
			await Promise.resolve();
		});
}

const COLS = [
	{ key: 'm', kind: 'MEASURE', format: 'NUMBER', label: 'Spend' },
	{
		key: 'm_cmp',
		kind: 'MEASURE',
		format: 'NUMBER',
		label: 'Spend (previous period)',
		compareOf: 'm',
	},
	{ key: 'm_delta_pct', kind: 'MEASURE', format: 'PERCENT', deltaOf: 'm' },
];
const answering = (
	extra: Record<string, any>,
	columns: any[] = COLS,
	rows: Record<string, any>[] = [{ m: 112, m_cmp: 100, m_delta_pct: 12 }],
): ReportTransport => ({
	...fixtureTransport,
	async call(fn, args) {
		if (/reportRun$/.test(fn))
			return [{ name: 'output', result: { result: { ok: true, columns, rows, ...extra } } }];
		return fixtureTransport.call(fn, args);
	},
});
const spec = (compare: boolean): ReportSpec => ({
	v: 1,
	source: 'cases',
	measures: [{ fn: 'SUM', field: 'agreementValue', as: 'm' }],
	filters: [{ field: 'openedAt', period: 'LAST_7_DAYS' }],
	...(compare ? { compare: { to: 'PREVIOUS_PERIOD' } } : {}),
	view: { type: 'KPI', y: ['m'] },
});

async function tile(s: ReportSpec, t: ReportTransport) {
	act(() =>
		root.render(
			<ReportWidgetView
				transport={t}
				runFunction="CxZump.reportRun"
				catalog={FIXTURE_CATALOG}
				spec={s}
				name="T"
			/>,
		),
	);
	await settle();
	return document.body.querySelector('._rpKpi');
}

const PERIODS = {
	period: { from: '2026-11-23', to: '2026-11-29', label: 'Last 7 days' },
	comparePeriod: { from: '2026-11-16', to: '2026-11-22', label: 'Previous period' },
};

test('a compared tile names its days and the days it is compared with', async () => {
	const el = await tile(spec(true), answering(PERIODS));
	expect(el?.querySelector('._rpDelta')?.textContent).toBe('12%');
	expect(el?.querySelector('._rpKpiPeriods')?.textContent).toBe(
		'23 to 29 Nov, against 16 to 22 Nov',
	);
});

test('no line without a comparison, or when the run gives no compared days', async () => {
	let el = await tile(
		spec(false),
		answering({ period: PERIODS.period }, [COLS[0]], [{ m: 112 }]),
	);
	expect(el?.querySelector('._rpKpiPeriods')).toBeNull();
	el = await tile(spec(true), answering({ period: PERIODS.period }));
	expect(el?.querySelector('._rpDelta')?.textContent).toBe('12% vs previous period');
	expect(el?.querySelector('._rpKpiPeriods')).toBeNull();
});
