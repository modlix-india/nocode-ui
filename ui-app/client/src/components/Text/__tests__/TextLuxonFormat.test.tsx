/**
 * luxon is not part of the first load. A text in a luxon format fetches it and shows
 * nothing until it is in; every other text never asks for it.
 *
 * REAL: the component, formatString, the date library loader and luxon. STUBBED: the
 * store, the definition resolver, style processing and the helper overlays.
 */
import React, { act } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('../../../context/StoreContext', () => ({
	PageStoreExtractor: { getForContext: () => ({ getPageName: () => 'testpage' }) },
	UrlDetailsExtractor: { getForContext: () => ({}) },
	addListenerAndCallImmediatelyWithChildrenActivity: () => () => {},
	getDataFromPath: () => undefined,
}));
jest.mock('../../../util/styleProcessor', () => ({
	processComponentStylePseudoClasses: () => ({}),
}));
jest.mock('../TextStyle', () => ({ __esModule: true, default: () => null }));
jest.mock('../../HelperComponents/SubHelperComponent', () => ({
	SubHelperComponent: () => null,
}));
jest.mock('../../HelperComponents/HelperComponent', () => ({ HelperComponent: () => null }));
jest.mock('../../../commonComponents/Markdown/MarkdownParser', () => ({
	MarkdownParser: () => null,
}));

let properties: Record<string, any> = {};
jest.mock('../../util/useDefinition', () => ({
	__esModule: true,
	default: () => ({ key: 'txt', properties, stylePropertiesWithPseudoStates: {} }),
}));

import textDescriptor from '../Text';
import { dateLibrary, loadDateLibrary } from '../../../util/dateLibrary';

const Text = textDescriptor.component as React.FunctionComponent<any>;

const SECONDS = 1700000000;
const FORMAT = 'dd LLL yyyy';

let container: HTMLDivElement;
let root: Root;

// `authored` is what the page definition holds; `properties` is what the resolver returns.
function element(props: Record<string, any>, authored: Record<string, any> = {}) {
	properties = { textContainer: 'SPAN', stringFormat: 'STRING', textColor: '', ...props };
	return (
		<Text
			definition={{ key: 'txt', name: 'txt', type: 'Text', properties: authored }}
			pageDefinition={{ name: 'testpage', translations: {} }}
			locationHistory={[]}
			context={{ pageName: 'testpage' }}
		/>
	);
}

async function until(check: () => unknown, ms = 2000) {
	const end = Date.now() + ms;
	while (!check() && Date.now() < end) await new Promise(r => setTimeout(r, 10));
}

beforeEach(() => {
	container = document.createElement('div');
	document.body.appendChild(container);
	root = createRoot(container);
});

afterEach(() => {
	act(() => root.unmount());
	container.remove();
});

describe('Text in a luxon format', () => {
	it('does not load luxon for a text in another format', () => {
		act(() => root.render(element({ text: '1234.5', stringFormat: 'US_NUMBER_FORMAT' })));

		expect(container.textContent).toBe('1,234.5');
		expect(dateLibrary()).toBeUndefined();
	});

	it('shows nothing until luxon is in, then the formatted date', async () => {
		const luxonText = {
			text: String(SECONDS),
			stringFormat: 'LUXON_FORMAT',
			luxonFormat: FORMAT,
		};

		// Outside act, which would wait for luxon itself: this test watches the wait.
		(globalThis as any).IS_REACT_ACT_ENVIRONMENT = false;
		try {
			flushSync(() =>
				root.render(element(luxonText, { stringFormat: { value: 'LUXON_FORMAT' } })),
			);
			// Never the raw number: the text waits.
			expect(dateLibrary()).toBeUndefined();
			expect(container.textContent).toBe('');

			await loadDateLibrary();
			await until(() => container.querySelector('.compText'));
		} finally {
			(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
		}

		const expected = dateLibrary()!.DateTime.fromSeconds(SECONDS).toFormat(FORMAT);
		expect(expected).toMatch(/^\d\d [A-Z][a-z]{2} 2023$/);
		expect(container.querySelector('.compText')?.textContent).toBe(expected);
	});

	it('formats at once when luxon is already in', () => {
		// The format bound to an expression: the definition holds no value for it.
		const luxonText = {
			text: String(SECONDS),
			stringFormat: 'LUXON_FORMAT',
			luxonFormat: 'yyyy',
		};

		act(() => root.render(element(luxonText)));

		expect(container.querySelector('.compText')?.textContent).toBe('2023');
	});

	it('hands every caller the same load', () => {
		expect(loadDateLibrary()).toBe(loadDateLibrary());
	});
});
