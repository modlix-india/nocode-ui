/**
 * ArrayRepeater over an object, ordered by its keys (orderKey "__index"). Object keys are strings, so
 * a text sort put row "10" between "1" and "2" and an added eleventh row showed up inside the list.
 *
 * REAL: LazyArrayRepeater and its ordering. STUBBED: the store, useDefinition, style processing,
 * helper overlays and Children (one marker per row, its text is the row's key).
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const storeValues = new Map<string, any>();
const listeners = new Map<string, (path: string, value: any) => void>();
jest.mock('../../../context/StoreContext', () => ({
	PageStoreExtractor: {
		getForContext: () => ({ getPageName: () => 'testpage', getPrefix: () => 'Page.' }),
	},
	UrlDetailsExtractor: { getForContext: () => ({ getPrefix: () => 'Url.' }) },
	storeExtractor: { getPrefix: () => 'Store.' },
	localStoreExtractor: { getPrefix: () => 'LocalStore.' },
	themeExtractor: { getPrefix: () => 'Theme.' },
	addListenerAndCallImmediatelyWithChildrenActivity: (
		_pageName: string,
		callback: (path: string, value: any) => void,
		path: string,
	) => {
		listeners.set(path, callback);
		callback(path, storeValues.get(path));
		return () => listeners.delete(path);
	},
	getPathFromLocation: (bp: any) => bp?.value ?? bp,
	getDataFromPath: (path: string) => storeValues.get(path),
	setData: (path: string, value: any) => {
		storeValues.set(path, value);
		listeners.get(path)?.(path, value);
	},
}));
jest.mock('../../../context/ParentExtractor', () => ({ ParentExtractorForRunEvent: jest.fn() }));
jest.mock('../../util/runEvent', () => ({ runEvent: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../util/updateLoactionForChild', () => ({
	updateLocationForChild: (_k: string, _b: any, index: any) => ({ index }),
}));
jest.mock('../../../util/styleProcessor', () => ({
	processComponentStylePseudoClasses: () => ({}),
}));
jest.mock('../../HelperComponents/SubHelperComponent', () => ({ SubHelperComponent: () => null }));
jest.mock('../../HelperComponents/HelperComponent', () => ({ HelperComponent: () => null }));
jest.mock('../../Children', () => ({
	__esModule: true,
	default: ({ locationHistory }: any) => (
		<span className="row">{String(locationHistory[locationHistory.length - 1].index)}</span>
	),
}));
let mockOrdering: any = {};
jest.mock('../../util/useDefinition', () => ({
	__esModule: true,
	default: () => ({
		key: 'rep',
		properties: {
			showAdd: false,
			showDelete: false,
			showMove: false,
			plainItems: true,
			layout: 'SINGLECOLUMNLAYOUT',
			dataType: 'object',
			orderDirection: 'asc',
			...mockOrdering,
		},
		stylePropertiesWithPseudoStates: {},
	}),
}));

import ArrayRepeater from '../LazyArrayRepeater';

const PATH = 'Page.drafts';

function element() {
	return (
		<ArrayRepeater
			definition={{
				key: 'rep',
				name: 'rep',
				type: 'ArrayRepeater',
				bindingPath: { type: 'VALUE', value: PATH },
				children: { row: true },
			}}
			pageDefinition={{ eventFunctions: {}, translations: {} } as any}
			locationHistory={[]}
			context={{ pageName: 'testpage' } as any}
		/>
	);
}

function rows(html: string): string[] {
	return Array.from(html.matchAll(/<span class="row">([^<]*)<\/span>/g)).map(m => m[1]);
}

function keyed(...keys: string[]) {
	return Object.fromEntries(keys.map(k => [k, { name: `status ${k}` }]));
}

describe('ArrayRepeater ordered by key', () => {
	beforeEach(() => {
		storeValues.clear();
		listeners.clear();
		mockOrdering = { orderKey: '__index' };
	});

	const numbers = Array.from({ length: 23 }, (_, i) => String(i));

	it('keeps rows past the tenth at the end', () => {
		storeValues.set(PATH, keyed(...numbers));
		expect(rows(renderToStaticMarkup(element()))).toEqual(numbers);
	});

	it('reverses the same order when descending', () => {
		mockOrdering = { orderKey: '__index', orderDirection: 'desc' };
		storeValues.set(PATH, keyed(...numbers));
		expect(rows(renderToStaticMarkup(element()))).toEqual([...numbers].reverse());
	});

	it('still orders text keys as text', () => {
		storeValues.set(PATH, keyed('pear', 'apple', 'mango'));
		expect(rows(renderToStaticMarkup(element()))).toEqual(['apple', 'mango', 'pear']);
	});

	it('draws a mix of number and text keys', () => {
		storeValues.set(PATH, keyed('b', '10', '2', 'a'));
		expect(rows(renderToStaticMarkup(element()))).toEqual(['2', '10', 'a', 'b']);
	});
});
