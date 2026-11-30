/**
 * LZT-2818: a click to call whose customer leg never started. TeleCMI rang the agent's browser
 * (the agent's own leg), the browser answered it, and the leg ended before the server ever said the
 * customer's phone rang. The engine now says so:
 * - `endReason: 'notReached'` when the own leg ends that way and this tab's Hang up did not end it,
 *   `agentEnded` when the agent's Hang up did (decision 4: the server is told first with a
 *   `callClientNote` that carries `event: 'agentHangup'`, waited for at most 0.8 s);
 * - the display's `customerRinging` (the server reported RINGING or IN_PROGRESS for the placed
 *   call), `failReason` and `failText` (the reason and text of the server's report).
 * Nothing changes for an incoming call or for a placed call whose customer rang.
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
}

/** The order of what reached the outside: the note function and the phone's hangup. */
let order: string[] = [];

class FakeAdapter {
	listener: (p: any) => void = () => {};
	load = jest.fn(async () => {});
	register = jest.fn(async () => {});
	answer = jest.fn();
	hangup = jest.fn(() => {
		order.push('hangup');
	});
	mute = jest.fn();
	hold = jest.fn();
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

class Browser {
	hidden() {
		return false;
	}
	onVisibility() {}
	title() {
		return 'Deals';
	}
	setTitle() {}
	permission() {
		return 'denied';
	}
	async request() {
		return 'denied';
	}
	notify() {
		return { close() {} };
	}
}

interface Tab {
	session: typeof import('../session');
	adapters: FakeAdapter[];
	calls: Array<{ fn: string; args: any }>;
	call: () => any;
	display: () => any;
}

const NOTE_FN = 'LeadZumpV2.callClientNote';
const MESSAGE = 'The call did not reach the customer. Please try again or use your mobile.';

const writes: Record<string, Array<{ path: string; value: any }>> = {};
const loaded: Tab[] = [];
/** How the note function answers: at once, or never (a slow server). */
let noteHangs = false;

function loadTab(name: string, tabs: FakeTabs): Tab {
	let tab!: Tab;
	writes[name] = [];
	jest.isolateModules(() => {
		jest.doMock('../../../context/StoreContext', () => ({
			setData: (path: string, value: any) => writes[name].push({ path, value }),
		}));
		const registry = require('../registry');
		const session = require('../session');
		const adapters: FakeAdapter[] = [];
		registry.registerCallProvider('fake', () => {
			const a = new FakeAdapter();
			adapters.push(a);
			return a;
		});
		require('../tabs').setTabSync(tabs.forTab(name));
		const sounds = require('../sounds');
		session.useCallSounds(new sounds.CallSounds(() => new QuietOut()));
		const alerts = require('../alerts');
		session.useCallAlerts(new alerts.CallAlerts(() => new Browser()));
		const calls: Array<{ fn: string; args: any }> = [];
		require('../credentials').setCredentialFetcher((fn: string, args: any) => {
			calls.push({ fn, args });
			order.push(`note:${args?.event ?? ''}`);
			return noteHangs ? new Promise(() => {}) : Promise.resolve({ ok: true });
		});
		const last = (path: string) => {
			const w = writes[name].filter(x => x.path === path);
			return w[w.length - 1]?.value;
		};
		tab = {
			session,
			adapters,
			calls,
			call: () => last('Store.call'),
			display: () => last('Store.callDisplay'),
		};
	});
	loaded.push(tab);
	return tab;
}

const settle = async (ms = 0) => {
	await jest.advanceTimersByTimeAsync(ms);
	for (let i = 0; i < 20; i++) await Promise.resolve();
};

async function connect(tab: Tab) {
	const p = tab.session.connect(
		'fake',
		{ user: 'agent', password: 'pw' },
		'Store.call',
		'_global',
		{
			displayPath: 'Store.callDisplay',
			noteFunction: NOTE_FN,
		},
	);
	await settle(500);
	return p;
}

const frame = (tab: Tab, over: Record<string, any>) =>
	tab.session.liveFrame({
		callLogId: 'log-2',
		status: 'INITIATED',
		terminal: false,
		direction: 'outbound',
		at: Date.now(),
		customerDialCode: '91',
		customerPhoneNumber: '9740485795',
		...over,
	} as any);

/** The agent presses Call: Expect, the own leg rings and is answered here, the page tells the id. */
async function placeCall(a: Tab, id = 'log-2') {
	await a.session.expectOutbound(true);
	a.adapters[0].emit({ status: 'ringing', direction: 'inbound', callId: 'leg1' });
	await settle(10);
	expect(a.adapters[0].answer).toHaveBeenCalledWith('leg1');
	a.adapters[0].emit({ status: 'connected', callId: 'leg1' });
	await a.session.expectOutbound(true, id);
	await settle(10);
}

const agentNotes = (t: Tab) =>
	t.calls.filter(c => c.fn === NOTE_FN && c.args?.event === 'agentHangup');

beforeEach(() => {
	jest.useFakeTimers({ now: 1_793_800_000_000 });
	order = [];
	noteHangs = false;
});

afterEach(async () => {
	for (const t of loaded.splice(0)) await t.session.disconnect();
	jest.useRealTimers();
});

describe('LZT-2818: the own leg of a placed call ends before the customer rang', () => {
	test('answered, then ended by the provider with no customer frame: notReached', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await placeCall(a);
		frame(a, {});
		await settle(1_000);
		expect(a.display()).toMatchObject({ phase: 'dialling', customerRinging: false });
		a.adapters[0].emit({ status: 'ended' });
		await settle(10);
		expect(a.call()).toMatchObject({ status: 'ended', endReason: 'notReached' });
		expect(a.display()).toMatchObject({
			phase: 'ended',
			final: true,
			endReason: 'notReached',
			failReason: '',
			failText: '',
		});
		expect(agentNotes(a)).toHaveLength(0);
	});

	test('no server frame at all (the id was never heard): still notReached', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await placeCall(a);
		await settle(1_500);
		a.adapters[0].emit({ status: 'ended' });
		await settle(10);
		expect(a.call().endReason).toBe('notReached');
	});

	test('rejected before it was answered: notReached', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await a.session.expectOutbound(true);
		a.adapters[0].emit({ status: 'ringing', direction: 'inbound', callId: 'leg1' });
		await settle(10);
		a.adapters[0].emit({ status: 'ended' });
		await settle(10);
		expect(a.call()).toMatchObject({ status: 'ended', endReason: 'notReached' });
	});

	test('with a RINGING frame for the call: no reason', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await placeCall(a);
		frame(a, {});
		await settle(2_000);
		frame(a, { status: 'RINGING' });
		await settle(10);
		expect(a.display()).toMatchObject({ phase: 'dialling', customerRinging: true });
		await settle(5_000);
		a.adapters[0].emit({ status: 'ended' });
		await settle(10);
		expect(a.call().status).toBe('ended');
		expect(a.call().endReason).toBeUndefined();
		expect(a.display().endReason).toBe('');
	});

	test('a RINGING frame of another call does not count for this one', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await placeCall(a, 'log-2');
		frame(a, { callLogId: 'log-1', status: 'RINGING' });
		await settle(1_000);
		a.adapters[0].emit({ status: 'ended' });
		await settle(10);
		expect(a.call().endReason).toBe('notReached');
	});

	test('an answered call (IN_PROGRESS) then ended: no reason', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await placeCall(a);
		frame(a, { status: 'IN_PROGRESS' });
		await settle(10_000);
		expect(a.display()).toMatchObject({ phase: 'talking', customerRinging: true });
		a.adapters[0].emit({ status: 'ended' });
		await settle(10);
		expect(a.call().endReason).toBeUndefined();
	});

	test('an incoming call that ends before it was answered: no reason', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		a.adapters[0].emit({ status: 'ringing', direction: 'inbound', callId: 'in1' });
		frame(a, { direction: 'inbound', status: 'RINGING' });
		await settle(1_000);
		expect(a.display().customerRinging).toBe(false);
		a.adapters[0].emit({ status: 'ended' });
		await settle(10);
		expect(a.call().status).toBe('ended');
		expect(a.call().endReason).toBeUndefined();
	});
});

describe('LZT-2818: the agent presses Hang up', () => {
	test('before the customer rang: agentEnded, and the agentHangup note goes first', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await placeCall(a);
		frame(a, {});
		await settle(1_000);
		await a.session.hangup();
		await settle(10);
		expect(a.call()).toMatchObject({ status: 'ended', endReason: 'agentEnded' });
		expect(a.display().endReason).toBe('agentEnded');
		expect(agentNotes(a)).toHaveLength(1);
		expect(agentNotes(a)[0].args).toMatchObject({ callLogId: 'log-2', event: 'agentHangup' });
		expect(typeof agentNotes(a)[0].args.note).toBe('string');
		expect(agentNotes(a)[0].args.note).toContain('agentHangup');
		expect(order).toEqual(['note:agentHangup', 'hangup']);
	});

	test('a slow note holds the hang up for 800 ms at most', async () => {
		noteHangs = true;
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await placeCall(a);
		const done = a.session.hangup();
		await settle(a.session.AGENT_HANGUP_NOTE_WAIT_MS - 50);
		expect(a.adapters[0].hangup).not.toHaveBeenCalled();
		await settle(60);
		await done;
		expect(a.adapters[0].hangup).toHaveBeenCalledWith('leg1');
		expect(a.call()).toMatchObject({ status: 'ended', endReason: 'agentEnded' });
	});

	test('no noteFunction: no note, still agentEnded, and the hang up does not wait', async () => {
		const a = loadTab('A', new FakeTabs());
		const p = a.session.connect(
			'fake',
			{ user: 'agent', password: 'pw' },
			'Store.call',
			'_global',
			{
				displayPath: 'Store.callDisplay',
			},
		);
		await settle(500);
		await p;
		await placeCall(a);
		await a.session.hangup();
		expect(a.adapters[0].hangup).toHaveBeenCalledTimes(1);
		expect(a.calls).toHaveLength(0);
		expect(a.call().endReason).toBe('agentEnded');
	});

	test('the page hangs up a still ringing own leg after a phone error (lzt2049AnswerFailed): notReached, no note', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await a.session.expectOutbound(true);
		a.adapters[0].emit({ status: 'ringing', direction: 'inbound', callId: 'leg1' });
		await a.session.expectOutbound(true, 'log-2');
		frame(a, {});
		await settle(10);
		// The SDK reports an error before it says the leg is answered.
		a.adapters[0].emit({ error: 'call not found' });
		await settle(400);
		await a.session.hangup();
		await settle(10);
		expect(agentNotes(a)).toHaveLength(0);
		expect(a.adapters[0].hangup).toHaveBeenCalledWith('leg1');
		expect(a.call()).toMatchObject({ status: 'ended', endReason: 'notReached' });
	});

	test('after the customer rang: no reason and no note', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await placeCall(a);
		frame(a, { status: 'RINGING' });
		await settle(4_000);
		await a.session.hangup();
		await settle(10);
		expect(a.call().status).toBe('ended');
		expect(a.call().endReason).toBeUndefined();
		expect(agentNotes(a)).toHaveLength(0);
	});

	test('from another tab: the tab holding the phone sends the note and ends it as agentEnded', async () => {
		const tabs = new FakeTabs();
		const a = loadTab('A', tabs);
		const b = loadTab('B', tabs);
		await connect(a);
		await connect(b);
		await placeCall(a);
		frame(a, {});
		await settle(1_000);
		await b.session.hangup();
		await settle(10);
		expect(agentNotes(a)).toHaveLength(1);
		expect(agentNotes(b)).toHaveLength(0);
		expect(a.call()).toMatchObject({ status: 'ended', endReason: 'agentEnded' });
		expect(b.call()).toMatchObject({ status: 'ended', endReason: 'agentEnded' });
	});
});

describe('LZT-2818: the server fails the call (CUSTOMER_NOT_DIALLED)', () => {
	test('the terminal frame gives failReason and failText; its end is notReached, never agentEnded', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await placeCall(a);
		frame(a, {});
		await settle(1_500);
		frame(a, {
			status: 'FAILED',
			terminal: true,
			reason: 'CUSTOMER_NOT_DIALLED',
			message: MESSAGE,
		});
		await settle(10);
		expect(a.session.liveReport()).toMatchObject({
			status: 'FAILED',
			reason: 'CUSTOMER_NOT_DIALLED',
			message: MESSAGE,
		});
		expect(a.display()).toMatchObject({
			phase: 'ended',
			final: true,
			customerRinging: false,
			failReason: 'CUSTOMER_NOT_DIALLED',
			failText: MESSAGE,
		});
		// The page hangs up on the server's end (shell lzt2124EndTimer): that is not the agent's.
		await a.session.hangup();
		await settle(10);
		expect(agentNotes(a)).toHaveLength(0);
		expect(a.call()).toMatchObject({ status: 'ended', endReason: 'notReached' });
		expect(a.display()).toMatchObject({
			endReason: 'notReached',
			failReason: 'CUSTOMER_NOT_DIALLED',
			failText: MESSAGE,
		});
	});

	test('the engine ends the leg on the server end itself: notReached', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await placeCall(a);
		frame(a, {});
		await settle(1_500);
		frame(a, {
			status: 'FAILED',
			terminal: true,
			reason: 'CUSTOMER_NOT_DIALLED',
			message: MESSAGE,
		});
		await settle(a.session.SERVER_END_GRACE_MS + 10);
		expect(a.adapters[0].hangup).toHaveBeenCalledWith('leg1');
		expect(a.call()).toMatchObject({ status: 'ended', endReason: 'notReached' });
		expect(agentNotes(a)).toHaveLength(0);
	});

	test('the reason stays on a repeat of the same status and goes with another status', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await placeCall(a);
		frame(a, {
			status: 'FAILED',
			terminal: true,
			reason: 'CUSTOMER_NOT_DIALLED',
			message: MESSAGE,
		});
		frame(a, { status: 'FAILED', terminal: true, recordingFile: 'rec/1.mp3' });
		expect(a.session.liveReport()).toMatchObject({
			reason: 'CUSTOMER_NOT_DIALLED',
			message: MESSAGE,
			recordingFile: 'rec/1.mp3',
		});
		// A late customer leg record corrected the row.
		frame(a, { status: 'NO_ANSWER', terminal: true });
		expect(a.session.liveReport()?.status).toBe('NO_ANSWER');
		expect(a.session.liveReport()?.reason).toBeUndefined();
		expect(a.session.liveReport()?.message).toBeUndefined();
		await settle(10);
		expect(a.display()).toMatchObject({ failReason: '', failText: '' });
	});

	test('blank or null reason and message are left out', async () => {
		const a = loadTab('A', new FakeTabs());
		frame(a, { status: 'FAILED', terminal: true, reason: '', message: null });
		const r = a.session.liveReport()!;
		expect('reason' in r).toBe(false);
		expect('message' in r).toBe(false);
	});
});

describe('LZT-2818: customerRinging', () => {
	test('false while only the own leg is up, true after RINGING, true while IN_PROGRESS, false at the end', async () => {
		const a = loadTab('A', new FakeTabs());
		await connect(a);
		await a.session.expectOutbound(true);
		a.adapters[0].emit({ status: 'ringing', direction: 'inbound', callId: 'leg1' });
		await settle(10);
		expect(a.display()).toMatchObject({ phase: 'dialling', customerRinging: false });
		a.adapters[0].emit({ status: 'connected', callId: 'leg1' });
		await a.session.expectOutbound(true, 'log-2');
		frame(a, {});
		await settle(1_000);
		expect(a.display()).toMatchObject({ phase: 'dialling', customerRinging: false });
		frame(a, { status: 'RINGING' });
		await settle(10);
		expect(a.display()).toMatchObject({ phase: 'dialling', customerRinging: true });
		frame(a, { status: 'IN_PROGRESS' });
		await settle(10);
		expect(a.display()).toMatchObject({ phase: 'talking', customerRinging: true });
		frame(a, { status: 'COMPLETED', terminal: true, talkDuration: 4 });
		await settle(10);
		expect(a.display()).toMatchObject({ phase: 'ended', customerRinging: false });
	});
});
