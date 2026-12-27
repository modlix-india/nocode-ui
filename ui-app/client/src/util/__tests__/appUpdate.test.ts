/**
 * LZT-3118: an open tab learns that a newer release of its pages is out, the tabs of the app
 * tell each other, and only a Reload asked for reloads, never during a call.
 */
jest.mock('../../context/StoreContext', () => ({
	getDataFromPath: jest.fn(),
	setData: jest.fn(),
}));
jest.mock('../../Engine/pageDefinition', () => jest.fn());

import { createWatch, Deps, MIN_GAP_MS, STALE_TTL_MS, WAIT_FOR_CALL_MS } from '../appUpdate';

type Bus = { tabs: Array<{ id: string; receive: (m: any) => void }>; sent: any[] };

function makeTab(
	bus: Bus,
	id: string,
	opts: {
		loaded?: Record<string, unknown>;
		server?: Record<string, unknown>;
		signedIn?: boolean;
		call?: () => boolean;
		app?: string;
	} = {},
) {
	let clock = 1_000_000;
	const published: any[] = [];
	const reload = jest.fn();
	const asked: string[] = [];
	const server = opts.server ?? {};
	const deps: Deps = {
		appCode: () => opts.app ?? 'leadzumptwo',
		signedIn: () => opts.signedIn ?? true,
		loadedPages: () => new Map(Object.entries(opts.loaded ?? { shell: 60, deal: 7 })),
		serverVersion: async name => {
			asked.push(name);
			const v = server[name];
			if (v instanceof Error) throw v;
			return v;
		},
		publish: s => published.push(s),
		post: m => {
			bus.sent.push({ from: id, ...m });
			for (const t of bus.tabs) if (t.id !== id) t.receive(m);
		},
		reload,
		callUp: opts.call ?? (() => false),
		now: () => clock,
		tabId: id,
	};
	const watch = createWatch(deps);
	bus.tabs.push({ id, receive: watch.receive });
	watch.hello();
	return {
		watch,
		published,
		reload,
		asked,
		last: () => published[published.length - 1],
		tick: (ms: number) => (clock += ms),
		server,
	};
}

const newBus = (): Bus => ({ tabs: [], sent: [] });

describe('the release check', () => {
	it('starts with nothing to report', () => {
		const t = makeTab(newBus(), 'a');
		expect(t.last()).toEqual({ available: false, here: false, pages: [], tabs: 0, at: 0 });
	});

	it('finds nothing while the server holds the same versions', async () => {
		const t = makeTab(newBus(), 'a', { server: { shell: 60, deal: 7 } });
		await t.watch.check(true);
		expect(t.asked).toEqual(['shell', 'deal']);
		expect(t.last().available).toBe(false);
		expect(t.reload).not.toHaveBeenCalled();
	});

	it('marks the tab older when a loaded page has a new version, and never reloads by itself', async () => {
		const t = makeTab(newBus(), 'a', { server: { shell: 61, deal: 7 } });
		await t.watch.check(true);
		expect(t.last()).toMatchObject({ available: true, here: true, pages: ['shell'], tabs: 1 });
		expect(t.last().at).toBeGreaterThan(0);
		expect(t.reload).not.toHaveBeenCalled();
	});

	it('stops asking the server once the tab is found older', async () => {
		const t = makeTab(newBus(), 'a', { server: { shell: 61, deal: 7 } });
		await t.watch.check(true);
		t.asked.length = 0;
		await t.watch.check(true);
		expect(t.asked).toEqual([]);
	});

	it('skips a page the server cannot answer now (offline, refused)', async () => {
		const t = makeTab(newBus(), 'a', { server: { shell: new Error('Network Error') } });
		await t.watch.check(true);
		expect(t.last().available).toBe(false);
	});

	it('does not check when signed out', async () => {
		const t = makeTab(newBus(), 'a', { signedIn: false, server: { shell: 61 } });
		await t.watch.check(true);
		expect(t.asked).toEqual([]);
	});

	it('checks at most once per gap unless forced (the timer forces, visibility does not)', async () => {
		const t = makeTab(newBus(), 'a', { server: { shell: 60, deal: 7 } });
		await t.watch.check();
		await t.watch.check();
		expect(t.asked).toEqual(['shell', 'deal']);
		t.tick(MIN_GAP_MS + 1);
		await t.watch.check();
		expect(t.asked).toHaveLength(4);
	});

	it('tells the other tabs: a fresh tab shows the update an older tab found', async () => {
		const bus = newBus();
		const fresh = makeTab(bus, 'fresh', { server: { shell: 60, deal: 7 } });
		const old = makeTab(bus, 'old', { server: { shell: 61, deal: 7 } });
		await old.watch.check(true);
		expect(fresh.last()).toMatchObject({ available: true, here: false, pages: [], tabs: 1 });
	});

	it("answers a new tab's hello, so a tab opened later learns of the older tab", async () => {
		const bus = newBus();
		const old = makeTab(bus, 'old', { server: { shell: 61 } });
		await old.watch.check(true);
		const later = makeTab(bus, 'later');
		expect(later.last()).toMatchObject({ available: true, here: false, tabs: 1 });
	});

	it('forgets another tab that stops reporting', async () => {
		const bus = newBus();
		const fresh = makeTab(bus, 'fresh');
		const old = makeTab(bus, 'old', { server: { shell: 61 } });
		await old.watch.check(true);
		fresh.tick(STALE_TTL_MS + 1);
		expect(fresh.watch.state().available).toBe(false);
	});

	it('ignores tabs of another app on the same site', async () => {
		const bus = newBus();
		const lz = makeTab(bus, 'lz');
		const other = makeTab(bus, 'cx', { app: 'cxzump', server: { shell: 61 } });
		await other.watch.check(true);
		expect(lz.last().available).toBe(false);
	});

	it('Reload in a fresh tab reloads the older tabs, not itself', async () => {
		const bus = newBus();
		const fresh = makeTab(bus, 'fresh');
		const old = makeTab(bus, 'old', { server: { shell: 61 } });
		await old.watch.check(true);
		fresh.watch.reloadStale();
		expect(old.reload).toHaveBeenCalledTimes(1);
		expect(fresh.reload).not.toHaveBeenCalled();
		// the older tab said it is gone before reloading, so the bar goes away
		expect(fresh.last().available).toBe(false);
	});

	it('Reload in an older tab reloads it', async () => {
		const t = makeTab(newBus(), 'a', { server: { shell: 61 } });
		await t.watch.check(true);
		t.watch.reloadStale();
		expect(t.reload).toHaveBeenCalledTimes(1);
	});

	it('an older tab with a call up reloads only when the call ends', async () => {
		jest.useFakeTimers();
		try {
			let up = true;
			const bus = newBus();
			const fresh = makeTab(bus, 'fresh');
			const phone = makeTab(bus, 'phone', { server: { shell: 61 }, call: () => up });
			await phone.watch.check(true);
			fresh.watch.reloadStale();
			expect(phone.reload).not.toHaveBeenCalled();
			jest.advanceTimersByTime(WAIT_FOR_CALL_MS * 3);
			expect(phone.reload).not.toHaveBeenCalled();
			up = false;
			jest.advanceTimersByTime(WAIT_FOR_CALL_MS);
			expect(phone.reload).toHaveBeenCalledTimes(1);
		} finally {
			jest.useRealTimers();
		}
	});

	it('a tab closing says it is gone', async () => {
		const bus = newBus();
		const fresh = makeTab(bus, 'fresh');
		const old = makeTab(bus, 'old', { server: { shell: 61 } });
		await old.watch.check(true);
		old.watch.leave();
		expect(fresh.last().available).toBe(false);
	});
});
