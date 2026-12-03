/**
 * Edit on the user's own sent message (LZT-2877): a pencil on the bubble puts
 * the message's text back in the input box to fix and send again. No pencil on
 * a queued steer, on an assistant reply, or when the chat gives no onEdit.
 */

import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { ChatMessage } from '../components/ChatMessage';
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

describe('Edit on a sent user message', () => {
	it('puts the message text back through onEdit', () => {
		const onEdit = jest.fn();
		render(
			<ChatMessage
				role="user"
				content="How many leads came in this weak?"
				componentKey="prompt"
				definition={definition}
				onEdit={onEdit}
			/>,
		);
		expect(editButton()).not.toBeNull();
		expect(editButton()!.title).toBe('Edit');
		act(() => editButton()!.click());
		expect(onEdit).toHaveBeenCalledWith('How many leads came in this weak?');
	});

	it('shows no Edit without onEdit (switched off or read only)', () => {
		render(<ChatMessage role="user" content="hello" componentKey="prompt" definition={definition} />);
		expect(editButton()).toBeNull();
	});

	it('shows no Edit on a queued message the agent has not read yet', () => {
		render(
			<ChatMessage
				role="user"
				content="hello"
				pending
				componentKey="prompt"
				definition={definition}
				onEdit={jest.fn()}
			/>,
		);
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
