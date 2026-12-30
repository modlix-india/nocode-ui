/**
 * Feature tracking: which actions people use in an app, without labelling a single button.
 *
 * Everything a person does on a Modlix page runs a page event function, and `runEvent` runs
 * them all. So this sits there: when a click, a sent form or the Enter key starts a page
 * function, the beacon gets `$feature` with the label `page.function`. If that run asked the
 * server to do something, `$feature_done` or `$feature_failed` follows with the same label.
 *
 * - The label is two names from the app's definition and nothing else. No text, no value, no id
 *   and no person: names are chosen by whoever built the page, so what somebody typed cannot
 *   end up in one.
 * - One gesture counts once, for the first function it starts. A button inside a clickable card
 *   is one thing done.
 * - What a page does by itself (loading, timers, server events) is not something a person did
 *   and is not sent.
 *
 * The beacon is also told which COMPANY is signed in, by its short code, so that an app many
 * companies open at one address can say which of them use a feature. Never a person: a client
 * that is an individual (a buyer has one of their own) is left out, because there the code
 * would be as good as a name.
 *
 * Off unless the app sets `properties.analytics.captureFeatures`. Consent is the beacon's own
 * check, as for every other event.
 */

import { STORE_PREFIX } from '../constants';
import { getDataFromPath } from '../context/StoreContext';

export const FEATURE_EVENT = '$feature';
export const FEATURE_DONE_EVENT = '$feature_done';
export const FEATURE_FAILED_EVENT = '$feature_failed';

const MAX_LABEL = 160;

interface Gesture {
	counted: boolean;
}

interface Run {
	label: string;
	calls: number;
	failed: boolean;
}

let gesture: Gesture | undefined;
let listening = false;

/** Runs a gesture started that are still going, by KIRun execution id. */
const runs = new Map<string, Run>();

/**
 * A person has just done something. It stays true for the rest of this task, which is when the
 * handlers run, and not after: a function started later was started by something else.
 */
export function beginGesture() {
	const mine: Gesture = { counted: false };
	gesture = mine;
	setTimeout(() => {
		if (gesture === mine) gesture = undefined;
	}, 0);
}

/** Call once at start. On `window` in the capture phase, so it is before every handler. */
export function listenForGestures() {
	if (listening || typeof window === 'undefined') return;
	listening = true;
	const onGesture = (ev: Event) => {
		// `element.click()` from code is not a person. A download does exactly that.
		if (!ev.isTrusted) return;
		if (ev.type === 'keydown' && (ev as KeyboardEvent).key !== 'Enter') return;
		beginGesture();
	};
	for (const type of ['click', 'submit', 'keydown'])
		window.addEventListener(type, onGesture, true);
}

function capture(event: string, label: string) {
	const mlx = (globalThis as any).mlx;
	if (typeof mlx === 'function') mlx('capture', event, undefined, label);
}

function isOn(): boolean {
	if (globalThis.isDesignMode) return false;
	const analytics = getDataFromPath(`${STORE_PREFIX}.application.properties.analytics`, []);
	return analytics?.enabled === true && analytics?.captureFeatures === true;
}

/** `BUS` is a company and `SYS` the platform's own. `INDV` is one person. */
const COMPANY_TYPES = new Set(['BUS', 'SYS']);

function companyCode(): string {
	if (!isOn()) return '';
	const auth = getDataFromPath(`${STORE_PREFIX}.auth`, []);
	if (!(auth?.user?.id ?? auth?.accessToken)) return '';
	return COMPANY_TYPES.has(auth.client?.typeCode) ? (auth.client.code ?? '') : '';
}

let toldCompany = '';

/**
 * Tell the beacon whose staff are using the app, or that nobody's are any more. Called before
 * consent is applied and whenever who is signed in changes; says nothing when nothing changed.
 */
export function syncCompany() {
	const mlx = (globalThis as any).mlx;
	if (typeof mlx !== 'function') return;
	const code = companyCode();
	if (code === toldCompany) return;
	toldCompany = code;
	mlx('account', code);
}

/** `runEvent` is about to run a page function. */
export function featureStarted(
	executionId: string,
	page: string | undefined,
	functionName: string | undefined,
	isPageLoad: boolean,
) {
	if (!gesture || gesture.counted || isPageLoad || !page || !functionName || !isOn()) return;
	gesture.counted = true;

	const label = `${page}.${functionName}`.slice(0, MAX_LABEL);
	runs.set(executionId, { label, calls: 0, failed: false });
	capture(FEATURE_EVENT, label);
}

/**
 * A step has asked the server to do something and has its answer. Nested functions share the
 * execution id of the run they belong to, so a save three functions down is still this one's.
 */
export function serverAnswered(executionId: string, ok: boolean) {
	const run = runs.get(executionId);
	if (!run) return;
	run.calls++;
	if (!ok) run.failed = true;
}

/** The run is over. `threw` is true when it ended with an error instead of finishing. */
export function featureEnded(executionId: string, threw: boolean) {
	const run = runs.get(executionId);
	if (!run) return;
	runs.delete(executionId);
	if (threw || run.failed) capture(FEATURE_FAILED_EVENT, run.label);
	else if (run.calls) capture(FEATURE_DONE_EVENT, run.label);
}
