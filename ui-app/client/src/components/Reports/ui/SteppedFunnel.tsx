import React from 'react';
import { formatMeasure, FormatOptions, labelOf, toNumber } from '../reportFormat';
import { ReportSuccess, ReportView } from '../reportTypes';
import { chartAxes } from '../reportTransform';
import { Icon } from './common';

/**
 * FUNNEL in the stepped style (`view.style.funnelStyle = 'stepped'`, LZT-2976 round 3, the
 * business team's "Deal Communication Funnel"): a classic funnel whose levels taper evenly from
 * top to bottom whatever their counts, each level in its own colour with an icon, its name, its
 * count and a % pill, and a legend beside it with each level's icon, name and one line
 * description. Per row the source may give `<measure>_pct` (the pill; else the share of the first
 * level), `<measure>_tone` (1 to 9: the theme variable `reportFunnelColor<n>`, else the row's
 * position), `<measure>_icon` (a Font Awesome name) and `<measure>_desc` (the legend line).
 * A level is a button: it opens the usual mark menu (Open, View data).
 */

/** How many level colours the theme offers (`reportFunnelColor1` to `reportFunnelColor9`). */
export const FUNNEL_TONES = 9;

export interface SteppedLevel {
	key: any;
	name: string;
	value: string;
	pct?: number;
	tone: number;
	icon?: string;
	desc?: string;
}

/** Every level of the funnel, in the rows' own order. */
export function steppedLevels(
	out: ReportSuccess,
	view: ReportView,
	fmt: FormatOptions,
): SteppedLevel[] {
	const { x, ys } = chartAxes(out, view);
	const m = ys[0];
	if (!x || !m) return [];
	const rows = out.rows ?? [];
	const cols = new Set(out.columns.map(c => c.key));
	const has = (s: string) => cols.has(`${m.key}_${s}`);
	const first = toNumber(rows[0]?.[m.key]) ?? 0;
	return rows.map((r, i) => {
		const v = toNumber(r[m.key]) ?? 0;
		const own = has('pct') ? toNumber(r[`${m.key}_pct`]) : undefined;
		const tone = has('tone') ? toNumber(r[`${m.key}_tone`]) : undefined;
		const icon = has('icon') ? String(r[`${m.key}_icon`] ?? '').trim() : '';
		const desc = has('desc') ? String(r[`${m.key}_desc`] ?? '').trim() : '';
		return {
			key: r[x.key],
			name: labelOf(r, x.key),
			value: formatMeasure(r[m.key], m, r, fmt),
			pct:
				own !== undefined
					? own
					: first > 0
						? Math.floor((v * 1000) / first) / 10
						: undefined,
			tone: tone && tone >= 1 && tone <= FUNNEL_TONES ? Math.round(tone) : (i % 8) + 1,
			...(icon ? { icon } : {}),
			...(desc ? { desc } : {}),
		};
	});
}

/** The left and right inset (percent of the width) at the top and bottom of level i of n. */
export function taper(i: number, n: number, total = 22): { top: number; bottom: number } {
	const step = n > 0 ? total / n : 0;
	return {
		top: Math.round(i * step * 100) / 100,
		bottom: Math.round((i + 1) * step * 100) / 100,
	};
}

export function SteppedFunnel({
	out,
	view,
	fmt,
	onPick,
}: Readonly<{
	out: ReportSuccess;
	view: ReportView;
	fmt: FormatOptions;
	/** A level was clicked: its index and the pointer, inside the funnel's box. */
	onPick?: (index: number, x: number, y: number) => void;
}>) {
	const levels = steppedLevels(out, view, fmt);
	const boxRef = React.useRef<HTMLDivElement>(null);
	if (!levels.length) return <div className="_rpState _rpMuted">No data for this period</div>;
	const pick = (i: number, e: React.MouseEvent) => {
		if (!onPick) return;
		const box = boxRef.current?.closest('._rpCanvas')?.getBoundingClientRect();
		onPick(i, e.clientX - (box?.left ?? 0), e.clientY - (box?.top ?? 0));
	};
	return (
		<div className="_rpSf" ref={boxRef}>
			<div className="_rpSfLevels">
				{levels.map((l, i) => {
					const t = taper(i, levels.length);
					const style = {
						'--sf-c': `var(--rp-funnel-${l.tone})`,
						'--sf-a': `${t.top}%`,
						'--sf-b': `${t.bottom}%`,
					} as React.CSSProperties;
					return (
						<button
							type="button"
							key={`${String(l.key)}|${i}`}
							className={`_rpSfLevel${i === 0 ? ' _rpSfFirst' : ''}`}
							style={style}
							onClick={e => pick(i, e)}
							title={l.desc ? `${l.name}: ${l.desc}` : l.name}
							disabled={!onPick}
						>
							<span className="_rpSfShape" aria-hidden="true" />
							<span className="_rpSfBody">
								<span className="_rpSfName">
									{l.icon ? (
										<span className="_rpSfIcon">
											<Icon name={l.icon} />
										</span>
									) : null}
									<span className="_rpSfText">{l.name}</span>
								</span>
								<span className="_rpSfCount">{l.value}</span>
								{l.pct !== undefined ? (
									<span className="_rpSfPct">{l.pct}%</span>
								) : null}
							</span>
						</button>
					);
				})}
			</div>
			<ul className="_rpSfLegend">
				{levels.map((l, i) => (
					<li
						key={`${String(l.key)}|${i}`}
						style={{ '--sf-c': `var(--rp-funnel-${l.tone})` } as React.CSSProperties}
					>
						<span className="_rpSfIcon">{l.icon ? <Icon name={l.icon} /> : null}</span>
						<span>
							<b>{l.name}</b>
							{l.desc ? <span className="_rpMuted">{l.desc}</span> : null}
						</span>
					</li>
				))}
			</ul>
		</div>
	);
}
