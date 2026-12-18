/**
 * LZT-3070: TeleCMI accepted a click to call and then sent nothing, so the server closed the call
 * FAILED with reason PROVIDER_NO_RESPONSE. The engine keeps the frame's reason in the live report
 * with the card's words for it, and a later frame of the same call (the real outcome) wins.
 */

const writes: Array<{ path: string; value: any; page: string }> = [];
jest.mock('../../../context/StoreContext', () => ({
	setData: (path: string, value: any, page: string) => writes.push({ path, value, page }),
}));

import { liveReasonText, PROVIDER_NO_RESPONSE } from '../display';

type Session = typeof import('../session');

function freshSession(): Session {
	let s: Session | undefined;
	jest.isolateModules(() => {
		s = require('../session');
	});
	return s!;
}

const NO_WORD_TEXT = 'Call did not go through. TeleCMI did not start the call. Try again.';

function frame(over: Record<string, any>) {
	return {
		callLogId: 'cl-1',
		dealId: 'd-1',
		direction: 'outbound',
		provider: 'TELECMI',
		status: 'FAILED',
		terminal: true,
		at: 1000,
		...over,
	};
}

const lastLive = () => [...writes].reverse().find(w => w.path === 'Store.callLive')?.value;

beforeEach(() => {
	writes.length = 0;
});

describe('LZT-3070: liveReasonText', () => {
	test('PROVIDER_NO_RESPONSE names the provider and asks to try again', () => {
		expect(liveReasonText(PROVIDER_NO_RESPONSE, 'TELECMI')).toBe(NO_WORD_TEXT);
		expect(liveReasonText(PROVIDER_NO_RESPONSE, 'telecmi')).toBe(NO_WORD_TEXT);
		expect(liveReasonText(PROVIDER_NO_RESPONSE, 'EXOTEL')).toBe(
			'Call did not go through. Exotel did not start the call. Try again.',
		);
		expect(liveReasonText(PROVIDER_NO_RESPONSE, undefined)).toBe(
			'Call did not go through. The provider did not start the call. Try again.',
		);
	});

	test('every other reason keeps the card text (the 30 s did not ring path, busy, none)', () => {
		for (const r of ['AGENT_PHONE_NOT_TAKEN', 'BUSY', 'PROVIDER_REFUSED', '', null, undefined])
			expect(liveReasonText(r, 'TELECMI')).toBe('');
	});
});

describe('LZT-3070: the live report carries the reason', () => {
	test('a PROVIDER_NO_RESPONSE close is written with its reason and the card text', () => {
		const s = freshSession();
		s.liveFrame(frame({ reason: PROVIDER_NO_RESPONSE }));
		const w = lastLive();
		expect(w.status).toBe('FAILED');
		expect(w.terminal).toBe(true);
		expect(w.reason).toBe(PROVIDER_NO_RESPONSE);
		expect(w.reasonText).toBe(NO_WORD_TEXT);
		expect(s.liveReport()?.reasonText).toBe(NO_WORD_TEXT);
	});

	test('the agent phone reason (TeleCMI did send something) has no card text of its own', () => {
		const s = freshSession();
		s.liveFrame(frame({ reason: 'AGENT_PHONE_NOT_TAKEN' }));
		const w = lastLive();
		expect(w.reason).toBe('AGENT_PHONE_NOT_TAKEN');
		expect(w.reasonText).toBe('');
	});

	test('a frame without a reason carries none (no stale reason from an earlier frame)', () => {
		const s = freshSession();
		s.liveFrame(frame({ status: 'RINGING', terminal: false }));
		const w = lastLive();
		expect(w.reason).toBeUndefined();
		expect(w.reasonText).toBeUndefined();
	});
});

describe('LZT-3070: a later TeleCMI frame wins over the no response close', () => {
	test('ringing after the close: the call shows ringing, the no response text is gone', () => {
		const s = freshSession();
		s.liveFrame(frame({ reason: PROVIDER_NO_RESPONSE }));
		s.liveFrame(frame({ status: 'RINGING', terminal: false, at: 2000 }));
		const r = s.liveReport()!;
		expect(r.status).toBe('RINGING');
		expect(r.terminal).toBe(false);
		expect(r.reason).toBeUndefined();
		expect(r.reasonText).toBeUndefined();
		expect(lastLive().status).toBe('RINGING');
	});

	test('in progress after the close: the call is live', () => {
		const s = freshSession();
		s.liveFrame(frame({ reason: PROVIDER_NO_RESPONSE }));
		s.liveFrame(frame({ status: 'IN_PROGRESS', terminal: false, at: 3000 }));
		const r = s.liveReport()!;
		expect(r.status).toBe('IN_PROGRESS');
		expect(r.answeredAt).toBe(3000);
	});

	test('the final record after the close: its outcome replaces the failure', () => {
		const s = freshSession();
		s.liveFrame(frame({ reason: PROVIDER_NO_RESPONSE }));
		s.liveFrame(frame({ status: 'COMPLETED', terminal: true, talkDuration: 42, at: 9000 }));
		const r = s.liveReport()!;
		expect(r.status).toBe('COMPLETED');
		expect(r.talkDuration).toBe(42);
		expect(r.reasonText).toBeUndefined();
	});

	test('the same close sent again changes nothing', () => {
		const s = freshSession();
		s.liveFrame(frame({ reason: PROVIDER_NO_RESPONSE }));
		s.liveFrame(frame({ reason: PROVIDER_NO_RESPONSE, at: 5000 }));
		const r = s.liveReport()!;
		expect(r.status).toBe('FAILED');
		expect(r.reasonText).toBe(NO_WORD_TEXT);
		expect(r.at).toBe(1000);
	});

	test('any other end is never walked back by a late ringing frame (unchanged)', () => {
		const s = freshSession();
		s.liveFrame(frame({ reason: 'AGENT_PHONE_NOT_TAKEN' }));
		s.liveFrame(frame({ status: 'RINGING', terminal: false, at: 2000 }));
		const r = s.liveReport()!;
		expect(r.status).toBe('FAILED');
		expect(r.terminal).toBe(true);
		expect(r.reason).toBe('AGENT_PHONE_NOT_TAKEN');
	});
});

describe('LZT-3070: mergeLive', () => {
	test('a new frame of the same call keeps the details but not the reason', () => {
		const s = freshSession();
		const prev = s.mergeLive(undefined, {
			...frame({ reason: PROVIDER_NO_RESPONSE }),
			connectionName: 'tcm',
		} as any);
		expect(prev.reasonText).toBe(NO_WORD_TEXT);
		const next = s.mergeLive(
			prev,
			frame({ status: 'RINGING', terminal: false, at: 2000 }) as any,
		);
		expect(next.connectionName).toBe('tcm');
		expect(next.reason).toBeUndefined();
	});
});
