/**
 * ADZ-2649 / ADZ-2650: a page that draws its own header and one shared filter bar above the Dashboard
 * can hand it the filters (`sharedFilters`), hide the dashboard's own bar (`hideBar`), press its More
 * actions from the page (`command`) and read how many widgets are on the dashboard (`onCount`). Each is
 * opt in: without them the dashboard is exactly as before.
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
import { DashboardView, DashboardViewProps, normalizeShared } from '../ui/DashboardView';

let root: Root;
let host: HTMLDivElement;
let runs: string[] = [];
const spyTransport = {
	...fixtureTransport,
	async call(fn: string, args: any) {
		if (/reportRun$/.test(fn)) runs.push(JSON.stringify(args?.spec ?? args));
		return fixtureTransport.call(fn, args);
	},
} as typeof fixtureTransport;

beforeEach(() => {
	runs = [];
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

function show(name: string, extra: Partial<DashboardViewProps> = {}) {
	act(() =>
		root.render(
			<DashboardView
				transport={spyTransport}
				catalogFunction="CxZump.reportCatalog"
				runFunction="CxZump.reportRun"
				name={name}
				editable
				{...extra}
			/>,
		),
	);
}
const bar = () => document.body.querySelector('._rpBar') as HTMLElement | null;
const dialog = () => document.body.querySelector('[role="dialog"]');

test('without the new props the bar shows as before', async () => {
	show('shared_plain');
	await settle();
	expect(bar()).not.toBeNull();
	expect(document.body.querySelector('select._rpSelect')).not.toBeNull();
});

test('hideBar hides the dashboard bar but keeps the tiles', async () => {
	show('shared_hide', { hideBar: true });
	await settle();
	expect(bar()).toBeNull();
	expect(document.body.querySelector('select._rpSelect')).toBeNull();
	expect(document.body.querySelectorAll('._rpTile').length).toBeGreaterThan(0);
	// the page's Import file still has its file picker
	expect(document.body.querySelector('input[type="file"]')).not.toBeNull();
});

test('sharedFilters are what every widget runs with, over the dashboard bar', async () => {
	show('shared_filters', { sharedFilters: { period: 'LAST_30_DAYS' } });
	await settle();
	expect(runs.length).toBeGreaterThan(0);
	expect(runs.some(r => r.includes('LAST_30_DAYS'))).toBe(true);
	runs = [];
	show('shared_filters', { sharedFilters: { period: 'YESTERDAY' } });
	await settle();
	expect(runs.length).toBeGreaterThan(0);
	expect(runs.some(r => r.includes('YESTERDAY'))).toBe(true);
	expect(runs.some(r => r.includes('LAST_30_DAYS'))).toBe(false);
});

test('onCount is told the number of widgets on the dashboard', async () => {
	const counts: number[] = [];
	const onCount = (n: number) => counts.push(n);
	show('shared_count', { onCount });
	await settle();
	const tiles = document.body.querySelectorAll('._rpTile').length;
	expect(counts.length).toBeGreaterThan(0);
	expect(counts[counts.length - 1]).toBe(tiles);
});

test('a command runs once for each new n and not again after a remount', async () => {
	show('shared_cmd', { command: { n: 'c1', action: 'addWidget' } });
	await settle();
	expect(dialog()).not.toBeNull();
	// close it, the same command (same n) must not open it again, a new n does
	const cancel = [...document.body.querySelectorAll('button')].find(b =>
		/^(Cancel|Close)$/.test(b.textContent?.trim() ?? ''),
	) as HTMLButtonElement | undefined;
	if (cancel) act(() => cancel.click());
	await settle();
	act(() => root.unmount());
	root = createRoot(host);
	show('shared_cmd', { command: { n: 'c1', action: 'addWidget' } });
	await settle();
	expect(dialog()).toBeNull();
	show('shared_cmd', { command: { n: 'c2', action: 'addWidget' } });
	await settle();
	expect(dialog()).not.toBeNull();
});

test('a command for an action that does not apply does nothing', async () => {
	show('shared_cmd_ro', { editable: false, command: { n: 'r1', action: 'addWidget' } });
	await settle();
	expect(dialog()).toBeNull();
});

test('normalizeShared reads one plain value or a list, and empty or null as no filter', () => {
	expect(
		normalizeShared({
			period: 'TODAY',
			quick: { platform: 'META', productId: '', adAccountId: ['a', 'b'], other: null } as any,
		}),
	).toEqual({ period: 'TODAY', quick: { platform: ['META'], adAccountId: ['a', 'b'] } });
	expect(normalizeShared({ period: '' as any })).toEqual({ period: undefined, quick: {} });
});
