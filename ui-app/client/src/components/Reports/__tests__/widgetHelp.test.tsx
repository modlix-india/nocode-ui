/**
 * LZT-2895: an app default's `help` text is shown behind an info button on the widget, and
 * follows the widget while it still counts the same data.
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

import { fixtureTransport, FIXTURE_CATALOG } from '../fixtures/reportFixtures';
import { helpParagraphs, ReportWidgetView } from '../ui/ReportWidgetView';
import { editWidget, helpFor, resolveWidget, seedDoc } from '../dashboardModel';
import { CatalogDefault, ReportCatalog, ReportSpec } from '../reportTypes';

const spec = (extra: Partial<ReportSpec> = {}): ReportSpec => ({
	v: 1,
	source: 'cases',
	measures: [{ fn: 'COUNT', as: 'n' }],
	view: { type: 'KPI' },
	...extra,
});

const HELP = 'Sent counts every message.\n\nDelivered: reached the phone.\nRead: opened.';

describe('help text on a default', () => {
	const d: CatalogDefault = { id: 'a', name: 'A', spec: spec(), help: HELP };
	const cat: ReportCatalog = { sources: {}, defaults: [d] };

	test('an unedited default carries the help', () => {
		const doc = seedDoc(cat);
		expect(resolveWidget(doc, 'a', cat)?.help).toBe(HELP);
	});

	test('a new chart type keeps it; other measures drop it', () => {
		const doc = seedDoc(cat);
		const typed = editWidget(doc, 'a', { spec: spec({ view: { type: 'TABLE' } }) }, cat);
		if (!typed.ok) throw new Error(typed.error);
		expect(typed.doc.widgets.a.edited).toBe(true);
		expect(resolveWidget(typed.doc, 'a', cat)?.help).toBe(HELP);

		const other = editWidget(
			doc,
			'a',
			{ spec: spec({ measures: [{ fn: 'SUM', field: 'x', as: 'n' }] }) },
			cat,
		);
		if (!other.ok) throw new Error(other.error);
		expect(resolveWidget(other.doc, 'a', cat)?.help).toBeUndefined();
	});

	test('no help, blank help or a widget of the user: nothing', () => {
		expect(helpFor(undefined, spec(), true)).toBeUndefined();
		expect(helpFor({ ...d, help: '  ' }, spec(), true)).toBeUndefined();
		const plain: ReportCatalog = { sources: {}, defaults: [{ ...d, help: undefined }] };
		const r = resolveWidget(seedDoc(plain), 'a', plain);
		expect(r).toBeDefined();
		expect('help' in r!).toBe(false);
	});

	test('paragraphs split on blank lines, line breaks kept inside', () => {
		expect(helpParagraphs(HELP)).toEqual([
			'Sent counts every message.',
			'Delivered: reached the phone.\nRead: opened.',
		]);
		expect(helpParagraphs(undefined)).toEqual([]);
		expect(helpParagraphs('a\r\n\r\nb')).toEqual(['a', 'b']);
	});
});

describe('the info button', () => {
	let root: Root;
	let host: HTMLDivElement;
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

	const kpi = FIXTURE_CATALOG.defaults!.find(x => x.id === 'totalBookings')!.spec;
	const render = (help?: string) =>
		act(() =>
			root.render(
				<ReportWidgetView
					transport={fixtureTransport}
					runFunction="CxZump.reportRun"
					catalog={FIXTURE_CATALOG}
					spec={kpi}
					name="Total bookings"
					help={help}
				/>,
			),
		);
	const button = () =>
		document.body.querySelector('[aria-label="How this is calculated"]') as HTMLButtonElement;

	test('shows the help in a popup and closes it on a second click', () => {
		render(HELP);
		expect(button()).not.toBeNull();
		expect(document.body.querySelector('._rpHelpPop')).toBeNull();
		act(() => button().click());
		const pop = document.body.querySelector('._rpHelpPop');
		expect(pop).not.toBeNull();
		expect(pop!.getAttribute('role')).toBe('dialog');
		const ps = [...pop!.querySelectorAll('._rpHelpText')].map(p => p.textContent);
		expect(ps).toEqual(['Sent counts every message.', 'Delivered: reached the phone.\nRead: opened.']);
		act(() => button().click());
		expect(document.body.querySelector('._rpHelpPop')).toBeNull();
	});

	test('no help: no info button', () => {
		render(undefined);
		expect(button()).toBeNull();
		expect(document.body.querySelector('[aria-label="Chart type"]')).not.toBeNull();
	});
});
