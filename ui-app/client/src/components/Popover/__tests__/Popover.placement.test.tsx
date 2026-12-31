/**
 * Where the panel lands when its content is taller than the room beside the trigger, and when
 * the content arrives after the panel opened (leadzump's notification bell on a short laptop
 * window: the panel was drawn above the top of the screen).
 *
 * REAL: the Popover component and getPositions. STUBBED: element sizes, ResizeObserver, the
 * store, Children, Portal (renders inline), styles and helper overlays.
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
	default: ({ renderableChildren }: any) => (
		<span className={'child-' + Object.keys(renderableChildren)[0]} />
	),
}));
jest.mock('../../util/useDefinition', () => ({
	__esModule: true,
	default: () => ({
		key: 'pop',
		properties: { position: 'bottom-end' },
		stylePropertiesWithPseudoStates: {},
	}),
}));

import PopoverDef from '../Popover';

const Popover: any = PopoverDef.component;
const definition = { key: 'pop', children: { trigger: true, panel: true } };
const props = {
	definition,
	pageDefinition: {
		translations: {},
		componentDefinition: {
			trigger: { key: 'trigger', displayOrder: 1 },
			panel: { key: 'panel', displayOrder: 2 },
		},
	},
	locationHistory: [],
	context: { pageName: 'page' },
};

let contentHeight = 0;
let resized: (() => void) | undefined;
let host: HTMLDivElement;
let root: Root;

const box = (y: number, height: number, width: number, x: number) =>
	({
		x,
		y,
		width,
		height,
		top: y,
		left: x,
		right: x + width,
		bottom: y + height,
	}) as DOMRect;

const panel = () => host.querySelector<HTMLElement>('.popover')!;
const container = () => host.querySelector<HTMLElement>('.popoverContainer')!;
const shownHeight = () => {
	const cap = Number.parseFloat(container()?.style.maxHeight || 'NaN');
	return Number.isNaN(cap) ? contentHeight : Math.min(cap, contentHeight);
};

beforeEach(() => {
	Object.defineProperty(document.documentElement, 'clientWidth', {
		configurable: true,
		value: 1277,
	});
	Object.defineProperty(document.documentElement, 'clientHeight', {
		configurable: true,
		value: 551,
	});
	jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
		this: HTMLElement,
	) {
		if (!this.classList.contains('popover')) return box(14, 26, 26, 1200);
		const top = Number.parseFloat(this.style.top || '0');
		return box(top, shownHeight(), 362, 864);
	});
	jest.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(() => contentHeight);
	jest.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(() => shownHeight());
	(globalThis as any).ResizeObserver = class {
		constructor(cb: () => void) {
			resized = cb;
		}
		observe() {}
		disconnect() {
			resized = undefined;
		}
	};
	host = document.createElement('div');
	document.body.appendChild(host);
	root = createRoot(host);
	act(() => root.render(<Popover {...props} />));
});

afterEach(() => {
	act(() => root.unmount());
	host.remove();
	jest.restoreAllMocks();
	delete (globalThis as any).ResizeObserver;
});

const open = () =>
	act(() => {
		(host.querySelector('.child-trigger')!.parentElement as HTMLElement).click();
	});
const grow = (height: number) =>
	act(() => {
		contentHeight = height;
		resized?.();
	});

it('opens below the trigger and scrolls when the panel is taller than the window allows', () => {
	contentHeight = 544;
	open();
	expect(panel().style.top).toBe('40px');
	expect(panel().style.bottom).toBe('');
	expect(container().style.maxHeight).toBe('503px');
	expect(container().style.overflowY).toBe('auto');
});

it('places the panel again when its content arrives and no longer fits', () => {
	contentHeight = 46;
	open();
	expect(container().style.maxHeight).toBe('');
	grow(544);
	expect(panel().style.top).toBe('40px');
	expect(container().style.maxHeight).toBe('503px');
	// A second report for the cut down panel must not lift the cap again.
	act(() => resized?.());
	expect(container().style.maxHeight).toBe('503px');
	grow(200);
	expect(container().style.maxHeight).toBe('');
});
