/**
 * What each comparison of a condition row accepts (LZT-2783). Pure rules, kept
 * out of the panel so they can be tested without a DOM:
 *
 *   is more than / at least / less than / at most  one number
 *   is between                                      two values of the field's type
 *   is one of                                       a list of values
 *   contains / is like                              text, `%` stands for any text
 *
 * The core service already evaluates all of these (a list or a comma text for
 * "is one of", numbers compared as numbers, other values as text), so this only
 * keeps the editor from writing values the comparison cannot use.
 *
 * A date or a date and time (LZT-3048) is kept as epoch seconds, the way the
 * platform's data hands times to an automation (a stored date and time is its
 * epoch seconds, a date its midnight in UTC), so the core compares two numbers.
 * The editor shows a date picker and converts both ways: nobody types seconds.
 */

export type ValueKind = 'number' | 'date' | 'datetime' | 'text';
export type OperatorKind = 'numeric' | 'range' | 'multi' | 'text' | 'single' | 'none';

const NUMERIC_OPS = new Set(['GREATER_THAN', 'GREATER_THAN_EQUAL', 'LESS_THAN', 'LESS_THAN_EQUAL']);
const NUMBER_TYPES = new Set([
	'INTEGER',
	'LONG',
	'SHORT',
	'FLOAT',
	'DOUBLE',
	'NUMBER',
	'DECIMAL',
	'BIGDECIMAL',
	'INT',
]);
const DATETIME_TYPES = new Set(['DATETIME', 'TIMESTAMP', 'LOCALDATETIME', 'DATE_TIME']);
const DATE_TYPES = new Set(['DATE', 'LOCALDATE']);

export function operatorKind(op: string | undefined): OperatorKind {
	const o = String(op ?? 'EQUALS').toUpperCase();
	if (NUMERIC_OPS.has(o)) return 'numeric';
	if (o === 'BETWEEN') return 'range';
	if (o === 'IN') return 'multi';
	if (o === 'LIKE' || o === 'STRING_LOOSE_EQUAL') return 'text';
	if (['IS_TRUE', 'IS_FALSE', 'IS_NULL', 'IS_NOT_NULL'].includes(o)) return 'none';
	return 'single';
}

/** The kind of value a field of this catalog type holds. */
export function valueKindOf(type: string | undefined): ValueKind {
	const t = String(type ?? '').toUpperCase();
	if (NUMBER_TYPES.has(t)) return 'number';
	if (DATETIME_TYPES.has(t)) return 'datetime';
	if (DATE_TYPES.has(t)) return 'date';
	return 'text';
}

/** Whether a field of this kind holds a point in time. */
export const isTimeKind = (kind: ValueKind): boolean => kind === 'date' || kind === 'datetime';

/** A reference to another value (`{{trigger.amount}}`) is left for the run to fill in. */
export const isReference = (v: any): boolean => /^\s*\{\{.*\}\}\s*$/.test(String(v ?? ''));

// ───────────── times (LZT-3048) ─────────────

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** Midnight in UTC of a calendar day; a year below 100 stays that year (Date.UTC would add 1900). */
function utcDay(y: number, m: number, d: number): number {
	const t = new Date(0);
	t.setUTCFullYear(y, m, d);
	return t.getTime();
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * A stored time as epoch milliseconds: a number or a number text (seconds, or
 * milliseconds when too large to be seconds, as the core reads them), or an ISO
 * date (a date alone is its midnight in UTC; a date and time without a zone is
 * local, as a date and time box gives it). `undefined` for blank or unreadable.
 */
export function timeOf(v: any): number | undefined {
	if (v === undefined || v === null || typeof v === 'boolean') return undefined;
	const s = String(v).trim();
	if (!s || isReference(s)) return undefined;
	if (/^-?\d+(\.\d+)?$/.test(s)) {
		const x = Number(s);
		return Math.abs(x) < 100_000_000_000 ? Math.round(x * 1000) : Math.round(x);
	}
	const t = Date.parse(s);
	return Number.isNaN(t) ? undefined : t;
}

/** A stored time as the text a date box (`YYYY-MM-DD`, in UTC) or a date and time box (local) shows. */
export function timeToInput(v: any, kind: ValueKind): string {
	const ms = timeOf(v);
	if (ms === undefined) return '';
	const d = new Date(ms);
	// A four digit year, so the box keeps a year still being typed ("0002") as it is.
	if (kind === 'date')
		return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
	return (
		`${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
		`T${pad(d.getHours())}:${pad(d.getMinutes())}`
	);
}

/** What a date box's text is stored as: epoch seconds (a date is its midnight in UTC), '' when cleared. */
export function inputToTime(text: string, kind: ValueKind): number | '' {
	const s = String(text ?? '').trim();
	if (!s) return '';
	let ms: number;
	const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
	if (day) ms = utcDay(+day[1], +day[2] - 1, +day[3]);
	else ms = new Date(s).getTime();
	if (Number.isNaN(ms)) return '';
	if (kind === 'date') {
		const d = new Date(ms);
		ms = utcDay(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
	}
	return Math.floor(ms / 1000);
}

/** A stored time in words: "9 Dec 2026, 5:40 PM" (a date: "9 Dec 2026"); `undefined` when it is not a time. */
export function timeToWords(v: any, kind: ValueKind): string | undefined {
	const ms = timeOf(v);
	if (ms === undefined) return undefined;
	const d = new Date(ms);
	if (kind === 'date')
		return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
	const h = d.getHours();
	const clock = `${h % 12 === 0 ? 12 : h % 12}:${pad(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
	return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${clock}`;
}

/** How a comparison reads on a time field: "is after" rather than "is more than". */
const TIME_OPERATOR_WORDS: Record<string, string> = {
	GREATER_THAN: 'is after',
	GREATER_THAN_EQUAL: 'is on or after',
	LESS_THAN: 'is before',
	LESS_THAN_EQUAL: 'is on or before',
};

/** The words of a comparison on a field of `kind`, or `undefined` to keep its usual words. */
export function timeOperatorWords(op: string | undefined, kind: ValueKind): string | undefined {
	return isTimeKind(kind) ? TIME_OPERATOR_WORDS[String(op ?? '').toUpperCase()] : undefined;
}

const NUMBER_RE = /^-?\d*\.?\d*$/;

/** Whether `v` is something a number comparison can read (or a reference). */
export function isNumberText(v: any): boolean {
	if (v === undefined || v === null || v === '') return true;
	const s = String(v).trim();
	if (isReference(s)) return true;
	return NUMBER_RE.test(s) && s !== '-' && s !== '.' && s !== '-.';
}

/**
 * The text a number box keeps while the person types: digits, one dot and a
 * leading minus; a reference being typed (`{{...`) passes through. Letters are
 * dropped, so "1234ABCD" becomes "1234".
 */
export function numberTyping(raw: string): string {
	const s = String(raw ?? '');
	if (s.trimStart().startsWith('{')) return s;
	let out = '';
	for (const ch of s) {
		if (ch >= '0' && ch <= '9') out += ch;
		else if (ch === '-' && out === '') out = '-';
		else if (ch === '.' && !out.includes('.')) out += '.';
	}
	return out;
}

const blank = (v: any) => v === undefined || v === null || String(v).trim() === '';

/** Orders two range ends the way the core does: as numbers when both are, else as text. */
function order(a: any, b: any): number {
	const x = Number(String(a).trim());
	const y = Number(String(b).trim());
	if (!isNaN(x) && !isNaN(y) && String(a).trim() !== '' && String(b).trim() !== '') return x - y;
	return String(a).localeCompare(String(b));
}

/** What is wrong with a time condition: a box with no readable time, or a range in the wrong order. */
function timeProblem(range: boolean, value: any, toValue: any, kind: ValueKind): string {
	if (range && (blank(value) || blank(toValue))) return 'Fill in both ends of the range.';
	const unreadable = (x: any) => !blank(x) && !isReference(x) && timeOf(x) === undefined;
	if (unreadable(value) || (range && unreadable(toValue)))
		return kind === 'date' ? 'Pick a date.' : 'Pick a date and time.';
	if (!range || isReference(value) || isReference(toValue)) return '';
	return timeOf(value)! > timeOf(toValue)! ? 'The first value must not be above the second.' : '';
}

/** A message for a condition that cannot work, or '' when it is fine. */
export function conditionProblem(
	op: string | undefined,
	value: any,
	toValue: any,
	kind: ValueKind,
): string {
	const k = operatorKind(op);
	if (isTimeKind(kind) && (k === 'numeric' || k === 'single' || k === 'range'))
		return timeProblem(k === 'range', value, toValue, kind);
	if (k === 'numeric') {
		if (!isNumberText(value)) return 'Enter a number.';
		return '';
	}
	if (k === 'range') {
		if (blank(value) || blank(toValue)) return 'Fill in both ends of the range.';
		if (kind === 'number' && (!isNumberText(value) || !isNumberText(toValue)))
			return 'Enter numbers.';
		if (isReference(value) || isReference(toValue)) return '';
		if (order(value, toValue) > 0) return 'The first value must not be above the second.';
		return '';
	}
	if (k === 'multi') {
		return listOf(value).length ? '' : 'Choose or enter at least one value.';
	}
	return '';
}

/** The values of an "is one of" condition: a list, or the comma text older conditions hold. */
export function listOf(v: any): any[] {
	if (Array.isArray(v)) return v.filter(x => !blank(x));
	if (blank(v)) return [];
	return String(v)
		.split(',')
		.map(s => s.trim())
		.filter(Boolean);
}

/**
 * The value a condition keeps when its comparison changes: "is one of" takes
 * the old single value as its first entry and gives back its first entry; a
 * number comparison drops a value that is not a number (unless the field holds a time).
 */
export function carryValue(
	from: string | undefined,
	to: string,
	value: any,
	kind: ValueKind = 'text',
): any {
	const a = operatorKind(from);
	const b = operatorKind(to);
	if (a === b) return value;
	if (b === 'multi') {
		return listOf(value);
	}
	let next = value;
	if (a === 'multi') {
		const first = listOf(value)[0];
		next = first === undefined ? '' : first;
	}
	// A time stays a time: "is after" keeps the date "is" had.
	if (b === 'numeric' && !isTimeKind(kind) && !isNumberText(next)) return '';
	return next;
}

/** An "is like" pattern: `%` is any text. Only a pattern that is not empty is valid. */
export function patternProblem(v: any): string {
	return blank(v) ? 'Enter some text.' : '';
}
