/**
 * ADZ-2716 (AdZump Dashboard Overview): a widget over a host source (the page holds the rows) drawn as the action
 * queue (top 5 by severity, pills, one 116 px button per row, All N recommendations), a table widget with a row
 * button that hands the row to the page, `widenTo`, and a host source that never calls the runner.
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

import { queueRows, severityClass } from '../ui/ActionQueue';
import { effectiveSpec } from '../reportSpecUtil';
import { ReportWidgetView } from '../ui/ReportWidgetView';
import { CatalogDefault, ReportCatalog } from '../reportTypes';

const rows = [
	{
		qt: 'A',
		attention: 'HIGH',
		attentionLabel: 'High',
		rank: 1,
		title: 'a1',
		cta: 'Apply',
		context: 'ctx a1',
	},
	{
		qt: 'B',
		attention: 'CRITICAL',
		attentionLabel: 'Critical',
		rank: 0,
		title: 'b1',
		cta: 'Fix sync',
	},
	{ qt: 'B', attention: 'HIGH', attentionLabel: 'High', rank: 1, title: 'b2', cta: 'Review ad' },
	{
		qt: 'A',
		attention: 'CRITICAL',
		attentionLabel: 'Critical',
		rank: 0,
		title: 'a2',
		cta: 'Apply',
	},
	{ qt: 'A', attention: 'HIGH', attentionLabel: 'High', rank: 1, title: 'a3', cta: 'Apply' },
	{ qt: 'B', attention: 'HIGH', attentionLabel: 'High', rank: 1, title: 'b3', cta: 'Check ad' },
	{ qt: 'A', attention: 'HIGH', attentionLabel: 'High', rank: 1, title: 'a4', cta: 'Apply' },
];

describe('queueRows', () => {
	test('the top 5 by severity: critical first, then high, a blocker before an AI action of its level', () => {
		expect(queueRows(rows, 'ALL', 5).map(r => r.title)).toEqual(['b1', 'a2', 'a1', 'b2', 'a3']);
	});
	test('the pills keep one kind', () => {
		expect(queueRows(rows, 'B', 5).map(r => r.title)).toEqual(['b1', 'b2', 'b3']);
		expect(queueRows(rows, 'A', 2).map(r => r.title)).toEqual(['a2', 'a1']);
	});
	test('the severity class', () => {
		expect(severityClass('CRITICAL')).toBe('critical');
		expect(severityClass('high')).toBe('high');
		expect(severityClass(undefined)).toBe('housekeeping');
	});
});

describe('a host source widget', () => {
	let host: HTMLElement;
	let root: Root;
	const runs: any[] = [];
	const transport: any = {
		postJson: async (_u: string, body: any) => {
			runs.push(body);
			return { ok: true, columns: [], rows: [] };
		},
	};
	const dflt: CatalogDefault = {
		id: 'actionQueue',
		name: "Today's action queue",
		overTime: true,
		widenTo: 'LAST_7_DAYS',
		spec: {
			v: 1,
			source: 'actionQueue',
			filters: [{ field: 'period', period: 'TODAY' }],
			view: {
				type: 'LIST',
				title: "Today's action queue",
				style: { queue: true, maxRows: 5 },
			},
		},
	};
	const catalog: ReportCatalog = {
		sources: {
			actionQueue: {
				kind: 'FUNCTION',
				function: 'X.queue',
				host: 'queue',
				moreLink: { path: '/recommendations', label: 'Recommendations' },
				columns: { title: { kind: 'DIMENSION', label: 'What' } },
			},
			ads: {
				kind: 'FUNCTION',
				function: 'X.ads',
				rowAction: { label: 'Details' },
				columns: { name: { kind: 'DIMENSION', label: 'Ad' } },
			},
		},
		defaults: [dflt],
	};
	const flush = async () => {
		await act(async () => {
			jest.advanceTimersByTime(300);
			await Promise.resolve();
		});
	};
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

	test('it draws the top 5 rows with a 116 px button each and never calls the runner', async () => {
		const actions: any[] = [];
		act(() =>
			root.render(
				<ReportWidgetView
					transport={transport}
					runFunction="X.reportRun"
					catalog={catalog}
					spec={dflt.spec}
					name="Today's action queue"
					defaultId="actionQueue"
					appDefault
					dashboard={{ period: 'TODAY' }}
					hostData={{ items: rows, nai: 74 }}
					onAction={a => actions.push(a)}
				/>,
			),
		);
		await flush();
		expect(runs).toEqual([]);
		const q = document.body.querySelector('._rpQ') as HTMLElement;
		expect(q).toBeTruthy();
		const titles = [...q.querySelectorAll('._rpQTitle')].map(e => e.textContent);
		expect(titles).toEqual(['b1', 'a2', 'a1', 'b2', 'a3']);
		expect(q.querySelectorAll('._rpQBtn').length).toBe(5);
		expect(q.textContent).toContain('All (77)');
		expect(q.textContent).toContain('Blockers (3)');
		expect(q.textContent).toContain('AI actions (74)');
		expect(q.textContent).toContain('All 74 recommendations');
		expect(q.querySelector('._rpQSev._critical')?.textContent).toBe('Critical');
		// the toolbar is the widget's own
		expect(
			document.body.querySelector('button[aria-label="More"], button[title="More"]'),
		).toBeTruthy();
		// a row press goes to the page with the row
		act(() => {
			(q.querySelectorAll('._rpQBtn')[0] as HTMLButtonElement).click();
		});
		expect(actions).toEqual([{ action: 'row', widget: 'actionQueue', row: rows[1] }]);
		// the pill narrows the rows
		act(() => {
			([...q.querySelectorAll('._rpQPill')][1] as HTMLButtonElement).click();
		});
		expect([...q.querySelectorAll('._rpQTitle')].map(e => e.textContent)).toEqual([
			'b1',
			'b2',
			'b3',
		]);
	});

	test('Refresh asks the page, and an empty queue says so', async () => {
		const actions: any[] = [];
		act(() =>
			root.render(
				<ReportWidgetView
					transport={transport}
					runFunction="X.reportRun"
					catalog={catalog}
					spec={dflt.spec}
					name="Today's action queue"
					defaultId="actionQueue"
					appDefault
					hostData={{ items: [], nai: 0 }}
					onAction={a => actions.push(a)}
				/>,
			),
		);
		await flush();
		expect(document.body.textContent).toContain('Nothing needs action right now.');
		const refresh = document.body.querySelector(
			'[aria-label="Refresh"]',
		) as HTMLButtonElement | null;
		expect(refresh).toBeTruthy();
		act(() => refresh!.click());
		expect(actions).toEqual([{ action: 'refresh', widget: 'actionQueue' }]);
		expect(runs).toEqual([]);
	});

	test('a host source applies no dashboard filter of its own', () => {
		const e = effectiveSpec(dflt.spec, {
			catalog,
			dashboard: { period: 'LAST_30_DAYS', quick: { platform: ['META'] } },
		});
		expect(e.spec.filters).toEqual([{ field: 'period', period: 'TODAY' }]);
		expect(e.skipped).toEqual([]);
	});
});
