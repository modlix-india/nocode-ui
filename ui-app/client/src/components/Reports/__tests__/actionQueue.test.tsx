/**
 * ADZ-2716 (AdZump Dashboard Overview): a widget over a host source (the page holds the rows) drawn as the action
 * queue (ADZ-2652: the tabs Blockers and AI Actions with no counts, the top 5 of each by severity, one 116 px
 * button per row, All recommendations with no number), a table widget with a row
 * button that hands the row to the page, `widenTo`, and a host source that never calls the runner.
 * ADZ-2806: while busy, grey row bars (no "Loading the queue..." text); the page's `err` or 20 s busy shows an
 * error line with Try again, which hands `retry` to the page.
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

import { ActionQueue, QUEUE_TIMEOUT_MS, queueRows, severityClass } from '../ui/ActionQueue';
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

// ADZ-2652: more than 5 of each kind, mixed severities, in no order
const many = [
	...['High', 'Critical', 'Opportunity', 'High', 'Critical', 'Housekeeping', 'High'].map(
		(l, i) => ({
			qt: 'B',
			attention: l.toUpperCase(),
			attentionLabel: l,
			rank: { Critical: 0, High: 1, Opportunity: 2, Housekeeping: 3 }[l],
			title: `B${i}`,
			cta: 'Fix sync',
		}),
	),
	...[
		'Opportunity',
		'High',
		'High',
		'Critical',
		'Housekeeping',
		'High',
		'Critical',
		'Opportunity',
	].map((l, i) => ({
		qt: 'A',
		attention: l.toUpperCase(),
		attentionLabel: l,
		rank: { Critical: 0, High: 1, Opportunity: 2, Housekeeping: 3 }[l],
		title: `A${i}`,
		cta: 'Apply',
	})),
];

describe('queueRows', () => {
	test('each tab keeps one kind, most urgent first', () => {
		expect(queueRows(rows, 'B', 5).map(r => r.title)).toEqual(['b1', 'b2', 'b3']);
		expect(queueRows(rows, 'A', 5).map(r => r.title)).toEqual(['a2', 'a1', 'a3', 'a4']);
		expect(queueRows(rows, 'A', 2).map(r => r.title)).toEqual(['a2', 'a1']);
	});
	test('ADZ-2652: the top 5 blockers and the top 5 AI actions by severity', () => {
		expect(queueRows(many, 'B', 5).map(r => r.title)).toEqual(['B1', 'B4', 'B0', 'B3', 'B6']);
		expect(queueRows(many, 'A', 5).map(r => r.title)).toEqual(['A3', 'A6', 'A1', 'A2', 'A5']);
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

	test('ADZ-2652: two tabs with no counts, Blockers first, the top 5 of each, a 116 px button each, no runner', async () => {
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
					hostData={{ items: many, nai: 74 }}
					onAction={a => actions.push(a)}
				/>,
			),
		);
		await flush();
		expect(runs).toEqual([]);
		const q = document.body.querySelector('._rpQ') as HTMLElement;
		expect(q).toBeTruthy();
		const titles = () => [...q.querySelectorAll('._rpQTitle')].map(e => e.textContent);
		const tabs = [...q.querySelectorAll('._rpQPill')] as HTMLButtonElement[];
		expect(tabs.map(t => t.textContent)).toEqual(['Blockers', 'AI Actions']);
		expect(tabs[0].getAttribute('aria-selected')).toBe('true');
		expect(titles()).toEqual(['B1', 'B4', 'B0', 'B3', 'B6']);
		expect(q.querySelectorAll('._rpQBtn').length).toBe(5);
		expect(q.querySelector('._rpQAll')?.textContent).toBe('All recommendations');
		expect(q.querySelector('._rpQBar')?.textContent).not.toMatch(/[0-9]/);
		expect(q.textContent).not.toContain('All (');
		expect(q.querySelector('._rpQSev._critical')?.textContent).toBe('Critical');
		// the toolbar is the widget's own
		expect(
			document.body.querySelector('button[aria-label="More"], button[title="More"]'),
		).toBeTruthy();
		// a row press goes to the page with the row
		act(() => {
			(q.querySelectorAll('._rpQBtn')[0] as HTMLButtonElement).click();
		});
		expect(actions).toEqual([{ action: 'row', widget: 'actionQueue', row: many[1] }]);
		// the AI Actions tab: the top 5 AI actions, and a row press hands that row to the page
		act(() => tabs[1].click());
		expect(titles()).toEqual(['A3', 'A6', 'A1', 'A2', 'A5']);
		expect(q.querySelectorAll('._rpQBtn').length).toBe(5);
		act(() => {
			(q.querySelectorAll('._rpQBtn')[0] as HTMLButtonElement).click();
		});
		expect(actions[1]).toEqual({ action: 'row', widget: 'actionQueue', row: many[10] });
		act(() => tabs[0].click());
		expect(titles()).toEqual(['B1', 'B4', 'B0', 'B3', 'B6']);
	});

	test('ADZ-2652: with no blocker, AI Actions opens first; an empty tab says so', async () => {
		const ai = many.filter(r => r.qt === 'A');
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
					hostData={{ items: ai }}
					onAction={() => undefined}
				/>,
			),
		);
		await flush();
		const q = document.body.querySelector('._rpQ') as HTMLElement;
		const tabs = [...q.querySelectorAll('._rpQPill')] as HTMLButtonElement[];
		expect(tabs[1].getAttribute('aria-selected')).toBe('true');
		expect(q.querySelectorAll('._rpQRow').length).toBe(5);
		act(() => tabs[0].click());
		expect(q.querySelectorAll('._rpQRow').length).toBe(0);
		expect(q.textContent).toContain('No blockers right now.');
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

	const queueWidget = (hostData: any, actions: any[]) =>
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
					hostData={hostData}
					onAction={a => actions.push(a)}
				/>,
			),
		);

	test('ADZ-2806: busy: skeleton rows, no loading text, aria-busy', async () => {
		queueWidget({ items: [], busy: true }, []);
		await flush();
		const q = document.body.querySelector('._rpQ') as HTMLElement;
		const skel = q.querySelector('[aria-busy="true"]') as HTMLElement;
		expect(skel).toBeTruthy();
		expect(skel.querySelectorAll('._rpSkeleton').length).toBeGreaterThanOrEqual(3);
		expect(q.textContent).not.toContain('Loading the queue');
		expect(q.querySelector('[role="alert"]')).toBeNull();
		// loaded: the rows, no skeleton
		queueWidget({ items: many, busy: false }, []);
		await flush();
		expect(q.querySelector('._rpSkeleton')).toBeNull();
		expect(q.querySelectorAll('._rpQRow').length).toBe(5);
	});

	test("ADZ-2806: the page's err shows an error line; Try again hands retry to the page", async () => {
		const actions: any[] = [];
		queueWidget({ items: [], busy: false, err: 'The sync service is down.' }, actions);
		await flush();
		const q = document.body.querySelector('._rpQ') as HTMLElement;
		const alert = q.querySelector('[role="alert"]') as HTMLElement;
		expect(alert.textContent).toContain('The sync service is down.');
		expect(q.querySelector('._rpSkeleton')).toBeNull();
		const btn = [...alert.querySelectorAll('button')].find(
			b => b.textContent === 'Try again',
		) as HTMLButtonElement;
		act(() => btn.click());
		expect(actions).toEqual([{ action: 'retry', widget: 'actionQueue' }]);
		// an err that is not text: the plain line
		queueWidget({ items: [], err: true }, actions);
		await flush();
		expect(q.querySelector('[role="alert"]')?.textContent).toContain(
			'The queue could not be loaded.',
		);
		// cleared on the next load
		queueWidget({ items: [], busy: true, err: '' }, actions);
		await flush();
		expect(q.querySelector('[role="alert"]')).toBeNull();
		expect(q.querySelector('._rpSkeleton')).toBeTruthy();
	});

	test('ADZ-2806: busy for 20 s: the timeout line; Try again clears it and asks the page', async () => {
		const actions: any[] = [];
		queueWidget({ items: [], busy: true }, actions);
		await flush();
		const q = document.body.querySelector('._rpQ') as HTMLElement;
		act(() => jest.advanceTimersByTime(QUEUE_TIMEOUT_MS - 1000));
		expect(q.querySelector('[role="alert"]')).toBeNull();
		act(() => jest.advanceTimersByTime(1000));
		const alert = q.querySelector('[role="alert"]') as HTMLElement;
		expect(alert.textContent).toContain('The queue is taking too long to load.');
		expect(q.querySelector('._rpSkeleton')).toBeNull();
		act(() => (alert.querySelector('button') as HTMLButtonElement).click());
		expect(actions).toEqual([{ action: 'retry', widget: 'actionQueue' }]);
		// cleared: the skeleton again, and a fresh 20 s
		expect(q.querySelector('[role="alert"]')).toBeNull();
		expect(q.querySelector('._rpSkeleton')).toBeTruthy();
		act(() => jest.advanceTimersByTime(QUEUE_TIMEOUT_MS - 1000));
		expect(q.querySelector('[role="alert"]')).toBeNull();
		// the rows come: no timeout line ever
		queueWidget({ items: many, busy: false }, actions);
		await flush();
		act(() => jest.advanceTimersByTime(QUEUE_TIMEOUT_MS * 2));
		expect(q.querySelector('[role="alert"]')).toBeNull();
		expect(q.querySelectorAll('._rpQRow').length).toBe(5);
	});
});

describe('ADZ-2806: the ActionQueue timer', () => {
	let host: HTMLElement;
	let root: Root;
	beforeEach(() => {
		jest.useFakeTimers();
		host = document.createElement('div');
		document.body.appendChild(host);
		root = createRoot(host);
	});
	afterEach(() => {
		act(() => root.unmount());
		host.remove();
		jest.useRealTimers();
	});
	const draw = (props: { rows: any[]; busy?: boolean; error?: string }) =>
		act(() =>
			root.render(
				<ActionQueue {...props} onRow={() => undefined} onRetry={() => undefined} />,
			),
		);

	test('starts again when busy goes false or the rows change', () => {
		draw({ rows: [], busy: true });
		act(() => jest.advanceTimersByTime(QUEUE_TIMEOUT_MS - 5000));
		// new rows while busy: a fresh 20 s
		draw({ rows: rows.slice(0, 2), busy: true });
		act(() => jest.advanceTimersByTime(QUEUE_TIMEOUT_MS - 5000));
		expect(host.querySelector('[role="alert"]')).toBeNull();
		// busy off and on again: a fresh 20 s
		draw({ rows: rows.slice(0, 2), busy: false });
		draw({ rows: rows.slice(0, 2), busy: true });
		act(() => jest.advanceTimersByTime(QUEUE_TIMEOUT_MS - 1));
		expect(host.querySelector('[role="alert"]')).toBeNull();
		act(() => jest.advanceTimersByTime(1));
		expect(host.querySelector('[role="alert"]')?.textContent).toContain('taking too long');
		// rows of the tab stay drawn under a reload
		expect(host.querySelectorAll('._rpQRow').length).toBe(1);
	});

	test('a blank page error reads the plain line', () => {
		draw({ rows: [], error: '  ' });
		expect(host.querySelector('[role="alert"]')?.textContent).toContain(
			'The queue could not be loaded.',
		);
	});
});
