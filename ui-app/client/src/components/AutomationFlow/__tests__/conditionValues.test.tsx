/**
 * What each comparison of a condition row accepts (LZT-2783): number boxes drop
 * letters, "is between" reads the field's type and checks the order, "is one of"
 * is a list that follows the comparison, existing conditions still read.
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

import {
	carryValue,
	conditionProblem,
	inputToTime,
	isNumberText,
	listOf,
	numberTyping,
	operatorKind,
	timeOf,
	timeToInput,
	timeToWords,
	valueKindOf,
} from '../conditionValues';
import { ConditionBuilder } from '../FlowEditorPanel';
import { conditionToWords } from '../sentences';
import { ConditionGroup } from '../automationTypes';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe('rules', () => {
	it('classifies the comparisons', () => {
		expect(operatorKind('GREATER_THAN')).toBe('numeric');
		expect(operatorKind('LESS_THAN_EQUAL')).toBe('numeric');
		expect(operatorKind('BETWEEN')).toBe('range');
		expect(operatorKind('IN')).toBe('multi');
		expect(operatorKind('LIKE')).toBe('text');
		expect(operatorKind('STRING_LOOSE_EQUAL')).toBe('text');
		expect(operatorKind('EQUALS')).toBe('single');
		expect(operatorKind('IS_NULL')).toBe('none');
		expect(operatorKind(undefined)).toBe('single');
	});

	it('drops letters from a number', () => {
		expect(numberTyping('1234ABCD')).toBe('1234');
		expect(numberTyping('abc')).toBe('');
		expect(numberTyping('-12.5.6')).toBe('-12.56');
		expect(numberTyping('1-2')).toBe('12');
		expect(numberTyping('{{trigger.amount}}')).toBe('{{trigger.amount}}');
	});

	it('knows a number text', () => {
		expect(isNumberText('12')).toBe(true);
		expect(isNumberText('-1.5')).toBe(true);
		expect(isNumberText('')).toBe(true);
		expect(isNumberText('{{trigger.amount}}')).toBe(true);
		expect(isNumberText('1234ABCD')).toBe(false);
		expect(isNumberText('-')).toBe(false);
	});

	it('reads the value kind from the catalog type', () => {
		expect(valueKindOf('INTEGER')).toBe('number');
		expect(valueKindOf('double')).toBe('number');
		expect(valueKindOf('DATE')).toBe('date');
		expect(valueKindOf('DATETIME')).toBe('datetime');
		expect(valueKindOf('STRING')).toBe('text');
		expect(valueKindOf(undefined)).toBe('text');
	});

	it('names what is wrong with a condition', () => {
		expect(conditionProblem('GREATER_THAN', '1234ABCD', undefined, 'text')).toMatch(/number/);
		expect(conditionProblem('GREATER_THAN', '100', undefined, 'text')).toBe('');
		expect(conditionProblem('BETWEEN', '5', '', 'number')).toMatch(/both/);
		expect(conditionProblem('BETWEEN', '9', '5', 'number')).toMatch(/must not be above/);
		expect(conditionProblem('BETWEEN', '5', '9', 'number')).toBe('');
		expect(conditionProblem('BETWEEN', '10', '9', 'number')).toMatch(/above/);
		expect(conditionProblem('BETWEEN', '2026-11-30', '2026-11-01', 'date')).toMatch(/above/);
		expect(conditionProblem('BETWEEN', 'a', 'f', 'text')).toBe('');
		expect(conditionProblem('IN', [], undefined, 'text')).toMatch(/at least one/);
		expect(conditionProblem('IN', ['a'], undefined, 'text')).toBe('');
	});

	it('reads a list or the comma text older conditions hold', () => {
		expect(listOf(['a', 'b'])).toEqual(['a', 'b']);
		expect(listOf('66, 67 ,')).toEqual(['66', '67']);
		expect(listOf('')).toEqual([]);
		expect(listOf(undefined)).toEqual([]);
	});

	it('carries the value when the comparison changes', () => {
		expect(carryValue('EQUALS', 'IN', 'Won')).toEqual(['Won']);
		expect(carryValue('EQUALS', 'IN', '')).toEqual([]);
		expect(carryValue('IN', 'EQUALS', ['Won', 'Lost'])).toBe('Won');
		expect(carryValue('IN', 'EQUALS', [])).toBe('');
		expect(carryValue('EQUALS', 'GREATER_THAN', 'abc')).toBe('');
		expect(carryValue('EQUALS', 'GREATER_THAN', '12')).toBe('12');
		expect(carryValue('GREATER_THAN', 'LESS_THAN', '12')).toBe('12');
		expect(carryValue('EQUALS', 'NOT_EQUALS', 'abc')).toBe('abc');
	});

	it('words a list and a range', () => {
		expect(
			conditionToWords(
				{
					operator: 'AND',
					conditions: [
						{ field: 'trigger.stage', operator: 'IN', value: ['Won', 'Lost'] },
					],
				},
				[{ path: 'trigger.stage', label: 'Stage' }],
			),
		).toBe('Stage is one of Won, Lost');
	});
});

describe('times (LZT-3048)', () => {
	// 9 Dec 2026, 5:40 PM where the test runs, and the epoch seconds a run hands over for it.
	const at = new Date(2026, 11, 9, 17, 40);
	const secs = Math.floor(at.getTime() / 1000);

	it('reads seconds, milliseconds, number texts and ISO text as the same time', () => {
		expect(timeOf(secs)).toBe(at.getTime());
		expect(timeOf(String(secs))).toBe(at.getTime());
		expect(timeOf(at.getTime())).toBe(at.getTime());
		expect(timeOf(at.toISOString())).toBe(at.getTime());
		expect(timeOf('2026-12-09')).toBe(Date.UTC(2026, 11, 9));
		expect(timeOf('')).toBeUndefined();
		expect(timeOf('{{trigger.at}}')).toBeUndefined();
		expect(timeOf('someday')).toBeUndefined();
	});

	it('converts a date and time box both ways in epoch seconds', () => {
		expect(timeToInput(secs, 'datetime')).toBe('2026-12-09T17:40');
		expect(timeToInput(String(secs), 'datetime')).toBe('2026-12-09T17:40');
		expect(inputToTime('2026-12-09T17:40', 'datetime')).toBe(secs);
		expect(inputToTime(timeToInput(secs, 'datetime'), 'datetime')).toBe(secs);
		expect(inputToTime('', 'datetime')).toBe('');
		expect(timeToInput('', 'datetime')).toBe('');
		// a year still being typed in the box ("0002") comes back as the box holds it
		expect(timeToInput(inputToTime('0002-12-09T17:40', 'datetime'), 'datetime')).toBe(
			'0002-12-09T17:40',
		);
		expect(timeToInput(inputToTime('0020-12-09', 'date'), 'date')).toBe('0020-12-09');
	});

	it('keeps a date as its midnight in UTC, as stored dates are', () => {
		const midnight = Date.UTC(2026, 11, 9) / 1000;
		expect(inputToTime('2026-12-09', 'date')).toBe(midnight);
		expect(timeToInput(midnight, 'date')).toBe('2026-12-09');
		expect(timeToInput('2026-12-09', 'date')).toBe('2026-12-09');
	});

	it('words a time', () => {
		expect(timeToWords(secs, 'datetime')).toBe('9 Dec 2026, 5:40 PM');
		expect(timeToWords(String(secs), 'datetime')).toBe('9 Dec 2026, 5:40 PM');
		expect(timeToWords(Date.UTC(2026, 11, 9) / 1000, 'date')).toBe('9 Dec 2026');
		expect(timeToWords('', 'datetime')).toBeUndefined();
	});

	it('checks a time condition as times, not as numbers or text', () => {
		expect(conditionProblem('GREATER_THAN', String(secs), undefined, 'datetime')).toBe('');
		expect(conditionProblem('GREATER_THAN', 'abc', undefined, 'datetime')).toMatch(
			/date and time/,
		);
		expect(conditionProblem('BETWEEN', secs, secs + 60, 'datetime')).toBe('');
		expect(conditionProblem('BETWEEN', secs + 60, secs, 'datetime')).toMatch(/above/);
		// an older "is between" saved as ISO text against seconds still orders as times
		expect(conditionProblem('BETWEEN', at.toISOString(), secs + 60, 'datetime')).toBe('');
		expect(conditionProblem('BETWEEN', secs, '', 'datetime')).toMatch(/both/);
	});

	it('keeps a time when the comparison changes to before or after', () => {
		expect(carryValue('BETWEEN', 'GREATER_THAN', '2026-12-09T17:40', 'datetime')).toBe(
			'2026-12-09T17:40',
		);
		expect(carryValue('EQUALS', 'GREATER_THAN', secs, 'datetime')).toBe(secs);
	});

	it('words a time condition with its date, never its seconds', () => {
		const vars = [{ path: 'steps.look.readTime', label: 'Read at', type: 'DATETIME' }];
		const w = (c: any) => conditionToWords({ operator: 'AND', conditions: [c] }, vars);
		expect(
			w({ field: 'steps.look.readTime', operator: 'GREATER_THAN', value: String(secs) }),
		).toBe('Read at is after 9 Dec 2026, 5:40 PM');
		expect(w({ field: 'steps.look.readTime', operator: 'LESS_THAN_EQUAL', value: secs })).toBe(
			'Read at is on or before 9 Dec 2026, 5:40 PM',
		);
		expect(w({ field: 'steps.look.readTime', operator: 'EQUALS', value: secs })).toBe(
			'Read at is 9 Dec 2026, 5:40 PM',
		);
		expect(
			w({
				field: 'steps.look.readTime',
				operator: 'BETWEEN',
				value: secs,
				toValue: secs + 3600,
			}),
		).toBe('Read at is between 9 Dec 2026, 5:40 PM and 9 Dec 2026, 6:40 PM');
		expect(
			w({ field: 'steps.look.readTime', operator: 'GREATER_THAN', value: '{{trigger.at}}' }),
		).toBe('Read at is after trigger.at');
	});
});

describe('the condition row', () => {
	let host: HTMLElement;
	let root: Root;
	beforeEach(() => {
		mockPost.mockReset();
		mockPost.mockResolvedValue({ data: [] });
		host = document.createElement('div');
		document.body.appendChild(host);
		root = createRoot(host);
	});
	afterEach(() => {
		act(() => root.unmount());
		host.remove();
	});

	const vars = [
		{ path: 'trigger.dealId', label: 'Deal', type: 'STRING' },
		{ path: 'trigger.amount', label: 'Amount', type: 'INTEGER' },
		{ path: 'trigger.createdOn', label: 'Created', type: 'DATE' },
		{ path: 'trigger.name', label: 'Name', type: 'STRING' },
		{ path: 'steps.look.readTime', label: 'Read at', type: 'DATETIME' },
	];
	const render = (value: ConditionGroup, onChange: jest.Mock) =>
		act(async () => {
			root.render(
				<ConditionBuilder
					label="Only when"
					value={value}
					vars={vars}
					onChange={onChange}
				/>,
			);
		});
	const g = (c: any): ConditionGroup => ({ operator: 'AND', conditions: [c] });
	const input = (label: string) =>
		host.querySelector(`[aria-label="${label}"]`) as HTMLInputElement;
	const type = (el: HTMLInputElement, text: string) =>
		act(async () => {
			const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
			set.call(el, text);
			el.dispatchEvent(new Event('input', { bubbles: true }));
		});

	it('keeps only the number of "1234ABCD" in a number comparison', async () => {
		const onChange = jest.fn();
		await render(g({ field: 'trigger.dealId', operator: 'GREATER_THAN', value: '' }), onChange);
		await type(input('Condition 1: value'), '1234ABCD');
		expect(onChange.mock.calls[0][0].conditions[0].value).toBe('1234');
	});

	it('shows a stored letter value with a message, and does not change it by itself', async () => {
		const onChange = jest.fn();
		await render(
			g({ field: 'trigger.dealId', operator: 'GREATER_THAN', value: 'abc' }),
			onChange,
		);
		expect(host.textContent).toContain('Enter a number.');
		expect(input('Condition 1: value').value).toBe('abc');
		expect(onChange).not.toHaveBeenCalled();
	});

	it('"is between" shows two boxes of the field type and checks their order', async () => {
		const onChange = jest.fn();
		await render(
			g({
				field: 'trigger.createdOn',
				operator: 'BETWEEN',
				value: '2026-11-30',
				toValue: '2026-11-01',
			}),
			onChange,
		);
		expect(input('Condition 1: from').type).toBe('date');
		expect(input('Condition 1: up to').type).toBe('date');
		expect(host.textContent).toContain('must not be above');
		await render(
			g({ field: 'trigger.amount', operator: 'BETWEEN', value: '1', toValue: '' }),
			onChange,
		);
		expect(input('Condition 1: from').type).toBe('text');
		expect(input('Condition 1: from').getAttribute('inputmode')).toBe('decimal');
		expect(host.textContent).toContain('both ends');
	});

	it('"is between" says which end each box is', async () => {
		const onChange = jest.fn();
		await render(
			g({ field: 'trigger.amount', operator: 'BETWEEN', value: '', toValue: '' }),
			onChange,
		);
		expect(input('Condition 1: from').placeholder).toBe('From');
		expect(input('Condition 1: up to').placeholder).toBe('Up to');
		await render(
			g({ field: 'trigger.name', operator: 'BETWEEN', value: '', toValue: '' }),
			onChange,
		);
		expect(input('Condition 1: from').placeholder).toBe('From');
		expect(input('Condition 1: up to').placeholder).toBe('Up to');
		expect(host.querySelectorAll('._afRangeLabel').length).toBe(0);
		// Date boxes ignore a placeholder, so the end is written beside each box.
		await render(
			g({ field: 'trigger.createdOn', operator: 'BETWEEN', value: '', toValue: '' }),
			onChange,
		);
		const labels = Array.from(host.querySelectorAll('._afRangeLabel')).map(e => e.textContent);
		expect(labels).toEqual(['From', 'Up to']);
	});

	it('"is one of" is a list: chips for stored values, Enter and commas add, x removes', async () => {
		const onChange = jest.fn();
		await render(g({ field: 'trigger.name', operator: 'IN', value: '66, 67' }), onChange);
		const chips = host.querySelectorAll('._afChip');
		expect(chips.length).toBe(2);
		await type(input('Condition 1: values: add'), 'a, b');
		await act(async () => {
			input('Condition 1: values: add').dispatchEvent(
				new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
			);
		});
		expect(onChange.mock.calls.at(-1)![0].conditions[0].value).toEqual(['66', '67', 'a', 'b']);
		await act(async () => {
			(host.querySelector('[aria-label="Remove 66"]') as HTMLElement).click();
		});
		expect(onChange.mock.calls.at(-1)![0].conditions[0].value).toEqual(['67']);
	});

	it('changing the comparison to "is one of" and back carries the value', async () => {
		const onChange = jest.fn();
		await render(g({ field: 'trigger.name', operator: 'EQUALS', value: 'Won' }), onChange);
		const sel = host.querySelector(
			'[aria-label="Condition 1: comparison"]',
		) as HTMLSelectElement;
		await act(async () => {
			const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
			set.call(sel, 'IN');
			sel.dispatchEvent(new Event('change', { bubbles: true }));
		});
		expect(onChange.mock.calls.at(-1)![0].conditions[0]).toMatchObject({
			operator: 'IN',
			value: ['Won'],
		});
	});

	describe('on a date and time field (LZT-3048)', () => {
		const at = new Date(2026, 11, 9, 17, 40);
		const secs = Math.floor(at.getTime() / 1000);
		const field = 'steps.look.readTime';

		it.each([
			'EQUALS',
			'NOT_EQUALS',
			'GREATER_THAN',
			'GREATER_THAN_EQUAL',
			'LESS_THAN',
			'LESS_THAN_EQUAL',
		])('%s shows a date and time picker and keeps epoch seconds', async op => {
			const onChange = jest.fn();
			await render(g({ field, operator: op, value: '' }), onChange);
			const box = input('Condition 1: value');
			expect(box.type).toBe('datetime-local');
			await type(box, '2026-12-09T17:40');
			expect(onChange.mock.calls.at(-1)![0].conditions[0].value).toBe(secs);
		});

		it('opens a saved number of seconds as its date, without changing it', async () => {
			const onChange = jest.fn();
			await render(g({ field, operator: 'GREATER_THAN', value: String(secs) }), onChange);
			expect(input('Condition 1: value').value).toBe('2026-12-09T17:40');
			expect(host.textContent).not.toContain('Enter a number');
			expect(onChange).not.toHaveBeenCalled();
		});

		it('"is between" keeps both ends in epoch seconds, as the engine compares them', async () => {
			const onChange = jest.fn();
			await render(g({ field, operator: 'BETWEEN', value: '', toValue: '' }), onChange);
			expect(input('Condition 1: from').type).toBe('datetime-local');
			expect(input('Condition 1: up to').type).toBe('datetime-local');
			await type(input('Condition 1: from'), '2026-12-09T17:40');
			expect(onChange.mock.calls.at(-1)![0].conditions[0].value).toBe(secs);
			await render(g({ field, operator: 'BETWEEN', value: secs, toValue: '' }), onChange);
			await type(input('Condition 1: up to'), '2026-12-09T18:40');
			expect(onChange.mock.calls.at(-1)![0].conditions[0]).toMatchObject({
				value: secs,
				toValue: secs + 3600,
			});
		});

		it('reads the comparisons as before and after', async () => {
			await render(g({ field, operator: 'GREATER_THAN', value: '' }), jest.fn());
			const sel = host.querySelector(
				'[aria-label="Condition 1: comparison"]',
			) as HTMLSelectElement;
			const words = Array.from(sel.options).map(o => o.textContent);
			expect(words).toContain('is after');
			expect(words).toContain('is before');
			expect(words).not.toContain('is more than');
		});

		it('leaves a reference in a text box', async () => {
			await render(
				g({ field, operator: 'GREATER_THAN', value: '{{trigger.at}}' }),
				jest.fn(),
			);
			expect(input('Condition 1: value').type).toBe('text');
			expect(input('Condition 1: value').value).toBe('{{trigger.at}}');
		});
	});

	describe('on a date field (LZT-3110)', () => {
		const field = 'trigger.createdOn';
		const day = Date.UTC(2026, 11, 9) / 1000;

		it.each(['EQUALS', 'GREATER_THAN', 'LESS_THAN'])(
			'%s shows a date picker and keeps the day as its midnight in UTC',
			async op => {
				const onChange = jest.fn();
				await render(g({ field, operator: op, value: '' }), onChange);
				const box = input('Condition 1: value');
				expect(box.type).toBe('date');
				await type(box, '2026-12-09');
				expect(onChange.mock.calls.at(-1)![0].conditions[0].value).toBe(day);
			},
		);

		it('"is between" saves both days as seconds and shows them again when reopened', async () => {
			const onChange = jest.fn();
			await render(g({ field, operator: 'BETWEEN', value: '', toValue: '' }), onChange);
			await type(input('Condition 1: from'), '2026-12-09');
			expect(onChange.mock.calls.at(-1)![0].conditions[0].value).toBe(day);
			await render(g({ field, operator: 'BETWEEN', value: day, toValue: '' }), onChange);
			await type(input('Condition 1: up to'), '2026-12-16');
			const saved = onChange.mock.calls.at(-1)![0].conditions[0];
			expect(saved).toMatchObject({ value: day, toValue: day + 7 * 86400 });
			onChange.mockClear();
			await render(g(saved), onChange);
			expect(input('Condition 1: from').value).toBe('2026-12-09');
			expect(input('Condition 1: up to').value).toBe('2026-12-16');
			expect(host.textContent).not.toContain('both ends');
			expect(onChange).not.toHaveBeenCalled();
		});

		it('keeps number boxes for a number field', async () => {
			await render(
				g({ field: 'trigger.amount', operator: 'BETWEEN', value: '', toValue: '' }),
				jest.fn(),
			);
			expect(input('Condition 1: from').type).toBe('text');
			expect(input('Condition 1: up to').getAttribute('inputmode')).toBe('decimal');
		});
	});

	it('"is like" and "contains" take text with a hint about %', async () => {
		const onChange = jest.fn();
		await render(
			g({ field: 'trigger.name', operator: 'STRING_LOOSE_EQUAL', value: 'ash%' }),
			onChange,
		);
		expect(input('Condition 1: value').placeholder).toMatch(/%/);
		expect(host.textContent).not.toContain('Enter some text');
	});
});
