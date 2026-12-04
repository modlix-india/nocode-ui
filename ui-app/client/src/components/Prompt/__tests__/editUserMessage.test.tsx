/**
 * Edit on the user's own sent message (LZT-2877): an Edit button in a row under
 * the bubble opens the message in place; Send hands the new text to onEdit (the
 * chat then cuts itself back to that turn and asks again), Cancel or Escape puts
 * the message back as it was. No Edit on a queued steer, on an assistant reply,
 * or when the chat gives no onEdit.
 */

import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { ChatMessage } from '../components/ChatMessage';
import { canEditMessage, editTurnOf } from '../LazyPrompt';
import { ComponentDefinition } from '../../../types/common';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const definition = { key: 'prompt', name: 'Prompt', type: 'Prompt' } as ComponentDefinition;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
	container = document.createElement('div');
	document.body.appendChild(container);
	root = createRoot(container);
});

afterEach(() => {
	act(() => root.unmount());
	container.remove();
});

function render(el: React.ReactElement) {
	// a reply draws Markdown, which reads the route
	act(() => root.render(<MemoryRouter>{el}</MemoryRouter>));
}

const editButton = () => container.querySelector('._editMessageButton') as HTMLButtonElement | null;
const editor = () => container.querySelector('._editMessageInput') as HTMLTextAreaElement | null;
const sendButton = () => container.querySelector('._editMessageSend') as HTMLButtonElement | null;
const cancelButton = () => container.querySelector('._editMessageCancel') as HTMLButtonElement | null;
const bubbleText = () => container.querySelector('._promptMessage._user > span')?.textContent;

function type(el: HTMLTextAreaElement, value: string) {
	const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
	act(() => {
		setter.call(el, value);
		el.dispatchEvent(new Event('input', { bubbles: true }));
	});
}

const QUESTION = 'How many leads came in this weak?';

function userMessage(props: Partial<React.ComponentProps<typeof ChatMessage>> = {}) {
	return (
		<ChatMessage
			role="user"
			content={QUESTION}
			componentKey="prompt"
			definition={definition}
			{...props}
		/>
	);
}

describe('Edit on a sent user message', () => {
	it('sits in a row under the bubble, not inside it', () => {
		render(userMessage({ onEdit: jest.fn() }));
		const button = editButton();
		expect(button).not.toBeNull();
		expect(button!.title).toBe('Edit');
		expect(button!.closest('._userMessageActions')).not.toBeNull();
		expect(button!.closest('._promptMessage')).toBeNull();
		const turn = container.querySelector('._userTurn')!;
		expect(turn.children[0].classList.contains('_promptMessage')).toBe(true);
		expect(turn.children[1].classList.contains('_userMessageActions')).toBe(true);
	});

	it('opens the message in place and sends the changed text', async () => {
		const onEdit = jest.fn().mockResolvedValue(true);
		render(userMessage({ onEdit }));
		act(() => editButton()!.click());
		expect(editor()).not.toBeNull();
		expect(editor()!.value).toBe(QUESTION);
		expect(editButton()).toBeNull();

		type(editor()!, 'How many leads came in this week?');
		await act(async () => sendButton()!.click());
		expect(onEdit).toHaveBeenCalledWith('How many leads came in this week?');
		expect(editor()).toBeNull();
	});

	it('Enter sends, Shift+Enter does not', async () => {
		const onEdit = jest.fn().mockResolvedValue(true);
		render(userMessage({ onEdit }));
		act(() => editButton()!.click());
		type(editor()!, 'fixed');
		act(() => {
			editor()!.dispatchEvent(
				new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }),
			);
		});
		expect(onEdit).not.toHaveBeenCalled();
		await act(async () => {
			editor()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		});
		expect(onEdit).toHaveBeenCalledWith('fixed');
	});

	it('Cancel and Escape put the message back unchanged', () => {
		const onEdit = jest.fn();
		render(userMessage({ onEdit }));
		act(() => editButton()!.click());
		type(editor()!, 'something else');
		act(() => cancelButton()!.click());
		expect(editor()).toBeNull();
		expect(bubbleText()).toBe(QUESTION);

		act(() => editButton()!.click());
		expect(editor()!.value).toBe(QUESTION);
		act(() => {
			editor()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		});
		expect(editor()).toBeNull();
		expect(onEdit).not.toHaveBeenCalled();
	});

	it('sends nothing when the text did not change or is empty', async () => {
		const onEdit = jest.fn();
		render(userMessage({ onEdit }));
		act(() => editButton()!.click());
		type(editor()!, '   ');
		expect(sendButton()!.disabled).toBe(true);
		type(editor()!, QUESTION);
		await act(async () => sendButton()!.click());
		expect(onEdit).not.toHaveBeenCalled();
		expect(editor()).toBeNull();
	});

	it('keeps the editor open with a note when the edit fails', async () => {
		const onEdit = jest.fn().mockResolvedValue(false);
		render(userMessage({ onEdit }));
		act(() => editButton()!.click());
		type(editor()!, 'changed');
		await act(async () => sendButton()!.click());
		expect(editor()).not.toBeNull();
		expect(editor()!.value).toBe('changed');
		expect(container.querySelector('._editMessageError')).not.toBeNull();
	});

	it('Edit is shown but disabled while a reply is being written', () => {
		render(userMessage({ onEdit: jest.fn(), editDisabled: true }));
		expect(editButton()!.disabled).toBe(true);
	});

	it('shows no Edit without onEdit (switched off or read only)', () => {
		render(userMessage());
		expect(editButton()).toBeNull();
	});

	it('shows no Edit on a queued message the agent has not read yet', () => {
		render(userMessage({ pending: true, onEdit: jest.fn() }));
		expect(editButton()).toBeNull();
	});

	it('shows no Edit on an assistant reply', () => {
		render(
			<ChatMessage
				role="assistant"
				content="Just 1 lead came in."
				componentKey="prompt"
				definition={definition}
				onEdit={jest.fn()}
			/>,
		);
		expect(editButton()).toBeNull();
	});
});

describe('which turn an edit cuts back to', () => {
	it('uses the turn a reopened message carries', () => {
		const msgs = [
			{ id: 'hist_user_0', role: 'user' as const, content: 'a', turnNumber: 4 },
			{ id: 'hist_asst_0', role: 'assistant' as const, content: 'b', turnNumber: 4 },
		];
		expect(editTurnOf(msgs, 'hist_user_0')).toBe(4);
	});

	it("uses its reply's turn for a message sent here", () => {
		const msgs = [
			{ id: 'user_1', role: 'user' as const, content: 'a' },
			{ id: 'asst_1', role: 'assistant' as const, content: 'b', turnNumber: 7 },
		];
		expect(editTurnOf(msgs, 'user_1')).toBe(7);
	});

	it('does not know when the reply never said', () => {
		const msgs = [
			{ id: 'user_1', role: 'user' as const, content: 'a' },
			{ id: 'err_1', role: 'assistant' as const, content: 'Error' },
		];
		expect(editTurnOf(msgs, 'user_1')).toBeUndefined();
		expect(editTurnOf(msgs, 'missing')).toBeUndefined();
	});

	it('offers no Edit on a steer', () => {
		expect(canEditMessage({ id: 'user_1', role: 'user' })).toBe(true);
		expect(canEditMessage({ id: 'steer_1_ab', role: 'user' })).toBe(false);
		expect(canEditMessage({ id: 'user_2', role: 'user', pending: true })).toBe(false);
		expect(canEditMessage({ id: 'asst_1', role: 'assistant' })).toBe(false);
	});
});
