/**
 * CXZ-1791: with Period = Custom dates, From and To each have a clear (X) inside the box. It shows
 * only while that box holds a date, clears that date alone, and the widgets run again without it.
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
import { DashboardView } from '../ui/DashboardView';

let root: Root;
let host: HTMLDivElement;
let runs: string[] = [];
beforeEach(() => {
	runs = [];
	jest.useFakeTimers();
	window.sessionStorage.clear();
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

const transport = {
	...fixtureTransport,
	async call(fn: string, args: any) {
		if (/reportRun$/.test(fn)) runs.push(JSON.stringify(args?.spec ?? args));
		return fixtureTransport.call(fn, args);
	},
} as typeof fixtureTransport;

const box = (label: string) =>
	document.body.querySelector(`input[type="date"][aria-label="${label}"]`) as HTMLInputElement;
const clear = (label: string) =>
	document.body.querySelector(`button[aria-label="Clear ${label}"]`) as HTMLButtonElement | null;

function setValue(el: HTMLInputElement | HTMLSelectElement, value: string) {
	const proto = el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
	const set = Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!;
	act(() => {
		set.call(el, value);
		el.dispatchEvent(
			new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }),
		);
	});
}

async function openCustomDates() {
	act(() =>
		root.render(
			<DashboardView
				transport={transport}
				catalogFunction="CxZump.reportCatalog"
				runFunction="CxZump.reportRun"
				name="customdates"
				editable
			/>,
		),
	);
	await settle();
	setValue(document.body.querySelector('select._rpSelect') as HTMLSelectElement, 'CUSTOM');
	await settle();
}

test('no X while a date box is empty, one in each box once it holds a date', async () => {
	await openCustomDates();
	expect(clear('From')).toBeNull();
	expect(clear('To')).toBeNull();
	setValue(box('From'), '2026-12-01');
	expect(clear('From')).not.toBeNull();
	expect(clear('To')).toBeNull();
	setValue(box('To'), '2026-12-31');
	expect(clear('To')).not.toBeNull();
});

test('the X clears its own date only and the widgets run again without the dates', async () => {
	await openCustomDates();
	setValue(box('From'), '2026-12-01');
	setValue(box('To'), '2026-12-31');
	await settle();
	expect(runs.some(r => r.includes('2026-12-01'))).toBe(true);

	runs = [];
	act(() => clear('From')!.click());
	await settle();
	expect(box('From').value).toBe('');
	expect(clear('From')).toBeNull();
	expect(box('To').value).toBe('2026-12-31');
	expect(clear('To')).not.toBeNull();
	expect(runs.length).toBeGreaterThan(0);
	expect(runs.some(r => r.includes('2026-12-31'))).toBe(false);

	setValue(box('From'), '2026-12-05');
	act(() => clear('To')!.click());
	await settle();
	expect(box('To').value).toBe('');
	expect(box('From').value).toBe('2026-12-05');
});
