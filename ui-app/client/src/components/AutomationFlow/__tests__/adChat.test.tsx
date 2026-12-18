/**
 * The WhatsApp ad chat in the editor (LZT-3077, LZT-3078, LZT-3080, LZT-3081, LZT-3082): the "Other answer"
 * row under a question's buttons, "No answer after" on the question, "Finish after" on the trigger, the lead
 * stage picked from the automation's own counting stages, and how a run shows a reminder, a held run and how
 * a chat ended.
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
import { rowsFromOptions, setAskRows } from '../editOps';
import { FlowEditorPanel } from '../FlowEditorPanel';
import { runView, runWords, cardRun, endedWords } from '../runState';
import { cardPlainText, triggerCard } from '../sentences';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const flush = () => act(async () => new Promise(r => setTimeout(r, 0)));
const messages = { namespace: 'LeadZumpV2', name: 'autoOptMessages' };
const catalog: Catalog = {
	appCode: 'leadzumptwo',
	triggers: [
		{
			key: 'LZ_WA_AD_CHAT',
			title: 'A lead from a WhatsApp ad starts a chat',
			sentence: 'a lead from a WhatsApp ad starts a chat',
			fields: [{ name: 'dealId', label: 'Deal' }],
			finishAfter: 'P1D',
			params: [
				{
					name: 'leadStageId',
					label: 'Send the lead event to Meta when this stage is reached',
					required: true,
					variables: false,
					stages: 'counting',
				},
			],
		},
		{
			key: 'LZ_DEAL_CREATED',
			title: 'Deal created',
			sentence: 'a deal is created',
			fields: [],
		},
	],
	actions: [
		{
			key: 'LeadZumpV2.autoWaAsk',
			title: 'Ask a question on WhatsApp',
			sentence: 'ask {messageTemplateId}',
			params: [
				{ name: 'messageTemplateId', label: 'Message', required: true, options: messages },
			],
			ask: {
				event: 'LZ_WA_REPLY',
				rows: { namespace: 'LeadZumpV2', name: 'autoOptAskRows' },
				rowsFrom: 'messageTemplateId',
				remind: 'LeadZumpV2.autoAskRemind',
				remindAfter: 'PT30M',
				other: true,
			},
		},
	],
};

const chat = (extra: any = {}): AutomationDoc =>
	({
		trigger: { key: 'LZ_WA_AD_CHAT', ...extra },
		start: 'q',
		nodes: {
			q: {
				type: 'ASK',
				action: 'LeadZumpV2.autoWaAsk',
				params: { messageTemplateId: 't2' },
				reply: {
					event: 'LZ_WA_REPLY',
					remind: 'LeadZumpV2.autoAskRemind',
					remindAfter: 'PT30M',
				},
				rows: [
					{ id: 'b0', index: 0, text: 'Saturday' },
					{ id: 'b1', index: 1, text: 'Sunday' },
					{ id: 'other', text: 'Other answer', other: true },
				],
				stage: { id: 'stg_day', name: 'Visit day', counts: true },
			},
			q2: {
				type: 'ASK',
				action: 'LeadZumpV2.autoWaAsk',
				rows: [{ id: 'any', text: 'Any answer', any: true }],
				stage: { id: 'stg_note', name: 'Notes', counts: false },
			},
			e: { type: 'END' },
		},
		transitions: [
			{ from: 'q', to: 'e', branch: 'b0' },
			{ from: 'q', to: 'e', branch: 'b1' },
			{ from: 'q', to: 'e', branch: 'other' },
		],
	}) as any;

describe('the Other answer row (LZT-3077)', () => {
	it('comes under the buttons when the action offers it, never on a typed question', () => {
		const opts = [
			{ label: 'Saturday', value: 0 },
			{ label: 'Sunday', value: 1 },
		];
		expect(rowsFromOptions(opts, true).map(r => r.id)).toEqual(['b0', 'b1', 'other']);
		expect(rowsFromOptions(opts, true)[2]).toEqual({
			id: 'other',
			text: 'Other answer',
			other: true,
		});
		expect(rowsFromOptions(opts).map(r => r.id)).toEqual(['b0', 'b1']);
		expect(rowsFromOptions([], true).map(r => r.id)).toEqual(['any']);
	});
	it('gets its own lane, going on to the next step', () => {
		const d = {
			trigger: { key: 'LZ_WA_AD_CHAT' },
			start: 'q',
			nodes: { q: { type: 'ASK' }, n: { type: 'END' } },
			transitions: [{ from: 'q', to: 'n', branch: 'next' }],
		} as any;
		const out = setAskRows(d, 'q', rowsFromOptions([{ label: 'Yes', value: 0 }], true));
		expect(out.transitions).toContainEqual({ from: 'q', to: 'n', branch: 'other' });
	});
});

describe('a run of the ad chat', () => {
	it('a reminder or a reply that is not an answer keeps the question waiting', () => {
		for (const status of ['REMINDED', 'NOT_ANSWER']) {
			const v = runView({
				status: 'WAITING',
				log: [
					{ status: 'STARTED', at: 1 },
					{ node: 'q', status: 'WAITING', at: 2 },
					{ node: 'q', status, at: 3 },
				],
			});
			expect(runWords(cardRun(v, 'q'), true)).toBe('Waiting for an answer');
		}
	});
	it('says how the chat ended, and what a held run waits for', () => {
		expect(endedWords({ outcome: 'NO_ANSWER', error: 'No answer' })).toBe('No answer');
		expect(endedWords({ outcome: 'TAKEN_OVER', by: 'Asha Rao' })).toBe(
			'Taken over by Asha Rao',
		);
		expect(endedWords({ outcome: 'TAKEN_OVER', error: 'Taken over by Ravi' })).toBe(
			'Taken over by Ravi',
		);
		expect(
			endedWords({ outcome: 'SEND_FAILED', error: '"Day" was not delivered: 131026' }),
		).toBe('Not delivered: "Day" was not delivered: 131026');
		const ended = runView({
			status: 'DONE',
			outcome: 'NO_ANSWER',
			error: 'No answer',
			log: [{ status: 'DONE', at: 5 }],
		});
		expect(ended?.ended).toBe('No answer');
		const held = runView({
			status: 'WAITING',
			held: 'Waiting for the WhatsApp questions to finish',
			log: [],
		});
		expect(held?.held).toBe('Waiting for the WhatsApp questions to finish');
		expect(runView({ status: 'DONE', log: [] })?.ended).toBeUndefined();
	});
});

describe('the lead stage on the trigger card (LZT-3082)', () => {
	it('names the picked stage, or says it is gone', () => {
		expect(
			cardPlainText(triggerCard(chat({ params: { leadStageId: 'stg_day' } }), catalog, [])),
		).toContain('Visit day');
		expect(
			cardPlainText(triggerCard(chat({ params: { leadStageId: 'stg_x' } }), catalog, [])),
		).toContain('a stage no longer here');
	});
});

describe('the panels', () => {
	let host: HTMLElement;
	let root: Root;
	beforeEach(() => {
		mockPost.mockReset();
		mockPost.mockImplementation((url: string) =>
			Promise.resolve({
				data: url.endsWith('/autoOptAskRows')
					? [
							{ label: 'Saturday', value: 0 },
							{ label: 'Sunday', value: 1 },
						]
					: url.endsWith('/autoOptMessages')
						? [{ label: 'Day question', value: 't2' }]
						: [],
			}),
		);
		host = document.createElement('div');
		document.body.appendChild(host);
		root = createRoot(host);
	});
	afterEach(() => {
		act(() => root.unmount());
		host.remove();
	});
	const render = (d: AutomationDoc, nodeKey: string, onChange: jest.Mock) =>
		act(async () => {
			root.render(
				<FlowEditorPanel
					doc={d}
					catalog={catalog}
					nodeKey={nodeKey}
					appCode="leadzumptwo"
					onChange={onChange}
					onClose={() => {}}
				/>,
			);
		});
	const fieldOf = (label: string) =>
		Array.from(host.querySelectorAll('._afField')).find(
			f => f.querySelector('._afFieldLabel')?.textContent === label,
		) as HTMLElement | undefined;
	const change = (el: HTMLInputElement | HTMLSelectElement, value: string) =>
		act(async () => {
			const proto = el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
			Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!.call(el, value);
			el.dispatchEvent(
				new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }),
			);
		});

	it('the question shows its Other answer row and "No answer after", 30 minutes by default', async () => {
		const onChange = jest.fn();
		await render(chat(), 'q', onChange);
		await flush();
		const rows = Array.from(host.querySelectorAll('._afAskRow ._afAskRowText')).map(
			e => e.textContent,
		);
		expect(rows).toEqual(['Saturday', 'Sunday', 'Other answer']);
		const field = fieldOf('No answer after')!;
		expect((field.querySelector('input') as HTMLInputElement).value).toBe('30');
		expect((field.querySelector('select') as HTMLSelectElement).value).toBe('minutes');
		await change(field.querySelector('input') as HTMLInputElement, '45');
		const d = onChange.mock.calls[onChange.mock.calls.length - 1][0] as AutomationDoc;
		expect(d.nodes!.q.remindAfter).toBe('PT45M');
	});

	it('a question without a reminder shows no "No answer after"', async () => {
		const d = chat();
		d.nodes!.q.reply = { event: 'LZ_WA_REPLY' };
		const plain: Catalog = {
			...catalog,
			actions: [{ ...catalog.actions![0], ask: { event: 'LZ_WA_REPLY' } }],
		};
		await act(async () => {
			root.render(
				<FlowEditorPanel
					doc={d}
					catalog={plain}
					nodeKey="q"
					appCode="leadzumptwo"
					onChange={jest.fn()}
					onClose={() => {}}
				/>,
			);
		});
		await flush();
		expect(fieldOf('No answer after')).toBeUndefined();
	});

	it('the trigger offers "Finish after", one day by default, and keeps it when "Only when" changes', async () => {
		const onChange = jest.fn();
		await render(chat(), '__trigger', onChange);
		await flush();
		const field = fieldOf('Finish after')!;
		expect((field.querySelector('input') as HTMLInputElement).value).toBe('1');
		expect((field.querySelector('select') as HTMLSelectElement).value).toBe('days');
		await change(field.querySelector('select') as HTMLSelectElement, 'hours');
		const d = onChange.mock.calls[onChange.mock.calls.length - 1][0] as AutomationDoc;
		expect(d.trigger!.finishAfter).toBe('PT1H');
	});

	it('a trigger without a finish time offers none', async () => {
		const d = chat();
		d.trigger = { key: 'LZ_DEAL_CREATED' };
		await render(d, '__trigger', jest.fn());
		await flush();
		expect(fieldOf('Finish after')).toBeUndefined();
	});

	it('the lead stage lists only the counting stages and keeps a removed one shown', async () => {
		const onChange = jest.fn();
		await render(chat(), '__trigger', onChange);
		await flush();
		const label = 'Send the lead event to Meta when this stage is reached *';
		const select = host.querySelector(
			`select[id="${(Array.from(host.querySelectorAll('label._afFieldLabel')).find(l => l.textContent === label) as HTMLLabelElement).htmlFor}"]`,
		) as HTMLSelectElement;
		expect(Array.from(select.options).map(o => o.textContent)).toEqual([
			'Choose…',
			'Visit day',
		]);
		await change(select, 'stg_day');
		expect((onChange.mock.calls[0][0] as AutomationDoc).trigger!.params).toEqual({
			leadStageId: 'stg_day',
		});
		await render(chat({ params: { leadStageId: 'stg_gone' } }), '__trigger', onChange);
		await flush();
		expect(Array.from(host.querySelectorAll('option')).map(o => o.textContent)).toContain(
			'(stage removed)',
		);
	});
});
