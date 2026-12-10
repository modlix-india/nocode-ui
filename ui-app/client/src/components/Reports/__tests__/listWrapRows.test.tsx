/**
 * ADZ-2412: a LIST view keeps one line per row (ellipsis) unless its style sets `wrapRows`; then a
 * long row (the Needs attention reason with its baseline and days) wraps onto more lines.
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

const LONG =
	'Spent 3,819 on 7 Dec against its own daily average of 2,228 over the 7 days before, 30 Nov to 6 Dec, so 1.7 times as much.';
const transport: ReportTransport = {
	...fixtureTransport,
	async call(fn, args) {
		if (/reportRun$/.test(fn))
			return [
				{
					name: 'output',
					result: {
						result: {
							ok: true,
							columns: [
								{ key: 'what', kind: 'DIMENSION', label: 'What' },
								{ key: 'detail', kind: 'DIMENSION', label: 'Details' },
							],
							rows: [{ what: 'Spend spike: Brand', detail: LONG }],
						},
					},
				},
			];
		return fixtureTransport.call(fn, args);
	},
};
const spec = (wrapRows?: boolean): ReportSpec => ({
	v: 1,
	source: 'cases',
	groupBy: [{ field: 'status', as: 'status' }],
	view: { type: 'LIST', ...(wrapRows === undefined ? {} : { style: { wrapRows } }) },
});

async function list(s: ReportSpec) {
	act(() =>
		root.render(
			<ReportWidgetView
				transport={transport}
				runFunction="CxZump.reportRun"
				catalog={FIXTURE_CATALOG}
				spec={s}
				name="L"
			/>,
		),
	);
	await settle();
	return document.body.querySelector('ul._rpList');
}

test('one line per row by default', async () => {
	const ul = await list(spec());
	expect(ul).not.toBeNull();
	expect(ul!.classList.contains('_rpListWrap')).toBe(false);
	expect(ul!.textContent).toContain(LONG);
});

test('wrapRows wraps the rows, and the whole reason is there', async () => {
	const ul = await list(spec(true));
	expect(ul!.classList.contains('_rpListWrap')).toBe(true);
	expect(ul!.textContent).toContain(LONG);
});

test('wrapRows false keeps one line', async () => {
	const ul = await list(spec(false));
	expect(ul!.classList.contains('_rpListWrap')).toBe(false);
});
