import React, { useMemo, useState } from 'react';
import { Icon } from './common';

/**
 * ADZ-2716: a list of things to act on, drawn as the Overview's "Today's action queue": the top rows by
 * severity (a filled severity chip, a type chip, the title, one line) and one uniform, right aligned button
 * on each row. The rows belong to the page (a host source), so a press hands the row back.
 * ADZ-2652 (18 Dec): two sections only, the tabs Blockers and AI Actions (no All tab), each showing at most
 * the top `maxRows` (5) of its own kind by severity. No tab and no button carries a count: the button reads
 * "All recommendations" and opens the Recommendations page. Blockers is the first tab; when there is no
 * blocker but there are AI actions, AI Actions opens first, until a tab is picked.
 */

export interface QueueRow {
	/** `A` an AI action, `B` a blocker. */
	qt?: string;
	attention?: string;
	attentionLabel?: string;
	rank?: number;
	title?: string;
	context?: string;
	cta?: string;
	[key: string]: any;
}

type Pill = 'B' | 'A';

export const QUEUE_DEFAULT_ROWS = 5;

/** The severity word of a row as a class suffix: critical, high, opportunity or housekeeping. */
export function severityClass(attention: string | undefined): string {
	const a = String(attention ?? '').toUpperCase();
	if (a === 'CRITICAL') return 'critical';
	if (a === 'HIGH') return 'high';
	if (a === 'OPPORTUNITY') return 'opportunity';
	return 'housekeeping';
}

/** The rows a tab keeps (one kind), most urgent first (a stable sort), at most `max`. */
export function queueRows(rows: QueueRow[], pill: Pill, max: number): QueueRow[] {
	const kept = rows.filter(r => r.qt === pill);
	const ranked = kept
		.map((r, i) => ({ r, i }))
		.sort((a, b) => Number(a.r.rank ?? 9) - Number(b.r.rank ?? 9) || a.i - b.i)
		.map(x => x.r);
	return ranked.slice(0, Math.max(1, max));
}

export function ActionQueue({
	rows,
	busy,
	maxRows,
	allHref,
	onRow,
	onAll,
}: Readonly<{
	rows: QueueRow[];
	busy?: boolean;
	maxRows?: number;
	allHref?: string;
	onRow: (row: QueueRow) => void;
	onAll?: (href: string) => void;
}>) {
	const [picked, setPicked] = useState<Pill | undefined>(undefined);
	const has = useMemo(
		() => ({ B: rows.some(r => r.qt === 'B'), A: rows.some(r => r.qt === 'A') }),
		[rows],
	);
	const pill: Pill = picked ?? (!has.B && has.A ? 'A' : 'B');
	const shown = useMemo(
		() => queueRows(rows, pill, maxRows ?? QUEUE_DEFAULT_ROWS),
		[rows, pill, maxRows],
	);
	const pills: Array<[Pill, string]> = [
		['B', 'Blockers'],
		['A', 'AI Actions'],
	];
	let empty = 'Nothing needs action right now.';
	if (busy) empty = 'Loading the queue...';
	else if (rows.length)
		empty = pill === 'B' ? 'No blockers right now.' : 'No AI actions right now.';
	return (
		<div className="_rpQ">
			<div className="_rpQBar">
				<div className="_rpQPills" role="tablist" aria-label="Show">
					{pills.map(([k, label]) => (
						<button
							key={k}
							type="button"
							role="tab"
							aria-selected={pill === k}
							className={`_rpQPill${pill === k ? ' _on' : ''}`}
							onClick={() => setPicked(k)}
						>
							{label}
						</button>
					))}
				</div>
				{allHref ? (
					<button
						type="button"
						className="_rpBtn _rpQAll"
						onClick={() => onAll?.(allHref)}
					>
						All recommendations
						<Icon name="fa-arrow-right" />
					</button>
				) : null}
			</div>
			<div className="_rpQRows">
				{shown.map((r, i) => (
					<div key={i} className="_rpQRow">
						<div className="_rpQText">
							<div className="_rpQHead">
								<span className={`_rpQSev _${severityClass(r.attention)}`}>
									{r.attentionLabel || 'Item'}
								</span>
								<span className="_rpQType">
									{r.qt === 'A' ? 'AI Action' : 'Blocker'}
								</span>
								<span className="_rpQTitle">{r.title}</span>
							</div>
							{r.context ? <div className="_rpQCtx">{r.context}</div> : null}
						</div>
						<button
							type="button"
							className={`_rpBtn _rpQBtn${r.qt === 'A' ? ' _primary' : ''}`}
							onClick={() => onRow(r)}
						>
							{r.cta || 'Open'}
						</button>
					</div>
				))}
				{!shown.length ? <div className="_rpState _rpMuted">{empty}</div> : null}
			</div>
		</div>
	);
}
