/**
 * LZT-2977: a source may give a KPI measure its own text in `<key>_label` (minutes shown as
 * "13 h 42 min"); the tile shows the text for the main value and the lines below, and the number
 * when there is no text.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('../ui/ReportChart', () => ({
	__esModule: true,
	default: React.forwardRef(() => <div className="fakeChart" />),
}));

import { FIXTURE_CATALOG, fixtureTransport } from '../fixtures/reportFixtures';
import { clearCatalogCache, ReportTransport } from '../reportApi';
import { ReportSpec } from '../reportTypes';
import { ReportWidgetView } from '../ui/ReportWidgetView';

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
	jest.useFakeTimers();
	host = document.createElement('div');
	document.body.appendChild(host);
	root = createRoot(host);
	clearCatalogCache();
});
afterEach(() => {
	act(() => root.unmount());
	host.remove();
	jest.useRealTimers();
});
async function settle(ms = 300, n = 8) {
	for (let i = 0; i < n; i++)
		await act(async () => {
			jest.advanceTimersByTime(ms);
			await Promise.resolve();
		});
}

const answering = (columns: any[], rows: any[]): ReportTransport => ({
	...fixtureTransport,
	async call(fn, args) {
		if (/reportRun$/.test(fn))
			return [{ name: 'output', result: { result: { ok: true, columns, rows } } }];
		return fixtureTransport.call(fn, args);
	},
});

const spec: ReportSpec = {
	v: 1,
	source: 'cases',
	measures: [{ fn: 'COUNT', as: 'avg' }],
	view: { type: 'KPI', y: ['avg', 'max'] },
};
const cols = [
	{ key: 'avg', kind: 'MEASURE', format: 'NUMBER', label: 'Average' },
	{ key: 'avg_label', hidden: true },
	{ key: 'max', kind: 'MEASURE', format: 'NUMBER', label: 'Longest' },
	{ key: 'max_label', hidden: true },
];

async function render(rows: any[]) {
	act(() =>
		root.render(
			<ReportWidgetView
				transport={answering(cols, rows)}
				runFunction="CxZump.reportRun"
				catalog={FIXTURE_CATALOG}
				spec={spec}
				name="T"
			/>,
		),
	);
	await settle();
	return {
		main: document.body.querySelector('._rpKpiValue')?.textContent,
		more: document.body.querySelector('._rpKpiMore')?.textContent,
	};
}

test('the text of a measure is shown instead of its number', async () => {
	const r = await render([
		{ avg: 822, avg_label: '13 h 42 min', max: 1630, max_label: '1 d 3 h 10 min' },
	]);
	expect(r.main).toBe('13 h 42 min');
	expect(r.more).toContain('Longest: 1 d 3 h 10 min');
});

test('without a text the number is shown as before', async () => {
	const r = await render([{ avg: 15, max: 1630, max_label: '' }]);
	expect(r.main).toBe('15');
	expect(r.more).toContain('Longest: 1.6K');
});
