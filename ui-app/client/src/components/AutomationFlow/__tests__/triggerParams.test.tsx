/**
 * Trigger settings (LZT-3074): a trigger whose catalog entry declares `params`
 * ("A lead from a WhatsApp ad starts a chat" with its Product) shows them on the
 * trigger panel with the same pickers as an action's params, keeps the picked
 * values in `trigger.params`, keeps them while "Only when" changes, and words
 * them on the trigger card. A trigger without `params` looks as it always did.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

const mockPost = jest.fn();
jest.mock('axios', () => ({
	__esModule: true,
	default: { post: (...a: any[]) => mockPost(...a), get: jest.fn() },
}));
jest.mock('../../../context/StoreContext', () => ({
	__esModule: true,
	getDataFromPath: () => undefined,
}));

import { AutomationDoc, Catalog } from '../automationTypes';
import { FlowEditorPanel, keptTriggerParams } from '../FlowEditorPanel';
import { cardPlainText, triggerCard, variablesFor } from '../sentences';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const products = { namespace: 'LeadZumpV2', name: 'autoOptProducts' };
const catalog = {
	appCode: 'leadzumptwo',
	triggers: [
		{
			key: 'LZ_DEAL_CREATED',
			title: 'Deal created',
			sentence: 'a deal is created',
			fields: [],
		},
		{
			key: 'LZ_WA_AD_CHAT',
			title: 'A lead from a WhatsApp ad starts a chat',
			sentence: 'a lead from a WhatsApp ad starts a chat',
			fields: [{ name: 'productId', label: 'Product', options: products }],
			params: [
				{
					name: 'productId',
					label: 'Product',
					type: 'STRING',
					required: true,
					options: products,
					match: 'productId',
				},
			],
			oneLivePer: 'productId',
		},
		{
			key: 'X_NAMED',
			title: 'Named',
			sentence: 'a thing for {productId} happens',
			params: [{ name: 'productId', label: 'Product', options: products }],
		},
	],
	actions: [],
} as unknown as Catalog;

const flush = () => act(async () => void (await new Promise(r => setTimeout(r, 0))));

describe('trigger settings on the trigger panel', () => {
	let host: HTMLElement;
	let root: Root;
	beforeEach(() => {
		mockPost.mockReset();
		mockPost.mockResolvedValue({
			data: [
				{ label: 'Disha Whitehill', value: 'p1' },
				{ label: 'Skyline', value: 'p2' },
			],
		});
		host = document.createElement('div');
		document.body.appendChild(host);
		root = createRoot(host);
	});
	afterEach(() => {
		act(() => root.unmount());
		host.remove();
	});

	const base = (trigger: any): AutomationDoc =>
		({ trigger, start: 'a', nodes: { a: { type: 'END' } }, transitions: [] }) as any;
	const render = (d: AutomationDoc, onChange: jest.Mock) =>
		act(async () => {
			root.render(
				<FlowEditorPanel
					doc={d}
					catalog={catalog}
					nodeKey="__trigger"
					appCode="leadzumptwo"
					onChange={onChange}
					onClose={() => {}}
				/>,
			);
		});
	const labels = () =>
		Array.from(host.querySelectorAll('._afFieldLabel')).map(l => l.textContent);
	const pick = (el: HTMLSelectElement, value: string) =>
		act(async () => {
			el.value = value;
			el.dispatchEvent(new Event('change', { bubbles: true }));
		});

	it('shows the required Product with its choices and keeps the pick in trigger.params', async () => {
		const onChange = jest.fn();
		await render(base({ key: 'LZ_WA_AD_CHAT' }), onChange);
		await flush();
		expect(labels()).toContain('Product *');
		expect(mockPost.mock.calls[0][0]).toBe(
			'api/core/function/execute/LeadZumpV2/autoOptProducts',
		);
		const field = Array.from(host.querySelectorAll('._afField')).find(
			f => f.querySelector('._afFieldLabel')?.textContent === 'Product *',
		)!;
		const select = field.querySelector('select') as HTMLSelectElement;
		expect(Array.from(select.options).map(o => o.textContent)).toEqual([
			'Choose…',
			'Disha Whitehill',
			'Skyline',
		]);
		expect(field.querySelector('._afInsert')).toBeNull();
		await pick(select, 'p1');
		const d = onChange.mock.calls[0][0] as AutomationDoc;
		expect(d.trigger).toEqual({ key: 'LZ_WA_AD_CHAT', params: { productId: 'p1' } });
	});

	it('clears the pick and takes params off when nothing is left', async () => {
		const onChange = jest.fn();
		await render(base({ key: 'LZ_WA_AD_CHAT', params: { productId: 'p1' } }), onChange);
		await flush();
		const field = Array.from(host.querySelectorAll('._afField')).find(
			f => f.querySelector('._afFieldLabel')?.textContent === 'Product *',
		)!;
		await pick(field.querySelector('select') as HTMLSelectElement, '');
		expect(onChange.mock.calls[0][0].trigger).toEqual({ key: 'LZ_WA_AD_CHAT' });
	});

	it('keeps the settings when "Only when" changes', async () => {
		const onChange = jest.fn();
		await render(base({ key: 'LZ_WA_AD_CHAT', params: { productId: 'p1' } }), onChange);
		const add = Array.from(host.querySelectorAll('button')).find(
			b => b.textContent === '+ Add a condition',
		)!;
		await act(async () => (add as HTMLElement).click());
		const d = onChange.mock.calls[0][0] as AutomationDoc;
		expect(d.trigger?.params).toEqual({ productId: 'p1' });
		expect(d.trigger?.filter?.conditions?.length).toBe(1);
	});

	it('a trigger without settings shows none and drops them on the switch', async () => {
		const onChange = jest.fn();
		await render(base({ key: 'LZ_DEAL_CREATED' }), onChange);
		expect(labels()).not.toContain('Product *');
		await render(base({ key: 'LZ_WA_AD_CHAT', params: { productId: 'p1' } }), onChange);
		const what = host.querySelector('select') as HTMLSelectElement;
		await pick(what, 'LZ_DEAL_CREATED');
		expect(onChange.mock.calls[0][0].trigger).toEqual({ key: 'LZ_DEAL_CREATED' });
		expect(
			keptTriggerParams({ productId: 'p1', other: 1 }, catalog.triggers![2].params),
		).toEqual({
			productId: 'p1',
		});
		expect(keptTriggerParams({ productId: '' }, catalog.triggers![2].params)).toBeUndefined();
		expect(keptTriggerParams(undefined, undefined)).toBeUndefined();
	});
});

describe('trigger settings on the trigger card', () => {
	const doc = (trigger: any) => ({ trigger }) as AutomationDoc;
	const vars = (d: AutomationDoc) => variablesFor(d, catalog);
	const named = (name: string, v: any) =>
		name === 'productId' ? ({ p1: 'Disha Whitehill' } as any)[v] : undefined;

	it('words a picked product by its name after the sentence', () => {
		const d = doc({ key: 'LZ_WA_AD_CHAT', params: { productId: 'p1' } });
		const card = triggerCard(d, catalog, vars(d), named);
		expect(cardPlainText(card)).toBe(
			'When a lead from a WhatsApp ad starts a chat, product Disha Whitehill',
		);
		expect(card.segments[card.segments.length - 1]).toEqual({
			text: 'Disha Whitehill',
			chip: true,
		});
	});

	it('shows a required setting still to pick as a blank', () => {
		const d = doc({ key: 'LZ_WA_AD_CHAT' });
		const card = triggerCard(d, catalog, vars(d), named);
		expect(card.segments[card.segments.length - 1]).toEqual({
			text: 'Product',
			chip: true,
			empty: true,
		});
	});

	it('fills a placeholder the sentence names', () => {
		const d = doc({ key: 'X_NAMED', params: { productId: 'p1' } });
		expect(cardPlainText(triggerCard(d, catalog, vars(d), named))).toBe(
			'When a thing for Disha Whitehill happens',
		);
		const none = doc({ key: 'X_NAMED' });
		expect(cardPlainText(triggerCard(none, catalog, vars(none), named))).toBe(
			'When a thing for Product happens',
		);
	});

	it('a trigger without settings reads as before', () => {
		const d = doc({ key: 'LZ_DEAL_CREATED', params: { productId: 'p1' } });
		expect(cardPlainText(triggerCard(d, catalog, vars(d), named))).toBe(
			'When a deal is created',
		);
	});
});
