/**
 * LZT-2936 (tester, 10 Dec): on Won and lost, a week with 1 won and 1 lost draws both points on
 * the same spot; the click hit the Won point and Open showed only the won deals. Every mark on the
 * clicked spot now gets its own Open, named after its line.
 */
import { markOpens, rowLinkOf } from '../reportLinks';

const link = { path: '/deals?stageEntered={_measure}&datePair={week}' };
const href = (row: Record<string, any>) => rowLinkOf(link, row, {});
const row = { week: '2026-11-23', won: 1, lost: 1 };
const won = { row, measure: 'won', label: 'Won deals' };
const lost = { row, measure: 'lost', label: 'Lost deals' };

describe('markOpens', () => {
	test('one mark keeps the plain Open', () => {
		expect(markOpens(won, href)).toEqual([
			{ label: 'Open', href: '/deals?stageEntered=won&datePair=2026-11-23' },
		]);
	});
	test('two lines on one spot: one Open per line, in the order given', () => {
		expect(markOpens({ ...won, spot: [won, lost] }, href)).toEqual([
			{ label: 'Open Won deals', href: '/deals?stageEntered=won&datePair=2026-11-23' },
			{ label: 'Open Lost deals', href: '/deals?stageEntered=lost&datePair=2026-11-23' },
		]);
		// Clicking the Lost point on the same spot lists the same two entries.
		expect(markOpens({ ...lost, spot: [won, lost] }, href).map(o => o.label)).toEqual([
			'Open Won deals',
			'Open Lost deals',
		]);
	});
	test('marks whose link is the same collapse into one Open', () => {
		const plain = (r: Record<string, any>) => rowLinkOf({ path: '/deals?d={week}' }, r, {});
		expect(markOpens({ ...won, spot: [won, lost] }, plain)).toEqual([
			{ label: 'Open', href: '/deals?d=2026-11-23' },
		]);
	});
	test('lines with the same name are numbered', () => {
		const a = { row, measure: 'won', label: 'Count' };
		const b = { row, measure: 'lost', label: 'Count' };
		expect(markOpens({ ...a, spot: [a, b] }, href).map(o => o.label)).toEqual([
			'Open Count 1',
			'Open Count 2',
		]);
	});
	test('no link, no Open', () => {
		expect(markOpens({ row: {} }, () => undefined)).toEqual([]);
	});
});
