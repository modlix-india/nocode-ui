/**
 * A long option list gets a search box (LZT-2758): typing narrows the list,
 * keys and clicks pick, Escape keeps the choice, and an option without a value
 * (the "Not listed" line of the message list) is shown but never picked.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { matchesQuery, OptionSearch, SEARCH_FROM } from '../OptionSearch';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const opts = [
	{ label: 'Booking (WhatsApp template)', value: 'b' },
	{ label: 'city_ville (WhatsApp template)', value: 'c' },
	{ label: 'Fresh (WhatsApp template)', value: 'f' },
	{ label: 'site_visit_info (WhatsApp template)', value: 's1' },
	{ label: 'site_visit_confirmation (WhatsApp template)', value: 's2' },
	{ label: 'Visit (WhatsApp template)', value: 'v' },
	{ label: 'visit_followup (WhatsApp template)', value: 'vf' },
	{ label: 'Re-Visit (WhatsApp template)', value: 'rv' },
	{ label: 'Not listed: 2 WhatsApp template(s) with variables not mapped yet.', value: '' },
];

describe('matchesQuery', () => {
	it('needs every word, in any order, ignoring case', () => {
		expect(matchesQuery('site_visit_info (WhatsApp template)', 'VISIT info')).toBe(true);
		expect(matchesQuery('site_visit_info (WhatsApp template)', 'info booking')).toBe(false);
		expect(matchesQuery('Anything', '   ')).toBe(true);
	});
	it('starts at eight options', () => expect(SEARCH_FROM).toBe(8));
});

describe('OptionSearch', () => {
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

	const render = (value: any, onChange: jest.Mock) =>
		act(() => root.render(<OptionSearch opts={opts} value={value} onChange={onChange} />));
	const input = () => host.querySelector('input') as HTMLInputElement;
	const items = () =>
		Array.from(document.querySelectorAll('[role=option]')).map(e => e.textContent);
	const notes = () =>
		Array.from(document.querySelectorAll('._afComboNote')).map(e => e.textContent);
	const type = (text: string) =>
		act(() => {
			const setter = Object.getOwnPropertyDescriptor(
				HTMLInputElement.prototype,
				'value',
			)!.set!;
			setter.call(input(), text);
			input().dispatchEvent(new Event('input', { bubbles: true }));
		});
	const key = (k: string) =>
		act(() => {
			input().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
		});
	const focus = () => act(() => input().focus());

	it('shows the chosen label closed, and the whole list with the note on focus', () => {
		const onChange = jest.fn();
		render('v', onChange);
		expect(input().value).toBe('Visit (WhatsApp template)');
		expect(document.querySelector('[role=listbox]')).toBeNull();
		focus();
		expect(input().value).toBe('');
		expect(items().length).toBe(8);
		expect(notes()).toEqual([opts[8].label]);
	});

	it('narrows the list as you type and picks with Enter', () => {
		const onChange = jest.fn();
		render(undefined, onChange);
		focus();
		type('visit');
		expect(items()).toEqual([
			'site_visit_info (WhatsApp template)',
			'site_visit_confirmation (WhatsApp template)',
			'Visit (WhatsApp template)',
			'visit_followup (WhatsApp template)',
			'Re-Visit (WhatsApp template)',
		]);
		key('ArrowDown');
		key('Enter');
		expect(onChange).toHaveBeenCalledWith('s2');
		expect(document.querySelector('[role=listbox]')).toBeNull();
	});

	it('says when nothing matches and never picks the note', () => {
		const onChange = jest.fn();
		render(undefined, onChange);
		focus();
		type('zzz');
		expect(items()).toEqual([]);
		expect(notes()[0]).toBe('No match for "zzz"');
		key('Enter');
		act(() => (document.querySelectorAll('._afComboNote')[1] as HTMLElement).click());
		expect(onChange).not.toHaveBeenCalled();
	});

	it('picks on click and keeps the choice on Escape', () => {
		const onChange = jest.fn();
		render('b', onChange);
		focus();
		type('fresh');
		key('Escape');
		expect(onChange).not.toHaveBeenCalled();
		expect(input().value).toBe('Booking (WhatsApp template)');
		focus();
		act(() => input().click());
		const li = Array.from(document.querySelectorAll('[role=option]')).find(
			e => e.textContent === 'city_ville (WhatsApp template)',
		) as HTMLElement;
		act(() => li.click());
		expect(onChange).toHaveBeenCalledWith('c');
	});

	it('shows a value that is not in the list as it is', () => {
		render('gone', jest.fn());
		expect(input().value).toBe('gone');
	});
});
