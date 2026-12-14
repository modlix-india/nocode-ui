/**
 * LZT-2976: a dashboard keeps its filter bar for the browser tab, so Back from a drill down (a
 * WhatsApp funnel step opening the Deals page) shows the dashboard with the Period and quick
 * filters it was left with.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('../ui/ReportChart', () => ({
	__esModule: true,
	default: React.forwardRef(() => <div className="fakeChart" />),
}));

import {
	dashboardFiltersKey,
	readDashboardFilters,
	writeDashboardFilters,
} from '../dashboardFilterMemory';
import { resetStore } from '../dashboardStore';
import { fixtureTransport } from '../fixtures/reportFixtures';
import { clearCatalogCache } from '../reportApi';
import { DashboardView } from '../ui/DashboardView';

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
	jest.useFakeTimers();
	sessionStorage.clear();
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

const period = () => document.body.querySelector('select._rpSelect') as HTMLSelectElement;
const button = (text: string, exact = false) =>
	([...document.body.querySelectorAll('button')] as HTMLButtonElement[]).find(b =>
		exact ? b.textContent?.trim() === text : (b.textContent ?? '').includes(text),
	)!;

function pick(select: HTMLSelectElement, value: string) {
	const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
	act(() => {
		set.call(select, value);
		select.dispatchEvent(new Event('change', { bubbles: true }));
	});
}

async function open(name: string) {
	act(() =>
		root.render(
			<DashboardView
				transport={fixtureTransport}
				catalogFunction="CxZump.reportCatalog"
				runFunction="CxZump.reportRun"
				name={name}
				editable
			/>,
		),
	);
	await settle();
}

async function leaveAndComeBack(name: string) {
	act(() => root.unmount());
	root = createRoot(host);
	await open(name);
}

test('read and write: only real filter values are kept; an empty bar removes the entry', () => {
	const key = dashboardFiltersKey('App.reportCatalog', 'dashboard');
	expect(readDashboardFilters(key)).toEqual({});
	writeDashboardFilters(key, {
		period: 'LAST_30_DAYS',
		quick: { productId: ['7'], assignedUserId: [] },
	});
	expect(readDashboardFilters(key)).toEqual({
		period: 'LAST_30_DAYS',
		quick: { productId: ['7'] },
	});
	writeDashboardFilters(key, {});
	expect(sessionStorage.getItem(key)).toBeNull();
	sessionStorage.setItem(key, '{"period":"NOT_A_PERIOD","quick":[1]}');
	expect(readDashboardFilters(key)).toEqual({});
	sessionStorage.setItem(key, 'not json');
	expect(readDashboardFilters(key)).toEqual({});
	expect(dashboardFiltersKey('App.reportCatalog', 'firstCall')).not.toBe(key);
});

test('the Period picked is still there after leaving the dashboard and coming back', async () => {
	await open('memory1');
	expect(period().value).toBe('');
	pick(period(), 'LAST_QUARTER');
	await settle();
	await leaveAndComeBack('memory1');
	expect(period().value).toBe('LAST_QUARTER');
	// another group keeps its own bar
	await leaveAndComeBack('memory2');
	expect(period().value).toBe('');
});

test('Reset to defaults clears the kept filters too', async () => {
	await open('memory3');
	pick(period(), 'LAST_QUARTER');
	await settle();
	act(() => button('Reset to defaults').click());
	act(() => button('Reset', true).click());
	await settle();
	expect(period().value).toBe('');
	await leaveAndComeBack('memory3');
	expect(period().value).toBe('');
});

test('LZT-3009: a kept quick filter pick shows its name after coming back, not its id', async () => {
	sessionStorage.setItem(
		dashboardFiltersKey('CxZump.reportCatalog', 'memory4'),
		JSON.stringify({ quick: { productId: ['p3'] } }),
	);
	await open('memory4');
	const texts = ([...document.body.querySelectorAll('button._rpBtn')] as HTMLButtonElement[]).map(
		b => b.textContent ?? '',
	);
	expect(texts.some(t => t.includes('Lake View'))).toBe(true);
	expect(texts.some(t => t.trim() === 'p3')).toBe(false);
});
