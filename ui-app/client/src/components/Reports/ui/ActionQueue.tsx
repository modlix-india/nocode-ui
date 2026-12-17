import React, { useMemo, useState } from 'react';
import { Icon } from './common';

/**
 * ADZ-2716: a list of things to act on, drawn as the Overview's "Today's action queue": the pills All,
 * Blockers and AI actions with their counts, the top rows by severity (a filled severity chip, a type
 * chip, the title, one line) and one uniform, right aligned button on each row, and an "All N
 * recommendations" button. The rows belong to the page (a host source), so a press hands the row back.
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

type Pill = 'ALL' | 'B' | 'A';

export const QUEUE_DEFAULT_ROWS = 5;

/** The severity word of a row as a class suffix: critical, high, opportunity or housekeeping. */
export function severityClass(attention: string | undefined): string {
	const a = String(attention ?? '').toUpperCase();
	if (a === 'CRITICAL') return 'critical';
	if (a === 'HIGH') return 'high';
	if (a === 'OPPORTUNITY') return 'opportunity';
	return 'housekeeping';
}

/** The rows a pill keeps, most urgent first (a stable sort: a blocker stays before an AI action of its level). */
export function queueRows(rows: QueueRow[], pill: Pill, max: number): QueueRow[] {
	const kept = rows.filter(r =>
		pill === 'B' ? r.qt === 'B' : pill === 'A' ? r.qt === 'A' : true,
	);
	const ranked = kept
		.map((r, i) => ({ r, i }))
		.sort((a, b) => Number(a.r.rank ?? 9) - Number(b.r.rank ?? 9) || a.i - b.i)
		.map(x => x.r);
	return ranked.slice(0, Math.max(1, max));
}

export function ActionQueue({
	rows,
	nAi,
	busy,
	maxRows,
	allHref,
	onRow,
	onAll,
}: Readonly<{
	rows: QueueRow[];
	/** The number of AI actions the feed has (the rows hold only the first few). */
	nAi?: number;
	busy?: boolean;
	maxRows?: number;
	allHref?: string;
	onRow: (row: QueueRow) => void;
	onAll?: (href: string) => void;
}>) {
	const [pill, setPill] = useState<Pill>('ALL');
	const blockers = useMemo(() => rows.filter(r => r.qt === 'B').length, [rows]);
	const ai = nAi ?? rows.filter(r => r.qt === 'A').length;
	const shown = useMemo(
		() => queueRows(rows, pill, maxRows ?? QUEUE_DEFAULT_ROWS),
		[rows, pill, maxRows],
	);
	const pills: Array<[Pill, string]> = [
		['ALL', `All (${blockers + ai})`],
		['B', `Blockers (${blockers})`],
		['A', `AI actions (${ai})`],
	];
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
							onClick={() => setPill(k)}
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
						{ai
							? `All ${ai} ${ai === 1 ? 'recommendation' : 'recommendations'}`
							: 'All recommendations'}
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
				{!shown.length ? (
					<div className="_rpState _rpMuted">
						{busy ? 'Loading the queue...' : 'Nothing needs action right now.'}
					</div>
				) : null}
			</div>
		</div>
	);
}
