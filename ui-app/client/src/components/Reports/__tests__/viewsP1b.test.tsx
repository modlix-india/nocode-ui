/**
 * P1b in jsdom against the sample data transport: click-through (CONTRACT 8.0), View records,
 * compare, the mark menu, the shelves editor and import (8.1 to 8.3). chart.js is stubbed (no
 * canvas); the stub keeps the props so a mark click can be simulated.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('../../../context/StoreContext', () => ({
	getDataFromPath: () => undefined,
	setData: () => undefined,
}));
const chartProps: { current?: any } = {};
jest.mock('../ui/ReportChart', () => ({
	__esModule: true,
	default: React.forwardRef((p: any, _ref) => {
		chartProps.current = p;
		return <div className="fakeChart" />;
	}),
}));

import { fixtureTransport, FIXTURE_CATALOG } from '../fixtures/reportFixtures';
import { ReportWidgetView } from '../ui/ReportWidgetView';
import { ReportEditorView } from '../ui/ReportEditorView';
import { DashboardView } from '../ui/DashboardView';
import { resetStore } from '../dashboardStore';
import { clearCatalogCache } from '../reportApi';
import { reportFile } from '../reportExport';
import { ReportSpec } from '../reportTypes';

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
	jest.useFakeTimers();
	host = document.createElement('div');
	document.body.appendChild(host);
	root = createRoot(host);
	resetStore();
	clearCatalogCache();
	chartProps.current = undefined;
});
afterEach(() => {
	act(() => root.unmount());
	host.remove();
	jest.useRealTimers();
});

async function settle(ms = 400, n = 6) {
	for (let i = 0; i < n; i++)
		await act(async () => {
			jest.advanceTimersByTime(ms);
			await Promise.resolve();
		});
}

const button = (text: string | RegExp) =>
	[...document.body.querySelectorAll('button')].find(b =>
		typeof text === 'string' ? b.textContent?.trim() === text : text.test(b.textContent ?? ''),
	) as HTMLButtonElement | undefined;

const kpi = FIXTURE_CATALOG.defaults!.find(d => d.id === 'totalBookings')!.spec;
const RUN = 'CxZump.reportRun';

test('a KPI with a count link opens the cases list with the filter and period filled (click and Enter)', async () => {
	const nav = jest.fn();
	act(() =>
		root.render(
			<ReportWidgetView
				transport={fixtureTransport}
				runFunction={RUN}
				catalog={FIXTURE_CATALOG}
				spec={kpi}
				defaultId="totalBookings"
				dashboard={{ quick: { productId: ['p1'] } }}
				onNavigate={nav}
			/>,
		),
	);
	await settle();
	const tile = document.body.querySelector('._rpKpi[role="link"]') as HTMLElement;
	expect(tile).not.toBeNull();
	expect(tile.tabIndex).toBe(0);
	act(() => tile.click());
	expect(nav).toHaveBeenLastCalledWith(
		'/cases?dash=BOOKING&product=p1&from=2026-10-01&to=2026-12-31',
		false,
	);
	act(() => {
		tile.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
	});
	expect(nav).toHaveBeenCalledTimes(2);
	// A chart of the same source is no "View all" (that belongs under lists).
	expect(button(/View all/)).toBeUndefined();
});

test('My tasks: rows with a case open it, rows without do not; Load more appends pages', async () => {
	const nav = jest.fn();
	const tasks: ReportSpec = {
		v: 1,
		source: 'myTasks',
		params: { page: 0 },
		view: { type: 'TABLE' },
	};
	act(() =>
		root.render(
			<ReportWidgetView
				transport={fixtureTransport}
				runFunction={RUN}
				catalog={FIXTURE_CATALOG}
				spec={tasks}
				onNavigate={nav}
			/>,
		),
	);
	await settle();
	expect(document.body.querySelectorAll('._rpTable tbody tr').length).toBe(20);
	expect(document.body.querySelectorAll('tr._rpLinkRow').length).toBe(16);
	const first = document.body.querySelector('tr._rpLinkRow') as HTMLElement;
	act(() => first.click());
	expect(nav).toHaveBeenCalledWith('/caseView/c1', false);
	act(() => button('Load more')!.click());
	await settle();
	expect(document.body.querySelectorAll('._rpTable tbody tr').length).toBe(40);
	act(() => button('Load more')!.click());
	await settle();
	expect(document.body.querySelectorAll('._rpTable tbody tr').length).toBe(45);
	expect(button('Load more')).toBeUndefined();
});

test("a column's own link (LZT-2907): its cells open it, the other cells still open the row's link", async () => {
	const nav = jest.fn();
	const catalog = {
		...FIXTURE_CATALOG,
		sources: {
			...FIXTURE_CATALOG.sources,
			myTasks: {
				...FIXTURE_CATALOG.sources.myTasks,
				columns: { title: { kind: 'DIMENSION', link: { path: '/tasks?task={_id}' } } },
			},
		},
	};
	const tasks: ReportSpec = {
		v: 1,
		source: 'myTasks',
		params: { page: 0 },
		view: { type: 'TABLE' },
	};
	act(() =>
		root.render(
			<ReportWidgetView
				transport={fixtureTransport}
				runFunction={RUN}
				catalog={catalog}
				spec={tasks}
				onNavigate={nav}
			/>,
		),
	);
	await settle();
	const cells = document.body.querySelectorAll('td._rpLinkCell[role="link"]');
	expect(cells.length).toBe(20);
	act(() => (cells[0] as HTMLElement).click());
	expect(nav).toHaveBeenLastCalledWith('/tasks?task=t1', false);
	expect(nav).toHaveBeenCalledTimes(1);
	act(() => {
		cells[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
	});
	expect(nav).toHaveBeenLastCalledWith('/tasks?task=t2', false);
	// A cell without a column link still opens the row's link.
	const plain = document.body.querySelector('tr._rpLinkRow td:not(._rpLinkCell)') as HTMLElement;
	act(() => plain.click());
	expect(nav).toHaveBeenLastCalledWith('/caseView/c1', false);
});

test('a table of cases shows "View all"; View records pages 100 at a time and rows open the case', async () => {
	const nav = jest.fn();
	const spec: ReportSpec = {
		v: 1,
		source: 'cases',
		measures: [{ fn: 'COUNT', as: 'n' }],
		groupBy: [{ field: 'productId', as: 'p' }],
		view: { type: 'TABLE' },
	};
	act(() =>
		root.render(
			<ReportWidgetView
				transport={fixtureTransport}
				runFunction={RUN}
				catalog={FIXTURE_CATALOG}
				spec={spec}
				onNavigate={nav}
			/>,
		),
	);
	await settle();
	// Aggregated rows have no case id: not links.
	expect(document.body.querySelectorAll('tr._rpLinkRow').length).toBe(0);
	act(() => button(/View all/)!.click());
	expect(nav).toHaveBeenLastCalledWith('/cases', false);
	act(() => (document.body.querySelector('[aria-label="More"]') as HTMLButtonElement).click());
	act(() => button('View records')!.click());
	await settle();
	const dialog = document.body.querySelector(
		'[role="dialog"][aria-label$="records"]',
	) as HTMLElement;
	expect(dialog.querySelectorAll('tbody tr').length).toBe(100);
	expect(dialog.textContent).toContain('1 to 100 of 230');
	expect([...dialog.querySelectorAll('th')].map(t => t.textContent)).not.toContain('_id');
	act(() => button(/Next/)!.click());
	await settle();
	expect(dialog.textContent).toContain('101 to 200 of 230');
	act(() => (dialog.querySelector('tbody tr') as HTMLElement).click());
	expect(nav).toHaveBeenLastCalledWith('/caseView/c101', false);
});

test('compare: the menu toggle adds a delta chip on the KPI; All time cannot compare', async () => {
	const quarter: ReportSpec = {
		...kpi,
		filters: [{ field: 'bookedAt', period: 'THIS_QUARTER' }],
	};
	act(() =>
		root.render(
			<ReportWidgetView
				transport={fixtureTransport}
				runFunction={RUN}
				catalog={FIXTURE_CATALOG}
				spec={quarter}
			/>,
		),
	);
	await settle();
	expect(document.body.querySelector('._rpDelta')).toBeNull();
	act(() => (document.body.querySelector('[aria-label="More"]') as HTMLButtonElement).click());
	act(() => button('Previous period')!.click());
	await settle();
	// ADZ-2412: the run gives both periods, so the chip is the change and the days follow it
	expect(document.body.querySelector('._rpDelta')?.textContent).toMatch(/%$/);
	expect(document.body.querySelector('._rpKpiPeriods')?.textContent).toMatch(
		/^\d{1,2}( \w{3}( \d{4})?)? to \d{1,2} \w{3}( \d{4})?, against \d{1,2}( \w{3}( \d{4})?)? to \d{1,2} \w{3}( \d{4})?$/,
	);

	act(() =>
		root.render(
			<ReportWidgetView
				transport={fixtureTransport}
				runFunction={RUN}
				catalog={FIXTURE_CATALOG}
				spec={{ ...kpi, name: 'x' } as any}
				key="b"
			/>,
		),
	);
	await settle();
	act(() => (document.body.querySelector('[aria-label="More"]') as HTMLButtonElement).click());
	expect(button('Previous period')!.disabled).toBe(true);
	expect(document.body.textContent).toContain('All time cannot be compared');
});

test('the mark menu offers hierarchy drill, Filter dashboard and View records', async () => {
	const onCross = jest.fn();
	const spec: ReportSpec = {
		v: 1,
		source: 'cases',
		measures: [{ fn: 'COUNT', as: 'n' }],
		groupBy: [{ field: 'productId', as: 'p' }],
		view: { type: 'BAR', x: 'p' },
	};
	act(() =>
		root.render(
			<ReportWidgetView
				transport={fixtureTransport}
				runFunction={RUN}
				catalog={FIXTURE_CATALOG}
				spec={spec}
				onCrossFilter={onCross}
			/>,
		),
	);
	await settle();
	await settle();
	expect(chartProps.current?.onMarkClick).toBeDefined();
	act(() => chartProps.current.onMarkClick({ datasetIndex: 0, index: 0, x: 10, y: 10 }));
	const items = [...document.body.querySelectorAll('[role="menu"] ._rpMenuItem')].map(
		b => b.textContent,
	);
	expect(items).toEqual([
		'Keep only',
		'Exclude',
		'Drill downunit',
		'Filter dashboard',
		'View data',
		'View records',
	]);
	act(() => button('Filter dashboard')!.click());
	expect(onCross).toHaveBeenCalledWith([
		{ field: 'productId', op: 'EQ', values: ['p1'], label: 'Project is Tower A' },
	]);
	act(() => chartProps.current.onMarkClick({ datasetIndex: 0, index: 0, x: 10, y: 10 }));
	act(() => button(/Drill down/)!.click());
	await settle();
	expect(document.body.querySelector('._rpCrumbs')?.textContent).toBe('All project/Tower A');
});

test('the shelves editor: tap a field, pick a shelf, undo with Ctrl+Z, Save as new', async () => {
	const onSave = jest.fn();
	const onSaveAsNew = jest.fn();
	act(() =>
		root.render(
			<ReportEditorView
				transport={fixtureTransport}
				catalog={FIXTURE_CATALOG}
				runFunction={RUN}
				initial={{ name: 'Mine', spec: kpi, refreshMin: 0 }}
				onSave={onSave}
				onSaveAsNew={onSaveAsNew}
			/>,
		),
	);
	await settle(700);
	const field = [...document.body.querySelectorAll('._rpField')].find(
		b => b.textContent === 'Project',
	) as HTMLButtonElement;
	act(() => field.click());
	act(() => button('Columns')!.click());
	await settle(700);
	const cols = document.body.querySelector('[data-shelf="columns"]')!;
	expect(cols.textContent).toContain('Project');
	act(() => {
		document.body
			.querySelector('._rpEditor')!
			.dispatchEvent(
				new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }),
			);
	});
	await settle(700);
	expect(document.body.querySelector('[data-shelf="columns"]')!.textContent).not.toContain(
		'Project',
	);
	act(() => (document.body.querySelector('[aria-label^="Redo"]') as HTMLButtonElement).click());
	await settle(700);
	expect(document.body.querySelector('[data-shelf="columns"]')!.textContent).toContain('Project');
	// Save opens the save dialog (name prefilled); Save as new is there.
	await act(async () =>
		(
			[...document.body.querySelectorAll('._rpBuilderFoot button')].find(
				b => b.textContent === 'Save',
			) as HTMLButtonElement
		).click(),
	);
	expect((document.body.querySelector('._rpModal input') as HTMLInputElement).value).toBe('Mine');
	await act(async () => button('Save as new')!.click());
	expect(onSaveAsNew).toHaveBeenCalledWith(
		expect.objectContaining({
			name: 'Mine',
			spec: expect.objectContaining({
				groupBy: [{ field: 'productId', as: 'productId' }],
				view: expect.objectContaining({ type: 'BAR', x: 'productId' }),
			}),
		}),
	);
	expect(onSave).not.toHaveBeenCalled();
	// Start over (no close handler here) puts the editor back to where it started.
	act(() => button('Start over')!.click());
	await settle(700);
	expect(document.body.querySelector('[data-shelf="columns"]')!.textContent).not.toContain(
		'Project',
	);
});

test('import a widget file into the library: checked, kept with the reason when refused', async () => {
	act(() =>
		root.render(
			<DashboardView
				transport={fixtureTransport}
				catalogFunction="CxZump.reportCatalog"
				runFunction={RUN}
				name="importtest"
				editable
				mode="library"
			/>,
		),
	);
	await settle();
	const before = document.body.querySelectorAll('._rpCard').length;
	const file = reportFile('CxZump', [
		{ id: 'a', name: 'Good one', spec: kpi },
		{ id: 'b', name: 'Bad one', spec: { ...kpi, source: 'nowhere' } },
	]);
	const input = document.body.querySelector('input[type="file"]') as HTMLInputElement;
	const f = new File([JSON.stringify(file)], 'w.json', { type: 'application/json' });
	Object.defineProperty(input, 'files', { value: [f], configurable: true });
	await act(async () => {
		input.dispatchEvent(new Event('change', { bubbles: true }));
	});
	await settle(400, 10);
	const dialog = document.body.querySelector('[aria-label="Import widgets"]') as HTMLElement;
	expect(dialog.textContent).toContain('Good one');
	expect(dialog.textContent).toContain('Kept, not available: Unknown source nowhere');
	act(() => button('Import')!.click());
	await settle();
	expect(document.body.querySelectorAll('._rpCard').length).toBe(before + 2);
	expect(document.body.textContent).toContain('Imported 2 widgets.');
	expect(document.body.textContent).toContain('Not available: Unknown source nowhere');
});

describe('drawers, modals and menus are in a portal under body (Style drawer bug)', () => {
	const scoped = () => {
		// The page's component root: the portal copies its scope classes.
		const wrap = document.createElement('div');
		wrap.className = 'comp compReportWidget';
		host.appendChild(wrap);
		return createRoot(wrap);
	};

	test('Style: outside the widget tree, in the scope classes; Close, Escape and the backdrop close it; focus goes back', async () => {
		const r2 = scoped();
		act(() =>
			r2.render(
				<ReportWidgetView
					transport={fixtureTransport}
					runFunction={RUN}
					catalog={FIXTURE_CATALOG}
					spec={kpi}
				/>,
			),
		);
		await settle();
		const open = () => {
			const b = document.body.querySelector('[aria-label="Style"]') as HTMLButtonElement;
			b.focus();
			act(() => b.click());
			return b;
		};
		const drawer = () =>
			document.body.querySelector('._rpDrawer[role="dialog"]') as HTMLElement | null;

		const trigger = open();
		expect(drawer()).not.toBeNull();
		expect(host.contains(drawer())).toBe(false);
		const portal = drawer()!.closest('[data-rp-portal]') as HTMLElement;
		expect(portal.parentElement).toBe(document.body);
		expect(portal.className).toBe('comp compReportWidget _rpPortal');
		expect(drawer()!.contains(document.activeElement)).toBe(true);
		act(() => (drawer()!.querySelector('[aria-label="Close"]') as HTMLButtonElement).click());
		expect(drawer()).toBeNull();
		expect(document.activeElement).toBe(trigger);

		open();
		act(() => {
			document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		});
		expect(drawer()).toBeNull();

		open();
		act(() => (portal.ownerDocument.querySelector('._rpBackdrop') as HTMLElement).click());
		expect(drawer()).toBeNull();
		act(() => r2.unmount());
	});

	test('View data and the widget menu are portaled too; Escape closes a menu before the modal', async () => {
		act(() =>
			root.render(
				<ReportWidgetView
					transport={fixtureTransport}
					runFunction={RUN}
					catalog={FIXTURE_CATALOG}
					spec={kpi}
				/>,
			),
		);
		await settle();
		act(() =>
			(document.body.querySelector('[aria-label="More"]') as HTMLButtonElement).click(),
		);
		const menu = document.body.querySelector('._rpPopFixed[role="menu"]') as HTMLElement;
		expect(menu).not.toBeNull();
		expect(host.contains(menu)).toBe(false);
		act(() => button('View data')!.click());
		const modal = () => document.body.querySelector('._rpModal[role="dialog"]');
		expect(modal()).not.toBeNull();
		act(() => {
			document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		});
		expect(modal()).toBeNull();
	});
});

test('LZT-2936: two lines meeting at one point offer one Open per line', async () => {
	const nav = jest.fn();
	const spec: ReportSpec = {
		v: 1,
		source: 'cases',
		measures: [
			{ fn: 'COUNT', as: 'won' },
			{ fn: 'COUNT', as: 'lost' },
		],
		groupBy: [{ field: 'productId', as: 'p' }],
		view: { type: 'LINE', x: 'p' },
	};
	const catalog = {
		...FIXTURE_CATALOG,
		defaults: [
			...(FIXTURE_CATALOG.defaults ?? []),
			{
				id: 'wonLostT',
				name: 'Won and lost',
				spec,
				markLink: { path: '/deals?s={_measure}&p={p}' },
			},
		],
	} as any;
	act(() =>
		root.render(
			<ReportWidgetView
				transport={fixtureTransport}
				runFunction={RUN}
				catalog={catalog}
				spec={spec}
				defaultId="wonLostT"
				onNavigate={nav}
			/>,
		),
	);
	await settle();
	await settle();
	const menu = () =>
		[...document.body.querySelectorAll('[role="menu"] ._rpMenuItem')].map(b => b.textContent);
	// One line hit: the plain Open.
	act(() => chartProps.current.onMarkClick({ datasetIndex: 1, index: 0, x: 10, y: 10 }));
	expect(menu().filter(t => t?.startsWith('Open'))).toEqual(['Open']);
	act(() => button('Open')!.click());
	expect(nav).toHaveBeenLastCalledWith('/deals?s=lost&p=p1');
	// Both lines on the same spot (the Lost point was hit first): both open, in legend order.
	act(() =>
		chartProps.current.onMarkClick({
			datasetIndex: 1,
			index: 0,
			x: 10,
			y: 10,
			also: [{ datasetIndex: 0, index: 0 }],
		}),
	);
	const opens = menu().filter(t => t?.startsWith('Open'));
	expect(opens).toHaveLength(2);
	// The sample data names both lines Count; the catalog's Won deals and Lost deals read as such.
	expect(opens).toEqual(['Open Count 1', 'Open Count 2']);
	act(() => button(opens[0]!)!.click());
	expect(nav).toHaveBeenLastCalledWith('/deals?s=won&p=p1');
	act(() =>
		chartProps.current.onMarkClick({
			datasetIndex: 1,
			index: 0,
			x: 10,
			y: 10,
			also: [{ datasetIndex: 0, index: 0 }],
		}),
	);
	act(() => button(opens[1]!)!.click());
	expect(nav).toHaveBeenLastCalledWith('/deals?s=lost&p=p1');
});
