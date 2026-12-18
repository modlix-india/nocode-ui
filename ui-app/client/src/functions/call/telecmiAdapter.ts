import { loadScript } from './loadScript';
import {
	CallAdapter,
	CallCredentials,
	CallEndDetail,
	CallStateListener,
	CallStatus,
	EndMark,
} from './types';

/**
 * TeleCMI through its PIOPIY WebRTC web SDK, `@telecmi/piopiyjs` (Apache-2.0). The unscoped
 * `piopiyjs` package is deprecated in its favour. The browser bundle defines the `PIOPIY`
 * global. API and events checked against the package's index.d.ts and README (0.26.6) and
 * https://doc.telecmi.com/piopiy/docs/client-sdk.
 *
 * Credentials: `userId`, `password`, optional `region` (SBC host, default `sbcind.telecmi.com`),
 * `name`, `ringTime` (seconds, default RING_TIME_SECONDS).
 *
 * What the SDK does that this adapter allows for (read from its lib/userAgent.js and
 * lib/session.js, 0.26.6):
 * - with no region it signs in to Singapore (`sbcsg.telecmi.com`), and an empty region from the
 *   server means none, so the India SBC is always passed when none is given (LZT-2165 8c);
 * - it ends an unanswered incoming call after `ringTime` (default 40 s), before TeleCMI's own
 *   no answer wait, so the browser went quiet while the call still rang (LZT-2165 8b);
 * - `logout()` does nothing while the phone is still signing in ("Please login") and the sign in
 *   then completes, and `login()` refuses while an earlier phone is still signed in ("Please
 *   logout before you login") with no `loginFailed`. A phone torn down while signing in is now
 *   signed out when its sign in lands, and a refused login fails at once instead of after the
 *   30 s register timeout;
 * - one incoming call at a time: a second INVITE while a call is up is ended by the SDK before
 *   it reports anything, so call waiting is not possible in the browser (LZT-2169);
 * - `mute()` and `unMute()` refuse silently in some states (an `error` event), so the state is
 *   read back with `onMute()`;
 * - `logout()` is not finished when it returns: the sign out ends with the SDK's `logout` event or
 *   the socket's `disconnected` (either order), and on a socket that is reconnecting it does
 *   nothing ("Please login") while the SDK signs back in by itself. So disconnect waits, bounded
 *   by SIGN_OUT_WAIT_MS, for either signal, and a phone that signs in after it was let go is
 *   signed out by its `login` listener, which is never removed (LZT-2163);
 * - `sendDtmf()` reports a tone it will not send as an `error` event, synchronously: code
 *   SDK_INVALID_DTMF for a bad key, SDK_NOT_SIGNED_IN for "dtmf not allowed" (call not yet
 *   established), "call not found" or "Please login". Every such event during sendDtmf is a
 *   refusal, so a refused key is an error, not a silent no (LZT-2166).
 *
 * The agent's password is read from the credentials inside register and handed to the SDK's
 * login; it is never kept in a field of the adapter (LZT-2162).
 *
 * Who ended a call (LZT-3049): before every terminate() or reject() this adapter does, it notes
 * who asked and why (the end mark), and the SDK's end that follows is reported with that mark.
 * An SDK end with no mark is the far side's (`remote_bye` once the call was answered here, else
 * `remote_cancel`), or `network` when the socket dropped, ICE failed or the media failed during
 * the call. The SDK's `code` and `status` go with it. The SDK keeps its JsSIP session to itself
 * (module scope in lib/userAgent.js and lib/session.js, 0.26.6), so the Reason header or Q.850
 * cause of a far side BYE cannot be read: for a BYE the SDK says only 200 "call ended"; for a
 * call refused or cancelled before it was answered it passes the SIP response's code and reason
 * phrase (for example 486 Busy Here). An SDK end of its own (`hangup` with no mark: its JsSIP
 * no answer timer) is `browser_auto` with the path `sdkLocal`.
 */
export const TELECMI_SDK_URL =
	'https://cdn.jsdelivr.net/npm/@telecmi/piopiyjs@0.26.6/dist/piopiy.min.js';

const ACTIVE_STATUSES: ReadonlyArray<CallStatus> = ['ringing', 'connected'];

/** Always passed when no region is given: the SDK's own default is Singapore. */
export const DEFAULT_REGION = 'sbcind.telecmi.com';

/** Longer than the SDK's 40 s, so TeleCMI's no answer wait, not the browser, ends the ringing. */
export const RING_TIME_SECONDS = 60;

/** The SDK's `error` code for a login while an earlier phone is still signed in. */
const SDK_LOGOUT_FIRST = 1001;

/** The SDK's "Please login": a control, or `logout()`, on a phone that is not signed in. */
const SDK_NOT_SIGNED_IN = 1002;

/** The SDK's `error` code for a DTMF tone it will not send. */
const SDK_INVALID_DTMF = 1005;

/** How long disconnect waits for the SDK to confirm a sign out before it moves on. */
export const SIGN_OUT_WAIT_MS = 3000;

type Piopiy = {
	on(event: string, handler: (data: any) => void): unknown;
	removeAllListeners?(event?: string): unknown;
	login(userId: string, password: string, region?: string): void;
	logout(callback?: (data: any) => void): void;
	call(to: string, options?: Record<string, any>): void;
	answer(): void;
	reject(): void;
	terminate(): void;
	mute(): void;
	unMute(): void;
	onMute?(): boolean;
	hold(): void;
	unHold(): void;
	sendDtmf?(tone: string): void;
};

export interface TelecmiAdapterOptions {
	/** Resolves the PIOPIY constructor. Tests pass a fake. */
	loadSdk?: () => Promise<any>;
}

/**
 * The PIOPIY bundle sets `window.onbeforeunload` when it loads, and that handler ends every call
 * and unregisters the agent. `beforeunload` fires BEFORE the browser asks "Leave site?", so a
 * refresh hung up the call and signed the agent out even when the user then pressed Cancel.
 * The handler is moved to `pagehide`, which fires only when the page really goes away.
 */
let sdkUnload: ((this: any, ev: any) => any) | undefined;
let unloadMoved = false;
/** Run before the SDK's unload handler ends the calls: each adapter notes the end as its own. */
const beforeSdkUnload = new Set<() => void>();

function moveSdkUnloadToPagehide(before: any) {
	if (typeof window === 'undefined') return;
	const now = window.onbeforeunload;
	if (typeof now !== 'function' || now === before) return;
	sdkUnload = now;
	window.onbeforeunload = before ?? null;
	if (unloadMoved) return;
	unloadMoved = true;
	window.addEventListener('pagehide', ev => {
		beforeSdkUnload.forEach(f => {
			try {
				f();
			} catch {
				// Only a mark; the page is going away.
			}
		});
		try {
			sdkUnload?.call(window, ev);
		} catch {
			// The page is going away; nothing more to do.
		}
	});
}

/** Set in the browser (localStorage) to have the SDK log its SIP messages to the console. */
export const DEBUG_KEY = 'modlix.call.debug';

/**
 * The SDK's SIP log (JsSIP) for one agent's browser, to see which side ends a call leg
 * (LZT-2208): `localStorage.setItem('modlix.call.debug', '1')`, then reload. Off by default.
 */
function sdkDebug(): boolean {
	try {
		return typeof localStorage !== 'undefined' && !!localStorage.getItem(DEBUG_KEY);
	} catch {
		return false;
	}
}

function text(v: any): string | undefined {
	if (v === undefined || v === null || v === '') return undefined;
	return String(v);
}

export function createTelecmiAdapter(options: TelecmiAdapterOptions = {}): CallAdapter {
	const loadSdk = options.loadSdk ?? (() => loadScript(TELECMI_SDK_URL, 'PIOPIY'));

	let Ctor: any;
	let sdk: Piopiy | undefined;
	let listener: CallStateListener = () => {};
	let status: CallStatus = 'idle';
	let direction: 'inbound' | 'outbound' | undefined;
	let signingOut = false;
	/** TeleCMI signed this agent out (`sbc_logout`): the SDK's `logout` after it is a real sign out. */
	let signedOutByProvider = false;
	let pendingLogin: { resolve: () => void; reject: (e: Error) => void } | undefined;
	/** Set while sendDtmf runs: the SDK's refusal of that tone, if it reports one at once. */
	let dtmfRefusal: string | undefined;
	let sendingDtmf = false;
	/** `answer()` was called for the call now up, before the SDK confirms it (LZT-2165 8a). */
	let answered = false;
	/** LZT-3049: who this adapter ended the call now up for, set before terminate() or reject(). */
	let endMark: EndMark | undefined;
	/** How the last call ended, until the session reads it (takeEnd) or a new call starts. */
	let lastEnd: CallEndDetail | undefined;
	/** The call now up was answered (the SDK said `answered`). */
	let wasConnected = false;
	/** During the call now up: the socket dropped (until the next sign in), ICE or media failed. */
	let netDown = false;
	let iceDown = false;
	let mediaDown = false;

	const inCall = () => ACTIVE_STATUSES.includes(status);

	const emit: CallStateListener = patch => {
		// A new call starts with no end mark and no failure from the last one.
		if (patch.status && ACTIVE_STATUSES.includes(patch.status) && !inCall()) {
			endMark = undefined;
			lastEnd = undefined;
			wasConnected = false;
			netDown = iceDown = mediaDown = false;
		}
		if (patch.status) status = patch.status;
		if (patch.direction) direction = patch.direction;
		listener(patch);
	};

	beforeSdkUnload.add(() => {
		if (sdk && inCall() && !endMark) endMark = { by: 'browser_auto', path: 'unload' };
	});

	/** How the call now up ended, from the end mark, the failures seen and the SDK's end event. */
	function endDetail(kind: string, d: any): CallEndDetail {
		const code = Number(d?.code);
		const sipCode = Number.isFinite(code) && code > 0 ? code : null;
		const sipReason = text(d?.status) ?? text(d?.reason) ?? '';
		if (endMark) return { by: endMark.by, path: endMark.path ?? '', sipCode, sipReason };
		if (netDown || iceDown || mediaDown) return { by: 'network', path: '', sipCode, sipReason };
		// The SDK's `hangup` is a local end (JsSIP originator local) this adapter did not ask for.
		if (kind === 'hangup') return { by: 'browser_auto', path: 'sdkLocal', sipCode, sipReason };
		return { by: wasConnected ? 'remote_bye' : 'remote_cancel', path: '', sipCode, sipReason };
	}

	const need = (): Piopiy => {
		if (!sdk) throw new Error('TeleCMI is not connected.');
		return sdk;
	};

	function attach(p: Piopiy) {
		// A phone torn down while it was signing in signs out when that sign in lands.
		p.on('login', () => {
			if (sdk !== p) {
				signOutLate(p);
				return;
			}
			if (pendingLogin) {
				pendingLogin.resolve();
				pendingLogin = undefined;
			}
			// Signed in again: the socket is back.
			netDown = false;
			// A re-login after a dropped transport puts a call that is still up back as it was.
			if (!ACTIVE_STATUSES.includes(status)) emit({ status: 'ready', error: undefined });
		});
		const on = (event: string, handler: (d: any) => void) =>
			p.on(event, (d: any) => {
				if (sdk === p) handler(d);
			});
		on('loginFailed', (d: any) => {
			const message = `TeleCMI sign in failed: ${text(d?.status) ?? 'invalid user or password'}`;
			if (pendingLogin) {
				pendingLogin.reject(new Error(message));
				pendingLogin = undefined;
			} else emit({ status: 'error', error: message });
		});
		on('disconnected', () => {
			if (inCall()) netDown = true;
			// The SDK reconnects on its own; until then the agent cannot take calls.
			if (!signingOut && status === 'ready') emit({ status: 'registering' });
		});
		// `connected` is the socket only: the agent can take calls again at the SDK's `login`
		// (REGISTER done), never before (LZT-2731, step 1b).
		on('sbc_logout', (d: any) => {
			signedOutByProvider = true;
			emit({
				status: 'error',
				error: `TeleCMI signed this agent out: ${text(d?.reason) ?? 'signed in elsewhere'}`,
			});
		});
		// A transport drop sends `disconnected`, `logout`, `connected`, `login` in that order and the
		// SDK signs back in by itself, so a `logout` is a sign out (idle) only when this adapter
		// asked for it (signingOut: disconnect has already set idle) or after `sbc_logout`.
		// Otherwise the agent waits in `registering` for the `login`, and a call that is up stays.
		on('logout', () => {
			if (signingOut) return;
			if (signedOutByProvider) emit({ status: 'idle' });
			else if (status === 'ready') emit({ status: 'registering' });
		});

		on('inComingCall', (d: any) => {
			answered = false;
			emit({
				status: 'ringing',
				direction: 'inbound',
				callId: text(d?.call_id),
				from: text(d?.from),
				to: text(d?.to_number),
			});
		});
		on('trying', (d: any) => {
			// Progress of a call the server placed through the agent's login.
			if (d?.call_id) emit({ callId: text(d.call_id) });
		});
		on('ringing', (d: any) => {
			const patch: any = { status: 'ringing' };
			if (d?.call_id) patch.callId = text(d.call_id);
			if (d?.type === 'outbound' || d?.type === 'outgoing') patch.direction = 'outbound';
			else if (d?.type === 'incoming') patch.direction = 'inbound';
			// Keep a ringing call's caller details: the patch carries no from or to.
			if (status === 'ringing') delete patch.status;
			emit(patch);
		});
		on('answered', (d: any) => {
			wasConnected = true;
			const patch: any = { status: 'connected' };
			if (d?.call_id) patch.callId = text(d.call_id);
			emit(patch);
		});
		// One end per call, whichever of the SDK's end events comes first.
		const ended = (kind: string) => (d: any) => {
			answered = false;
			if (!inCall()) return;
			lastEnd = endDetail(kind, d);
			endMark = undefined;
			emit({ status: 'ended' });
		};
		on('ended', ended('ended'));
		on('hangup', ended('hangup'));
		on('missedCall', ended('missedCall'));
		// ICE as the SDK reports it: `disconnected` (it restarts ICE after a grace) until `connected`.
		on('RTC', (d: any) => {
			if (d?.state === 'disconnected' && inCall()) iceDown = true;
			else if (d?.state === 'connected') iceDown = false;
		});
		on('mediaFailed', (d: any) => {
			if (inCall()) mediaDown = true;
			emit({
				error: `Microphone unavailable or not allowed${d?.status ? ': ' + d.status : ''}`,
			});
		});
		// Command errors ("call not found", "already in call"): the call itself goes on.
		on('error', (d: any) => {
			// The SDK refuses a tone inside sendDtmf, before it returns: with SDK_INVALID_DTMF for a
			// bad key, and with SDK_NOT_SIGNED_IN for "dtmf not allowed" (the call is not
			// established), "call not found" or "Please login". Any error while a tone is being
			// sent is that tone's refusal, so the key is never reported as sent.
			if (sendingDtmf) {
				dtmfRefusal = `TeleCMI would not send that key${text(d?.status) ? ': ' + d.status : ''}`;
				return;
			}
			if (Number(d?.code) === SDK_INVALID_DTMF) {
				emit({
					error: `TeleCMI would not send that key${text(d?.status) ? ': ' + d.status : ''}`,
				});
				return;
			}
			if (pendingLogin && Number(d?.code) === SDK_LOGOUT_FIRST) {
				pendingLogin.reject(
					new Error(`TeleCMI sign in failed: ${text(d?.status) ?? 'already signed in'}`),
				);
				pendingLogin = undefined;
				return;
			}
			emit({ error: text(d?.status) ?? 'TeleCMI error' });
		});
	}

	/**
	 * A phone let go that signed in anyway (its sign in was under way, or its socket reconnected):
	 * signed out now. Its listeners go and only this guard stays, for a later sign in.
	 */
	function signOutLate(p: Piopiy) {
		try {
			p.logout();
		} catch {
			// Nothing more can be done for a phone already let go.
		}
		p.removeAllListeners?.();
		p.on('login', () => signOutLate(p));
	}

	/**
	 * Resolves when the SDK says the sign out finished (`logout`, the socket's `disconnected`, or
	 * "Please login": nothing was signed in), or after SIGN_OUT_WAIT_MS. Then only the login guard
	 * stays on the phone.
	 */
	function signedOut(p: Piopiy): Promise<void> {
		return new Promise<void>(resolve => {
			let done = false;
			const finish = () => {
				if (done) return;
				done = true;
				clearTimeout(timer);
				p.removeAllListeners?.();
				p.on('login', () => signOutLate(p));
				resolve();
			};
			const timer = setTimeout(finish, SIGN_OUT_WAIT_MS);
			p.on('logout', finish);
			p.on('disconnected', finish);
			p.on('error', (d: any) => {
				if (Number(d?.code) === SDK_NOT_SIGNED_IN) finish();
			});
		});
	}

	return {
		async load() {
			const before = typeof window === 'undefined' ? undefined : window.onbeforeunload;
			const g = await loadSdk();
			moveSdkUnloadToPagehide(before);
			Ctor = g?.default ?? g;
			if (typeof Ctor !== 'function') throw new Error('The TeleCMI SDK did not load.');
		},

		register(credentials: CallCredentials) {
			const userId = text(credentials?.userId ?? credentials?.user_id);
			const password = text(credentials?.password);
			if (!userId || !password)
				return Promise.reject(new Error('TeleCMI needs userId and password.'));

			const ringTime = Number(credentials.ringTime);
			const p: Piopiy = new Ctor({
				name: credentials.name ?? '',
				debug: sdkDebug(),
				autoplay: true,
				ringTime: ringTime > 0 ? ringTime : RING_TIME_SECONDS,
			});
			sdk = p;
			signingOut = false;
			signedOutByProvider = false;
			answered = false;
			attach(p);
			emit({ status: 'registering' });
			return new Promise<void>((resolve, reject) => {
				pendingLogin = { resolve, reject };
				try {
					p.login(
						userId,
						password,
						text(credentials.region) ?? text(credentials.sbc) ?? DEFAULT_REGION,
					);
				} catch (e: any) {
					pendingLogin = undefined;
					reject(new Error(e?.message ?? 'TeleCMI sign in failed'));
				}
			});
		},

		answer() {
			need().answer();
			// Marked at the press: the SDK's answered event comes later (LZT-2165 8a).
			answered = true;
		},

		hangup() {
			const p = need();
			// Marked by the engine before (markEnd); a hangup with no mark is the agent's.
			endMark = endMark ?? { by: 'agent_click' };
			// An incoming call not answered is rejected; anything else (answered here, even if
			// the SDK has not said so yet) is terminated.
			if (status === 'ringing' && direction === 'inbound' && !answered) p.reject();
			else p.terminate();
		},

		mute(on: boolean) {
			const p = need();
			if (on) p.mute();
			else p.unMute();
			// The SDK refuses with an error event, not a throw: read back what it did.
			const now = typeof p.onMute === 'function' ? p.onMute() : undefined;
			if (typeof now === 'boolean' && now !== on)
				throw new Error(
					on ? 'TeleCMI did not mute the call.' : 'TeleCMI did not unmute the call.',
				);
		},

		hold(on: boolean) {
			const p = need();
			if (on) p.hold();
			else p.unHold();
		},

		sendDtmf(digit: string) {
			const p = need();
			if (!/^[0-9*#]$/.test(digit)) throw new Error(`"${digit}" is not a keypad key.`);
			if (typeof p.sendDtmf !== 'function')
				throw new Error('This TeleCMI SDK cannot send keypad tones.');
			dtmfRefusal = undefined;
			sendingDtmf = true;
			try {
				p.sendDtmf(digit);
			} finally {
				sendingDtmf = false;
			}
			const refused = dtmfRefusal;
			dtmfRefusal = undefined;
			if (refused) throw new Error(refused);
		},

		disconnect() {
			const p = sdk;
			sdk = undefined;
			if (pendingLogin) {
				pendingLogin.reject(new Error('Disconnected before sign in finished.'));
				pendingLogin = undefined;
			}
			if (!p) return Promise.resolve();
			signingOut = true;
			answered = false;
			try {
				if (ACTIVE_STATUSES.includes(status)) {
					endMark = endMark ?? { by: 'browser_auto', path: 'release' };
					p.terminate();
				}
			} catch {
				// No call to end.
			}
			status = 'idle';
			// Listened for before logout: the SDK may confirm inside the call.
			const done = signedOut(p);
			try {
				p.logout();
			} catch {
				// Not signed in: the login listener signs it out if a sign in still lands.
			}
			return done;
		},

		markEnd(mark: EndMark) {
			if (inCall()) endMark = mark;
		},

		takeEnd() {
			const end = lastEnd;
			lastEnd = undefined;
			return end;
		},

		onStateChange(l: CallStateListener) {
			listener = l;
		},
	};
}
