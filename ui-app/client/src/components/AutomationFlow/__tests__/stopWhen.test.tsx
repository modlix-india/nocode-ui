/**
 * "Stop this automation when" on the trigger panel (LZT-2908): each line names
 * what stops a run (a WhatsApp reply) and, once chosen, its own conditions on
 * that event's fields (Reply means is Not interested). Removing the last line
 * takes `exitWhen` off the document.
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

import { AutomationDoc, Catalog } from '../automationTypes';
import { FlowEditorPanel } from '../FlowEditorPanel';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const catalog = {
	appCode: 'leadzumptwo',
	triggers: [
		{ key: 'LZ_DEAL_CREATED', title: 'Deal created', sentence: 'a deal is created', fields: [] },
		{
			key: 'LZ_WA_REPLY',
			title: 'WhatsApp reply',
			sentence: 'the lead sends a WhatsApp message',
			fields: [
				{ name: 'text', label: 'Text' },
				{ name: 'intent', label: 'Reply means' },
			],
		},
	],
	actions: [],
} as unknown as Catalog;

describe('stop this automation when', () => {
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

	const base = (extra: Partial<AutomationDoc> = {}): AutomationDoc =>
		({
			trigger: { key: 'LZ_DEAL_CREATED' },
			start: 'a',
			nodes: { a: { type: 'END' } },
			transitions: [],
			...extra,
		}) as any;
	const render = (d: AutomationDoc, onChange: jest.Mock) =>
		act(async () => {
			root.render(
				<FlowEditorPanel
					doc={d}
					catalog={catalog}
					nodeKey="__trigger"
					onChange={onChange}
					onClose={() => {}}
				/>,
			);
		});
	const click = (el: Element) =>
		act(async () => {
			(el as HTMLElement).click();
		});
	const pick = (el: HTMLSelectElement, value: string) =>
		act(async () => {
			el.value = value;
			el.dispatchEvent(new Event('change', { bubbles: true }));
		});
	const button = (text: string) =>
		Array.from(host.querySelectorAll('button')).find(b => b.textContent?.includes(text))!;

	it('adds a line and picks what stops it', async () => {
		const onChange = jest.fn();
		await render(base(), onChange);
		expect(host.textContent).toContain('Stop this automation when');
		await click(button('+ Add what stops it'));
		expect(onChange.mock.calls[0][0].exitWhen).toEqual([{ key: '' }]);

		await render(onChange.mock.calls[0][0], onChange);
		const when = host.querySelector('[aria-label="Stop 1: when"]') as HTMLSelectElement;
		expect(Array.from(when.options).map(o => o.textContent)).toContain(
			'the lead sends a WhatsApp message',
		);
		await pick(when, 'LZ_WA_REPLY');
		expect(onChange.mock.calls[1][0].exitWhen).toEqual([{ key: 'LZ_WA_REPLY' }]);
	});

	it("offers the event's own fields in its conditions", async () => {
		const onChange = jest.fn();
		await render(base({ exitWhen: [{ key: 'LZ_WA_REPLY' }] }), onChange);
		const stop = host.querySelector('[aria-label="Stop 1"]')!;
		const add = Array.from(stop.querySelectorAll('button')).find(b =>
			b.textContent?.includes('+ Add a condition'),
		)!;
		await click(add);
		const filter = onChange.mock.calls[0][0].exitWhen[0].filter;
		expect(filter.conditions[0].field).toBe('event.text');

		await render(onChange.mock.calls[0][0], onChange);
		const field = host
			.querySelector('[aria-label="Stop 1"]')!
			.querySelector('[aria-label="Condition 1: field"]') as HTMLSelectElement;
		expect(Array.from(field.options).map(o => o.value)).toContain('event.intent');
	});

	it('removing the last line takes exitWhen off', async () => {
		const onChange = jest.fn();
		await render(base({ exitWhen: [{ key: 'LZ_WA_REPLY' }] }), onChange);
		await click(host.querySelector('[aria-label="Remove stop 1"]')!);
		expect('exitWhen' in onChange.mock.calls[0][0]).toBe(false);
	});
});
