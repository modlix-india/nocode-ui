/**
 * LZT-3009: a dashboard filter whose pick is restored (after leaving the dashboard and coming back, or switching
 * tabs) shows the picked NAME on its button at once, not the raw id ("8", "1051", "H9_19"). The choices load while
 * the list is still closed, but only when there is a pick; a filter with no pick loads them when it is opened.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { MultiPick, PickOption } from '../ui/common';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe('MultiPick restored picks', () => {
	let root: Root;
	let host: HTMLDivElement;
	beforeEach(() => {
		host = document.createElement('div');
		document.body.appendChild(host);
		root = createRoot(host);
	});
	afterEach(() => {
		act(() => root.unmount());
		host.remove();
	});
	const flush = async () => {
		for (let i = 0; i < 5; i++) await act(async () => Promise.resolve());
	};
	const button = () => host.querySelector('._rpBtn') as HTMLButtonElement;
	const show = (values: any[], loadOptions: () => Promise<PickOption[]>) =>
		act(() =>
			root.render(
				<MultiPick label="Template" values={values} onChange={() => undefined} loadOptions={loadOptions} />,
			),
		);

	test('a restored pick reads its name without opening the list (number id against a string option)', async () => {
		const load = jest.fn(async () => [
			{ value: '8', label: 'Villa template' },
			{ value: '9', label: 'Plot template' },
		]);
		show([8], load);
		await flush();
		expect(button().textContent).toContain('Villa template');
		expect(button().textContent).not.toContain('8');
		expect(button().getAttribute('aria-expanded')).toBe('false');
		expect(load).toHaveBeenCalledTimes(1);
	});

	test('no pick: nothing loads until the list opens', async () => {
		const load = jest.fn(async () => [{ value: 'H9_19', label: '9 AM to 7 PM' }]);
		show([], load);
		await flush();
		expect(load).not.toHaveBeenCalled();
		expect(button().textContent).toContain('All');
		act(() => button().click());
		await flush();
		expect(load).toHaveBeenCalledTimes(1);
	});

	test('a failed load while closed is not retried by itself; opening the list tries again', async () => {
		const load = jest.fn(async (): Promise<PickOption[]> => {
			throw new Error('down');
		});
		show(['H9_19'], load);
		await flush();
		expect(load).toHaveBeenCalledTimes(1);
		expect(button().textContent).toContain('H9_19');
		act(() => button().click());
		await flush();
		expect(load).toHaveBeenCalledTimes(2);
		expect(document.body.textContent).toContain('Could not load the choices');
	});
});
