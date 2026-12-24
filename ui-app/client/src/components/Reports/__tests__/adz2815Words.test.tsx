/**
 * ADZ-2815 words:
 * (g) a widget library switch says its state: "On dashboard" when on, "Not on dashboard" when off
 *     (every off switch read "On dashboard"); the new widget checkbox says what it does;
 * (h) "by day", not "by day of day": a date field named for a bucket (or "Date") is not repeated;
 * (i) a ratio is not a share: "Spend per platform lead" for two sums, "divided by" for other ratios,
 *     and "out of" kept for a percent and for a count of some records over a count of records.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('../ui/ReportChart', () => ({
	__esModule: true,
	default: React.forwardRef(() => <div className="fakeChart" />),
}));

import { resetStore } from '../dashboardStore';
import { fixtureTransport } from '../fixtures/reportFixtures';
import { clearCatalogCache } from '../reportApi';
import { ReportCatalog, ReportSpec } from '../reportTypes';
import { describeSpec } from '../simpleForm';
import { DashboardView } from '../ui/DashboardView';

const catalog: ReportCatalog = {
	sources: {
		performance: {
			kind: 'STORAGE',
			label: 'Performance',
			fields: {
				metricDate: { kind: 'DATE', label: 'Day' },
				createdAt: { kind: 'DATE', label: 'Created on' },
				when: { kind: 'DATE', label: 'Date' },
				spend: { kind: 'MEASURE', label: 'Spend', format: 'MONEY', fns: ['SUM', 'AVG'] },
				leads: { kind: 'MEASURE', label: 'Platform leads', format: 'NUMBER', fns: ['SUM'] },
				clicks: { kind: 'MEASURE', label: 'Clicks', format: 'NUMBER', fns: ['SUM'] },
				impressions: {
					kind: 'MEASURE',
					label: 'Impressions',
					format: 'NUMBER',
					fns: ['SUM'],
				},
			},
		},
	},
};
const base = (over: Partial<ReportSpec>): ReportSpec => ({
	v: 1,
	source: 'performance',
	measures: [
		{ fn: 'SUM', field: 'spend', as: 'spend' },
		{ fn: 'SUM', field: 'leads', as: 'leads' },
	],
	filters: [{ field: 'metricDate', period: 'LAST_30_DAYS' }],
	view: { type: 'LINE' },
	...over,
});

describe('(h) by day, not by day of day', () => {
	test('a date field named Day, or Date, is not said twice', () => {
		const s = base({ groupBy: [{ field: 'metricDate', bucket: 'DAY', as: 'day' }] });
		expect(describeSpec(s, catalog)).toBe('Sum of spend and 1 more by day, last 30 days');
		const m = base({ groupBy: [{ field: 'metricDate', bucket: 'MONTH', as: 'm' }] });
		expect(describeSpec(m, catalog)).toBe('Sum of spend and 1 more by month, last 30 days');
		const d = base({ groupBy: [{ field: 'when', bucket: 'WEEK', as: 'w' }] });
		expect(describeSpec(d, catalog)).toBe('Sum of spend and 1 more by week, last 30 days');
	});
	test('a date field with its own name keeps it', () => {
		const s = base({ groupBy: [{ field: 'createdAt', bucket: 'MONTH', as: 'm' }] });
		expect(describeSpec(s, catalog)).toBe(
			'Sum of spend and 1 more by month of created on, last 30 days',
		);
	});
});

describe('(i) ratio words', () => {
	test('two sums: "Spend per platform lead"', () => {
		const s = base({
			derived: [{ as: 'cpl', label: 'Cost per lead', ratio: ['spend', 'leads'] }],
			groupBy: [{ field: 'metricDate', bucket: 'DAY', as: 'day' }],
			view: { type: 'LINE', x: 'day', y: ['cpl'] },
		});
		expect(describeSpec(s, catalog)).toBe('Spend per platform lead by day, last 30 days');
	});
	test('another ratio: "divided by"', () => {
		const s = base({
			measures: [
				{ fn: 'AVG', field: 'spend', as: 'avg' },
				{ fn: 'SUM', field: 'clicks', as: 'clicks' },
			],
			derived: [{ as: 'r', ratio: ['avg', 'clicks'] }],
			view: { type: 'KPI', y: ['r'] },
		});
		expect(describeSpec(s, catalog)).toBe(
			'Average of spend divided by sum of clicks, last 30 days',
		);
	});
	test('a percent keeps "out of"', () => {
		const s = base({
			measures: [
				{ fn: 'SUM', field: 'clicks', as: 'clicks' },
				{ fn: 'SUM', field: 'impressions', as: 'impressions' },
			],
			derived: [{ as: 'ctr', percent: ['clicks', 'impressions'] }],
			filters: [{ field: 'metricDate', period: 'LAST_7_DAYS' }],
			view: { type: 'KPI', y: ['ctr'] },
		});
		expect(describeSpec(s, catalog)).toBe(
			'Sum of clicks out of sum of impressions, last 7 days',
		);
	});
});

describe('(g) the library switch says its state', () => {
	let root: Root;
	let host: HTMLDivElement;
	beforeEach(() => {
		jest.useFakeTimers();
		host = document.createElement('div');
		document.body.appendChild(host);
		root = createRoot(host);
		resetStore();
		clearCatalogCache();
	});
	afterEach(() => {
		act(() => root.unmount());
		host.remove();
		jest.useRealTimers();
	});
	async function settle(ms = 400) {
		for (let i = 0; i < 8; i++)
			await act(async () => {
				jest.advanceTimersByTime(ms);
				await Promise.resolve();
			});
	}
	test('on reads "On dashboard", off reads "Not on dashboard", and a press flips the words', async () => {
		act(() =>
			root.render(
				<DashboardView
					transport={fixtureTransport}
					catalogFunction="CxZump.reportCatalog"
					runFunction="CxZump.reportRun"
					name="adz2815_switch"
					editable
					mode="library"
					lockMode
					compactLibrary
				/>,
			),
		);
		await settle();
		const label = (card: Element) =>
			card.querySelector('._rpSwitch')?.textContent?.trim() ?? '';
		const cards = [...document.body.querySelectorAll('._rpC4 ._rpCard')];
		expect(cards.length).toBeGreaterThan(0);
		for (const card of cards) {
			const on = (card.querySelector('input[role="switch"]') as HTMLInputElement).checked;
			expect(label(card)).toBe(on ? 'On dashboard' : 'Not on dashboard');
		}
		const first = cards[0];
		const before = (first.querySelector('input[role="switch"]') as HTMLInputElement).checked;
		act(() => (first.querySelector('input[role="switch"]') as HTMLInputElement).click());
		await settle(50);
		const card = document.body.querySelector(
			`._rpC4 ._rpCard[data-widget="${first.getAttribute('data-widget')}"]`,
		)!;
		expect((card.querySelector('input[role="switch"]') as HTMLInputElement).checked).toBe(
			!before,
		);
		expect(label(card)).toBe(before ? 'Not on dashboard' : 'On dashboard');
	});
});
