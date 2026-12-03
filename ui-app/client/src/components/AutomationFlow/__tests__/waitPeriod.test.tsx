/**
 * A "For a while" wait never saves a zero wait (LZT-2874): an emptied or 0
 * amount box says what to do and keeps the last real wait in the document.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

jest.mock('axios', () => ({
	__esModule: true,
	default: { post: jest.fn(), get: jest.fn() },
}));
jest.mock('../../../context/StoreContext', () => ({
	__esModule: true,
	getDataFromPath: () => undefined,
}));

import { AutomationDoc } from '../automationTypes';
import { FlowEditorPanel } from '../FlowEditorPanel';
import { PERIOD_TOO_SHORT } from '../period';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe('the wait amount box', () => {
	let host: HTMLElement;
	let root: Root;
	beforeEach(() => {
		host = document.createElement('div');
		document.body.appendChild(host);
		root = createRoot(host);
	});
	afterEach(() => {
		act(() => root.unmount());
		host.remove();
	});

	const doc = (wait: Record<string, any>): AutomationDoc =>
		({
			trigger: { key: 'E' },
			start: 'w',
			nodes: { w: { type: 'WAIT', ...wait } },
			transitions: [],
		}) as any;
	const render = (d: AutomationDoc, onChange: jest.Mock) =>
		act(async () => {
			root.render(
				<FlowEditorPanel doc={d} nodeKey="w" onChange={onChange} onClose={() => {}} />,
			);
		});
	const amount = (label = 'How long') =>
		host.querySelector(`[aria-label="${label}: amount"]`) as HTMLInputElement;
	const unit = (label = 'How long') =>
		host.querySelector(`[aria-label="${label}: unit"]`) as HTMLSelectElement;
	const type = (el: HTMLInputElement, text: string) =>
		act(async () => {
			const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
			set.call(el, text);
			el.dispatchEvent(new Event('input', { bubbles: true }));
		});
	const pickUnit = (el: HTMLSelectElement, value: string) =>
		act(async () => {
			el.value = value;
			el.dispatchEvent(new Event('change', { bubbles: true }));
		});
	const problem = () => host.querySelector('._afFieldProblem')?.textContent ?? '';

	it('does not save 0 and says to enter 1 or more', async () => {
		const onChange = jest.fn();
		await render(doc({ for: 'P2D' }), onChange);
		expect(amount().min).toBe('1');
		await type(amount(), '0');
		expect(onChange).not.toHaveBeenCalled();
		expect(amount().value).toBe('0');
		expect(amount().getAttribute('aria-invalid')).toBe('true');
		expect(problem()).toBe(PERIOD_TOO_SHORT);
	});

	it('does not save an emptied box', async () => {
		const onChange = jest.fn();
		await render(doc({ for: 'P2D' }), onChange);
		await type(amount(), '');
		expect(onChange).not.toHaveBeenCalled();
		expect(problem()).toBe(PERIOD_TOO_SHORT);
	});

	it('does not save a zero wait when the unit changes', async () => {
		const onChange = jest.fn();
		await render(doc({ for: 'P2D' }), onChange);
		await type(amount(), '0');
		await pickUnit(unit(), 'hours');
		expect(onChange).not.toHaveBeenCalled();
		expect(unit().value).toBe('hours');
	});

	it('saves 1 or more and clears the message', async () => {
		const onChange = jest.fn();
		await render(doc({ for: 'P2D' }), onChange);
		await type(amount(), '0');
		await type(amount(), '3');
		expect(onChange.mock.calls.at(-1)![0].nodes.w.for).toBe('P3D');
		expect(problem()).toBe('');
		await pickUnit(unit(), 'hours');
		expect(onChange.mock.calls.at(-1)![0].nodes.w.for).toBe('PT3H');
	});

	it('flags a zero wait saved before this fix', async () => {
		const onChange = jest.fn();
		await render(doc({ for: 'P0D' }), onChange);
		expect(amount().value).toBe('0');
		expect(problem()).toBe(PERIOD_TOO_SHORT);
	});

	it('applies the same rule to the "At most" limit of an event wait', async () => {
		const onChange = jest.fn();
		await render(doc({ untilEvent: { key: 'E' }, timeout: 'P2D' }), onChange);
		await type(amount('At most'), '0');
		expect(onChange).not.toHaveBeenCalled();
		expect(problem()).toBe(PERIOD_TOO_SHORT);
	});

	it('shows a new value that comes from outside', async () => {
		const onChange = jest.fn();
		await render(doc({ for: 'P2D' }), onChange);
		await type(amount(), '0');
		await render(doc({ for: 'PT5H' }), onChange);
		expect(amount().value).toBe('5');
		expect(unit().value).toBe('hours');
		expect(problem()).toBe('');
	});
});
