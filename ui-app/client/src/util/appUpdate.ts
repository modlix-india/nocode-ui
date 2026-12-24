import getPageDefinition from '../Engine/pageDefinition';
import { getDataFromPath, setData } from '../context/StoreContext';
import { callUp } from '../functions/call/callUp';

/**
 * An open tab learns that a newer release of its pages is out (LZT-3118).
 *
 * A Modlix app is a single page app: a tab fetches the shell and each page once and keeps them
 * in the store until it is reloaded. A tab left open across a release (or a laptop that slept
 * overnight) runs the old pages for days: on prod a LeadZump tab opened before a release kept
 * the removed 30 s ring timer and kept hanging up answered calls a day after the fix shipped.
 * The tab that held the phone was a hidden one; the agents dialled from newer tabs.
 *
 * What this does, only for a signed-in user outside the editor:
 * - every CHECK_EVERY_MS, and when the tab becomes visible, comes back online or is resumed
 *   (at most once per MIN_GAP_MS), it asks the server for the pages this tab has loaded (the
 *   shell and `Store.pageDefinition`, at most MAX_PAGES) and compares their `version`. The
 *   request revalidates with the page's ETag, so an unchanged page costs a 304. Hidden tabs check
 *   too: the stale tab is often the hidden one. Once this tab is found older it stops asking.
 * - it writes `Store.appUpdate`: `available` (this tab or another open tab of the app runs
 *   older pages than the server's), `here` (this tab does), `pages` (this tab's older pages),
 *   `tabs` (how many tabs of the app are older), `at` (when that was found, epoch ms). Before
 *   anything is found it is `{ available: false, here: false, pages: [], tabs: 0, at: 0 }`.
 * - the tabs of the app tell each other (BroadcastChannel): a tab that finds itself older says
 *   so on every check, and a tab that reloads says it is gone, so every tab knows whether any
 *   tab is older. Another tab's report lapses after STALE_TTL_MS without a repeat.
 * - nothing reloads by itself. `UIEngine.Refresh` with `staleTabs: true` (a page's Reload
 *   button) reloads every older tab of the app, this one only when it is older too; a tab with
 *   a call up reloads when that call ends.
 */

export const CHECK_EVERY_MS = 5 * 60 * 1000;
export const MIN_GAP_MS = 30 * 1000;
export const MAX_PAGES = 20;
export const STALE_TTL_MS = 12 * 60 * 1000;
export const WAIT_FOR_CALL_MS = 5000;
export const APP_UPDATE_PATH = 'Store.appUpdate';
const CHANNEL = 'modlix.appUpdate';

export interface AppUpdate {
	available: boolean;
	here: boolean;
	pages: string[];
	tabs: number;
	at: number;
}

type Message =
	| { t: 'stale'; app: string; tab: string; pages: string[] }
	| { t: 'gone'; app: string; tab: string }
	| { t: 'hello'; app: string; tab: string }
	| { t: 'reload'; app: string; tab: string };

export interface Deps {
	/** The app this tab runs; tabs of other apps on the same origin are ignored. */
	appCode: () => string | undefined;
	signedIn: () => boolean;
	/** name -> loaded version, the shell included. */
	loadedPages: () => Map<string, unknown>;
	/** The server's current version of a page; undefined when it cannot be read now. */
	serverVersion: (name: string) => Promise<unknown>;
	publish: (state: AppUpdate) => void;
	post: (m: Message) => void;
	reload: () => void;
	callUp: () => boolean;
	now: () => number;
	tabId: string;
}

export interface Watch {
	/** Asks the other tabs to report; call once this tab listens. */
	hello: () => void;
	check: (force?: boolean) => Promise<void>;
	receive: (m: any) => void;
	reloadStale: () => void;
	/** The tab is closing or reloading: the other tabs stop counting it. */
	leave: () => void;
	state: () => AppUpdate;
	stop: () => void;
}

export function createWatch(d: Deps): Watch {
	let here = false;
	let herePages: string[] = [];
	let hereAt = 0;
	let lastCheck = -Infinity;
	let running = false;
	let stopped = false;
	let reloading = false;
	let waitTimer: ReturnType<typeof setTimeout> | undefined;
	const others = new Map<string, number>();
	let published = '';

	const app = () => d.appCode() ?? '';

	function state(): AppUpdate {
		const now = d.now();
		for (const [tab, at] of Array.from(others)) if (now - at > STALE_TTL_MS) others.delete(tab);
		const tabs = others.size + (here ? 1 : 0);
		const otherAt = Math.min(...Array.from(others.values()), Infinity);
		return {
			available: tabs > 0,
			here,
			pages: herePages,
			tabs,
			at: tabs === 0 ? 0 : Math.min(here ? hereAt : Infinity, otherAt),
		};
	}

	function publish() {
		const s = state();
		const key = JSON.stringify(s);
		if (key === published) return;
		published = key;
		d.publish(s);
	}

	function announce() {
		if (here) d.post({ t: 'stale', app: app(), tab: d.tabId, pages: herePages });
	}

	async function check(force = false) {
		if (stopped || running || reloading) return;
		if (!force && d.now() - lastCheck < MIN_GAP_MS) return;
		if (!d.signedIn() || !app()) return;
		lastCheck = d.now();
		if (here) {
			announce();
			publish();
			return;
		}
		running = true;
		try {
			const older: string[] = [];
			const loaded = Array.from(d.loadedPages()).slice(0, MAX_PAGES);
			for (const [name, version] of loaded) {
				if (stopped) return;
				let current: unknown;
				try {
					current = await d.serverVersion(name);
				} catch {
					current = undefined;
				}
				if (current === undefined || current === null) continue;
				if (String(current) !== String(version)) older.push(name);
			}
			if (older.length && !stopped) {
				here = true;
				herePages = older;
				hereAt = d.now();
				announce();
			}
		} finally {
			running = false;
		}
		publish();
	}

	function reloadWhenFree() {
		if (stopped) return;
		reloading = true;
		if (d.callUp()) {
			if (!waitTimer)
				waitTimer = setTimeout(() => {
					waitTimer = undefined;
					reloadWhenFree();
				}, WAIT_FOR_CALL_MS);
			return;
		}
		d.post({ t: 'gone', app: app(), tab: d.tabId });
		d.reload();
	}

	function receive(m: any) {
		if (stopped || !m || typeof m !== 'object' || m.app !== app() || m.tab === d.tabId) return;
		switch (m.t) {
			case 'stale':
				others.set(m.tab, d.now());
				break;
			case 'gone':
				others.delete(m.tab);
				break;
			case 'hello':
				announce();
				return;
			case 'reload':
				if (here) reloadWhenFree();
				return;
			default:
				return;
		}
		publish();
	}

	function reloadStale() {
		d.post({ t: 'reload', app: app(), tab: d.tabId });
		if (here) reloadWhenFree();
	}

	publish();

	return {
		hello: () => d.post({ t: 'hello', app: app(), tab: d.tabId }),
		check,
		receive,
		reloadStale,
		leave: () => {
			if (here) d.post({ t: 'gone', app: app(), tab: d.tabId });
		},
		state,
		stop: () => {
			stopped = true;
			if (waitTimer) clearTimeout(waitTimer);
		},
	};
}

let active: Watch | undefined;

/** `UIEngine.Refresh` with `staleTabs`: false when no watch runs here (editor, signed out). */
export function reloadStaleTabs(): boolean {
	if (!active) return false;
	active.reloadStale();
	return true;
}

function readToken(): string | null {
	try {
		return localStorage.getItem('AuthToken');
	} catch {
		return null;
	}
}

function loadedPages(): Map<string, unknown> {
	const pages = new Map<string, unknown>();
	const shell = getDataFromPath('Store.application.properties.shellPageDefinition', []);
	if (shell?.name && shell.version !== undefined) pages.set(shell.name, shell.version);
	const defs = getDataFromPath('Store.pageDefinition', []) ?? {};
	for (const [name, def] of Object.entries<any>(defs))
		if (def?.version !== undefined && !pages.has(name)) pages.set(name, def.version);
	return pages;
}

/** Starts the watch in this tab; answers the function that stops it. A no-op in the editor. */
export function startAppUpdateWatch(): () => void {
	if (typeof window === 'undefined' || globalThis.isDesignMode || active) return () => {};
	let channel: BroadcastChannel | undefined;
	try {
		channel =
			typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL) : undefined;
	} catch {
		channel = undefined;
	}
	const watch = createWatch({
		appCode: () => getDataFromPath('Store.application.appCode', []),
		signedIn: () => !!readToken(),
		loadedPages,
		serverVersion: async name => (await getPageDefinition(name))?.version,
		publish: s => setData(APP_UPDATE_PATH, s),
		post: m => {
			try {
				channel?.postMessage(m);
			} catch {
				// A closed channel: the other tabs find out on their own checks.
			}
		},
		reload: () => window.location.reload(),
		callUp,
		now: () => Date.now(),
		tabId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
	});
	active = watch;
	if (channel) channel.onmessage = e => watch.receive(e.data);
	watch.hello();

	const soon = () => void watch.check();
	const onVisible = () => {
		if (document.visibilityState === 'visible') soon();
	};
	const interval = setInterval(() => void watch.check(true), CHECK_EVERY_MS);
	document.addEventListener('visibilitychange', onVisible);
	document.addEventListener('resume', soon);
	window.addEventListener('online', soon);
	const gone = () => watch.leave();
	window.addEventListener('pagehide', gone);

	return () => {
		clearInterval(interval);
		document.removeEventListener('visibilitychange', onVisible);
		document.removeEventListener('resume', soon);
		window.removeEventListener('online', soon);
		window.removeEventListener('pagehide', gone);
		watch.stop();
		channel?.close();
		if (active === watch) active = undefined;
	};
}
