/**
 * LZT-2977: the First call tab of a dashboard shows no bar buttons (Export PDF, Export file,
 * Import file, Add widget, Library). `showExports` off hides the two exports, `editable` off the
 * other three; each widget's own menu keeps Export CSV and Export Excel. Other dashboards (the
 * default showExports) keep every button.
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

const barText = () =>
	[...document.body.querySelectorAll('._rpBarActions button')].map(
		b => b.textContent?.trim() ?? '',
	);
const allText = () =>
	[...document.body.querySelectorAll('button')].map(b => b.textContent?.trim() ?? '');

async function open(name: string, extra: { editable?: boolean; showExports?: boolean }) {
	act(() =>
		root.render(
			<DashboardView
				transport={fixtureTransport}
				catalogFunction="CxZump.reportCatalog"
				runFunction="CxZump.reportRun"
				name={name}
				{...extra}
			/>,
		),
	);
	await settle();
}

const BAR = ['Export PDF', 'Export file', 'Import file', 'Add widget', 'Library'];

test('an editable dashboard keeps every bar button by default', async () => {
	await open('dash_default', { editable: true });
	expect(document.body.querySelectorAll('._rpTile').length).toBeGreaterThan(0);
	for (const b of BAR) expect(barText()).toContain(b);
});

test('showExports off hides only Export PDF and Export file', async () => {
	await open('dash_noexports', { editable: true, showExports: false });
	expect(barText()).not.toContain('Export PDF');
	expect(barText()).not.toContain('Export file');
	for (const b of ['Import file', 'Add widget', 'Library']) expect(barText()).toContain(b);
});

test('showExports off and not editable: no bar buttons, widgets, filters and widget exports stay', async () => {
	await open('dash_firstcall', { editable: false, showExports: false });
	expect(document.body.querySelectorAll('._rpTile').length).toBeGreaterThan(0);
	expect(document.body.querySelector('._rpBarActions')).toBeNull();
	for (const b of BAR) expect(allText()).not.toContain(b);
	// The filter bar still shows (Period).
	expect(document.body.querySelector('select._rpSelect')).not.toBeNull();
	// A widget's menu still offers Export CSV and Export Excel.
	const menuBtn = document.body.querySelector(
		'._rpTile button[aria-label="More"]',
	) as HTMLButtonElement;
	expect(menuBtn).not.toBeNull();
	act(() => menuBtn.click());
	await settle(50);
	const items = [...document.body.querySelectorAll('[role="menuitem"]')].map(
		b => b.textContent?.trim() ?? '',
	);
	expect(items).toContain('Export CSV');
	expect(items).toContain('Export Excel');
});
