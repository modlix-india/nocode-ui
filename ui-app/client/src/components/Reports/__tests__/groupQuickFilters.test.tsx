/**
 * LZT-2977: a report group may list its own quick filters (`groups.<g>.quickFilters`), else the
 * catalog's `quickFilters` hold as before. The first call group adds a time of day filter that
 * is a function parameter only: no source has the field, its choices come from its options
 * function, and a single pick reaches the FUNCTION source as a parameter it allows.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('../ui/ReportChart', () => ({
	__esModule: true,
	default: React.forwardRef(() => <div className="fakeChart" />),
}));

import { resetStore } from '../dashboardStore';
import { FIXTURE_CATALOG, fixtureTransport } from '../fixtures/reportFixtures';
import { catalogForGroup } from '../groupsModel';
import { quickFilterShown } from '../quickCascade';
import { clearCatalogCache } from '../reportApi';
import { effectiveSpec, fieldLabel } from '../reportSpecUtil';
import { ReportCatalog, ReportSpec } from '../reportTypes';
import { DashboardView } from '../ui/DashboardView';

const HOUR_FN = 'LeadZumpV2.frtHourBands';
const catalog: ReportCatalog = {
	...FIXTURE_CATALOG,
	quickFilterOptions: { hourBand: HOUR_FN },
	quickFilterLabels: { hourBand: 'Time of day' },
	sources: {
		...FIXTURE_CATALOG.sources,
		firstCallLeads: {
			kind: 'FUNCTION',
			function: 'LeadZumpV2.firstCallQuery',
			resultPath: 'result.rows',
			allowedParams: ['productId', 'assignedUserId', 'hourBand'],
			columns: { code: { path: 'code', kind: 'DIMENSION', label: 'Deal' } },
		},
	},
	groups: {
		dashboard: { label: 'Dashboard', order: 1 },
		firstCall: {
			label: 'First call',
			order: 3,
			quickFilters: ['productId', 'assignedUserId', 'hourBand'],
		},
	},
};

describe('quick filters per group', () => {
	test("a group with its own list uses it; others keep the catalog's", () => {
		expect(catalogForGroup(catalog, 'firstCall')!.quickFilters).toEqual([
			'productId',
			'assignedUserId',
			'hourBand',
		]);
		expect(catalogForGroup(catalog, 'dashboard')!.quickFilters).toEqual([
			'productId',
			'assignedUserId',
		]);
		expect(catalogForGroup(catalog, 'u_mine')!.quickFilters).toEqual([
			'productId',
			'assignedUserId',
		]);
		// A name that is no group keeps the catalog itself.
		expect(catalogForGroup(catalog, 'main')).toBe(catalog);
	});

	test('a catalog without group lists is unchanged', () => {
		const plain = { ...FIXTURE_CATALOG };
		expect(catalogForGroup(plain, 'dashboard')!.quickFilters).toEqual(
			FIXTURE_CATALOG.quickFilters,
		);
	});

	test('an empty group list hides the quick filters of that group', () => {
		const none = { ...catalog, groups: { ...catalog.groups, firstCall: { quickFilters: [] } } };
		expect(catalogForGroup(none, 'firstCall')!.quickFilters).toEqual([]);
	});

	test('a filter with only an options function is shown, named by quickFilterLabels', () => {
		expect(quickFilterShown(catalog, 'hourBand')).toBe(true);
		expect(quickFilterShown(catalog, 'productId')).toBe(true);
		expect(quickFilterShown(catalog, 'nothing')).toBe(false);
		expect(fieldLabel(catalog, 'hourBand')).toBe('Time of day');
		// A source field's own label still wins.
		expect(
			fieldLabel(
				{ ...catalog, quickFilterLabels: { assignedUserId: 'Owner' } },
				'assignedUserId',
			),
		).toBe('RM');
	});

	test('one time of day pick reaches the FUNCTION source as its parameter', () => {
		const spec: ReportSpec = {
			v: 1,
			source: 'firstCallLeads',
			measures: [],
			view: { type: 'TABLE' },
		};
		const one = effectiveSpec(spec, {
			catalog,
			dashboard: { quick: { hourBand: ['BEFORE_9'], assignedUserId: ['u1'] } },
		});
		expect(one.spec.params).toEqual({ hourBand: 'BEFORE_9', assignedUserId: 'u1' });
		const two = effectiveSpec(spec, {
			catalog,
			dashboard: { quick: { hourBand: ['BEFORE_9', 'AFTER_8'] } },
		});
		expect(two.spec.params?.hourBand).toBeUndefined();
		expect(two.skipped).toEqual(['Time of day']);
	});
});

describe('the Dashboard bar', () => {
	let root: Root;
	let host: HTMLDivElement;
	let calls: Array<[string, any]>;
	const transport = {
		...fixtureTransport,
		async call(fn: string, args: any) {
			calls.push([fn, args]);
			if (/reportCatalog$/.test(fn)) return [{ name: 'output', result: { result: catalog } }];
			if (fn === HOUR_FN)
				return [
					{
						name: 'output',
						result: {
							result: {
								ok: true,
								rows: [
									{ k: 'BEFORE_9', k_label: 'Before 9 am' },
									{ k: 'AFTER_8', k_label: 'After 8 pm' },
								],
							},
						},
					},
				];
			return fixtureTransport.call(fn, args);
		},
	} as typeof fixtureTransport;

	beforeEach(() => {
		calls = [];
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
	const pickLabels = () =>
		[...host.querySelectorAll('._rpPick > label')].map(l =>
			(l.childNodes[0]?.textContent ?? '').trim(),
		);

	async function open(name: string) {
		act(() =>
			root.render(
				<DashboardView
					transport={transport}
					catalogFunction="LeadZumpV2.reportCatalog"
					runFunction="LeadZumpV2.reportRun"
					name={name}
				/>,
			),
		);
		await settle();
	}

	test('the first call group shows its own list, the time of day choices from its function', async () => {
		await open('firstCall');
		expect(pickLabels()).toEqual(['Project', 'RM', 'Time of day']);
		const timeOfDay = [...host.querySelectorAll('._rpPick')].find(p =>
			(p.textContent ?? '').includes('Time of day'),
		)!;
		act(() => (timeOfDay.querySelector('button') as HTMLButtonElement).click());
		await settle();
		const asked = calls.find(([fn]) => fn === HOUR_FN);
		expect(asked?.[1]).toEqual({ field: 'hourBand', picks: {} });
		// The choices open in a popover on the page body.
		expect(document.body.textContent).toContain('Before 9 am');
		expect(document.body.textContent).toContain('After 8 pm');
	});

	test("the dashboard group keeps the catalog's quick filters", async () => {
		await open('dashboard');
		expect(pickLabels()).toEqual(['Project', 'RM']);
	});
});
