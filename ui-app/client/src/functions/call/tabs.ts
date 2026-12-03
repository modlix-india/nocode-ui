/**
 * What the call session needs from the browser to share one call between the tabs of a site:
 * a lock that only one tab holds (that tab signs in to the provider and holds the audio) and a
 * channel the tabs talk over. A provider SDK keeps ONE registration per agent: when every tab
 * signs in, the newest sign in (a second tab, a reload) logs the call tab out and drops its call.
 *
 * Browser side: Web Locks (navigator.locks) and BroadcastChannel, both same origin only. Without
 * either, getTabSync() answers undefined and every tab works alone, as before.
 */

export interface TabChannel {
	post(message: any): void;
	close(): void;
}

export interface TabSync {
	/**
	 * Takes the lock when it is free. Resolves true when this tab now holds it. `onLost` runs if
	 * another tab later takes it with `steal`.
	 */
	tryLead(name: string, onLost?: () => void): Promise<boolean>;
	/** Queues for the lock; onLead runs once this tab holds it. Returns a cancel. */
	waitLead(name: string, onLead: () => void, onLost?: () => void): () => void;
	/**
	 * LZT-2869: takes the lock now, even from a tab that holds it (Web Locks `steal`), for a phone
	 * tab that is frozen and cannot let it go. The tab it was taken from gets its `onLost`.
	 * Resolves true when this tab now holds it. Absent where the browser cannot steal.
	 */
	steal?(name: string, onLost?: () => void): Promise<boolean>;
	/** Lets the lock go (the browser also lets it go when the tab closes or reloads). */
	release(name: string): void;
	open(name: string, onMessage: (message: any) => void): TabChannel;
}

function browserTabSync(): TabSync | undefined {
	const locks = typeof navigator === 'undefined' ? undefined : (navigator as any).locks;
	if (!locks?.request || typeof BroadcastChannel === 'undefined') return undefined;
	const held = new Map<string, () => void>();

	const hold = (name: string) => {
		let release!: () => void;
		const p = new Promise<void>(r => (release = r));
		held.set(name, release);
		return { p, release };
	};

	/**
	 * A held lock's request rejects (AbortError) when another tab steals it: forget it and tell
	 * the session. A normal release resolves the request and never comes here.
	 */
	const lost = (name: string, mine: () => void, onLost?: () => void) => {
		if (held.get(name) === mine) held.delete(name);
		onLost?.();
	};

	return {
		tryLead(name, onLost) {
			return new Promise<boolean>(resolve => {
				let mine: (() => void) | undefined;
				locks
					.request(name, { ifAvailable: true }, (lock: any) => {
						if (!lock) {
							resolve(false);
							return undefined;
						}
						const h = hold(name);
						mine = h.release;
						resolve(true);
						return h.p;
					})
					.catch(() => {
						if (mine) lost(name, mine, onLost);
						else resolve(false);
					});
			});
		},
		waitLead(name, onLead, onLost) {
			const ac = new AbortController();
			let mine: (() => void) | undefined;
			locks
				.request(name, { signal: ac.signal }, () => {
					const h = hold(name);
					mine = h.release;
					onLead();
					return h.p;
				})
				.catch(() => {
					// Cancelled before it was granted, or taken by another tab after.
					if (mine) lost(name, mine, onLost);
				});
			return () => {
				if (!mine) ac.abort();
			};
		},
		steal(name, onLost) {
			return new Promise<boolean>(resolve => {
				let mine: (() => void) | undefined;
				locks
					.request(name, { steal: true }, () => {
						const h = hold(name);
						mine = h.release;
						resolve(true);
						return h.p;
					})
					.catch(() => {
						if (mine) lost(name, mine, onLost);
						else resolve(false);
					});
			});
		},
		release(name) {
			held.get(name)?.();
			held.delete(name);
		},
		open(name, onMessage) {
			const bc = new BroadcastChannel(name);
			bc.onmessage = e => onMessage(e.data);
			return {
				post: m => {
					try {
						bc.postMessage(m);
					} catch {
						// The channel is closed.
					}
				},
				close: () => bc.close(),
			};
		},
	};
}

let override: TabSync | null | undefined;
let detected: TabSync | null | undefined;

export function getTabSync(): TabSync | undefined {
	if (override !== undefined) return override ?? undefined;
	if (detected === undefined) detected = browserTabSync() ?? null;
	return detected ?? undefined;
}

/** For tests: a fake, or null for no sharing between tabs. undefined goes back to the browser's. */
export function setTabSync(sync: TabSync | null | undefined) {
	override = sync;
}
