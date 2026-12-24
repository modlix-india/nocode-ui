import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import CommonInputText from '../CommonInputText';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('../../components/HelperComponents/SubHelperComponent', () => ({
	SubHelperComponent: () => null,
}));
jest.mock('../../components/HelperComponents/HelperComponent', () => ({
	HelperComponent: () => null,
}));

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

const base = {
	id: 'field',
	readOnly: false,
	value: 'Fincity',
	translations: {},
	context: { pageName: 'testpage' } as any,
	definition: { key: 'field', name: 'field', type: 'TextBox' } as any,
	designType: '_default',
	colorScheme: '_primary',
	cssPrefix: 'comp compTextBox',
};

function input(): HTMLInputElement {
	const el = container.querySelector<HTMLInputElement>('input');
	if (!el) throw new Error('no input rendered');
	return el;
}

const ROLE_ATTRS = [
	'role',
	'aria-expanded',
	'aria-controls',
	'aria-haspopup',
	'aria-activedescendant',
];

describe('CommonInputText role ARIA (opt-in)', () => {
	it('adds none of the role attributes by default', () => {
		act(() => root.render(<CommonInputText {...base} />));
		ROLE_ATTRS.forEach(a => expect(input().hasAttribute(a)).toBe(false));
	});

	it('passes the combobox attributes through to the input', () => {
		act(() =>
			root.render(
				<CommonInputText
					{...base}
					ariaRole="combobox"
					ariaHasPopup="listbox"
					ariaExpanded={true}
					ariaControls="list1"
					ariaActiveDescendant="list1_0"
				/>,
			),
		);
		expect(input().getAttribute('role')).toBe('combobox');
		expect(input().getAttribute('aria-haspopup')).toBe('listbox');
		expect(input().getAttribute('aria-expanded')).toBe('true');
		expect(input().getAttribute('aria-controls')).toBe('list1');
		expect(input().getAttribute('aria-activedescendant')).toBe('list1_0');
	});

	it('renders a collapsed state as aria-expanded false, not as a missing attribute', () => {
		act(() =>
			root.render(<CommonInputText {...base} ariaRole="combobox" ariaExpanded={false} />),
		);
		expect(input().getAttribute('aria-expanded')).toBe('false');
	});
});

// A floating label rests inside an empty field exactly where the placeholder is drawn, so both
// printed on top of each other ("Doe" over "Last name", 2026-11-21).
describe('CommonInputText placeholder under a floating label', () => {
	const empty = { ...base, value: '', label: 'Last name', placeholder: 'Doe' };

	it('hides the placeholder while a floating label rests inside an empty field', () => {
		act(() => root.render(<CommonInputText {...empty} />));
		expect(input().hasAttribute('placeholder')).toBe(false);
	});

	it('shows the placeholder once the field is focused and the label has risen', () => {
		act(() => root.render(<CommonInputText {...empty} />));
		act(() => input().focus());
		expect(input().getAttribute('placeholder')).toBe('Doe');
	});

	it('keeps the placeholder with the label above the box (noFloat)', () => {
		act(() => root.render(<CommonInputText {...empty} noFloat={true} />));
		expect(input().getAttribute('placeholder')).toBe('Doe');
	});

	it('keeps the placeholder on a field with no label', () => {
		act(() => root.render(<CommonInputText {...empty} label={undefined} />));
		expect(input().getAttribute('placeholder')).toBe('Doe');
	});
});

// After a good save the page empties the form and deletes its validation trigger; a field the
// user had touched kept its red message (LZT-3109).
describe('CommonInputText validation messages after a form reset', () => {
	const mandatory = { ...base, value: '', validationMessages: ['Pick a stage and status.'] };
	const messages = () => container.querySelectorAll('._validationMessages').length;
	const withTrigger = (on: boolean) => ({
		...mandatory,
		context: { pageName: 'testpage', showValidationMessages: on } as any,
	});

	it('shows the message on a touched empty field', () => {
		act(() => root.render(<CommonInputText {...mandatory} />));
		expect(messages()).toBe(0);
		act(() => input().focus());
		act(() => input().blur());
		expect(messages()).toBe(1);
	});

	it('forgets the touch when the trigger goes from on to off', () => {
		act(() => root.render(<CommonInputText {...withTrigger(false)} />));
		act(() => input().focus());
		act(() => input().blur());
		act(() => root.render(<CommonInputText {...withTrigger(true)} />));
		expect(messages()).toBe(1);
		act(() => root.render(<CommonInputText {...withTrigger(false)} />));
		expect(messages()).toBe(0);
	});

	it('keeps the touch while no trigger was ever on', () => {
		act(() => root.render(<CommonInputText {...withTrigger(false)} />));
		act(() => input().focus());
		act(() => input().blur());
		act(() => root.render(<CommonInputText {...withTrigger(false)} />));
		expect(messages()).toBe(1);
	});

	it('shows the message again on the next Save', () => {
		act(() => root.render(<CommonInputText {...withTrigger(true)} />));
		act(() => root.render(<CommonInputText {...withTrigger(false)} />));
		expect(messages()).toBe(0);
		act(() => root.render(<CommonInputText {...withTrigger(true)} />));
		expect(messages()).toBe(1);
	});
});
