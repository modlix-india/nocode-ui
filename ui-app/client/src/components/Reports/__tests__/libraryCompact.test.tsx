/**
 * ADZ-2656: the compact widget catalog (Dashboard `compactLibrary`, library mode): one top bar
 * with the count, Data, Reset to defaults and New widget; four column cards with a type badge,
 * an On dashboard switch and a menu with Edit, Style, Duplicate and Delete. Without the prop the
 * library is exactly as it was (CxZump, LeadZump).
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

async function open(name: string, extra: { compactLibrary?: boolean }) {
	act(() =>
		root.render(
			<DashboardView
				transport={fixtureTransport}
				catalogFunction="CxZump.reportCatalog"
				runFunction="CxZump.reportRun"
				name={name}
				editable
				mode="library"
				lockMode
				{...extra}
			/>,
		),
	);
	await settle();
}
const barText = () =>
	[...document.body.querySelectorAll('._rpListHead button')].map(
		b => b.textContent?.trim() ?? '',
	);
const items = () =>
	[...document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].map(
		b => b.textContent?.trim() ?? '',
	);

test('compact: count, Data, Reset to defaults and New widget sit in one top bar, with four column cards', async () => {
	await open('lib_compact', { compactLibrary: true });
	const top = document.body.querySelector('._rpLibTop')!;
	expect(top.querySelector('._rpLibCount')?.textContent).toMatch(
		/\d+ of 100 saved · \d+ of 24 on the dashboard/,
	);
	expect(barText()).toEqual(['Data', 'Reset to defaults', 'New widget']);
	// the count line is not repeated above the cards
	expect(document.body.querySelectorAll('._rpLib > ._rpMuted').length).toBe(0);
	expect(document.body.querySelector('._rpCards._rpC4')).not.toBeNull();
	const first = document.body.querySelector('._rpC4 ._rpCard')!;
	expect(first.querySelector('._rpTypeBadge')?.textContent).toBeTruthy();
	expect(first.querySelector('input[role="switch"]')).not.toBeNull();
});

test('compact: the card menu has Edit, Style, Duplicate and Delete; Style opens the style panel', async () => {
	await open('lib_compact_menu', { compactLibrary: true });
	act(() =>
		(
			document.body.querySelector(
				'._rpC4 ._rpCard button[aria-haspopup="menu"]',
			) as HTMLElement
		).click(),
	);
	await settle(50);
	const t = items();
	expect(t.slice(0, 2)).toEqual(['Edit', 'Style']);
	expect(t).toContain('Duplicate');
	expect(t[t.length - 1]).toBe('Delete');
	act(() =>
		[...document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
			.find(b => b.textContent?.trim() === 'Style')!
			.click(),
	);
	await settle(50);
	expect(document.body.querySelector('[aria-label="Style"]')).not.toBeNull();
});

test('compact: Reset to defaults asks first; New widget opens the builder', async () => {
	await open('lib_compact_reset', { compactLibrary: true });
	const btn = (l: string) =>
		[...document.body.querySelectorAll<HTMLButtonElement>('._rpListHead button')].find(
			b => b.textContent?.trim() === l,
		)!;
	act(() => btn('Reset to defaults').click());
	await settle(50);
	expect(document.body.textContent).toContain('Reset to the app defaults?');
	act(() => btn('Cancel').click());
	await settle(50);
	act(() => btn('New widget').click());
	await settle(50);
	expect(document.body.querySelector('[aria-label="New widget"]')).not.toBeNull();
});

test('not compact: the library is as before (Dashboard-less bar, New report, no badge, no Style)', async () => {
	await open('lib_plain', {});
	expect(document.body.querySelector('._rpLibTop')).toBeNull();
	expect(document.body.querySelector('._rpC4')).toBeNull();
	expect(document.body.querySelector('._rpTypeBadge')).toBeNull();
	expect(barText()).toEqual(['Data', 'New report']);
	act(() =>
		(
			document.body.querySelector('._rpCard button[aria-haspopup="menu"]') as HTMLElement
		).click(),
	);
	await settle(50);
	expect(items()).not.toContain('Style');
});
