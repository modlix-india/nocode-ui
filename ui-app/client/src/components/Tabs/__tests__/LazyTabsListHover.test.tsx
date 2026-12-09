/**
 * The tab list takes its hover styles while the pointer is over it (LZT-2909: the deal filter
 * tab list shows its scroll bar only on hover). Same mocks as LazyTabs.test.tsx.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

let mockProps: any = {};

jest.mock('../../util/useDefinition', () => ({
	__esModule: true,
	default: () => ({ properties: mockProps, stylePropertiesWithPseudoStates: {} }),
}));

jest.mock('../../../context/StoreContext', () => ({
	__esModule: true,
	getPathFromLocation: (p: string) => p,
	getDataFromPath: () => undefined,
	setData: jest.fn(),
	addListenerAndCallImmediately: () => () => undefined,
	PageStoreExtractor: { getForContext: () => ({ getPageName: () => 'p' }) },
	UrlDetailsExtractor: { getForContext: () => ({}) },
}));

// The hover pass gives the tab list a visible scroll bar colour, the plain pass a transparent one.
jest.mock('../../../util/styleProcessor', () => ({
	__esModule: true,
	processComponentStylePseudoClasses: (_p: any, states: any) => ({
		tabsContainer: {
			scrollbarColor: states.hover ? 'gray transparent' : 'transparent transparent',
		},
	}),
}));

jest.mock('../../Children', () => ({ __esModule: true, default: () => null }));
jest.mock('../../HelperComponents/HelperComponent', () => ({
	__esModule: true,
	HelperComponent: () => null,
}));
jest.mock('../../HelperComponents/SubHelperComponent', () => ({
	__esModule: true,
	SubHelperComponent: () => null,
}));
jest.mock('../../util/runEvent', () => ({ __esModule: true, runEvent: jest.fn() }));

// eslint-disable-next-line import/first
import LazyTabs from '../LazyTabs';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const baseProps: any = {
	definition: { key: 'tabs1', name: 'tabs', type: 'Tabs', children: {} },
	context: { pageName: 'p' },
	pageDefinition: { componentDefinition: {}, translations: {} },
	locationHistory: [],
};

function key(el: Element, k: string) {
	act(() => {
		el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
	});
}

describe('LazyTabs tab list hover styles', () => {
	let container: HTMLElement;
	let root: Root | undefined;

	beforeEach(() => {
		container = document.createElement('div');
		document.body.appendChild(container);
		mockProps = {
			tabs: ['Chat', 'Product'],
			icon: [],
			image: [],
			showLabel: true,
			tabsOrientation: '_vertical',
		};
		root = createRoot(container);
		act(() => {
			root!.render(<LazyTabs {...baseProps} />);
		});
	});

	afterEach(() => {
		if (root) act(() => root!.unmount());
		root = undefined;
		container.remove();
	});

	it('uses the hover styles only while the pointer is over the tab list', () => {
		const list = container.querySelector('[role="tablist"]') as HTMLElement;
		expect(list.style.scrollbarColor).toBe('transparent transparent');
		act(() => {
			list.dispatchEvent(
				new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }),
			);
		});
		expect(list.style.scrollbarColor).toBe('gray transparent');
		act(() => {
			list.dispatchEvent(
				new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }),
			);
		});
		expect(list.style.scrollbarColor).toBe('transparent transparent');
	});
});
