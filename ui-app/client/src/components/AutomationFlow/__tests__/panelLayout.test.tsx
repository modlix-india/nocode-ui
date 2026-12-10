/**
 * The builder's two section layout (LZT-2938): the edit panel beside the flow
 * on a wide screen, over the page (drawer or bottom sheet) below SHEET_BELOW,
 * never under the flow; menus drawn over the page so no scrolling box cuts
 * them; the panel sticks under anything laid over the top of the page.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

jest.mock('../../../context/StoreContext', () => ({
	__esModule: true,
	getDataFromPath: () => undefined,
}));
jest.mock('axios', () => ({
	__esModule: true,
	default: { post: jest.fn(() => Promise.resolve({ data: [] })), get: jest.fn() },
}));

import { FIT_MIN, fittedHeight, FlowView, panelTopOffset, SHEET_BELOW } from '../FlowView';
import { sampleCatalog, sampleDoc } from '../sampleAutomation';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let observed: ((w: number) => void) | undefined;

beforeEach(() => {
	host = document.createElement('div');
	document.body.appendChild(host);
	root = createRoot(host);
	(globalThis as any).ResizeObserver = class {
		cb: any;
		constructor(cb: any) {
			this.cb = cb;
		}
		observe() {
			observed = (w: number) => this.cb([{ contentRect: { width: w } }]);
		}
		disconnect() {
			observed = undefined;
		}
	};
});
afterEach(() => {
	act(() => root.unmount());
	host.remove();
	delete (globalThis as any).ResizeObserver;
});

const panel = <aside className="_afPanel">the form</aside>;
const mount = (onClose = jest.fn()) => {
	act(() =>
		root.render(
			<FlowView
				doc={sampleDoc()}
				catalog={sampleCatalog()}
				mode="edit"
				onDocChange={() => undefined}
				aside={panel}
				onAsideClose={onClose}
			/>,
		),
	);
	return onClose;
};
const resize = (w: number) => act(() => observed?.(w));

describe('the edit panel', () => {
	it('sits beside the flow on a wide screen', () => {
		mount();
		resize(1100);
		const r = host.querySelector('._afRoot')!;
		expect(r.classList.contains('_withAside')).toBe(true);
		expect(r.querySelector('._afPanel')).not.toBeNull();
		expect(document.querySelector('._afSheetLayer')).toBeNull();
	});

	it('opens over the page below SHEET_BELOW, never under the flow', () => {
		const onClose = mount();
		resize(SHEET_BELOW - 1);
		const r = host.querySelector('._afRoot')!;
		expect(r.classList.contains('_withAside')).toBe(false);
		expect(r.querySelector('._afPanel')).toBeNull();
		const layer = document.querySelector('.comp.compAutomationFlow._afSheetLayer')!;
		expect(layer).not.toBeNull();
		expect(layer.querySelector('._afPanel')!.textContent).toBe('the form');
		act(() => (layer.querySelector('._afScrim') as HTMLElement).click());
		expect(onClose).toHaveBeenCalledTimes(1);
		act(() => {
			document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		});
		expect(onClose).toHaveBeenCalledTimes(2);
		resize(SHEET_BELOW + 100);
		expect(document.querySelector('._afSheetLayer')).toBeNull();
		expect(host.querySelector('._afRoot ._afPanel')).not.toBeNull();
	});
});

describe('the add menu', () => {
	it('is drawn over the page and closes on a click outside it only', () => {
		act(() =>
			root.render(
				<FlowView
					doc={sampleDoc()}
					catalog={sampleCatalog()}
					mode="edit"
					onDocChange={() => undefined}
				/>,
			),
		);
		act(() => (host.querySelector('._afAdd') as HTMLElement).click());
		const menu = document.querySelector('[role="menu"]')!;
		expect(host.contains(menu)).toBe(false);
		expect(menu.closest('.comp.compAutomationFlow._afFloat')).not.toBeNull();
		act(() => {
			menu.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
		});
		expect(document.querySelector('[role="menu"]')).not.toBeNull();
		act(() => {
			document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
		});
		expect(document.querySelector('[role="menu"]')).toBeNull();
	});
});

describe('panelTopOffset', () => {
	const rect = (top: number, bottom: number, left = 0, right = 1000) =>
		({ top, bottom, left, right, width: right - left, height: bottom - top }) as DOMRect;

	it('clears an overlay laid over the top of the page, and is 8 without one', () => {
		const scroller = document.createElement('div');
		scroller.style.overflowY = 'auto';
		const r = document.createElement('div');
		const p = document.createElement('aside');
		r.appendChild(p);
		scroller.appendChild(r);
		const bar = document.createElement('div');
		document.body.append(scroller, bar);
		scroller.getBoundingClientRect = () => rect(60, 900);
		p.getBoundingClientRect = () => rect(300, 600, 700, 1040);
		bar.getBoundingClientRect = () => rect(60, 112);
		const was = (document as any).elementsFromPoint;
		// The bar starts a little below the top of the page, as an app's floating top bar does.
		bar.getBoundingClientRect = () => rect(75, 112);
		(document as any).elementsFromPoint = (_x: number, y: number) =>
			y >= 75 && y < 112 ? [bar, scroller] : [scroller];
		try {
			expect(panelTopOffset(r, p)).toBe(112 - 60 + 8);
			(document as any).elementsFromPoint = () => [scroller];
			expect(panelTopOffset(r, p)).toBe(8);
		} finally {
			(document as any).elementsFromPoint = was;
			scroller.remove();
			bar.remove();
		}
	});
});

describe('fittedHeight', () => {
	it('ends the editor at the bottom of the page, never shorter than FIT_MIN', () => {
		const scroller = document.createElement('div');
		scroller.style.overflowY = 'auto';
		const r = document.createElement('div');
		scroller.appendChild(r);
		document.body.appendChild(scroller);
		Object.defineProperty(scroller, 'clientHeight', { value: 900 });
		scroller.getBoundingClientRect = () => ({ top: 60 }) as DOMRect;
		r.getBoundingClientRect = () => ({ top: 300 }) as DOMRect;
		try {
			expect(fittedHeight(r)).toBe(900 - 240 - 24);
			r.getBoundingClientRect = () => ({ top: 800 }) as DOMRect;
			expect(fittedHeight(r)).toBe(FIT_MIN);
			expect(fittedHeight(document.createElement('div'))).toBeUndefined();
		} finally {
			scroller.remove();
		}
	});
});
