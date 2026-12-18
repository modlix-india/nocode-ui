/**
 * ADZ-2653 (AdZump Creative & Campaign Highlights): a default's `modesAction` is a button at the right end of the
 * modes row (the widget's second header line). A press goes to the page (`onAction`, action `all`), else opens its
 * path; while it is there the source's own "View all" link under the rows is not shown.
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

import { ReportWidgetView } from '../ui/ReportWidgetView';
import { CatalogDefault, ReportCatalog } from '../reportTypes';

describe('modesAction on a widget with modes', () => {
	let root: Root;
	let host: HTMLDivElement;
	const transport = {
		async call() {
			return [
				{
					name: 'output',
					result: {
						result: {
							ok: true,
							columns: [
								{ key: 'name', kind: 'DIMENSION' },
								{ key: 'leads', kind: 'MEASURE', format: 'NUMBER' },
							],
							rows: [{ name: 'Ad one', leads: 3 }],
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
	const spec = (source: string): any => ({
		v: 1,
		source,
		filters: [{ field: 'period', period: 'LAST_7_DAYS' }],
		view: { type: 'TABLE', title: 'Highlights' },
	});
	const modes = [
		{ id: 'win', label: 'Winning ads', spec: spec('win') },
		{ id: 'top', label: 'Top campaigns', spec: spec('top') },
	];
	const withAction: CatalogDefault = {
		id: 'hl',
		name: 'Highlights',
		modes,
		modesAction: { label: 'View full Analytics', path: '/dashboard?tab=analytics' },
		spec: modes[0].spec,
	};
	const plain: CatalogDefault = { id: 'pl', name: 'Plain', modes, spec: modes[0].spec };
	const src = (moreLink?: any): any => ({
		kind: 'FUNCTION',
		function: 'X.run',
		resultPath: 'result.rows',
		...(moreLink ? { moreLink } : {}),
		columns: {
			name: { path: 'name', kind: 'DIMENSION', label: 'Name' },
			leads: { path: 'leads', kind: 'MEASURE', format: 'NUMBER', label: 'Leads' },
		},
	});
	const catalog: ReportCatalog = {
		sources: { win: src(), top: src({ path: '/campaigns', label: 'All campaigns' }) },
		defaults: [withAction, plain],
	};
	const render = (over: Record<string, any> = {}) =>
		act(() =>
			root.render(
				<ReportWidgetView
					transport={transport}
					runFunction="X.reportRun"
					catalog={catalog}
					spec={withAction.spec}
					name="Highlights"
					defaultId="hl"
					appDefault
					dashboard={{ period: 'LAST_7_DAYS' }}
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
	const q = (s: string) => document.body.querySelector(s) as HTMLElement | null;
	const pills = () => [...document.body.querySelectorAll('._rpMode')] as HTMLButtonElement[];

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

	test('the button sits in the modes row beside the pills and a press goes to the page as action all', async () => {
		const got: any[] = [];
		render({ onAction: (a: any) => got.push(a) });
		await flush();
		const row = q('._rpModeRow');
		expect(row).not.toBeNull();
		expect(row!.querySelector('._rpModes')).not.toBeNull();
		const btn = row!.querySelector('._rpModeAct') as HTMLButtonElement;
		expect(btn.getAttribute('aria-label')).toBe('View full Analytics');
		expect(btn.textContent).toContain('View full Analytics');
		act(() => btn.click());
		expect(got).toEqual([{ action: 'all', widget: 'hl', href: '/dashboard?tab=analytics' }]);
	});

	test('without a page handler the button opens its path', async () => {
		const went: string[] = [];
		render({ onNavigate: (href: string) => went.push(href) });
		await flush();
		act(() => (q('._rpModeAct') as HTMLButtonElement).click());
		expect(went).toEqual(['/dashboard?tab=analytics']);
	});

	test('the source link under the rows is left out while the button is there', async () => {
		render({ onAction: () => undefined });
		await flush();
		act(() => pills()[1].click());
		await flush();
		expect(pills()[1].getAttribute('aria-selected')).toBe('true');
		expect(document.body.textContent).not.toContain('All campaigns');
	});

	test('a default without modesAction keeps the pills alone (no row, the source link stays)', async () => {
		render({ defaultId: 'pl', name: 'Plain' });
		await flush();
		expect(q('._rpModeRow')).toBeNull();
		expect(pills().length).toBe(2);
		act(() => pills()[1].click());
		await flush();
		expect(document.body.textContent).toContain('All campaigns');
	});
});
