/**
 * LZT-2936: a chart point of a date bucket (Deal performance, deals per week) opens the deals of
 * that bucket: `{week.fromEpoch}` / `{week.toEpoch}` give the bucket's range in the catalog's
 * zone, cut to the run's period so the list total equals the point.
 */
import { rowLinkOf } from '../reportLinks';

const link = {
	path: '/deals?datePair={week.fromEpoch},{week.toEpoch}[&productId={filters.productId}]',
};
const ctx = {
	timeZone: 'Asia/Kolkata',
	period: { from: '2026-11-10', to: '2026-12-09' },
	buckets: { week: 'WEEK' as const },
};
// 2026-11-16 00:00 and 2026-11-22 23:59:59 in Asia/Kolkata (UTC+5:30)
const NOV16 = Date.UTC(2026, 10, 15, 18, 30) / 1000;
const NOV22_END = Date.UTC(2026, 10, 22, 18, 29, 59) / 1000;

describe('bucket range placeholders', () => {
	test('a whole week inside the period', () => {
		expect(rowLinkOf(link, { week: '2026-11-16', deals: 4 }, ctx)).toBe(
			`/deals?datePair=${NOV16},${NOV22_END}`,
		);
	});
	test('the first and last weeks are cut to the period', () => {
		const first = rowLinkOf(link, { week: '2026-11-09' }, ctx)!;
		expect(first).toBe(
			`/deals?datePair=${Date.UTC(2026, 10, 9, 18, 30) / 1000},${Date.UTC(2026, 10, 15, 18, 29, 59) / 1000}`,
		);
		const last = rowLinkOf(link, { week: '2026-12-07' }, ctx)!;
		expect(last).toBe(
			`/deals?datePair=${Date.UTC(2026, 11, 6, 18, 30) / 1000},${Date.UTC(2026, 11, 9, 18, 29, 59) / 1000}`,
		);
	});
	test('a row without the bucket value is not a link', () => {
		expect(rowLinkOf(link, { deals: 2 }, ctx)).toBeUndefined();
	});
	test('a month bucket ends on the last day of the month', () => {
		const m = { path: '/x?to={m.toEpoch}' };
		expect(rowLinkOf(m, { m: '2026-02-01' }, { buckets: { m: 'MONTH' } })).toBe(
			`/x?to=${Date.UTC(2026, 1, 28, 23, 59, 59) / 1000}`,
		);
	});
});

describe('mark link per measure (Won and lost)', () => {
	test('{_measure} names the clicked line', () => {
		// eslint-disable-next-line @typescript-eslint/no-var-requires
		const { markRow } = require('../reportLinks');
		const l = {
			path: '/deals?stageEntered={_measure}&datePair={week.fromEpoch},{week.toEpoch}',
		};
		const row = markRow({ row: { week: '2026-11-16', won: 1, lost: 0 }, measure: 'won' });
		expect(rowLinkOf(l, row, ctx)).toBe(
			`/deals?stageEntered=won&datePair=${NOV16},${NOV22_END}`,
		);
		expect(rowLinkOf(l, markRow({ row: { week: '2026-11-16' } }), ctx)).toBeUndefined();
	});
});
