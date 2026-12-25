/**
 * ADZ-2807: a chart over time (`overTime`) keeps showing `widenTo` (default the last 30 days) while the
 * dashboard period is one day, and now says why on the chart: "Today has one point, so the last 30
 * days are shown". No line on other periods, on widgets that are not over time, or on a mini preview.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('../../../context/StoreContext', () => ({
	getDataFromPath: () => undefined,
	setData: () => undefined,
}));
jest.mock('../ui/ReportChart', () => ({
	__esModule: true,
	default: React.forwardRef(() => <div className="fakeChart" />),
}));

import { CatalogDefault, ReportCatalog, ReportSpec } from '../reportTypes';
import { ReportWidgetView, widenNote } from '../ui/ReportWidgetView';

describe('widenNote', () => {
	test('one day periods name themselves and the period shown', () => {
		expect(widenNote('TODAY', 'LAST_30_DAYS')).toBe(
			'Today has one point, so the last 30 days are shown',
		);
		expect(widenNote('YESTERDAY', 'LAST_30_DAYS')).toBe(
			'Yesterday has one point, so the last 30 days are shown',
		);
		expect(widenNote('TODAY', 'LAST_7_DAYS')).toBe(
			'Today has one point, so the last 7 days are shown',
		);
		expect(widenNote('TODAY', 'THIS_MONTH')).toBe(
			'Today has one point, so this month is shown',
		);
		expect(widenNote('TODAY', 'LAST_MONTH')).toBe(
			'Today has one point, so the last month is shown',
		);
	});
	test('no line for other periods', () => {
		expect(widenNote('LAST_7_DAYS', 'LAST_30_DAYS')).toBeUndefined();
		expect(widenNote(undefined, 'LAST_30_DAYS')).toBeUndefined();
	});
});

describe('the line on the widget', () => {
	let root: Root;
	let host: HTMLDivElement;
	const runs: ReportSpec[] = [];
	const transport = {
		async call(_fn: string, args: any) {
			runs.push(args?.spec);
			return [
				{
					name: 'output',
					result: {
						result: {
							ok: true,
							columns: [
								{ key: 'day', kind: 'DATE' },
								{ key: 'n', kind: 'MEASURE', format: 'NUMBER' },
							],
							rows: [{ day: '2026-12-01', day_label: '1 Dec', n: 1 }],
							period: { from: '2026-11-24', to: '2026-12-23', label: 'Last 30 days' },
						},
					},
				},
			];
		},
		async loadDoc() {
			return {};
		},
		async saveDoc() {
			return;
		},
	} as any;
	const spec: ReportSpec = {
		v: 1,
		source: 'cases',
		filters: [{ field: 'metricDate', period: 'LAST_30_DAYS' }],
		groupBy: [{ field: 'metricDate', bucket: 'DAY', as: 'day' }],
		measures: [{ fn: 'COUNT', as: 'n' }],
		view: { type: 'LINE', x: 'day', y: ['n'] },
	};
	const over: CatalogDefault = { id: 'over', name: 'Over time', overTime: true, spec };
	const week: CatalogDefault = {
		id: 'week',
		name: 'Last week',
		overTime: true,
		widenTo: 'LAST_7_DAYS',
		spec,
	};
	const plain: CatalogDefault = { id: 'plain', name: 'Plain', spec };
	const catalog: ReportCatalog = {
		sources: {
			cases: {
				kind: 'STORAGE',
				storage: 'cases',
				fields: { metricDate: { kind: 'DATE', label: 'Day' } },
			},
		},
		defaults: [over, week, plain],
	};
	beforeEach(() => {
		jest.useFakeTimers();
		host = document.createElement('div');
		document.body.appendChild(host);
		root = createRoot(host);
		runs.length = 0;
	});
	afterEach(() => {
		act(() => root.unmount());
		host.remove();
		jest.useRealTimers();
	});
	async function settle() {
		for (let i = 0; i < 8; i++)
			await act(async () => {
				jest.advanceTimersByTime(300);
				await Promise.resolve();
			});
	}
	const render = async (id: string, period: string, extra: Record<string, any> = {}) => {
		act(() =>
			root.render(
				<ReportWidgetView
					transport={transport}
					runFunction="X.reportRun"
					catalog={catalog}
					spec={spec}
					name={id}
					defaultId={id}
					appDefault
					dashboard={{ period: period as any }}
					{...extra}
				/>,
			),
		);
		await settle();
		return host.querySelector('._rpWidenNote');
	};

	test('Today: the chart runs on the last 30 days and says why, quietly', async () => {
		const note = await render('over', 'TODAY');
		expect(note?.textContent).toBe('Today has one point, so the last 30 days are shown');
		// The same muted small line as the widget's description: theme colours only.
		expect(note?.className).toContain('_rpDesc');
		expect(note?.getAttribute('role')).toBe('note');
		expect(runs.at(-1)?.filters?.find(f => f.period)?.period).toBe('LAST_30_DAYS');
	});
	test('Yesterday, and a default that widens to 7 days, use their own words', async () => {
		expect((await render('over', 'YESTERDAY'))?.textContent).toBe(
			'Yesterday has one point, so the last 30 days are shown',
		);
		expect((await render('week', 'TODAY'))?.textContent).toBe(
			'Today has one point, so the last 7 days are shown',
		);
	});
	test('no line on other periods, on a widget not over time, or on a mini preview', async () => {
		expect(await render('over', 'LAST_7_DAYS')).toBeNull();
		expect(await render('plain', 'TODAY')).toBeNull();
		expect(await render('over', 'TODAY', { mini: true })).toBeNull();
	});
});
