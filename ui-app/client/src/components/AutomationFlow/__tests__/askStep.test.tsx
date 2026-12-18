/**
 * "Ask a question" (LZT-3075) and its stage (LZT-3079): the ASK step is drawn with one lane per
 * answer row that meet where its `next` link points; rows come from the message; a row goes on or
 * finishes; removing the question keeps what followed it; stages are renamed everywhere; later steps
 * can use an answer by its stage; a template's variables get one box each; a run shows the answer.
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
import {
	insertAt,
	removeNode,
	renameStage,
	rowEnd,
	rowsFromOptions,
	setAskRows,
	setRowEnd,
	stagesOf,
} from '../editOps';
import { FlowEditorPanel } from '../FlowEditorPanel';
import { insertStep } from '../FlowView';
import { layoutAutomation, BranchItem } from '../layout';
import { runView, runWords, cardRun } from '../runState';
import { cardPlainText, nodeCard, variablesFor } from '../sentences';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const messages = { namespace: 'LeadZumpV2', name: 'autoOptMessages' };
const askRows = { namespace: 'LeadZumpV2', name: 'autoOptAskRows' };
const tplVars = { namespace: 'LeadZumpV2', name: 'autoOptTplVars' };
const valuesParam = {
	name: 'values',
	label: 'Values for the message',
	type: 'OBJECT',
	variables: true,
	keys: tplVars,
	keysFrom: 'messageTemplateId',
};
const catalog = {
	appCode: 'leadzumptwo',
	triggers: [
		{
			key: 'LZ_WA_AD_CHAT',
			title: 'A lead from a WhatsApp ad starts a chat',
			sentence: 'a lead from a WhatsApp ad starts a chat',
			fields: [{ name: 'dealId', label: 'Deal' }],
		},
	],
	actions: [
		{
			key: 'LeadZumpV2.autoWaSend',
			title: 'Send a WhatsApp message',
			sentence: 'send the WhatsApp message {messageTemplateId}',
			params: [
				{ name: 'dealId', label: 'Deal', required: true },
				{ name: 'messageTemplateId', label: 'Message', required: true, options: messages },
				valuesParam,
			],
			outputs: [{ name: 'outboxId', label: 'Outbox row' }],
		},
		{
			key: 'LeadZumpV2.autoWaAsk',
			title: 'Ask a question on WhatsApp',
			sentence: 'ask {messageTemplateId}',
			params: [
				{ name: 'dealId', label: 'Deal', required: true },
				{ name: 'messageTemplateId', label: 'Message', required: true, options: messages },
				valuesParam,
			],
			outputs: [{ name: 'question', label: 'Question' }],
			ask: {
				event: 'LZ_WA_REPLY',
				question: 'questionOutboxId',
				row: 'answerRow',
				label: 'buttonText',
				text: 'text',
				at: 'receivedAt',
				asked: 'outboxId',
				answered: 'LZ_QUAL_ANSWER',
				rows: askRows,
				rowsFrom: 'messageTemplateId',
			},
		},
	],
} as unknown as Catalog;

const rows3 = [
	{ id: 'b0', index: 0, text: 'Under 1 Cr' },
	{ id: 'b1', index: 1, text: '1 - 1.5 Cr' },
	{ id: 'b2', index: 2, text: 'Just looking' },
];

/** a -> q (ASK) with rows: b0 runs s1 then goes on, b1 goes on, b2 finishes; q's next is m. */
const chat = (): AutomationDoc =>
	({
		trigger: { key: 'LZ_WA_AD_CHAT' },
		start: 'a',
		nodes: {
			a: { type: 'ACTION', action: 'LeadZumpV2.autoWaSend', params: {} },
			q: {
				type: 'ASK',
				action: 'LeadZumpV2.autoWaAsk',
				params: { messageTemplateId: 't1' },
				rows: rows3,
				stage: { id: 'stg_budget', name: 'Budget', counts: true },
			},
			s1: { type: 'ACTION', action: 'LeadZumpV2.autoWaSend', params: {} },
			e1: { type: 'END' },
			m: { type: 'ACTION', action: 'LeadZumpV2.autoWaSend', params: {} },
		},
		transitions: [
			{ from: 'a', to: 'q' },
			{ from: 'q', to: 's1', branch: 'b0' },
			{ from: 's1', to: 'm' },
			{ from: 'q', to: 'm', branch: 'b1' },
			{ from: 'q', to: 'e1', branch: 'b2' },
			{ from: 'q', to: 'm', branch: 'next' },
		],
	}) as any;

describe('the ASK in the layout', () => {
	it('draws one lane per row that meet at the next link', () => {
		const l = layoutAutomation(chat());
		expect(l.orphans).toEqual([]);
		const keys = l.seq.items.map(i => (i.kind === 'goto' ? `>${i.target}` : i.key));
		expect(keys).toEqual(['a', 'q', 'm']);
		const q = l.seq.items[1] as BranchItem;
		expect(q.kind).toBe('branch');
		expect(q.type).toBe('ASK');
		expect(q.mergeKey).toBe('m');
		expect(q.lanes.map(x => [x.label, x.branch, x.closes])).toEqual([
			['Under 1 Cr', 'b0', true],
			['1 - 1.5 Cr', 'b1', true],
			['Just looking', 'b2', false],
		]);
		expect(q.lanes[0].seq.items.map(i => (i.kind === 'goto' ? '' : i.key))).toEqual(['s1']);
		expect(q.lanes[2].seq.items.map(i => (i.kind === 'goto' ? '' : i.key))).toEqual(['e1']);
	});

	it('a typed question has one "Any answer" lane', () => {
		const d = setAskRows(chat(), 'q', rowsFromOptions([]));
		const q = layoutAutomation(d).seq.items[1] as BranchItem;
		expect(q.lanes.map(x => x.label)).toEqual(['Any answer']);
		expect(d.nodes!.q.rows).toEqual([{ id: 'any', text: 'Any answer', any: true }]);
		// The old rows' own steps went with them; what followed the question stays.
		expect(d.nodes!.s1).toBeUndefined();
		expect(d.nodes!.e1).toBeUndefined();
		expect(d.nodes!.m).toBeDefined();
		expect(d.transitions).toContainEqual({ from: 'q', to: 'm', branch: 'any' });
	});
});

describe('editing an ASK', () => {
	const ab = (): AutomationDoc =>
		({
			start: 'a',
			nodes: { a: { type: 'ACTION' }, b: { type: 'ACTION' } },
			transitions: [{ from: 'a', to: 'b' }],
		}) as any;

	it('inserts a question with a new stage and a next link to what followed', () => {
		const gap = layoutAutomation(ab()).seq.items[1].before!;
		const { doc, key } = insertStep(ab(), catalog, gap, 'ASK');
		const n = doc.nodes![key];
		expect(n.type).toBe('ASK');
		expect(n.rows).toEqual([]);
		expect(n.action).toBe('LeadZumpV2.autoWaAsk');
		expect(n.reply).toEqual({
			event: 'LZ_WA_REPLY',
			question: 'questionOutboxId',
			row: 'answerRow',
			label: 'buttonText',
			text: 'text',
			at: 'receivedAt',
			asked: 'outboxId',
			answered: 'LZ_QUAL_ANSWER',
		});
		expect(n.stage?.id).toMatch(/^stg_[a-z0-9]{6}$/);
		expect(n.stage?.counts).toBe(true);
		expect(doc.transitions).toEqual([
			{ from: 'a', to: key },
			{ from: key, to: 'b', branch: 'next' },
		]);
		// Without a catalog action that asks, the plain insert still makes the node.
		expect(insertAt(ab(), gap, 'ASK').doc.nodes![key].type).toBe('ASK');
	});

	it('sets rows from the message: each new row goes on to the next step', () => {
		const gap = layoutAutomation(ab()).seq.items[1].before!;
		const { doc, key } = insertStep(ab(), catalog, gap, 'ASK');
		const d = setAskRows(
			doc,
			key,
			rowsFromOptions([
				{ label: 'Yes', value: 0 },
				{ label: 'No', value: 1 },
			]),
		);
		expect(d.nodes![key].rows).toEqual([
			{ id: 'b0', index: 0, text: 'Yes' },
			{ id: 'b1', index: 1, text: 'No' },
		]);
		expect(d.transitions).toContainEqual({ from: key, to: 'b', branch: 'b0' });
		expect(d.transitions).toContainEqual({ from: key, to: 'b', branch: 'b1' });
		expect(rowEnd(d, key, 'b0')).toBe('next');
	});

	it('a row finishes with an END and goes on again without it', () => {
		const fin = setRowEnd(chat(), 'q', 'b0', 'finish');
		expect(rowEnd(fin, 'q', 'b0')).toBe('finish');
		const end = fin.transitions!.find(t => t.from === 's1')!.to;
		expect(fin.nodes![end].type).toBe('END');
		const back = setRowEnd(fin, 'q', 'b0', 'next');
		expect(rowEnd(back, 'q', 'b0')).toBe('next');
		expect(back.transitions).toContainEqual({ from: 's1', to: 'm' });
		expect(back.nodes![end]).toBeUndefined();
		// A finishing row with no steps: its END goes and it points at the next step.
		const b2 = setRowEnd(chat(), 'q', 'b2', 'next');
		expect(b2.transitions).toContainEqual({ from: 'q', to: 'm', branch: 'b2' });
		expect(b2.nodes!.e1).toBeUndefined();
		// An empty row that goes on gets its own END.
		const b1 = setRowEnd(chat(), 'q', 'b1', 'finish');
		const e = b1.transitions!.find(t => t.from === 'q' && t.branch === 'b1')!.to;
		expect(b1.nodes![e].type).toBe('END');
	});

	it('removing the question keeps what followed it and drops the rows own steps', () => {
		const d = removeNode(chat(), 'q');
		expect(Object.keys(d.nodes!).sort()).toEqual(['a', 'm']);
		expect(d.transitions).toEqual([{ from: 'a', to: 'm' }]);
	});

	it('renames a stage on every question that uses it', () => {
		const d = chat();
		d.nodes!.q2 = {
			type: 'ASK',
			rows: [],
			stage: { id: 'stg_budget', name: 'Budget', counts: true },
		} as any;
		d.nodes!.q3 = { type: 'ASK', rows: [], stage: { id: 'stg_day', name: 'Visit day' } } as any;
		expect(stagesOf(d)).toEqual([
			{ id: 'stg_budget', name: 'Budget', counts: true, uses: 2 },
			{ id: 'stg_day', name: 'Visit day', counts: true, uses: 1 },
		]);
		const r = renameStage(d, 'stg_budget', 'Price range');
		expect(r.nodes!.q.stage?.name).toBe('Price range');
		expect(r.nodes!.q2.stage?.name).toBe('Price range');
		expect(r.nodes!.q3.stage?.name).toBe('Visit day');
		expect(r.nodes!.q.stage?.id).toBe('stg_budget');
	});
});

describe('words and variables', () => {
	it('the card asks the message and names the stage', () => {
		const d = chat();
		const card = nodeCard(d, catalog, 'q', [], (n, v) =>
			n === 'messageTemplateId' && v === 't1' ? 'Budget question' : undefined,
		);
		expect(cardPlainText(card)).toBe('Ask Budget question');
		expect(card.detail).toBe('Stage: Budget');
		expect(card.verb).toBe('ASK');
	});

	it('later steps can use the answer by its stage, and the question step outputs', () => {
		const vars = variablesFor(chat(), catalog, 'm');
		expect(vars).toContainEqual({
			path: 'answers.stg_budget',
			label: 'Answer: Budget',
			group: 'Answers',
			type: 'STRING',
		});
		expect(vars.map(v => v.path)).toEqual(
			expect.arrayContaining(['steps.q.question', 'steps.q.answer']),
		);
		// A step under a row can use it too; the first step cannot.
		expect(variablesFor(chat(), catalog, 's1').map(v => v.path)).toContain(
			'answers.stg_budget',
		);
		expect(variablesFor(chat(), catalog, 'a').map(v => v.path)).not.toContain(
			'answers.stg_budget',
		);
	});

	it('a run shows waiting for an answer, then the answer and the lane taken', () => {
		const run = {
			status: 'WAITING',
			log: [
				{ status: 'STARTED', at: 1 },
				{ node: 'q', status: 'WAITING', at: 2 },
			],
			context: { steps: { q: { question: 'What is your budget?' } } },
		};
		let v = runView(run)!;
		expect(runWords(cardRun(v, 'q'), true)).toBe('Waiting for an answer');
		expect(v.questions.q).toBe('What is your budget?');
		const t = new Date(2026, 11, 17, 16, 3).getTime();
		v = runView({
			...run,
			log: [
				...run.log,
				{ node: 'q', status: 'ANSWERED', at: t, branch: 'b1', answer: '1 - 1.5 Cr' },
			],
		})!;
		expect(runWords(cardRun(v, 'q'), true)).toBe('Answered: 1 - 1.5 Cr, 17 Dec, 16:03');
		expect(v.branches.q).toBe('b1');
		expect(cardRun(v, 'q')?.state).toBe('answered');
	});
});

const flush = () => act(async () => void (await new Promise(r => setTimeout(r, 0))));

describe('the Ask panel', () => {
	let host: HTMLElement;
	let root: Root;
	beforeEach(() => {
		mockPost.mockReset();
		mockPost.mockImplementation((url: string, body: any) => {
			if (url.endsWith('/autoOptMessages'))
				return Promise.resolve({
					data: [
						{ label: 'Budget question', value: 't1' },
						{ label: 'Day question', value: 't2' },
					],
				});
			if (url.endsWith('/autoOptAskRows'))
				return Promise.resolve({
					data:
						body?.messageTemplateId === 't2'
							? [
									{ label: 'Saturday', value: 0 },
									{ label: 'Sunday', value: 1 },
								]
							: [],
				});
			if (url.endsWith('/autoOptTplVars'))
				return Promise.resolve({
					data: [{ label: 'Body {{1}}', value: 'body_1' }],
				});
			return Promise.resolve({ data: [] });
		});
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
	const pick = (el: HTMLSelectElement, value: string) =>
		act(async () => {
			el.value = value;
			el.dispatchEvent(new Event('change', { bubbles: true }));
		});

	it('shows the answers read only, each with how it ends, and the stage', async () => {
		const onChange = jest.fn();
		await render(chat(), 'q', onChange);
		await flush();
		const rows = Array.from(host.querySelectorAll('._afAskRow ._afAskRowText')).map(
			e => e.textContent,
		);
		expect(rows).toEqual(['Under 1 Cr', '1 - 1.5 Cr', 'Just looking']);
		const ends = Array.from(host.querySelectorAll('._afAskRow select')) as HTMLSelectElement[];
		expect(ends.map(s => s.value)).toEqual(['next', 'next', 'finish']);
		// The message's rows (none: a typed question) are not applied over rows it already has.
		expect(onChange).not.toHaveBeenCalled();
		expect(host.textContent).toContain("The message's buttons changed: update the answers");
		await pick(ends[1], 'finish');
		const d = onChange.mock.calls[0][0] as AutomationDoc;
		expect(rowEnd(d, 'q', 'b1')).toBe('finish');
		const stageName = fieldOf('Stage name *')!.querySelector('input') as HTMLInputElement;
		expect(stageName.value).toBe('Budget');
		expect((host.querySelector('._afRadio input') as HTMLInputElement).checked).toBe(true);
	});

	it('choosing another message sets the rows from its buttons', async () => {
		const onChange = jest.fn();
		const d = chat();
		await render(d, 'q', onChange);
		await flush();
		const msg = fieldOf('Message *')!.querySelector('select') as HTMLSelectElement;
		await pick(msg, 't2');
		const withMsg = onChange.mock.calls[0][0] as AutomationDoc;
		expect(withMsg.nodes!.q.params?.messageTemplateId).toBe('t2');
		onChange.mockClear();
		await render(withMsg, 'q', onChange);
		await flush();
		await flush();
		const next = onChange.mock.calls[onChange.mock.calls.length - 1][0] as AutomationDoc;
		expect(next.nodes!.q.rows).toEqual([
			{ id: 'b0', index: 0, text: 'Saturday' },
			{ id: 'b1', index: 1, text: 'Sunday' },
		]);
		// b0 stays with its step, b1 still goes on, b2 (gone) took its END with it.
		expect(next.nodes!.s1).toBeDefined();
		expect(next.nodes!.e1).toBeUndefined();
	});

	it('a new question picks an existing stage or names a new one', async () => {
		const d = chat();
		d.nodes!.q2 = {
			type: 'ASK',
			action: 'LeadZumpV2.autoWaAsk',
			rows: [],
			params: {},
			stage: { id: 'stg_new001', name: '', counts: true },
		} as any;
		const onChange = jest.fn();
		await render(d, 'q2', onChange);
		await flush();
		const stage = fieldOf('Stage *')!.querySelector('select') as HTMLSelectElement;
		expect(Array.from(stage.options).map(o => o.textContent)).toEqual([
			'A new stage',
			'Budget',
		]);
		await pick(stage, 'stg_budget');
		expect(onChange.mock.calls[0][0].nodes.q2.stage).toEqual({
			id: 'stg_budget',
			name: 'Budget',
			counts: true,
		});
	});

	it('the trigger panel lists the stages with Rename', async () => {
		const onChange = jest.fn();
		await render(chat(), '__trigger', onChange);
		const list = host.querySelector('[aria-label="Stages"]') as HTMLElement;
		expect(list.textContent).toContain('Budget');
		expect(list.textContent).toContain('1 question');
		await act(async () =>
			(list.querySelector('[aria-label="Rename Budget"]') as HTMLElement).click(),
		);
		const input = host.querySelector('[aria-label="New name for Budget"]') as HTMLInputElement;
		await act(async () => {
			const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
			set.call(input, 'Price range');
			input.dispatchEvent(new Event('input', { bubbles: true }));
		});
		const save = Array.from(list.querySelectorAll('button')).find(
			b => b.textContent === 'Save',
		)!;
		await act(async () => (save as HTMLElement).click());
		expect(onChange.mock.calls[0][0].nodes.q.stage).toEqual({
			id: 'stg_budget',
			name: 'Price range',
			counts: true,
		});
	});

	it("a template's variables get one box each, offering the answers", async () => {
		const onChange = jest.fn();
		const d = chat();
		d.nodes!.m.params = { messageTemplateId: 't1' };
		await render(d, 'm', onChange);
		await flush();
		const group = host.querySelector('[aria-label="Values for the message"]') as HTMLElement;
		const box = Array.from(group.querySelectorAll('._afField')).find(
			f => f.querySelector('._afFieldLabel')?.textContent === 'Body {{1}}',
		)!;
		const insert = box.querySelector('._afInsert') as HTMLSelectElement;
		expect(Array.from(insert.options).map(o => o.textContent)).toContain(
			'Answer: Budget (Answers)',
		);
		await pick(insert, 'answers.stg_budget');
		expect(onChange.mock.calls[0][0].nodes.m.params.values).toEqual({
			body_1: '{{answers.stg_budget}}',
		});
	});
});
