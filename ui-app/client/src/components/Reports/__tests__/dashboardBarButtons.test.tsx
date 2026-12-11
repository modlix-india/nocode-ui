/**
 * LZT-2977: the First call tab of a dashboard shows no bar actions (Export PDF, Export file,
 * Import file, Add widget, Library). `showExports` off hides the two exports, `editable` off the
 * other three; each widget's own menu keeps Export CSV and Export Excel. Other dashboards (the
 * default showExports) keep every action.
 * LZT-2982: the five actions sit in one More menu on the bar (left out when they do not apply,
 * no button when none does), by keyboard too.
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

/** LZT-2982: the bar's own buttons (the five actions live in one More menu). */
const barText = () =>
	[...document.body.querySelectorAll('._rpBarActions button')].map(
		b => b.textContent?.trim() ?? '',
	);
const allText = () =>
	[...document.body.querySelectorAll('button')].map(b => b.textContent?.trim() ?? '');
const moreBtn = () =>
	document.body.querySelector(
		'._rpBarActions button[aria-haspopup="menu"]',
	) as HTMLButtonElement | null;
const moreMenu = () => document.body.querySelector('[role="menu"][aria-label="More"]');
const menuItems = () => [
	...(moreMenu()?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []),
];
/** Opens the bar's More menu and returns its items' text. */
async function menuText() {
	if (!moreMenu()) act(() => moreBtn()!.click());
	await settle(50);
	return menuItems().map(b => b.textContent?.trim() ?? '');
}
const pick = async (label: string) => {
	await menuText();
	act(() =>
		menuItems()
			.find(b => b.textContent?.trim() === label)!
			.click(),
	);
	await settle(50);
};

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

test('an editable dashboard shows one More button with every action, in order', async () => {
	await open('dash_default', { editable: true });
	expect(document.body.querySelectorAll('._rpTile').length).toBeGreaterThan(0);
	// LZT-2982: one button on the bar, not five.
	expect(barText()).toEqual(['More']);
	for (const b of BAR) expect(barText()).not.toContain(b);
	const btn = moreBtn()!;
	expect(btn.getAttribute('aria-haspopup')).toBe('menu');
	expect(btn.getAttribute('aria-expanded')).toBe('false');
	expect(await menuText()).toEqual(BAR);
	expect(btn.getAttribute('aria-expanded')).toBe('true');
	// The file input stays on the page for Import file.
	expect(document.body.querySelector('._rpBarActions input[type="file"]')).not.toBeNull();
});

test('showExports off leaves Export PDF and Export file out of the menu', async () => {
	await open('dash_noexports', { editable: true, showExports: false });
	expect(await menuText()).toEqual(['Import file', 'Add widget', 'Library']);
});

test('not editable with exports: the menu has only the two exports', async () => {
	await open('dash_readonly', { editable: false });
	expect(await menuText()).toEqual(['Export PDF', 'Export file']);
	expect(document.body.querySelector('._rpBarActions input[type="file"]')).toBeNull();
});

test('showExports off and not editable: no More button, widgets, filters and widget exports stay', async () => {
	await open('dash_firstcall', { editable: false, showExports: false });
	expect(document.body.querySelectorAll('._rpTile').length).toBeGreaterThan(0);
	expect(document.body.querySelector('._rpBarActions')).toBeNull();
	expect(moreBtn()).toBeNull();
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

test('the menu works by keyboard: first item focused, arrows move, Escape closes back to the button', async () => {
	await open('dash_keys', { editable: true });
	await menuText();
	const items = menuItems();
	expect(document.activeElement).toBe(items[0]);
	act(() => {
		items[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
	});
	expect(document.activeElement).toBe(items[1]);
	act(() => {
		items[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
	});
	expect(document.activeElement).toBe(items[items.length - 1]);
	act(() => {
		document.activeElement!.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
		);
	});
	expect(document.activeElement).toBe(items[0]);
	act(() => {
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
	});
	await settle(50);
	expect(moreMenu()).toBeNull();
	expect(moreBtn()!.getAttribute('aria-expanded')).toBe('false');
	expect(document.activeElement).toBe(moreBtn());
});

test('a click outside closes the menu; a second click on More closes it too', async () => {
	await open('dash_outside', { editable: true });
	await menuText();
	expect(moreMenu()).not.toBeNull();
	act(() => {
		document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
	});
	await settle(50);
	expect(moreMenu()).toBeNull();
	await menuText();
	expect(moreMenu()).not.toBeNull();
	act(() => moreBtn()!.click());
	await settle(50);
	expect(moreMenu()).toBeNull();
});

test('Library from the menu opens the library, which keeps a visible Dashboard button back', async () => {
	await open('dash_lib', { editable: true });
	await pick('Library');
	expect(moreMenu()).toBeNull();
	expect(document.body.querySelectorAll('._rpCard').length).toBeGreaterThan(0);
	const back = [...document.body.querySelectorAll('button')].find(
		b => b.textContent?.trim() === 'Dashboard',
	) as HTMLButtonElement;
	expect(back).toBeDefined();
	act(() => back.click());
	await settle(50);
	expect(barText()).toEqual(['More']);
});

test('Add widget from the menu opens the editor; Import file opens the file picker', async () => {
	await open('dash_add', { editable: true });
	await pick('Add widget');
	expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
	act(() => root.render(<></>));
	await open('dash_import', { editable: true });
	const input = document.body.querySelector(
		'._rpBarActions input[type="file"]',
	) as HTMLInputElement;
	const click = jest.spyOn(input, 'click').mockImplementation(() => undefined);
	await pick('Import file');
	expect(click).toHaveBeenCalled();
	expect(moreMenu()).toBeNull();
});
