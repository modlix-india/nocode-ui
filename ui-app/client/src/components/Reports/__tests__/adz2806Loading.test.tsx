/**
 * ADZ-2806 (AdZump Dashboard): while a widget reloads after the filters changed (period, platform, product,
 * accounts), the old numbers leave at once and a dimmed skeleton with aria-busy stands in, never a "mixed period"
 * look; a refresh with the same filters keeps the rows on show with the small spinner; a late answer of an
 * earlier pick is still ignored.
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
import { ReportCatalog } from '../reportTypes';

const out = (rows: any[]) => [
	{
		name: 'output',
		result: {
			result: {
				ok: true,
				columns: [
					{ key: 'name', kind: 'DIMENSION' },
					{ key: 'leads', kind: 'MEASURE', format: 'NUMBER' },
				],
				rows,
			},
		},
	},
];

describe('ADZ-2806: a reload after the filters changed', () => {
	let root: Root;
	let host: HTMLDivElement;
	// Each call waits until the test answers it.
	let pending: Array<{ args: any; resolve: (v: any) => void }>;
	const transport = {
		call(_fn: string, args: any) {
			return new Promise(resolve => pending.push({ args, resolve }));
		},
		async loadDoc() {
			return {};
		},
		async saveDoc() {
			return;
		},
	} as any;
	const spec: any = {
		v: 1,
		source: 'leads',
		filters: [{ field: 'period', period: 'LAST_7_DAYS' }],
		view: { type: 'TABLE', title: 'Leads' },
	};
	const catalog: ReportCatalog = {
		sources: {
			leads: {
				kind: 'FUNCTION',
				function: 'X.run',
				resultPath: 'result.rows',
				params: { platform: [] },
				periodParams: { from: 'dateFrom', to: 'dateTo', format: 'DATE', field: 'period' },
				columns: {
					name: { path: 'name', kind: 'DIMENSION', label: 'Name' },
					leads: { path: 'leads', kind: 'MEASURE', format: 'NUMBER', label: 'Leads' },
				},
			} as any,
		},
		defaults: [{ id: 'leads', name: 'Leads', spec }],
	};
	const render = (dashboard: any = { period: 'LAST_7_DAYS' }) =>
		act(() =>
			root.render(
				<ReportWidgetView
					transport={transport}
					runFunction="X.reportRun"
					catalog={catalog}
					spec={spec}
					name="Leads"
					defaultId="leads"
					appDefault
					dashboard={dashboard}
				/>,
			),
		);
	const flush = async () => {
		await act(async () => {
			jest.advanceTimersByTime(50);
			await Promise.resolve();
			await Promise.resolve();
		});
	};
	const answerAt = async (i: number, v: any) => {
		const [p] = pending.splice(i, 1);
		expect(p).toBeDefined();
		await act(async () => {
			p.resolve(v);
			await Promise.resolve();
			await Promise.resolve();
		});
		await flush();
	};
	const text = () => host.textContent ?? '';
	const body = () => host.querySelector('._rpBody') as HTMLElement;

	beforeEach(() => {
		jest.useFakeTimers();
		pending = [];
		host = document.createElement('div');
		document.body.appendChild(host);
		root = createRoot(host);
	});
	afterEach(() => {
		act(() => root.unmount());
		host.remove();
		jest.useRealTimers();
	});

	test('the first load: a plain skeleton (not dimmed)', async () => {
		render();
		await flush();
		const state = body().querySelector('._rpState[aria-busy="true"]') as HTMLElement;
		expect(state.querySelector('._rpSkeleton')).toBeTruthy();
		expect(state.style.opacity).toBe('');
	});

	test.each([
		['the period', { period: 'LAST_30_DAYS' }],
		['the platform', { period: 'LAST_7_DAYS', quick: { platform: ['GOOGLE'] } }],
	])('%s changed: a dimmed skeleton with aria-busy, not the old numbers', async (_what, next) => {
		render();
		await flush();
		await answerAt(0, out([{ name: 'Old row', leads: 1234 }]));
		expect(text()).toContain('Old row');
		expect(text()).toContain('1,234');

		render(next);
		await flush();
		expect(pending.length).toBe(1);
		expect(text()).not.toContain('Old row');
		expect(text()).not.toContain('1,234');
		expect(body().getAttribute('aria-busy')).toBe('true');
		const state = body().querySelector('._rpState[aria-busy="true"]') as HTMLElement;
		expect(state).toBeTruthy();
		expect(state.querySelector('._rpSkeleton')).toBeTruthy();
		expect(state.style.opacity).toBe('0.6');
		// no small spinner over old rows
		expect(body().querySelector('._rpSpin')).toBeNull();

		await answerAt(0, out([{ name: 'New row', leads: 56 }]));
		expect(text()).toContain('New row');
		expect(body().querySelector('._rpSkeleton')).toBeNull();
		expect(body().getAttribute('aria-busy')).toBe('false');
	});

	test('a refresh with the same filters keeps the rows on show with the small spinner', async () => {
		render();
		await flush();
		await answerAt(0, out([{ name: 'Kept row', leads: 7 }]));
		const refresh = host.querySelector('[aria-label="Refresh"]') as HTMLButtonElement;
		expect(refresh).toBeTruthy();
		await act(async () => refresh.click());
		await flush();
		expect(pending.length).toBe(1);
		expect(text()).toContain('Kept row');
		expect(body().querySelector('._rpSkeleton')).toBeNull();
		expect(body().querySelector('._rpSpin')).toBeTruthy();
		expect(body().getAttribute('aria-busy')).toBe('true');
		await answerAt(0, out([{ name: 'Kept row', leads: 8 }]));
		expect(body().querySelector('._rpSpin')).toBeNull();
	});

	test('a late answer of an earlier pick is ignored', async () => {
		render();
		await flush();
		await answerAt(0, out([{ name: 'First row', leads: 1 }]));

		render({ period: 'LAST_30_DAYS' });
		await flush();
		render({ period: 'LAST_90_DAYS' });
		await flush();
		expect(pending.length).toBe(2);
		// the newest pick answers first, then the earlier one
		await answerAt(1, out([{ name: 'Newest row', leads: 3 }]));
		expect(text()).toContain('Newest row');
		await answerAt(0, out([{ name: 'Late row', leads: 2 }]));
		expect(text()).toContain('Newest row');
		expect(text()).not.toContain('Late row');
		expect(body().querySelector('._rpSkeleton')).toBeNull();
	});
});
