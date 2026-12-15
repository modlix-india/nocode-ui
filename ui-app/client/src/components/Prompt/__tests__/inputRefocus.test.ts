import { shouldRefocusInput } from '../inputRefocus';

describe('shouldRefocusInput', () => {
	let input: HTMLTextAreaElement, chip: HTMLButtonElement, outside: HTMLButtonElement;

	beforeEach(() => {
		document.body.innerHTML =
			'<div class="comp compPrompt"><button id="chip"></button><textarea id="in"></textarea></div><button id="out"></button>';
		input = document.getElementById('in') as HTMLTextAreaElement;
		chip = document.getElementById('chip') as HTMLButtonElement;
		outside = document.getElementById('out') as HTMLButtonElement;
	});

	afterEach(() => {
		document.body.innerHTML = '';
	});

	it('takes the focus back when nothing has it', () => {
		expect(shouldRefocusInput(null, input)).toBe(true);
		expect(shouldRefocusInput(document.body, input)).toBe(true);
	});

	it('takes the focus back from inside the chat', () => {
		expect(shouldRefocusInput(input, input)).toBe(true);
		expect(shouldRefocusInput(chip, input)).toBe(true);
	});

	it('leaves the focus on a control outside the chat', () => {
		expect(shouldRefocusInput(outside, input)).toBe(false);
	});

	it('does nothing without an input', () => {
		expect(shouldRefocusInput(null, null)).toBe(false);
	});
});
