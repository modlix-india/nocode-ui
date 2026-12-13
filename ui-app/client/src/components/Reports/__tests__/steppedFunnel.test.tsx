/**
 * LZT-2976 round 3: FUNNEL in the stepped style (the Deal Communication Funnel): even taper
 * whatever the counts, a colour, icon, count and % pill per level, a legend with each level's
 * description, every level clickable.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { ReportSuccess, ReportView } from '../reportTypes';
import { SteppedFunnel, steppedLevels, taper } from '../ui/SteppedFunnel';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const out: ReportSuccess = {
	ok: true,
	columns: [
		{ key: 'stage', kind: 'DIMENSION', label: 'Step' },
		{ key: 'key', kind: 'DIMENSION', label: 'Step key', hidden: true },
		{ key: 'deals', kind: 'MEASURE', label: 'Deals', format: 'NUMBER' },
		{ key: 'deals_pct', kind: 'MEASURE', label: '%', hidden: true },
		{ key: 'deals_tone', kind: 'MEASURE', label: 'Level colour', hidden: true },
		{ key: 'deals_icon', kind: 'DIMENSION', label: 'Level icon', hidden: true },
		{ key: 'deals_desc', kind: 'DIMENSION', label: 'Level description', hidden: true },
	],
	rows: [
		{
			stage: 'Deals Messaged',
			key: 'MESSAGED',
			deals: 12540,
			deals_pct: 100,
			deals_tone: 1,
			deals_icon: 'fa-message',
			deals_desc: 'Total deals to which a message was sent.',
		},
		{
			stage: 'Not Delivered by Meta',
			key: 'NOT_DELIVERED',
			deals: 640,
			deals_pct: 5.1,
			deals_tone: 2,
			deals_icon: 'fa-comment-slash',
			deals_desc: 'Messages not delivered by Meta.',
		},
		{
			stage: 'Deals Delivered',
			key: 'DELIVERED',
			deals: 11590,
			deals_pct: 92.4,
			deals_tone: 4,
			deals_icon: 'fa-circle-check',
			deals_desc: 'Delivered.',
		},
		{
			stage: 'Deals Replied',
			key: 'REPLIED',
			deals: 1860,
			deals_pct: 14.8,
			deals_tone: 7,
			deals_icon: 'fa-reply',
			deals_desc: 'Replied.',
		},
	],
};
const view: ReportView = {
	type: 'FUNNEL',
	x: 'stage',
	y: ['deals'],
	style: { funnelStyle: 'stepped' },
};

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
	host = document.createElement('div');
	host.className = '_rpCanvas';
	document.body.appendChild(host);
	root = createRoot(host);
});
afterEach(() => {
	act(() => root.unmount());
	host.remove();
});

test('levels: order, count, the pill the source gives, colour, icon and description', () => {
	const ls = steppedLevels(out, view, { locale: 'en-US' });
	expect(ls.map(l => l.name)).toEqual([
		'Deals Messaged',
		'Not Delivered by Meta',
		'Deals Delivered',
		'Deals Replied',
	]);
	expect(ls.map(l => l.value)).toEqual(['12,540', '640', '11,590', '1,860']);
	expect(ls.map(l => l.pct)).toEqual([100, 5.1, 92.4, 14.8]);
	expect(ls.map(l => l.tone)).toEqual([1, 2, 4, 7]);
	expect(ls[1]).toMatchObject({ key: 'Not Delivered by Meta', icon: 'fa-comment-slash' });
	expect(ls[0].desc).toBe('Total deals to which a message was sent.');
});

test('without the extra columns: pills are the share of the first level, colours go in order', () => {
	const plain: ReportSuccess = {
		ok: true,
		columns: out.columns.slice(0, 3),
		rows: out.rows.map(r => ({ stage: r.stage, key: r.key, deals: r.deals })),
	};
	const ls = steppedLevels(plain, view, { locale: 'en-US' });
	expect(ls.map(l => l.pct)).toEqual([100, 5.1, 92.4, 14.8]);
	expect(ls.map(l => l.tone)).toEqual([1, 2, 3, 4]);
	expect(ls[0].icon).toBeUndefined();
});

test('tone 9 (the neutral grey) is a colour of its own; outside 1 to 9 the position decides', () => {
	const nine: ReportSuccess = {
		...out,
		rows: [
			{ ...out.rows[0], deals_tone: 9 },
			{ ...out.rows[1], deals_tone: 12 },
		],
	};
	expect(steppedLevels(nine, view, {}).map(l => l.tone)).toEqual([9, 2]);
});

test('the taper is even and fixed: it never depends on the counts', () => {
	expect([0, 1, 2, 3].map(i => taper(i, 4))).toEqual([
		{ top: 0, bottom: 5.5 },
		{ top: 5.5, bottom: 11 },
		{ top: 11, bottom: 16.5 },
		{ top: 16.5, bottom: 22 },
	]);
});

test('renders each level with its icon, count and pill, a legend, and clicks pick the level', () => {
	const picked: number[] = [];
	act(() =>
		root.render(
			<SteppedFunnel
				out={out}
				view={view}
				fmt={{ locale: 'en-US' }}
				onPick={i => picked.push(i)}
			/>,
		),
	);
	const levels = [...host.querySelectorAll('button._rpSfLevel')] as HTMLButtonElement[];
	expect(levels.length).toBe(4);
	expect(levels[0].textContent).toContain('Deals Messaged');
	expect(levels[0].textContent).toContain('12,540');
	expect(levels[1].querySelector('._rpSfPct')?.textContent).toBe('5.1%');
	expect(levels[1].querySelector('i')?.className).toContain('fa-comment-slash');
	expect(levels[2].getAttribute('style')).toContain('--sf-c: var(--rp-funnel-4)');
	expect(levels[3].getAttribute('style')).toContain('--sf-b: 22%');
	const legend = [...host.querySelectorAll('._rpSfLegend li')];
	expect(legend.length).toBe(4);
	expect(legend[0].textContent).toContain('Total deals to which a message was sent.');
	act(() => levels[2].click());
	expect(picked).toEqual([2]);
});

test('no rows: the empty state; no click handler: levels are not buttons to press', () => {
	act(() => root.render(<SteppedFunnel out={{ ...out, rows: [] }} view={view} fmt={{}} />));
	expect(host.textContent).toContain('No data for this period');
	act(() => root.render(<SteppedFunnel out={out} view={view} fmt={{}} />));
	expect((host.querySelector('button._rpSfLevel') as HTMLButtonElement).disabled).toBe(true);
});
