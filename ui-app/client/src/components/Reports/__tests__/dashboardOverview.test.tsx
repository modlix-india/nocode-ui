/**
 * ADZ-2651 (AdZump Dashboard Overview): defaults kept out of the dashboard (`onDashboard: false`), modes
 * (pills that switch a default's chart in place), `overTime` (a one day period shows 30 days), a function
 * source taking a list of quick picks, and a LINE view with `barSeries` (columns and lines).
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

import { buildChartConfig, ChartTheme } from '../reportChartConfig';
import { reconcile, seedDoc } from '../dashboardModel';
import { effectiveSpec } from '../reportSpecUtil';
import { ReportWidgetView } from '../ui/ReportWidgetView';
import { CatalogDefault, ReportCatalog, ReportSpec, ReportSuccess } from '../reportTypes';

const kpi = (id: string, onDashboard?: boolean): CatalogDefault => ({
	id,
	name: id,
	...(onDashboard === undefined ? {} : { onDashboard }),
	spec: {
		v: 1,
		source: 'cases',
		measures: [{ fn: 'COUNT', as: 'n' }],
		view: { type: 'KPI' },
	},
});

describe('onDashboard: false', () => {
	const cat: ReportCatalog = {
		sources: {},
		defaults: [kpi('a'), kpi('b', false), kpi('c', true)],
	};

	test('a first visit saves every default but places only the ones meant for the dashboard', () => {
		const doc = seedDoc(cat);
		expect(Object.keys(doc.widgets).sort()).toEqual(['a', 'b', 'c']);
		expect(doc.layout.map(l => l.id).sort()).toEqual(['a', 'c']);
		expect(doc.seenDefaults.sort()).toEqual(['a', 'b', 'c']);
	});

	test('a default shipped later with it off is in the library, not added on top as New', () => {
		const first = seedDoc({ sources: {}, defaults: [kpi('a')] });
		const r = reconcile(first, cat);
		expect(Object.keys(r.doc.widgets).sort()).toEqual(['a', 'b', 'c']);
		expect(r.doc.layout.map(l => l.id).sort()).toEqual(['a', 'c']);
		expect(r.doc.layout.find(l => l.id === 'c')?.isNew).toBe(true);
		expect(r.doc.seenDefaults).toContain('b');
	});
});

describe('a function source takes the whole list of a quick pick', () => {
	const cat: ReportCatalog = {
		sources: {
			series: {
				kind: 'FUNCTION',
				function: 'X.series',
				params: { adAccountId: [], platform: [], other: '' },
				periodParams: { from: 'dateFrom', to: 'dateTo', format: 'DATE', field: 'period' },
			},
		},
	};
	const spec: ReportSpec = {
		v: 1,
		source: 'series',
		filters: [{ field: 'period', period: 'LAST_30_DAYS' }],
		view: { type: 'LINE', x: 'day', y: ['n'] },
	};

	test('a list parameter gets every value, a single parameter one value only', () => {
		const e = effectiveSpec(spec, {
			catalog: cat,
			dashboard: {
				quick: { adAccountId: ['1', '2'], platform: ['META'], other: ['a', 'b'] },
			},
		});
		expect(e.spec.params).toEqual({ adAccountId: ['1', '2'], platform: ['META'] });
		expect(e.skipped).toContain('other');
		const one = effectiveSpec(spec, { catalog: cat, dashboard: { quick: { other: ['a'] } } });
		expect(one.spec.params).toEqual({ other: 'a' });
	});
});

describe('LINE with barSeries', () => {
	const theme: ChartTheme = {
		palette: ['#111', '#222', '#333'],
		text: 'rgb(10, 10, 10)',
		muted: 'rgb(90, 90, 90)',
		grid: 'rgb(200, 200, 200)',
		surface: 'rgb(255, 255, 255)',
	};
	const out: ReportSuccess = {
		ok: true,
		columns: [
			{ key: 'day', kind: 'DATE', label: 'Day' },
			{ key: 'spend', kind: 'MEASURE', label: 'Spend', format: 'MONEY', currency: 'INR' },
			{ key: 'leads', kind: 'MEASURE', label: 'Platform leads', format: 'NUMBER' },
			{ key: 'crm', kind: 'MEASURE', label: 'CRM leads', format: 'NUMBER' },
		],
		rows: [
			{ day: '2026-12-01', spend: 100, leads: 4, crm: 1 },
			{ day: '2026-12-02', spend: 150, leads: 5, crm: 2 },
		],
	};
	const build = (barSeries?: string[]) =>
		buildChartConfig(
			out,
			{ type: 'LINE', x: 'day', y: ['spend', 'leads', 'crm'], style: { barSeries } },
			theme,
			{ locale: 'en-US' },
		);

	test('the named series are columns on the left axis, the rest lines on the right axis', () => {
		const c = build(['spend']);
		expect(c.type).toBe('bar');
		const [spend, leads, crm] = c.data.datasets;
		expect(spend.type).not.toBe('line');
		expect(spend.yAxisID).toBeUndefined();
		expect(leads.type).toBe('line');
		expect(leads.yAxisID).toBe('y1');
		expect(crm.type).toBe('line');
		expect(crm.yAxisID).toBe('y1');
		expect(c.options.scales.y1.position).toBe('right');
	});

	test('without barSeries it stays a line chart; a name that is not a measure changes nothing', () => {
		expect(build().type).toBe('line');
		expect(build(['nothing']).type).toBe('line');
	});
});

describe('modes and overTime on a widget', () => {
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
							rows: [{ day: '2026-12-01', n: 1 }],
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
	const mk = (id: string, label: string, source: string): any => ({
		id,
		label,
		subtitle: `About ${label}`,
		spec: {
			v: 1,
			source,
			filters: [{ field: 'metricDate', period: 'LAST_30_DAYS' }],
			groupBy: [{ field: 'metricDate', bucket: 'DAY', as: 'day' }],
			measures: [{ fn: 'COUNT', as: 'n' }],
			view: { type: 'LINE', x: 'day', y: ['n'] },
		},
	});
	const modes = [mk('one', 'First', 'cases'), mk('two', 'Second', 'cases')];
	const dflt: CatalogDefault = {
		id: 'eff',
		name: 'Efficiency',
		overTime: true,
		subtitle: 'Plain line',
		modes,
		spec: modes[0].spec,
	};
	const catalog: ReportCatalog = {
		sources: { cases: { kind: 'STORAGE', storage: 'cases', fields: {} } },
		defaults: [dflt],
	};
	const render = (over: Record<string, any> = {}) =>
		act(() =>
			root.render(
				<ReportWidgetView
					transport={transport}
					runFunction="X.reportRun"
					catalog={catalog}
					spec={dflt.spec}
					name="Efficiency"
					defaultId="eff"
					appDefault
					dashboard={{ period: 'TODAY' }}
					{...over}
				/>,
			),
		);
	const flush = async () => {
		await act(async () => {
			jest.advanceTimersByTime(300);
			await Promise.resolve();
		});
	};
	const pills = () => [...document.body.querySelectorAll('._rpMode')] as HTMLButtonElement[];

	beforeEach(() => {
		jest.useFakeTimers();
		runs.length = 0;
		host = document.createElement('div');
		document.body.appendChild(host);
		root = createRoot(host);
	});
	afterEach(() => {
		act(() => root.unmount());
		host.remove();
		jest.useRealTimers();
	});

	test('pills show for an unedited default, the first is on, a click switches the data and the line', async () => {
		render();
		await flush();
		expect(pills().map(p => p.textContent)).toEqual(['First', 'Second']);
		expect(pills()[0].getAttribute('aria-selected')).toBe('true');
		expect(document.body.querySelector('._rpDesc')?.textContent).toBe('About First');
		act(() => pills()[1].click());
		await flush();
		expect(pills()[1].getAttribute('aria-selected')).toBe('true');
		expect(document.body.querySelector('._rpDesc')?.textContent).toBe('About Second');
	});

	test('an edited default (appDefault off) shows no pills and no line', async () => {
		render({ appDefault: false });
		await flush();
		expect(pills()).toEqual([]);
		expect(document.body.querySelector('._rpDesc')).toBeNull();
	});

	test('overTime: Today or Yesterday run the last 30 days, another period runs as picked', async () => {
		render();
		await flush();
		const f = (s: ReportSpec) => (s.filters ?? []).find(x => x.field === 'metricDate')?.period;
		expect(f(runs[runs.length - 1])).toBe('LAST_30_DAYS');
		render({ dashboard: { period: 'LAST_7_DAYS' } });
		await flush();
		expect(f(runs[runs.length - 1])).toBe('LAST_7_DAYS');
	});
});
