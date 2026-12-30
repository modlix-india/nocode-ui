/**
 * ADZ-2838: counts of things are shown whole (Google counts parts of a conversion), a compared tile with
 * nothing in the earlier period says so, and the action queue's tabs work in a library preview.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('../ui/ReportChart', () => ({
	__esModule: true,
	default: React.forwardRef(() => <div className="fakeChart" />),
}));

import { FIXTURE_CATALOG, fixtureTransport } from '../fixtures/reportFixtures';
import { ReportTransport } from '../reportApi';
import { formatMeasure, markWhole } from '../reportFormat';
import { reportCss } from '../reportStyle';
import { ReportSpec, ReportSuccess } from '../reportTypes';
import { ReportWidgetView } from '../ui/ReportWidgetView';

const LEADS = { key: 'leads', kind: 'MEASURE', format: 'NUMBER' };
const source = {
	fields: {
		leads: { kind: 'MEASURE' as const, whole: true },
		clicks: { kind: 'MEASURE' as const },
	},
};
const result = (keys: string[]): ReportSuccess => ({
	ok: true,
	columns: keys.map(key => ({ ...LEADS, key })),
	rows: [],
});

describe('whole counts', () => {
	const marks = (o: ReportSuccess) => o.columns.map(c => !!c.whole);
	test('a sum of a whole field is marked with its compare column, an average or another field is not', () => {
		const ms = [
			{ fn: 'SUM', field: 'leads', as: 'l' },
			{ fn: 'AVG', field: 'leads', as: 'a' },
			{ fn: 'SUM', field: 'clicks', as: 'c' },
		];
		expect(
			marks(markWhole(result(['l', 'l_cmp', 'l_delta_pct', 'a', 'c']), source, ms)),
		).toEqual([true, true, false, false, false]);
	});
	test("a function source's own column", () => {
		const fn = { columns: { leads: { kind: 'MEASURE', whole: true } } } as any;
		expect(marks(markWhole(result(['leads', 'spend']), fn, undefined))).toEqual([true, false]);
	});
	test('nothing marked: the same result object', () => {
		const o = result(['x']);
		expect(markWhole(o, source, undefined)).toBe(o);
	});
	test('shown whole, but decimals the widget asks for win', () => {
		const c = { ...LEADS, whole: true };
		const en = { locale: 'en-IN' };
		expect(formatMeasure(627.97, c, undefined, { ...en, compact: true })).toBe('628');
		expect(formatMeasure(2445.97, c, undefined, en)).toBe('2,446');
		expect(formatMeasure('0.4', c, undefined, en)).toBe('0');
		expect(formatMeasure(null, c, undefined, en)).toBe('-');
		expect(formatMeasure(2445.97, LEADS, undefined, en)).toBe('2,445.97');
		expect(formatMeasure(2.5, c, undefined, { ...en, numberFormat: { decimals: 1 } })).toBe(
			'2.5',
		);
	});
});

test('the tabs of the action queue take clicks inside a preview', () => {
	const css = reportCss('.x');
	expect(css).toMatch(/_rpCardMini \._rpQPills \{ pointer-events: auto; \}/);
});

describe('a compared tile', () => {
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
	async function tile(row: Record<string, any>, compared = true) {
		const transport: ReportTransport = {
			...fixtureTransport,
			async call(fn, args) {
				if (!/reportRun$/.test(fn)) return fixtureTransport.call(fn, args);
				const result = {
					ok: true,
					columns: [
						{ ...LEADS, key: 'm', label: 'CRM leads' },
						{ ...LEADS, key: 'm_cmp', compareOf: 'm' },
						{ key: 'm_delta_pct', kind: 'MEASURE', format: 'PERCENT', deltaOf: 'm' },
					],
					rows: [row],
					...(compared
						? {
								comparePeriod: {
									from: '2026-07-25',
									to: '2026-10-11',
									label: 'Previous period',
								},
							}
						: {}),
				};
				return [{ name: 'output', result: { result } }];
			},
		};
		const spec = {
			v: 1,
			source: 'cases',
			filters: [{ field: 'openedAt', period: 'LAST_7_DAYS' }],
			measures: [{ fn: 'COUNT', as: 'm' }],
			...(compared ? { compare: { to: 'PREVIOUS_PERIOD' } } : {}),
			view: { type: 'KPI', y: ['m'] },
		} as unknown as ReportSpec;
		act(() =>
			root.render(
				<ReportWidgetView
					transport={transport}
					runFunction="X.reportRun"
					catalog={FIXTURE_CATALOG}
					spec={spec}
					name="CRM leads"
				/>,
			),
		);
		for (let i = 0; i < 8; i++)
			await act(async () => {
				jest.advanceTimersByTime(300);
				await Promise.resolve();
			});
		return host.querySelector('._rpKpi')?.textContent ?? '';
	}
	test('says there was nothing before', async () => {
		expect(await tile({ m: 3100, m_cmp: 0, m_delta_pct: null })).toContain(
			'0 in the previous period',
		);
	});
	test('a change: the percent only', async () => {
		const t = await tile({ m: 12, m_cmp: 10, m_delta_pct: 20 });
		expect(t).toContain('20%');
		expect(t).not.toContain('0 in the');
	});
	test('no comparison, or nothing now either: no line', async () => {
		expect(await tile({ m: 3100 }, false)).not.toContain('0 in the');
		expect(await tile({ m: 0, m_cmp: 0, m_delta_pct: null })).not.toContain('0 in the');
	});
});
