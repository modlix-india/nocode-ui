import { AutomationRun, CheckReport, RunLogEntry } from './automationTypes';

/**
 * What a run says about each card, read from its log.
 *
 * The log is a list of events per node (STARTED, DONE, WAITING, ...); a card
 * shows the last one. A node the log never mentions was skipped when the run
 * has finished, and is simply not reached yet while it is still going.
 */

export type CardRunState =
	| 'done'
	| 'running'
	| 'waiting'
	| 'failed'
	| 'timedOut'
	| 'heard'
	| 'answered'
	| 'cancelled'
	| 'skipped'
	| 'notYet';

export interface CardRun {
	state: CardRunState;
	at?: string | number;
	until?: string | number;
	error?: string;
	branch?: string;
	/** An ASK's answer (LZT-3075). */
	answer?: string;
	/** What the card says instead of its state's words (LZT-3078 to 3081: "No answer", "Taken over by Asha"). */
	note?: string;
}

const FINISHED = new Set(['DONE', 'FAILED', 'CANCELLED']);

/** What a step says when the run ended while it was still open (LZT-3154). */
const STOPPED_WAITING = 'Stopped while waiting';
const STOPPED = 'Stopped';

function stateOf(e: RunLogEntry): CardRunState {
	switch (String(e.status).toUpperCase()) {
		case 'DONE':
			return 'done';
		case 'FAILED':
			return 'failed';
		case 'WAITING':
			return 'waiting';
		case 'TIMED_OUT':
			return 'timedOut';
		case 'HAPPENED':
			return 'heard';
		case 'ANSWERED':
			return 'answered';
		// LZT-3078, LZT-3077: a reminder ran, or a reply was not an answer; the question still waits.
		case 'REMINDED':
		case 'NOT_ANSWER':
			return 'waiting';
		case 'CANCELLED':
			return 'cancelled';
		default:
			return 'running';
	}
}

export interface RunView {
	byNode: Record<string, CardRun>;
	/** The lane taken at each IF (its `branch`), from the log. */
	branches: Record<string, string>;
	/** What each ASK asked (LZT-3075): its step's `question` output. */
	questions: Record<string, string>;
	/** When the run began: the first log time. */
	startedAt?: string | number;
	finished: boolean;
	/** LZT-3080: set while the run is held: what it waits for. */
	held?: string;
	/** LZT-3078, LZT-3081: how a finished run ended, in words ("No answer", "Taken over by Asha"). */
	ended?: string;
	/** When it finished: the last log time. */
	endedAt?: string | number;
}

export function runView(run: AutomationRun | undefined): RunView | undefined {
	if (!run) return undefined;
	const byNode: Record<string, CardRun> = {};
	const branches: Record<string, string> = {};
	const log = Array.isArray(run.log) ? run.log : [];
	for (const e of log) {
		if (!e?.node) continue;
		const prev = byNode[e.node];
		const cur: CardRun = { state: stateOf(e), at: e.at ?? prev?.at };
		if (e.until !== undefined) cur.until = e.until;
		if (e.error) cur.error = e.error;
		if (e.answer !== undefined && e.answer !== null) cur.answer = String(e.answer);
		if (e.branch) {
			cur.branch = e.branch;
			branches[e.node] = e.branch;
		} else if (prev?.branch) cur.branch = prev.branch;
		byNode[e.node] = cur;
	}
	for (const [node, w] of Object.entries(run.waits ?? {})) {
		const c = byNode[node];
		if (c?.state === 'waiting' && c.until === undefined && w?.until !== undefined)
			c.until = w.until;
		if (!c) byNode[node] = { state: 'waiting', until: w?.until };
	}
	// LZT-3154: stopping a run logs nothing for the steps still open in it, so their last line is the wait.
	const finished = FINISHED.has(String(run.status ?? '').toUpperCase());
	if (finished)
		for (const [node, c] of Object.entries(byNode)) {
			if (c.state === 'waiting')
				byNode[node] = { ...c, state: 'cancelled', note: STOPPED_WAITING };
			else if (c.state === 'running')
				byNode[node] = { ...c, state: 'cancelled', note: STOPPED };
		}
	const questions: Record<string, string> = {};
	for (const [k, o] of Object.entries(run.context?.steps ?? {}))
		if (typeof (o as any)?.question === 'string' && (o as any).question.trim())
			questions[k] = (o as any).question;
	return {
		byNode,
		branches,
		questions,
		startedAt: log[0]?.at,
		finished,
		held: run.held || undefined,
		ended: run.outcome ? endedWords(run) : undefined,
		endedAt: run.outcome ? log[log.length - 1]?.at : undefined,
	};
}

/** The words of a run's outcome (LZT-3078, LZT-3081): the engine's own, else the outcome's. */
export function endedWords(run: AutomationRun): string {
	const words = (run.error ?? '').trim();
	switch (String(run.outcome ?? '').toUpperCase()) {
		case 'NO_ANSWER':
			return words || 'No answer';
		case 'SEND_FAILED':
			return words ? `Not delivered: ${words}` : 'Not delivered';
		case 'TAKEN_OVER':
			return words || (run.by ? `Taken over by ${run.by}` : 'Taken over');
		default:
			return words || String(run.outcome);
	}
}

export function cardRun(view: RunView | undefined, key: string): CardRun | undefined {
	if (!view) return undefined;
	return view.byNode[key] ?? { state: view.finished ? 'skipped' : 'notYet' };
}

/** A date or time as short words: "19 Nov, 14:05". Text that is not a date passes through. */
export function shortTime(v: string | number | undefined): string {
	if (v === undefined || v === null || v === '') return '';
	const d = new Date(typeof v === 'number' && v < 1e12 ? v * 1000 : v);
	if (isNaN(d.getTime())) return String(v);
	const months = [
		'Jan',
		'Feb',
		'Mar',
		'Apr',
		'May',
		'Jun',
		'Jul',
		'Aug',
		'Sep',
		'Oct',
		'Nov',
		'Dec',
	];
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${d.getDate()} ${months[d.getMonth()]}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The words a card shows for its run state; `ask` for a question step (LZT-3075). */
export function runWords(c: CardRun | undefined, ask?: boolean): string {
	if (!c) return '';
	// A stopped step's `at` is when its wait began, not when it stopped.
	if (c.note)
		return c.at && c.state !== 'waiting' && c.state !== 'cancelled'
			? `${c.note}, ${shortTime(c.at)}`
			: c.note;
	switch (c.state) {
		case 'answered':
			return `Answered: ${c.answer ?? ''}${c.at ? `, ${shortTime(c.at)}` : ''}`;
		case 'done':
			return c.at ? `Done ${shortTime(c.at)}` : 'Done';
		case 'running':
			return 'Running';
		case 'waiting':
			if (ask) return 'Waiting for an answer';
			return c.until ? `Waiting until ${shortTime(c.until)}` : 'Waiting';
		case 'failed':
			return c.error ? `Failed: ${c.error}` : 'Failed';
		case 'timedOut':
			return c.at ? `Time ran out ${shortTime(c.at)}` : 'Time ran out';
		case 'heard':
			return c.at ? `Happened ${shortTime(c.at)}` : 'Happened';
		case 'cancelled':
			return 'Cancelled';
		case 'skipped':
			return 'Skipped';
		default:
			return 'Not yet';
	}
}

/** Check-report messages per node; whole-document ones under ''. */
export function issuesByNode(report: CheckReport | undefined): {
	errors: Record<string, string[]>;
	warnings: Record<string, string[]>;
} {
	const errors: Record<string, string[]> = {};
	const warnings: Record<string, string[]> = {};
	for (const e of report?.errors ?? []) (errors[e.node ?? ''] ??= []).push(e.message);
	for (const w of report?.warnings ?? []) (warnings[w.node ?? ''] ??= []).push(w.message);
	return { errors, warnings };
}
