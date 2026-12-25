/**
 * ADZ-2811 (AdZump Creative & Campaign Highlights):
 *  - the rows on show always belong to the pick on show: a mode, filter or period picked drops the old rows at
 *    once, and an error of the new pick shows alone (no rows of the earlier pick under it); a refresh of the same
 *    query keeps its rows while it loads;
 *  - a default with `placementRev` and `onDashboard: false` leaves a stored dashboard once (its widget stays in the
 *    library), and a user who adds it back keeps it there.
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
import { addToDashboard, placementMark, reconcile, seedDoc } from '../dashboardModel';
import { CatalogDefault, ReportCatalog } from '../reportTypes';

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
const failed = (message: string) => [
	{
		name: 'output',
		result: { result: { ok: false, error: { code: 'SOURCE_FAILED', message } } },
	},
];

describe('the rows on show belong to the pick on show', () => {
	let root: Root;
	let host: HTMLDivElement;
	// Each call waits until the test answers it.
	let pending: Array<{ source: string; resolve: (v: any) => void }>;
	const transport = {
		call(_fn: string, args: any) {
			return new Promise(resolve => pending.push({ source: args.spec.source, resolve }));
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
		{ id: 'waste', label: 'Wasting spend', spec: spec('waste') },
		{ id: 'top', label: 'Top campaigns', spec: spec('top') },
	];
	const hl: CatalogDefault = { id: 'hl', name: 'Highlights', modes, spec: modes[0].spec };
	const src = (): any => ({
		kind: 'FUNCTION',
		function: 'X.run',
		resultPath: 'result.rows',
		params: { platform: [] },
		periodParams: { from: 'dateFrom', to: 'dateTo', format: 'DATE', field: 'period' },
		columns: {
			name: { path: 'name', kind: 'DIMENSION', label: 'Name' },
			leads: { path: 'leads', kind: 'MEASURE', format: 'NUMBER', label: 'Leads' },
		},
	});
	const catalog: ReportCatalog = {
		sources: { win: src(), waste: src(), top: src() },
		defaults: [hl],
	};
	const render = (dashboard: any = { period: 'LAST_7_DAYS' }) =>
		act(() =>
			root.render(
				<ReportWidgetView
					transport={transport}
					runFunction="X.reportRun"
					catalog={catalog}
					spec={hl.spec}
					name="Highlights"
					defaultId="hl"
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
	const answer = async (v: any) => {
		const p = pending.shift();
		expect(p).toBeDefined();
		await act(async () => {
			p!.resolve(v);
			await Promise.resolve();
			await Promise.resolve();
		});
		await flush();
		return p!.source;
	};
	const text = () => host.textContent ?? '';
	const pill = (label: string) =>
		[...document.body.querySelectorAll('._rpMode')].find(
			b => b.textContent === label,
		) as HTMLButtonElement;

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

	test('a mode picked: the winning rows leave at once, never shown under Wasting spend', async () => {
		render();
		await flush();
		expect(await answer(out([{ name: 'Winner ad', leads: 9 }]))).toBe('win');
		expect(text()).toContain('Winner ad');

		await act(async () => pill('Wasting spend').click());
		await flush();
		// Loading the new pick: the old rows are gone.
		expect(text()).not.toContain('Winner ad');
		expect(await answer(out([{ name: 'Trailing ad', leads: 1 }]))).toBe('waste');
		expect(text()).toContain('Trailing ad');
		expect(text()).not.toContain('Winner ad');
	});

	test('an error of a new pick shows alone, with Try again', async () => {
		render();
		await flush();
		await answer(out([{ name: 'Meta winner', leads: 4 }]));
		expect(text()).toContain('Meta winner');

		render({ period: 'LAST_7_DAYS', quick: { platform: ['GOOGLE'] } });
		await flush();
		await answer(failed('["GOOGLE"] is not a primitive type'));
		expect(text()).toContain('is not a primitive type');
		expect(text()).not.toContain('Meta winner');
		expect(text()).toContain('Try again');
	});

	test('a refresh of the same query keeps its rows while it loads, and after an error', async () => {
		render();
		await flush();
		await answer(out([{ name: 'Kept ad', leads: 2 }]));
		const refresh = document.body.querySelector('[aria-label="Refresh"]') as HTMLButtonElement;
		expect(refresh).toBeTruthy();
		await act(async () => refresh.click());
		await flush();
		expect(text()).toContain('Kept ad');
		await answer(failed('took too long'));
		expect(text()).toContain('Kept ad');
		expect(text()).toContain('took too long');
	});
});

describe('placementRev: a default taken off the dashboard', () => {
	const spec: any = {
		v: 1,
		source: 'cases',
		measures: [{ fn: 'COUNT', as: 'n' }],
		view: { type: 'KPI' },
	};
	const a: CatalogDefault = { id: 'a', name: 'A', spec, layout: { w: 4, h: 2 } };
	const hlOn: CatalogDefault = { id: 'hl', name: 'Highlights', spec, layout: { w: 12, h: 5 } };
	const hlOff: CatalogDefault = { ...hlOn, onDashboard: false, placementRev: 2811 };
	const cat = (...d: CatalogDefault[]): ReportCatalog => ({ sources: {}, defaults: d });

	test('a first visit seeds it in the library only, with its mark', () => {
		const doc = seedDoc(cat(a, hlOff));
		expect(Object.keys(doc.widgets)).toEqual(['a', 'hl']);
		expect(doc.layout.map(l => l.id)).toEqual(['a']);
		expect(doc.seenDefaults).toEqual(['a', 'hl', 'hl#2811']);
		expect(placementMark(hlOff)).toBe('hl#2811');
		expect(placementMark(hlOn)).toBeUndefined();
	});

	test('a stored dashboard that has it on: off once, kept in the library, nothing else moves', () => {
		const before = seedDoc(cat(a, hlOn));
		expect(before.layout.map(l => l.id).sort()).toEqual(['a', 'hl']);
		const r = reconcile(before, cat(a, hlOff));
		expect(r.changed).toBe(true);
		expect(r.doc.layout.map(l => l.id)).toEqual(['a']);
		expect(r.doc.widgets.hl).toMatchObject({ defaultId: 'hl' });
		expect(r.doc.seenDefaults).toContain('hl#2811');
		// The next load finds it settled.
		expect(reconcile(r.doc, cat(a, hlOff)).changed).toBe(false);
	});

	test('added back by the user: it stays on the dashboard', () => {
		const off = reconcile(seedDoc(cat(a, hlOn)), cat(a, hlOff)).doc;
		const back = addToDashboard(off, 'hl');
		expect(back.ok).toBe(true);
		const doc = (back as any).doc;
		const r = reconcile(doc, cat(a, hlOff));
		expect(r.doc.layout.map(l => l.id).sort()).toEqual(['a', 'hl']);
	});

	test("added from the library it takes the default's size (else the plain tile)", () => {
		const off = reconcile(seedDoc(cat(a, hlOn)), cat(a, hlOff)).doc;
		const withCat = addToDashboard(off, 'hl', cat(a, hlOff)) as any;
		expect(withCat.doc.layout.find((l: any) => l.id === 'hl')).toMatchObject({ w: 12, h: 5 });
		const plain = addToDashboard(off, 'hl') as any;
		expect(plain.doc.layout.find((l: any) => l.id === 'hl')).toMatchObject({ w: 4, h: 3 });
	});

	test("an edited copy is the user's own: it stays where it is", () => {
		const before = seedDoc(cat(a, hlOn));
		before.widgets.hl = { ...before.widgets.hl, edited: true };
		const r = reconcile(before, cat(a, hlOff));
		expect(r.doc.layout.map(l => l.id).sort()).toEqual(['a', 'hl']);
		expect(r.doc.seenDefaults).toContain('hl#2811');
	});
});
