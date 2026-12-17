/**
 * Animator on a server-rendered page (ADZ-2713). The server cannot know whether the browser has scroll timelines,
 * so it draws a scroll reveal as the JS fallback: paused at progress 0, which for a reveal is invisible. Hydration
 * keeps the server's inline styles, so a browser that switched to the native timeline in its first render kept the
 * paused style for good and the section never showed. The browser must start from the server's choice and move to
 * the native timeline after mount.
 * STUBBED: the store, styles, helper overlays, children and the JS scroll driver.
 */
import React, { act } from 'react';
import { createRoot, hydrateRoot, Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as any).IntersectionObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
};

jest.mock('../../../context/StoreContext', () => ({
	PageStoreExtractor: { getForContext: () => ({ getPageName: () => 'p' }) },
	UrlDetailsExtractor: { getForContext: () => ({}) },
}));
jest.mock('../../../util/styleProcessor', () => ({
	processComponentStylePseudoClasses: () => ({}),
}));
jest.mock('../../HelperComponents/HelperComponent', () => ({ HelperComponent: () => null }));
jest.mock('../../HelperComponents/SubHelperComponent', () => ({ SubHelperComponent: () => null }));
jest.mock('../../Children', () => ({ __esModule: true, default: () => null }));
jest.mock('../../util/scroll/scrollDriver', () => ({
	...jest.requireActual('../../util/scroll/scrollDriver'),
	observeScrollProgress: () => () => {},
}));

const mockReveal = {
	animationName: 'hmzReveal',
	animationDuration: 1000,
	animationDelay: 0,
	animationIterationCount: '1',
	animationDirection: 'normal',
	animationFillMode: 'both',
	animationTimingFunction: 'linear',
	observation: 'none',
	condition: true,
	timeline: 'view',
	axis: 'block',
	scroller: 'nearest',
	rangeStart: 0,
	rangeEnd: 0.32,
};
const mockDefinition = {
	key: 'ani',
	properties: { animation: [mockReveal] },
	stylePropertiesWithPseudoStates: {},
};
jest.mock('../../util/useDefinition', () => ({
	__esModule: true,
	// One stable value, like the real hook: a fresh array per render would re-run the scroll effects forever.
	default: () => mockDefinition,
}));

import Animator from '../Animator';

const Comp = Animator.component as any;
const el = (
	<Comp
		definition={{ key: 'ani' }}
		context={{ pageName: 'p' }}
		locationHistory={[]}
		pageDefinition={{}}
	/>
);

const realCSS = (globalThis as any).CSS;
let host: HTMLDivElement;
let root: Root | undefined;
let marker: HTMLDivElement | undefined;

function setSupport(supported: boolean) {
	(globalThis as any).CSS = { supports: () => supported };
}
const container = () => host.querySelector('._childContainer') as HTMLDivElement;

beforeEach(() => {
	host = document.createElement('div');
	document.body.appendChild(host);
});
afterEach(() => {
	act(() => root?.unmount());
	root = undefined;
	host.remove();
	marker?.remove();
	marker = undefined;
	(globalThis as any).CSS = realCSS;
	delete (globalThis as any).__SSR_RENDERING__;
});

test('a server-drawn reveal moves to the native timeline after hydration', () => {
	// The server: no scroll timeline support known, so the fallback.
	(globalThis as any).__SSR_RENDERING__ = true;
	setSupport(false);
	host.innerHTML = renderToString(el);
	delete (globalThis as any).__SSR_RENDERING__;
	expect(container().style.animationPlayState).toBe('paused');

	// The browser: supports scroll timelines and hydrates the server's markup (App renders #_rendered there).
	marker = document.createElement('div');
	marker.id = '_rendered';
	document.body.appendChild(marker);
	setSupport(true);
	const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
	act(() => {
		root = hydrateRoot(host, el);
	});
	const mismatch = errors.mock.calls.some(c => String(c[0]).includes('did not match'));
	errors.mockRestore();

	expect(mismatch).toBe(false);
	expect(container().style.getPropertyValue('animation-timeline')).toBe('view(block)');
	expect(container().style.animationPlayState).toBe('');
});

test('a page drawn in the browser uses the native timeline from the start', () => {
	setSupport(true);
	root = createRoot(host);
	act(() => root!.render(el));
	expect(container().style.getPropertyValue('animation-timeline')).toBe('view(block)');
	expect(container().style.animationPlayState).toBe('');
});

test('a browser without scroll timelines keeps the JS fallback', () => {
	setSupport(false);
	root = createRoot(host);
	act(() => root!.render(el));
	expect(container().style.animationPlayState).toBe('paused');
});
