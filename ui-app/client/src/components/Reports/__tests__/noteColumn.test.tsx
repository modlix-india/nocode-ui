/**
 * ADZ-2744 (AdZump Campaign review): two options a catalog source may ask for.
 * `noteColumn`: the first row's text is the line under the title, in place of the fixed subtitle, and the period's own
 * label goes from the footer (the text names the days itself). `dropEmptySeries`: a chart leaves out a series with no
 * value in any row. Without them nothing changes.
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

import { buildChartConfig } from '../reportChartConfig';
import { ReportCatalog, ReportSuccess, ReportView } from '../reportTypes';
import { ReportWidgetView } from '../ui/ReportWidgetView';

const NOTE = 'July to December 2026. December is still maturing: visits keep arriving.';

describe('noteColumn', () => {
	let root: Root;
	let host: HTMLDivElement;
	let rows: any[];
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
							rows,
							period: {
								from: '2026-12-15',
								to: '2026-12-21',
								label: '15 Dec to 21 Dec',
							},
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
		view: { type: 'TABLE', title: 'Campaign review' },
	});
	const src = (extra: any = {}): any => ({
		kind: 'FUNCTION',
		function: 'X.run',
		resultPath: 'result.rows',
		columns: {
			name: { path: 'name', kind: 'DIMENSION', label: 'Channel' },
			leads: { path: 'leads', kind: 'MEASURE', format: 'NUMBER', label: 'Leads' },
			note: { path: 'note', kind: 'DIMENSION', hidden: true },
		},
		...extra,
	});
	const mode = (id: string, source: string) => ({
		id,
		label: id,
		spec: spec(source),
		subtitle: 'The fixed line',
	});
	const def = (id: string, source: string): any => ({
		id,
		name: 'Campaign review',
		modes: [mode('month', source)],
		spec: spec(source),
	});
	const catalog: ReportCatalog = {
		sources: { noted: src({ noteColumn: 'note' }), plain: src() },
		defaults: [def('a', 'noted'), def('b', 'plain')],
	};
	const render = async (defaultId: string) => {
		const d: any = catalog.defaults!.find(x => x.id === defaultId);
		await act(async () => {
			root.render(
				<ReportWidgetView
					transport={transport}
					runFunction="X.reportRun"
					catalog={catalog}
					spec={d.spec}
					name={d.name}
					defaultId={d.id}
					appDefault
				/>,
			);
		});
		await act(async () => {
			await new Promise(r => setTimeout(r, 20));
		});
	};
	const desc = () => host.querySelector('._rpDesc')?.textContent;

	beforeEach(() => {
		rows = [
			{ name: 'Meta', leads: 3, note: NOTE },
			{ name: 'Total', leads: 3, note: NOTE },
		];
		host = document.createElement('div');
		document.body.appendChild(host);
		root = createRoot(host);
	});
	afterEach(() => {
		act(() => root.unmount());
		host.remove();
	});

	it("shows the rows' own line under the title and leaves the period label out", async () => {
		await render('a');
		expect(desc()).toBe(NOTE);
		expect(host.textContent).toContain('Meta');
		expect(host.textContent).not.toContain('15 Dec to 21 Dec');
	});

	it('keeps the fixed line while there are no rows, still without the period label', async () => {
		rows = [];
		await render('a');
		expect(desc()).toBe('The fixed line');
		expect(host.textContent).not.toContain('15 Dec to 21 Dec');
	});

	it('changes nothing for a source that does not ask', async () => {
		await render('b');
		expect(desc()).toBe('The fixed line');
		expect(host.textContent).toContain('15 Dec to 21 Dec');
	});
});

describe('dropEmptySeries', () => {
	const theme: any = {
		palette: ['#111111', '#222222', '#333333', '#444444'],
		text: '#000000',
		muted: '#888888',
		grid: '#eeeeee',
		surface: '#ffffff',
	};
	const m = (key: string, format = 'NUMBER'): any => ({
		key,
		label: key,
		kind: 'MEASURE',
		format,
	});
	const out = (needed: (number | null)[]): ReportSuccess =>
		({
			ok: true,
			columns: [
				{ key: 'week', label: 'Week', kind: 'DIMENSION' },
				m('spend', 'CURRENCY'),
				m('needed'),
				m('leads'),
			],
			rows: needed.map((n, i) => ({
				week: `W${i}`,
				spend: 100 * i,
				leads: i,
				...(n === null ? {} : { needed: n }),
			})),
		}) as any;
	const view: ReportView = {
		type: 'LINE',
		x: 'week',
		y: ['spend', 'needed', 'leads'],
		style: { barSeries: ['spend'] },
	} as any;
	const labels = (o: ReportSuccess, drop?: boolean) =>
		buildChartConfig(o, view, theme, { dropEmptySeries: drop }).data.datasets;

	it('leaves out a series with no value in any row, the others keep their colour', () => {
		const all = labels(out([null, null]));
		const kept = labels(out([null, null]), true);
		expect(all.map((d: any) => d.label)).toEqual(['spend', 'needed', 'leads']);
		expect(kept.map((d: any) => d.label)).toEqual(['spend', 'leads']);
		expect(kept[1].borderColor).toBe(all[2].borderColor);
	});

	it('keeps a series with one value, and one of zeros', () => {
		expect(labels(out([null, 80]), true)).toHaveLength(3);
		expect(labels(out([0, 0]), true)).toHaveLength(3);
	});
});
