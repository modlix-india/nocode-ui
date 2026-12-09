/**
 * LZT-2955: the checkbox lists of the dashboard and report filters (MultiPick) have a search box.
 * Typing narrows the list (case insensitive, anywhere in the name), a ticked choice stays listed
 * while a search is on, a search with no match says so, and the box starts empty on every open.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { MultiPick, PickOption } from '../ui/common';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const options: PickOption[] = [
	{ value: 'p1', label: 'Valmark CityVille' },
	{ value: 'p2', label: 'Purva Sparkling Springs' },
	{ value: 'p3', label: 'White Waters' },
	{ value: 'p4', label: 'Purva Atmosphere' },
];

describe('MultiPick search', () => {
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
	const labels = () => [...document.querySelectorAll('._rpCheck')].map(e => e.textContent);
	const search = () => document.querySelector('._rpPickSearch') as HTMLInputElement | null;
	const type = (text: string) =>
		act(() => {
			const input = search()!;
			const setter = Object.getOwnPropertyDescriptor(
				HTMLInputElement.prototype,
				'value',
			)!.set!;
			setter.call(input, text);
			input.dispatchEvent(new Event('input', { bubbles: true }));
		});
	const toggle = () =>
		act(() => {
			(host.querySelector('._rpBtn') as HTMLButtonElement).click();
		});

	test('narrows as you type, keeps ticked rows, says when nothing matches, resets on open', async () => {
		const render = (values: any[]) =>
			act(() =>
				root.render(
					<MultiPick
						label="Product"
						values={values}
						onChange={() => undefined}
						loadOptions={async () => options}
					/>,
				),
			);
		render(['p3']);
		toggle();
		await flush();
		expect(search()).not.toBeNull();
		expect(search()!.placeholder).toBe('Search product');
		expect(labels()).toHaveLength(4);

		type('purva');
		expect(labels()).toEqual(['Purva Sparkling Springs', 'White Waters', 'Purva Atmosphere']);

		type('SPARK');
		expect(labels()).toEqual(['Purva Sparkling Springs', 'White Waters']);

		render([]);
		type('zzz');
		expect(labels()).toEqual([]);
		expect(document.body.textContent).toContain('No matches');

		toggle();
		toggle();
		await flush();
		expect(search()!.value).toBe('');
		expect(labels()).toHaveLength(4);
	});
});
