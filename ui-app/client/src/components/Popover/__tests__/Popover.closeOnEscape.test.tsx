/**
 * closeOnEscape on Popover (opt-in, default off): Escape closes an open panel and puts the
 * focus back on the trigger. Without the property Escape leaves the panel alone.
 * focusOnOpen (opt-in, default off): opening moves the focus to the panel's first control.
 *
 * REAL: the Popover component. STUBBED: the store, Children (renders a marker per child),
 * Portal (renders inline), styles and helper overlays.
 */
import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as any).isDesignMode = false;

const listeners = new Map<string, (path: string, value: any) => void>();
const storeValues = new Map<string, any>();
const writes: Array<[string, any]> = [];

jest.mock('../../../context/StoreContext', () => ({
	PageStoreExtractor: { getForContext: () => ({ getPageName: () => 'page' }) },
	UrlDetailsExtractor: { getForContext: () => ({}) },
	addListenerAndCallImmediately: (
		_pageName: string,
		callback: (path: string, value: any) => void,
		path: string,
	) => {
		listeners.set(path, callback);
		callback(path, storeValues.get(path));
		return () => listeners.delete(path);
	},
	getPathFromLocation: (bp: any) => bp?.value ?? bp,
	setData: (path: string, value: any) => {
		writes.push([path, value]);
		storeValues.set(path, value);
		listeners.get(path)?.(path, value);
	},
}));

jest.mock('../../../util/styleProcessor', () => ({
	processComponentStylePseudoClasses: () => ({}),
}));
jest.mock('../PopoverStyle', () => ({ __esModule: true, default: () => null }));
jest.mock('../../HelperComponents/SubHelperComponent', () => ({
	SubHelperComponent: () => null,
}));
jest.mock('../../HelperComponents/HelperComponent', () => ({ HelperComponent: () => null }));
jest.mock('../../Portal', () => ({
	__esModule: true,
	default: ({ children }: any) => <>{children}</>,
}));
jest.mock('../../Children', () => ({
	__esModule: true,
	default: ({ renderableChildren }: any) => {
		const k = Object.keys(renderableChildren)[0];
		return k === 'trig' ? (
			<button className={'child-' + k} />
		) : (
			<span className={'child-' + k}>
				<button className="panel-first" />
			</span>
		);
	},
}));
let escapeOn = true;
let focusOn = false;
jest.mock('../../util/useDefinition', () => ({
	__esModule: true,
	default: () => ({
		key: 'pop',
		properties: {
			position: 'bottom-start',
			closeOnOutsideClick: true,
			closeOnInsideClick: true,
			closeOnEscape: escapeOn,
			focusOnOpen: focusOn,
		},
		stylePropertiesWithPseudoStates: {},
	}),
}));

import popoverDescriptor from '../Popover';

const Popover = popoverDescriptor.component as React.FunctionComponent<any>;

const OPEN_PATH = 'Page.pickerOpen';

function props(bindingPath?: any) {
	return {
		definition: {
			key: 'pop',
			type: 'Popover',
			name: 'Popover',
			children: { trig: true, panel: true },
			...(bindingPath ? { bindingPath } : {}),
		},
		pageDefinition: {
			translations: {},
			componentDefinition: {
				trig: { key: 'trig', type: 'Grid', displayOrder: 1 },
				panel: { key: 'panel', type: 'Grid', displayOrder: 2 },
			},
			eventFunctions: {},
		},
		locationHistory: [],
		context: { pageName: 'page' },
	};
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
	listeners.clear();
	storeValues.clear();
	writes.length = 0;
	escapeOn = true;
	focusOn = false;
	container = document.createElement('div');
	document.body.appendChild(container);
	root = createRoot(container);
});

afterEach(() => {
	act(() => root.unmount());
	container.remove();
});

const panelOpen = () => !!container.querySelector('.child-panel');
const clickTrigger = () =>
	act(() => {
		(container.querySelector('.child-trig')!.parentElement as HTMLElement).click();
	});
const pressEscape = () =>
	act(() => {
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
	});

test('Escape closes the open panel and focuses the trigger', () => {
	act(() => root.render(<Popover {...props()} />));
	clickTrigger();
	expect(panelOpen()).toBe(true);
	pressEscape();
	expect(panelOpen()).toBe(false);
	expect(document.activeElement).toBe(container.querySelector('.child-trig'));
});

test('Escape writes false to a bound open state', () => {
	act(() => root.render(<Popover {...props({ type: 'VALUE', value: OPEN_PATH })} />));
	clickTrigger();
	expect(storeValues.get(OPEN_PATH)).toBe(true);
	pressEscape();
	expect(panelOpen()).toBe(false);
	expect(storeValues.get(OPEN_PATH)).toBe(false);
});

test('other keys leave the panel open', () => {
	act(() => root.render(<Popover {...props()} />));
	clickTrigger();
	act(() => {
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
	});
	expect(panelOpen()).toBe(true);
});

test('without closeOnEscape, Escape leaves the panel open', () => {
	escapeOn = false;
	act(() => root.render(<Popover {...props()} />));
	clickTrigger();
	pressEscape();
	expect(panelOpen()).toBe(true);
});

test('focusOnOpen moves the focus into the panel when it opens', () => {
	jest.useFakeTimers();
	focusOn = true;
	act(() => root.render(<Popover {...props()} />));
	clickTrigger();
	act(() => {
		jest.runAllTimers();
	});
	expect(document.activeElement).toBe(container.querySelector('.panel-first'));
	jest.useRealTimers();
});

test('without focusOnOpen the focus stays where it was', () => {
	jest.useFakeTimers();
	act(() => root.render(<Popover {...props()} />));
	clickTrigger();
	act(() => {
		jest.runAllTimers();
	});
	expect(document.activeElement).not.toBe(container.querySelector('.panel-first'));
	jest.useRealTimers();
});
