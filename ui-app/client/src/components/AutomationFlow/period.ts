/**
 * ISO 8601 periods as a WAIT stores them ("P2D", "PT3H", "P1DT12H"), and the
 * words a card shows for them ("2 days", "1 day and 12 hours").
 */

export type PeriodUnit = 'days' | 'hours' | 'minutes';

export interface PeriodParts {
	weeks: number;
	days: number;
	hours: number;
	minutes: number;
	seconds: number;
}

const PERIOD_RE =
	/^P(?:(\d+(?:\.\d+)?)W)?(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i;

/** The parts of a period, or undefined when it is not one (empty, malformed, months or years). */
export function parsePeriod(period: string | undefined | null): PeriodParts | undefined {
	if (!period || typeof period !== 'string') return undefined;
	const m = PERIOD_RE.exec(period.trim());
	if (!m || period.trim().toUpperCase() === 'P' || period.trim().toUpperCase().endsWith('T'))
		return undefined;
	const n = (s: string | undefined) => (s ? Number(s) : 0);
	return { weeks: n(m[1]), days: n(m[2]), hours: n(m[3]), minutes: n(m[4]), seconds: n(m[5]) };
}

/** Total minutes in a period (seconds rounded down). */
export function periodMinutes(period: string | undefined | null): number | undefined {
	const p = parsePeriod(period);
	if (!p) return undefined;
	return (
		p.weeks * 7 * 24 * 60 +
		p.days * 24 * 60 +
		p.hours * 60 +
		p.minutes +
		Math.floor(p.seconds / 60)
	);
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** "2 days", "1 day and 12 hours", "30 minutes". The raw text when it does not parse. */
export function periodToWords(period: string | undefined | null): string {
	const p = parsePeriod(period);
	if (!p) return period ? String(period) : '';
	const parts: string[] = [];
	if (p.weeks) parts.push(plural(p.weeks, 'week'));
	if (p.days) parts.push(plural(p.days, 'day'));
	if (p.hours) parts.push(plural(p.hours, 'hour'));
	if (p.minutes) parts.push(plural(p.minutes, 'minute'));
	if (p.seconds) parts.push(plural(p.seconds, 'second'));
	if (!parts.length) return '0 minutes';
	if (parts.length === 1) return parts[0];
	return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** A number and a unit as a period: (2, 'days') -> "P2D", (3, 'hours') -> "PT3H". */
export function toPeriod(amount: number, unit: PeriodUnit): string {
	const n = Math.max(0, Math.round(Number(amount) || 0));
	if (unit === 'days') return `P${n}D`;
	if (unit === 'hours') return `PT${n}H`;
	return `PT${n}M`;
}

/**
 * The whole number typed in a wait's amount box, or undefined when it is not a
 * wait at all: empty, not a number, or below 1. A zero wait ("P0D") is no length
 * of time, so the server refuses it and the run would stop there (LZT-2874).
 */
export function periodAmount(text: string | number | undefined | null): number | undefined {
	const s = String(text ?? '').trim();
	if (!s) return undefined;
	const n = Math.round(Number(s));
	return Number.isFinite(n) && n >= 1 ? n : undefined;
}

/** What the wait panel says under an amount that is not a wait. */
export const PERIOD_TOO_SHORT = 'Enter 1 or more. To go on without waiting, remove this step.';

/**
 * A period as the one number and unit the wait panel edits. Picks the largest
 * unit that holds it exactly, so "P2D" is 2 days and "PT90M" is 90 minutes.
 */
export function fromPeriod(period: string | undefined | null): {
	amount: number;
	unit: PeriodUnit;
} {
	const total = periodMinutes(period);
	if (total === undefined || total === 0) return { amount: total === 0 ? 0 : 1, unit: 'days' };
	if (total % (24 * 60) === 0) return { amount: total / (24 * 60), unit: 'days' };
	if (total % 60 === 0) return { amount: total / 60, unit: 'hours' };
	return { amount: total, unit: 'minutes' };
}

// ───────────────────────── a wait until a worked out time (LZT-3031) ─────────────────────────

/** An offset as the wait-until panel edits it: before or after, a number and a unit. */
export interface Offset {
	before: boolean;
	amount: number;
	unit: PeriodUnit;
}

/** "-PT24H" -> 24 hours before; "P1D" -> 1 day after; nothing (or not a period) -> undefined. */
export function parseOffset(offset: string | undefined | null): Offset | undefined {
	if (!offset || typeof offset !== 'string') return undefined;
	const s = offset.trim();
	const before = s.startsWith('-');
	const body = s.replace(/^[-+]/, '');
	const total = periodMinutes(body);
	if (total === undefined || total === 0) return undefined;
	const { amount, unit } = periodAsWritten(body);
	return { before, amount, unit };
}

/**
 * A period in the one unit it was written in, so "PT24H" stays 24 hours (where `fromPeriod`
 * reads 1 day); a period of several units is read as `fromPeriod` reads it.
 */
export function periodAsWritten(period: string | undefined | null): {
	amount: number;
	unit: PeriodUnit;
} {
	const p = parsePeriod(period);
	if (p && !p.weeks && !p.seconds) {
		const set = [
			[p.days, 'days'],
			[p.hours, 'hours'],
			[p.minutes, 'minutes'],
		].filter(([n]) => n) as Array<[number, PeriodUnit]>;
		if (set.length === 1 && Number.isInteger(set[0][0]))
			return { amount: set[0][0], unit: set[0][1] };
	}
	return fromPeriod(period);
}

/** The ISO period the engine reads: (true, 24, 'hours') -> "-PT24H". */
export function toOffset(before: boolean, amount: number, unit: PeriodUnit): string {
	return `${before ? '-' : ''}${toPeriod(amount, unit)}`;
}

const pluralUnit = (n: number, unit: PeriodUnit) =>
	`${n} ${n === 1 ? unit.replace(/s$/, '') : unit}`;

/** "24 hours before", "the day before" (with a clock time), "30 minutes after". */
export function offsetToWords(o: Offset, withClock: boolean): string {
	const side = o.before ? 'before' : 'after';
	if (withClock && o.unit === 'days' && o.amount === 1) return `the day ${side}`;
	return `${pluralUnit(o.amount, o.unit)} ${side}`;
}

/** A clock time as the engine stores it: "18:00", or undefined when it is not one. */
export function parseClock(text: string | undefined | null): { h: number; m: number } | undefined {
	const m = /^(\d{1,2}):(\d{2})$/.exec(String(text ?? '').trim());
	if (!m) return undefined;
	const h = Number(m[1]);
	const min = Number(m[2]);
	if (h > 23 || min > 59) return undefined;
	return { h, m: min };
}

/** "18:00" -> "6:00 PM", "00:30" -> "12:30 AM"; the text itself when it is not a clock time. */
export function clockToWords(text: string | undefined | null): string {
	const c = parseClock(text);
	if (!c) return String(text ?? '');
	const half = c.h >= 12 ? 'PM' : 'AM';
	const h12 = c.h % 12 === 0 ? 12 : c.h % 12;
	return `${h12}:${String(c.m).padStart(2, '0')} ${half}`;
}

/** Quiet hours a wait-until step gets when they are switched on: 9 PM to 8 AM. */
export const DEFAULT_QUIET = { from: '21:00', to: '08:00' };
