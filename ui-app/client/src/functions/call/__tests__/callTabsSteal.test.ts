/**
 * LZT-2869: the browser TabSync over Web Locks. `steal` takes a held lock; the tab it was taken
 * from hears it through its `onLost` (its lock request rejects with AbortError), and a normal
 * release never calls `onLost`. Each "tab" is its own copy of tabs.ts over one fake lock manager.
 */

type Entry = {
	cb: (lock: any) => any;
	resolve: (v: any) => void;
	reject: (e: any) => void;
	stolen?: boolean;
};

class FakeLocks {
	current?: Entry;
	queue: Entry[] = [];

	request(_name: string, opts: any, cb: (lock: any) => any) {
		return new Promise((resolve, reject) => {
			const entry: Entry = { cb, resolve, reject };
			if (opts?.steal) {
				const was = this.current;
				if (was) {
					was.stolen = true;
					was.reject(Object.assign(new Error('stolen'), { name: 'AbortError' }));
				}
				this.grant(entry);
			} else if (this.current) {
				if (opts?.ifAvailable) {
					Promise.resolve(cb(null)).then(resolve, reject);
					return;
				}
				this.queue.push(entry);
				opts?.signal?.addEventListener?.('abort', () => {
					const i = this.queue.indexOf(entry);
					if (i >= 0) {
						this.queue.splice(i, 1);
						reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
					}
				});
			} else this.grant(entry);
		});
	}

	private grant(entry: Entry) {
		this.current = entry;
		Promise.resolve(entry.cb({ name: 'L' })).then(v => {
			if (entry.stolen) return;
			entry.resolve(v);
			if (this.current === entry) this.current = undefined;
			const next = this.queue.shift();
			if (next) this.grant(next);
		});
	}
}

class FakeChannel {
	onmessage: ((e: any) => void) | null = null;
	constructor(public name: string) {}
	postMessage() {}
	close() {}
}

let locks: FakeLocks;

function loadSync() {
	let sync: any;
	jest.isolateModules(() => {
		sync = require('../tabs').getTabSync();
	});
	return sync;
}

const flush = async () => {
	for (let i = 0; i < 20; i++) await Promise.resolve();
};

beforeEach(() => {
	locks = new FakeLocks();
	Object.defineProperty(navigator, 'locks', { configurable: true, value: locks });
	(global as any).BroadcastChannel = FakeChannel;
});

afterEach(() => {
	delete (navigator as any).locks;
	delete (global as any).BroadcastChannel;
});

describe('browser TabSync steal (LZT-2869)', () => {
	test('steal takes a held lock and the old holder hears it once', async () => {
		const a = loadSync();
		const b = loadSync();
		const lostA = jest.fn();
		const lostB = jest.fn();
		expect(await a.tryLead('L', lostA)).toBe(true);
		expect(await b.tryLead('L', lostB)).toBe(false);
		expect(await b.steal('L', lostB)).toBe(true);
		await flush();
		expect(lostA).toHaveBeenCalledTimes(1);
		expect(lostB).not.toHaveBeenCalled();
		// The old holder's release is harmless and does not free the new holder's lock.
		a.release('L');
		await flush();
		expect(await a.tryLead('L')).toBe(false);
		// A normal release never counts as lost.
		b.release('L');
		await flush();
		expect(lostB).not.toHaveBeenCalled();
		expect(await a.tryLead('L')).toBe(true);
	});

	test('a lock got by waiting is also reported when stolen', async () => {
		const a = loadSync();
		const b = loadSync();
		const c = loadSync();
		expect(await a.tryLead('L')).toBe(true);
		const onLead = jest.fn();
		const lostB = jest.fn();
		b.waitLead('L', onLead, lostB);
		a.release('L');
		await flush();
		expect(onLead).toHaveBeenCalledTimes(1);
		expect(await c.steal('L')).toBe(true);
		await flush();
		expect(lostB).toHaveBeenCalledTimes(1);
	});

	test('a wait cancelled before it is granted is not reported as lost', async () => {
		const a = loadSync();
		const b = loadSync();
		expect(await a.tryLead('L')).toBe(true);
		const onLead = jest.fn();
		const lostB = jest.fn();
		const cancel = b.waitLead('L', onLead, lostB);
		cancel();
		await flush();
		a.release('L');
		await flush();
		expect(onLead).not.toHaveBeenCalled();
		expect(lostB).not.toHaveBeenCalled();
	});
});
export {};
