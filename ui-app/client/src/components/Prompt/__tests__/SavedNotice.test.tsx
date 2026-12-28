/**
 * The saved notice on screen (SZ-1045): one short sentence, the object names only
 * behind Details, and a close button that works.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { SavedNotice } from '../components/SavedNotice';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const objects = [
	{ kind: 'application', name: 'quietcrest', draft: false, created: true },
	{ kind: 'theme', name: 'museumPressLight', draft: false, created: true },
];

describe('SavedNotice', () => {
	let host: HTMLDivElement;
	let root: Root;
	const onDismiss = jest.fn();

	beforeEach(() => {
		onDismiss.mockClear();
		host = document.body.appendChild(document.createElement('div'));
		root = createRoot(host);
	});
	afterEach(() => {
		act(() => root.unmount());
		host.remove();
	});
	const show = (list: typeof objects) =>
		act(() =>
			root.render(
				<SavedNotice objects={list} draftMode="PAGE_ONLY_DRAFT" onDismiss={onDismiss} />,
			),
		);
	const button = (cls: string) => host.querySelector(`.${cls}`) as HTMLButtonElement;

	it('shows nothing when nothing was saved', () => {
		show([]);
		expect(host.innerHTML).toBe('');
	});

	it('names the objects only after Details is pressed', () => {
		show(objects);
		expect(host.textContent).toContain('The first version is live.');
		expect(host.textContent).not.toContain('quietcrest');
		act(() => button('_promptSavedDetails').click());
		expect(host.textContent).toContain(
			'New and live: app settings quietcrest, theme museumPressLight',
		);
		act(() => button('_promptSavedDetails').click());
		expect(host.textContent).not.toContain('quietcrest');
	});

	it('closes', () => {
		show(objects);
		act(() => button('_promptSavedDismiss').click());
		expect(onDismiss).toHaveBeenCalledTimes(1);
	});
});
