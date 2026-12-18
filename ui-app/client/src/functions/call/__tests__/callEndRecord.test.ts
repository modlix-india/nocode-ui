/**
 * LZT-3049: who ended each browser call and why. The tab holding the phone sends one record per
 * call to Connect's `endFunction`: endedBy (agent_click, browser_auto, remote_bye, remote_cancel,
 * network), endPath for browser_auto, the SDK's code and text, the seconds, the tab it was placed
 * from and when. Each "tab" is its own copy of the session module over a fake lock and channel;
 * the phone is the real TeleCMI adapter over a fake PIOPIY SDK.
 */

export {};

type Listener = (m: any) => void;

class FakeTabs {
	holders = new Map<string, string>();
	channels: Array<{ tab: string; name: string; on: Listener; open: boolean }> = [];

	forTab(tab: string) {
		const self = this;
		return {
			tryLead: async (name: string) => {
				if (self.holders.has(name)) return false;
				self.holders.set(name, tab);
				return true;
			},
			waitLead: () => () => {},
			release: (name: string) => {
				if (self.holders.get(name) === tab) self.holders.delete(name);
			},
			open: (name: string, on: Listener) => {
				const ch = { tab, name, on, open: true };
				self.channels.push(ch);
				return {
					post: (m: any) => {
						const copy = JSON.parse(JSON.stringify(m));
						for (const c of self.channels)
							if (c.open && c.name === name && c !== ch)
								Promise.resolve().then(() => c.on(copy));
					},
					close: () => {
						ch.open = false;
					},
				};
			},
		};
	}

	closeTab(tab: string) {
		for (const c of this.channels) if (c.tab === tab) c.open = false;
		for (const [name, holder] of Array.from(this.holders.entries()))
			if (holder === tab) this.holders.delete(name);
	}

	/** A message from a tab the test plays itself. */
	post(name: string, m: any) {
		for (const c of this.channels) if (c.open && c.name === name) c.on(m);
	}
}

/** The PIOPIY SDK as far as the adapter uses it: an end it does itself fires `hangup` at once. */
class FakePiopiy {
	handlers = new Map<string, Array<(d: any) => void>>();
	login = jest.fn(() => {
		Promise.resolve().then(() => this.fire('login', { code: 200 }));
	});
	logout = jest.fn(() => this.fire('logout', { code: 200 }));
	call = jest.fn();
	answer = jest.fn();
	reject = jest.fn(() => this.fire('hangup', { code: 200, status: 'call hangup' }));
	terminate = jest.fn(() => this.fire('hangup', { code: 200, status: 'call hangup' }));
	mute = jest.fn();
	unMute = jest.fn();
	hold = jest.fn();
	unHold = jest.fn();
	removeAllListeners = jest.fn(() => {
		this.handlers.clear();
	});
	on(event: string, handler: (d: any) => void) {
		this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
		return this;
	}
	fire(event: string, data?: any) {
		this.handlers.get(event)?.forEach(h => h(data));
	}
}

/** A provider that reports nothing of its own (no markEnd, no takeEnd), like Exotel. */
class PlainAdapter {
	listener: (p: any) => void = () => {};
	load = jest.fn(async () => {});
	register = jest.fn(async () => {});
	answer = jest.fn();
	hangup = jest.fn();
	mute = jest.fn();
	disconnect = jest.fn();
	onStateChange(l: any) {
		this.listener = l;
	}
	emit(p: any) {
		this.listener(p);
	}
}

class QuietOut {
	async play() {
		return 'playing';
	}
	stop() {}
	async unlock() {
		return true;
	}
	onUnlocked() {}
	setRingtone() {}
}

interface Tab {
	name: string;
	session: typeof import('../session');
	fns: typeof import('../CallFunctions');
	sdks: FakePiopiy[];
	plain: PlainAdapter[];
	calls: Array<{ fn: string; args: any }>;
}

const END_FN = 'LeadZumpV2.callEndRecord';
const loaded: Tab[] = [];
let fetcherFails = false;
/** What the end function answers (its output event's result), or an error to throw. */
let fetcherAnswer: any = { ok: true, reason: 'SAVED' };
let fetcherError: any;

function loadTab(name: string, tabs: FakeTabs): Tab {
	let tab!: Tab;
	jest.isolateModules(() => {
		jest.doMock('../../../context/StoreContext', () => ({
			setData: () => {},
			getDataFromPath: (path: string) =>
				path === 'LocalStore.AuthToken' ? 'token-1' : undefined,
		}));
		const registry = require('../registry');
		const session = require('../session');
		const fns = require('../CallFunctions');
		const { createTelecmiAdapter } = require('../telecmiAdapter');
		const sdks: FakePiopiy[] = [];
		const plain: PlainAdapter[] = [];
		registry.registerCallProvider('tc', () =>
			createTelecmiAdapter({
				loadSdk: async () =>
					function Ctor() {
						const p = new FakePiopiy();
						sdks.push(p);
						return p;
					},
			}),
		);
		registry.registerCallProvider('plain', () => {
			const a = new PlainAdapter();
			plain.push(a);
			return a;
		});
		require('../tabs').setTabSync(tabs.forTab(name));
		const sounds = require('../sounds');
		session.useCallSounds(new sounds.CallSounds(() => new QuietOut()));
		const alerts = require('../alerts');
		session.useCallAlerts(
			new alerts.CallAlerts(() => ({
				hidden: () => false,
				onVisibility() {},
				title: () => '',
				setTitle() {},
				permission: () => 'denied',
				request: async () => 'denied',
				notify: () => ({ close() {} }),
			})),
		);
		const calls: Array<{ fn: string; args: any }> = [];
		require('../credentials').setCredentialFetcher(async (fn: string, args: any) => {
			calls.push({ fn, args });
			if (fetcherFails) throw new Error('offline');
			if (fetcherError) throw fetcherError;
			return fetcherAnswer;
		});
		tab = { name, session, fns, sdks, plain, calls };
	});
	loaded.push(tab);
	return tab;
}

const settle = async (ms = 0) => {
	await jest.advanceTimersByTimeAsync(ms);
	for (let i = 0; i < 20; i++) await Promise.resolve();
};

async function connect(tab: Tab, extra: Record<string, any> = {}, provider = 'tc') {
	const p = tab.session.connect(
		provider,
		{ userId: '1001_33', password: 'pw' },
		'Store.call',
		'_global',
		{ displayPath: 'Store.callDisplay', endFunction: END_FN, ...extra },
	);
	await settle(500);
	return p;
}

const records = (t: Tab) => t.calls.filter(c => c.fn === END_FN).map(c => c.args);
const sdk = (t: Tab) => t.sdks[t.sdks.length - 1];
const stored = () => JSON.parse(window.localStorage.getItem('modlix.call.endPending') ?? '[]');

const frame = (t: Tab, over: Record<string, any>) =>
	t.session.liveFrame({
		callLogId: 'log-1',
		status: 'RINGING',
		terminal: false,
		direction: 'inbound',
		at: Date.now(),
		...over,
	} as any);

/** An incoming call rings, bound to server call log-1 by its push id. */
async function rings(t: Tab, id = 'log-1') {
	await t.session.expectOutbound(true, id);
	sdk(t).fire('inComingCall', { call_id: 'c1', from: '+919740485795' });
	await settle(0);
}

async function answered(t: Tab, id = 'log-1') {
	await rings(t, id);
	await settle(3_000);
	await t.session.answer();
	sdk(t).fire('answered', { code: 200 });
	await settle(0);
}

beforeEach(() => {
	jest.useFakeTimers({ now: 1_793_800_000_000 });
	fetcherFails = false;
	fetcherAnswer = { ok: true, reason: 'SAVED' };
	fetcherError = undefined;
	Object.defineProperty(window, 'sessionStorage', {
		configurable: true,
		value: { getItem: () => null, setItem() {}, removeItem() {} },
	});
	window.localStorage.clear();
});

afterEach(async () => {
	for (const t of loaded.splice(0)) await t.session.disconnect();
	delete (globalThis as any).fetch;
	jest.useRealTimers();
});

describe('LZT-3049: each end path', () => {
	test('the agent clicks Hangup on an answered call: agent_click, once', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await answered(a);
		await settle(10_000);
		await a.session.hangup();
		await settle(0);
		// The SDK repeats an end and the server's end comes later: still one record.
		sdk(a).fire('ended', { code: 200, status: 'call ended' });
		frame(a, { status: 'COMPLETED', terminal: true });
		await settle(5_000);
		expect(records(a)).toEqual([
			{
				callLogId: 'log-1',
				endedBy: 'agent_click',
				endPath: '',
				endSipCode: 200,
				endSipReason: 'call hangup',
				endSecsDial: 13,
				endSecsAnswer: 10,
				endTab: 'phone',
				endAt: Date.now() - 5_000,
			},
		]);
		// Confirmed by the server: nothing waits in this browser.
		expect(stored()).toEqual([]);
	});

	test('the page gives a ring up (Hangup endPath ringGiveUp): browser_auto ringGiveUp, never answered', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await rings(a);
		await settle(30_000);
		// As the shell's ring give up runs it: UIEngine.Call.Hangup with endPath.
		const out = await (new a.fns.Hangup() as any).internalExecute({
			getArguments: () => new Map<string, any>([['endPath', 'ringGiveUp']]),
		});
		expect(out.allResults()[0].getName()).toBe('output');
		await settle(0);
		expect(sdk(a).reject).toHaveBeenCalled();
		expect(records(a)).toEqual([
			expect.objectContaining({
				callLogId: 'log-1',
				endedBy: 'browser_auto',
				endPath: 'ringGiveUp',
				endSecsDial: 30,
				endSecsAnswer: null,
			}),
		]);
	});

	test('Hangup has an optional endPath that defaults to empty', () => {
		const a = loadTab('S', new FakeTabs());
		const param = new a.fns.Hangup().getSignature().getParameters().get('endPath');
		expect(param!.getSchema().getDefaultValue()).toBe('');
		const fn = new a.fns.Connect().getSignature().getParameters().get('endFunction');
		expect(fn!.getSchema().getDefaultValue()).toBe('');
	});

	test('a ring give up asked in another tab is relayed with its endPath; only the phone tab writes', async () => {
		const tabs = new FakeTabs();
		const a = loadTab('A', tabs);
		await connect(a);
		const b = loadTab('B', tabs);
		await connect(b);
		await rings(a);
		await settle(100);
		await b.session.hangup(undefined, false, 'ringGiveUp');
		await settle(100);
		expect(records(a)).toEqual([
			expect.objectContaining({ endedBy: 'browser_auto', endPath: 'ringGiveUp' }),
		]);
		expect(records(b)).toEqual([]);
	});

	test('the server says the call is over and the phone is silent: browser_auto serverEnd', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await answered(a);
		frame(a, { status: 'IN_PROGRESS' });
		await settle(20_000);
		frame(a, { status: 'COMPLETED', terminal: true });
		await settle(a.session.SERVER_END_GRACE_MS + 10);
		expect(sdk(a).terminate).toHaveBeenCalled();
		expect(records(a)).toEqual([
			expect.objectContaining({
				callLogId: 'log-1',
				endedBy: 'browser_auto',
				endPath: 'serverEnd',
			}),
		]);
	});

	test('the phone moves to another tab during a call: browser_auto tabHealth', async () => {
		const tabs = new FakeTabs();
		const a = loadTab('A', tabs);
		await connect(a, { tabHealth: true });
		await answered(a);
		tabs.post('modlix.call.tc', { t: 'stolen', tab: 'Z' });
		await settle(100);
		expect(records(a)).toEqual([
			expect.objectContaining({ endedBy: 'browser_auto', endPath: 'tabHealth' }),
		]);
	});

	test('a sign out or Disconnect during a call: browser_auto release', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await answered(a);
		await a.session.disconnect();
		await settle(4_000);
		expect(records(a)).toEqual([
			expect.objectContaining({ endedBy: 'browser_auto', endPath: 'release' }),
		]);
	});

	test("the SDK's own end that no one asked for: browser_auto sdkLocal", async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await rings(a);
		sdk(a).fire('hangup', { code: 408, status: 'call hangup' });
		await settle(0);
		expect(records(a)).toEqual([
			expect.objectContaining({
				endedBy: 'browser_auto',
				endPath: 'sdkLocal',
				endSipCode: 408,
			}),
		]);
	});
});

describe('LZT-3049: the far side, or the network', () => {
	test('a BYE after the answer: remote_bye with the SDK code and text', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await answered(a);
		await settle(7_000);
		sdk(a).fire('ended', { code: 200, status: 'call ended' });
		await settle(0);
		expect(records(a)).toEqual([
			expect.objectContaining({
				endedBy: 'remote_bye',
				endPath: '',
				endSipCode: 200,
				endSipReason: 'call ended',
				endSecsAnswer: 7,
			}),
		]);
	});

	test('the caller gives up before the answer: remote_cancel, never answered', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await rings(a);
		await settle(4_000);
		sdk(a).fire('ended', { code: 487, status: 'Request Terminated' });
		await settle(0);
		expect(records(a)).toEqual([
			expect.objectContaining({
				endedBy: 'remote_cancel',
				endSipCode: 487,
				endSipReason: 'Request Terminated',
				endSecsDial: 4,
				endSecsAnswer: null,
			}),
		]);
	});

	test('the socket drops during the call: network', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await answered(a);
		sdk(a).fire('disconnected', { code: 1000 });
		sdk(a).fire('ended', { code: 200, status: 'call ended' });
		await settle(0);
		expect(records(a)).toEqual([expect.objectContaining({ endedBy: 'network' })]);
	});

	test('ICE fails and does not recover: network; recovered ICE then a BYE: remote_bye', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await answered(a);
		sdk(a).fire('RTC', { state: 'disconnected', msg: 'CMI_NET' });
		sdk(a).fire('ended', { code: 200, status: 'call ended' });
		await settle(0);
		await answered(a, 'log-2');
		sdk(a).fire('RTC', { state: 'disconnected', msg: 'CMI_NET' });
		sdk(a).fire('RTC', { state: 'connected', msg: 'CMI_NET' });
		sdk(a).fire('ended', { code: 200, status: 'call ended' });
		await settle(0);
		expect(records(a).map(r => [r.callLogId, r.endedBy])).toEqual([
			['log-1', 'network'],
			['log-2', 'remote_bye'],
		]);
	});

	test('the media fails during the call: network', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await rings(a);
		sdk(a).fire('mediaFailed', { code: 415, status: 'user media failed' });
		sdk(a).fire('hangup', { code: 200, status: 'call hangup' });
		await settle(0);
		expect(records(a)).toEqual([expect.objectContaining({ endedBy: 'network' })]);
	});

	test('a provider that reports nothing of its own: the click, the far side, before and after the answer', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a, {}, 'plain');
		const p = a.plain[0];
		await a.session.expectOutbound(true, 'log-1');
		p.emit({ status: 'ringing', direction: 'inbound', callId: 'c1' });
		p.emit({ status: 'ended' });
		await a.session.expectOutbound(true, 'log-2');
		p.emit({ status: 'ringing', direction: 'inbound', callId: 'c2' });
		p.emit({ status: 'connected' });
		p.emit({ status: 'ended' });
		await a.session.expectOutbound(true, 'log-3');
		p.emit({ status: 'ringing', direction: 'inbound', callId: 'c3' });
		p.emit({ status: 'connected' });
		await a.session.hangup();
		await settle(0);
		expect(records(a).map(r => [r.callLogId, r.endedBy, r.endSipCode])).toEqual([
			['log-1', 'remote_cancel', null],
			['log-2', 'remote_bye', null],
			['log-3', 'agent_click', null],
		]);
	});
});

describe('LZT-3049: the tab it was placed from', () => {
	test('a call placed from another tab: endTab other; from the phone tab: phone', async () => {
		const tabs = new FakeTabs();
		const a = loadTab('A', tabs);
		await connect(a);
		const b = loadTab('B', tabs);
		await connect(b);
		// Placed from B: Expect, the agent's leg rings in A (the phone), then the id.
		await b.session.expectOutbound(true);
		await settle(100);
		sdk(a).fire('inComingCall', { call_id: 'leg1', from: '1001' });
		await settle(100);
		sdk(a).fire('answered', {});
		await b.session.expectOutbound(true, 'placed-b');
		await settle(100);
		sdk(a).fire('ended', { code: 200, status: 'call ended' });
		await settle(100);
		// Placed from A itself.
		await a.session.expectOutbound(true);
		sdk(a).fire('inComingCall', { call_id: 'leg2', from: '1001' });
		await settle(100);
		sdk(a).fire('answered', {});
		await a.session.expectOutbound(true, 'placed-a');
		await settle(100);
		await a.session.hangup();
		await settle(100);
		expect(records(a).map(r => [r.callLogId, r.endTab, r.endedBy])).toEqual([
			['placed-b', 'other', 'remote_bye'],
			['placed-a', 'phone', 'agent_click'],
		]);
		expect(records(b)).toEqual([]);
	});

	test('an own leg refused before the click to call id came: sent with that id', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await a.session.expectOutbound(true);
		sdk(a).fire('inComingCall', { call_id: 'leg1', from: '1001' });
		await settle(100);
		sdk(a).fire('ended', { code: 486, status: 'Busy Here' });
		await settle(100);
		expect(records(a)).toEqual([]);
		await a.session.expectOutbound(true, 'late-id');
		await settle(0);
		expect(records(a)).toEqual([
			expect.objectContaining({
				callLogId: 'late-id',
				endedBy: 'remote_cancel',
				endSipCode: 486,
				endSipReason: 'Busy Here',
			}),
		]);
	});
});

describe('LZT-3049: off, closing and the next load', () => {
	test('endFunction unset: nothing is sent or kept', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a, { endFunction: undefined });
		await answered(a);
		await a.session.hangup();
		sdk(a).fire('ended', { code: 200 });
		await settle(1_000);
		expect(a.calls).toEqual([]);
		expect(stored()).toEqual([]);
	});

	test('the page closes during a call: fetch keepalive with the auth header, kept, sent again on the next load', async () => {
		const tabs = new FakeTabs();
		// The page is gone before the browser answers.
		const fetchFn = jest.fn((_url: string, _init: any) => new Promise(() => {}));
		(globalThis as any).fetch = fetchFn;
		const a = loadTab('A', tabs);
		await connect(a);
		await answered(a);
		await settle(5_000);
		window.dispatchEvent(new Event('pagehide'));
		await settle(0);
		expect(sdk(a).terminate).toHaveBeenCalled();
		expect(a.calls).toEqual([]);
		expect(fetchFn).toHaveBeenCalledTimes(1);
		const [url, init] = fetchFn.mock.calls[0];
		expect(url).toBe('api/core/function/execute/LeadZumpV2/callEndRecord');
		expect(init).toMatchObject({
			method: 'POST',
			keepalive: true,
			headers: { Authorization: 'token-1', 'Content-Type': 'application/json' },
		});
		const body = JSON.parse(init.body);
		expect(body).toMatchObject({
			callLogId: 'log-1',
			endedBy: 'browser_auto',
			endPath: 'unload',
			endTab: 'phone',
			endSecsAnswer: 5,
		});
		expect(stored()).toEqual([body]);

		// The next load of the phone tab sends it again and clears it once confirmed.
		await a.session.disconnect();
		tabs.closeTab('A');
		const a2 = loadTab('A', tabs);
		await connect(a2);
		await settle(0);
		expect(records(a2)).toEqual([body]);
		expect(stored()).toEqual([]);
	});

	test('a send that fails is kept and sent again on the next load', async () => {
		const tabs = new FakeTabs();
		fetcherFails = true;
		const a = loadTab('A', tabs);
		await connect(a);
		await answered(a);
		sdk(a).fire('ended', { code: 200, status: 'call ended' });
		await settle(0);
		expect(records(a)).toHaveLength(1);
		expect(stored()).toEqual(records(a));
		fetcherFails = false;
		await a.session.disconnect();
		tabs.closeTab('A');
		const a2 = loadTab('A', tabs);
		await connect(a2);
		await settle(0);
		expect(records(a2)).toEqual(records(a));
		expect(stored()).toEqual([]);
	});

	test('a tab that does not hold the phone never sends the waiting records', async () => {
		const tabs = new FakeTabs();
		const a = loadTab('A', tabs);
		await connect(a, { endFunction: '' });
		window.localStorage.setItem(
			'modlix.call.endPending',
			JSON.stringify([{ callLogId: 'x', endedBy: 'remote_bye', endAt: Date.now() }]),
		);
		const b = loadTab('B', tabs);
		await connect(b);
		await settle(0);
		expect(records(b)).toEqual([]);
		expect(stored()).toHaveLength(1);
	});
});

describe("LZT-3049: the end function's answer decides whether a record is sent again", () => {
	async function oneRecord() {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await answered(a);
		sdk(a).fire('ended', { code: 200, status: 'call ended' });
		await settle(0);
		expect(records(a)).toHaveLength(1);
		return a;
	}

	test.each([
		['SAVED', true, false],
		['ALREADY_SET', true, false],
		['NOT_FOUND', false, false],
		['NO_CALL', false, false],
		['BAD_ENDED_BY', false, false],
		['NOT_SIGNED_IN', false, true],
	])('%s (ok %s): kept for a resend %s', async (reason, ok, kept) => {
		fetcherAnswer = { ok, reason };
		await oneRecord();
		expect(stored()).toHaveLength(kept ? 1 : 0);
	});

	test.each([
		[503, true],
		[500, true],
		[401, true],
		[404, false],
		[400, false],
	])('an HTTP %s: kept for a resend %s', async (status, kept) => {
		fetcherError = Object.assign(new Error(`HTTP ${status}`), { status });
		await oneRecord();
		expect(stored()).toHaveLength(kept ? 1 : 0);
	});

	test('no answer at all (network): kept', async () => {
		fetcherFails = true;
		await oneRecord();
		expect(stored()).toHaveLength(1);
	});

	test('a NOT_SIGNED_IN record is sent again on the next load and cleared once SAVED', async () => {
		const tabs = new FakeTabs();
		fetcherAnswer = { ok: false, reason: 'NOT_SIGNED_IN' };
		const a = loadTab('A', tabs);
		await connect(a);
		await answered(a);
		sdk(a).fire('ended', { code: 200, status: 'call ended' });
		await settle(0);
		expect(stored()).toHaveLength(1);
		fetcherAnswer = { ok: true, reason: 'SAVED' };
		await a.session.disconnect();
		tabs.closeTab('A');
		const a2 = loadTab('A', tabs);
		await connect(a2);
		await settle(0);
		expect(records(a2)).toEqual(records(a));
		expect(stored()).toEqual([]);
	});

	test.each([
		['SAVED', 200, 0],
		['ALREADY_SET', 200, 0],
		['NOT_SIGNED_IN', 200, 1],
		['', 503, 1],
		['', 403, 0],
	])(
		'on pagehide, the keepalive answer %s (HTTP %s) leaves %s waiting',
		async (reason, status, left) => {
			(globalThis as any).fetch = jest.fn(async () => ({
				ok: status >= 200 && status < 300,
				status,
				json: async () => [
					{ name: 'output', result: { ok: reason !== 'NOT_SIGNED_IN', reason } },
				],
			}));
			const a = loadTab('A', new FakeTabs());
			await connect(a);
			await answered(a);
			window.dispatchEvent(new Event('pagehide'));
			await settle(0);
			expect((globalThis as any).fetch).toHaveBeenCalledTimes(1);
			expect(a.calls).toEqual([]);
			expect(stored()).toHaveLength(left);
		},
	);
});
