import {
	AbstractFunction,
	Event,
	EventResult,
	FunctionExecutionParameters,
	FunctionOutput,
	FunctionSignature,
	Parameter,
	Schema,
} from '@fincity/kirun-js';
import { GLOBAL_CONTEXT_NAME, NAMESPACE_UI_ENGINE } from '../../constants';
import { PageStoreExtractor } from '../../context/StoreContext';
import * as session from './session';
import { CallState } from './types';

export const NAMESPACE_CALL = `${NAMESPACE_UI_ENGINE}.Call`;

const EVENTS = new Map([
	Event.eventMapEntry(Event.OUTPUT, new Map([['state', Schema.ofAny('state')]])),
	Event.eventMapEntry(
		Event.ERROR,
		new Map([
			['error', Schema.ofString('error')],
			['state', Schema.ofAny('state')],
		]),
	),
]);

const EVENTS_DOC =
	'## Events\n\n- **output**: The action was accepted\n  - `state` (Any): the call state after it\n- **error**: The action failed; `output` does not fire\n  - `error` (String): why\n  - `state` (Any): the call state, with the same `error`\n\n';

const STATE_DOC =
	'## Call state\n\nWritten, whole, to the `statePath` given to Connect on every change:\n\n- `status`: `idle`, `registering`, `ready`, `ringing`, `connected`, `ended` or `error`\n- `callId`: the provider\'s id for the current call\n- `direction`: `inbound` or `outbound`\n- `from`, `to`: the numbers, when the provider reports them\n- `muted`: true while the microphone is muted\n- `held`: true while the connected call is on hold (see `UIEngine.Call.Hold`)\n- `collapsed`: true while the user keeps the call bar collapsed to its pill; the same in every tab (see `UIEngine.Call.View`)\n- `startedAt`: epoch milliseconds when the call connected\n- `endedAt`: epoch milliseconds when the call ended\n- `endReason`: `pageClosed` when the tab holding the call closed or reloaded (a browser call cannot outlive its page)\n- `otherTab`: true in a tab that only mirrors the call; its audio is in another tab of the site\n- `soundOn`: the user\'s call sounds setting (see `UIEngine.Call.Sound`)\n- `audioBlocked`: true while a ring is due and the browser blocks audio until the user taps the page; show a "Tap to enable sound" control that runs `UIEngine.Call.Sound` with `unlock` true\n- `ringBack`: true while the call here is the leg of a call the user placed and the far end has not answered\n- `away`: true while the agent chose to be away (see `UIEngine.Call.Availability`); the browser phone is signed out and `status` is `idle`\n- `alertsOffer`: true while the user has not answered whether this site may show notifications; the call card can offer \"Allow call alerts\" that runs `UIEngine.Call.Alert` with `allow` true (see Alert). Always true or false, so a page can tell that the engine in this browser has call alerts\n- `error`: the last failure, as text\n\n';

function signature(name: string, parameters: Array<[string, Parameter]>, description: string) {
	return new FunctionSignature(name)
		.setNamespace(NAMESPACE_CALL)
		.setParameters(new Map(parameters))
		.setEvents(EVENTS)
		.setDescription(description);
}

abstract class CallFunction extends AbstractFunction {
	protected abstract run(context: FunctionExecutionParameters): Promise<CallState>;

	protected async internalExecute(context: FunctionExecutionParameters): Promise<FunctionOutput> {
		try {
			const state = await this.run(context);
			return new FunctionOutput([EventResult.outputOf(new Map([['state', state]]))]);
		} catch (error: any) {
			const message = error?.message ?? String(error);
			return new FunctionOutput([
				EventResult.of(
					Event.ERROR,
					new Map<string, any>([
						['error', message],
						['state', session.activeCallState() ?? { status: 'error', error: message }],
					]),
				),
			]);
		}
	}
}

const CONNECT = signature(
	'Connect',
	[
		Parameter.ofEntry('provider', Schema.ofString('provider')),
		Parameter.ofEntry('credentials', Schema.ofAny('credentials')),
		Parameter.ofEntry('statePath', Schema.ofString('statePath')),
		Parameter.ofEntry(
			'credentialsFunction',
			Schema.ofString('credentialsFunction').setDefaultValue(''),
		),
		Parameter.ofEntry('credentialsArgs', Schema.ofAny('credentialsArgs')),
		Parameter.ofEntry('displayPath', Schema.ofString('displayPath').setDefaultValue('')),
		Parameter.ofEntry('sdkFirst', Schema.ofBoolean('sdkFirst').setDefaultValue(false)),
		Parameter.ofEntry('tabHealth', Schema.ofBoolean('tabHealth').setDefaultValue(false)),
		Parameter.ofEntry('noteFunction', Schema.ofString('noteFunction').setDefaultValue('')),
		Parameter.ofEntry('phoneTab', Schema.ofString('phoneTab').setDefaultValue('prefer')),
		Parameter.ofEntry('endFunction', Schema.ofString('endFunction').setDefaultValue('')),
	],
	"Signs the agent in to a calling provider's web SDK so this browser can take and place calls",
).setDocumentation(
	"# UIEngine.Call.Connect\n\nLoads the provider's web SDK (only now, from its CDN), signs the agent in with the credentials and keeps the call state at `statePath`. One connection per browser tab: a second Connect replaces the first, and is refused while a call is in progress. The connection survives navigation between pages.\n\nTabs: the provider keeps one sign in per agent, so only one tab of the site signs in and holds the audio. Every other tab that runs Connect mirrors that tab's call state (with `otherTab: true`) and sends Answer, Mute and Hangup to it; when that tab closes, another one signs in. While a call is up, the tab holding it asks before the page is left or reloaded, ends the call if it is, and after the reload the state shows that call as `ended` with `endReason: pageClosed`. Without Web Locks or BroadcastChannel in the browser every tab signs in on its own.\n\n## Parameters\n\n- **provider** (String, required): `exotel` or `telecmi`\n- **credentialsFunction** (String, recommended): `Namespace.name` of the server function that issues the agent's credential, for example `LeadZumpV2.callAgentCredential`. The engine calls it itself, as the signed in user, only in the tab that signs in and again when another tab takes over, so the credential never passes through the page, a step output or the store. It answers `{ enabled, credential, providerUserId, provider, region, expiresIn }` (or `{ enabled, agentId, password, region }`); `enabled` false fails Connect with `Browser calling is not turned on for this user.` A network failure is asked again up to 3 times, 5 seconds apart\n- **credentialsArgs** (Any, optional): the arguments for `credentialsFunction`\n- **credentials** (Any, required without `credentialsFunction`): the agent's SDK credentials. With `credentialsFunction` only extra settings that are not secret (for example `ringTime`), and the function's answer wins. They are handed to the SDK and never written to the store or to browser storage. Prefer `credentialsFunction`: credentials passed here travel through the page's expressions.\n  - Exotel: `userName`, `secret` (SIP password), `sipdomain`, `domain` (host:port of the WebSocket server), optional `authUser` (defaults to userName), `port` (default 443), `displayName`, `security` (default `wss`)\n  - TeleCMI: `userId`, `password`, optional `region` (the SBC host, for example `sbcind.telecmi.com`; the SDK defaults to `sbcsg.telecmi.com`), `name`, `ringTime` (seconds)\n- **statePath** (String, required): where the call state lives, for example `Store.call`\n- **displayPath** (String, optional, for example `Store.callDisplay`): where the engine writes the call bar's display values, computed once for every tab: `phase` (`off`, `ready`, `away`, `dialling`, `ringing`, `talking`, `held`, `ended`, `error`), `outbound`, `number`, `callId`, `callLogId`, `dealId`, `provider`, `ringStartedAt`, `ringSec`, `ringText`, `talkStartedAt`, `talkSec`, `talkText` (empty until the far end answers), `endedAt`, `final` (the call ended; the clocks are frozen), `endReason`, `connectionName`, `callerId`, `recordingFile`, `muted`, `held`, `otherTab`, `error`. Every field is always present (empty text, 0 or false, never null) and the clocks tick once a second while a call is up. Bind the call bar's labels to it instead of computing them from `statePath` and `UIEngine.Call.Live`'s report. Empty: nothing is written\n- **sdkFirst** (Boolean, optional, default: false): true when the browser phone's own events end an incoming call. The server's report that an incoming call is over then no longer hangs up the browser's leg two seconds later: the phone's end is the end, and the server's report ends the call only when the phone has still not said so 30 seconds after it (a lost hang up). An outgoing call, and the leg of a call the user placed, are unchanged. False or absent: the server's report ends any call a couple of seconds after it, as before\n- **tabHealth** (Boolean, optional, default: false): the tabs check each other (LZT-2762). The tab holding the phone announces itself every 5 seconds and answers a ping; a tab that hears nothing for 12 seconds asks. The state and the display then carry `phoneTab` (`here`, `other`, `stale`), `ownerHealth` (`ok`, `checking`, `stale`, `notSignedIn`), `placeFailed` (`browserNotConnected`) and `retryOffer`. `UIEngine.Call.Expect` from another tab first asks the phone's tab and fails with a clear message when it is not responding or not signed in, so no call is placed against it. A call placed whose browser leg does not ring within 10 seconds signs the phone in again and offers a retry. Run Connect again (Retry) and a phone stuck signing in for 20 seconds or more signs in again. Takeover (on unless `localStorage['modlix.call.takeover'] = 'off'`): a phone tab that stays signed out gives the phone to another tab; Connect again in a tab whose phone tab is not responding asks that tab to give the phone up and, with no answer in 5 seconds, takes it (Web Locks steal) and signs in here; a click to call (`UIEngine.Call.Expect`) whose phone tab does not answer does the same and places the call from this tab. A tab whose phone was taken signs it out when it runs again and follows. `localStorage['modlix.call.tabHealth'] = 'off'` turns it off in one browser. False or absent: unchanged\n- **phoneTab** (String, optional, default: `prefer`): `never` for a page that only controls the phone, for example a deal page: its tab does not take the phone when it opens or when the phone's tab closes, only through Connect again (\"Use this tab\") or a click to call when no other tab has a working phone, and it never takes over the call's sounds. Needs `tabHealth`; without it the tab behaves as `prefer`\n- **noteFunction** (String, optional): `Namespace.name` of the function that stores a diagnostics note on a call row (for example `LeadZumpV2.callClientNote`), sent with `callLogId` and `note` when a placed call's browser leg does not ring and when a call is placed from a tab that does not hold the phone\n- **endFunction** (String, optional): `Namespace.name` of the function that stores how each call ended (for example `LeadZumpV2.callEndRecord`). Once per call, only the tab holding the phone sends it `{ callLogId, endedBy, endPath, endSipCode, endSipReason, endSecsDial, endSecsAnswer, endTab, endAt }`: `endedBy` is `agent_click` (Hangup), `browser_auto` (the engine or the page ended it; `endPath` says how: `serverEnd`, `unload`, `tabHealth`, `release`, `repairSignIn`, `sdkLocal`, or the `endPath` given to Hangup), `remote_bye` (the far side ended an answered call), `remote_cancel` (the far side ended it before it was answered) or `network` (the connection or media failed during it); `endSipCode` and `endSipReason` are the provider's code and text (null and empty when unknown); `endSecsDial` the seconds from ringing here to the end, `endSecsAnswer` from the answer here to the end (null when never answered); `endTab` is `other` for a call placed from another tab, else `phone`; `endAt` epoch milliseconds. A record sent while the page closes goes with fetch keepalive, and every record waits in this browser until the server confirms it, so it is sent again after the next load (the function should ignore a second record for the same call). Empty: nothing is sent\n\nThe answer of Connect (the `state` of its output event, not the stored state) also carries `exactLog: true`, which says this bundle's `UIEngine.Call.Expect` takes `callLogId`; a page keeps it (for example in `Store.callVoip.exactLog`) and passes an id only when it is true.\n\nSign out: the engine signs the phone out by itself when the user signs out in this tab or in another tab of the site, or a different user signs in, even while the phone is still signing in. In the AppBuilder editor nothing signs in and the call controls do nothing.\n\n" +
		EVENTS_DOC +
		STATE_DOC +
		"## Notes\n\n- The SDK and media domains must be allowed in the app's Content Security Policy when the app sets one.\n- Microphone access needs HTTPS and is asked for on the first call.",
);

export class Connect extends CallFunction {
	protected run(context: FunctionExecutionParameters): Promise<CallState> {
		const args = context.getArguments();
		const tve = context.getValuesMap?.()?.get('Page.') as PageStoreExtractor | undefined;
		const credentialsArgs = args?.get('credentialsArgs');
		// `exactLog` marks a bundle whose Expect takes `callLogId` (LZT-2731). It is in this answer
		// only, never in the stored state; an older bundle's answer has none, so a page tells the
		// two apart before it passes an id.
		return session
			.connect(
				args?.get('provider'),
				args?.get('credentials') ?? undefined,
				args?.get('statePath'),
				tve?.getPageName?.() ?? GLOBAL_CONTEXT_NAME,
				{
					credentialsFunction: args?.get('credentialsFunction') || undefined,
					credentialsArgs:
						credentialsArgs && typeof credentialsArgs === 'object'
							? credentialsArgs
							: undefined,
					displayPath: args?.get('displayPath') || undefined,
					sdkFirst: args?.get('sdkFirst') === true || args?.get('sdkFirst') === 'true',
					tabHealth: args?.get('tabHealth') === true || args?.get('tabHealth') === 'true',
					noteFunction: args?.get('noteFunction') || undefined,
					phoneTab: args?.get('phoneTab') === 'never' ? 'never' : 'prefer',
					endFunction: args?.get('endFunction') || undefined,
				},
			)
			.then(state => ({ ...state, exactLog: true }));
	}

	getSignature(): FunctionSignature {
		return CONNECT;
	}
}

const ANSWER = signature(
	'Answer',
	[
		Parameter.ofEntry('callId', Schema.ofString('callId').setDefaultValue('')),
		Parameter.ofEntry('ringBack', Schema.ofBoolean('ringBack').setDefaultValue(false)),
	],
	'Answers the incoming call that is ringing in this browser',
).setDocumentation(
	'# UIEngine.Call.Answer\n\nAnswers the ringing incoming call. Needs a Connect first and a state of `ringing` with direction `inbound`; the state moves to `connected` when the provider confirms. The incoming ring stops when Answer runs.\n\n## Parameters\n\n- **callId** (String, optional): answer only if the ringing call has this id\n- **ringBack** (Boolean, optional, default: false): true when this is the browser leg of a call the user placed (click to call rings the browser first and the page answers it). The ring back then plays, instead of the incoming ring, until the leg is connected (after that the ring back of the network is heard, and `ringBack` stays true until `UIEngine.Call.Sound` with `ringBack` false says the far end answered, or the call ends)\n\n' +
		EVENTS_DOC,
);

export class Answer extends CallFunction {
	protected run(context: FunctionExecutionParameters): Promise<CallState> {
		const args = context.getArguments();
		return session.answer(args?.get('callId') || undefined, args?.get('ringBack') === true);
	}

	getSignature(): FunctionSignature {
		return ANSWER;
	}
}

const HANGUP = signature(
	'Hangup',
	[
		Parameter.ofEntry('callId', Schema.ofString('callId').setDefaultValue('')),
		Parameter.ofEntry('dismiss', Schema.ofBoolean('dismiss').setDefaultValue(false)),
		Parameter.ofEntry('endPath', Schema.ofString('endPath').setDefaultValue('')),
	],
	'Ends the current call, or rejects it while it is still ringing',
).setDocumentation(
	"# UIEngine.Call.Hangup\n\nEnds the connected call, or rejects a ringing one. The state moves to `ended`.\n\n## Parameters\n\n- **callId** (String, optional): hang up only if the current call has this id\n- **dismiss** (Boolean, optional, default: false): true from a Close on the ended call's summary. When the call has ended, the call leaves the state (status `ready`) in every tab of the site, so its summary goes away everywhere and does not come back on another page or after a reload. Nothing is hung up: with `dismiss` a call that is up (a new one that started meanwhile) is left alone\n- **endPath** (String, optional, default: empty): set when the page ends the call by itself rather than on the agent's click, for example `ringGiveUp` when a ring is given up after a wait. The call's end record (Connect's `endFunction`) then says `browser_auto` with this path; empty says `agent_click`\n\n" +
		EVENTS_DOC,
);

export class Hangup extends CallFunction {
	protected run(context: FunctionExecutionParameters): Promise<CallState> {
		const args = context.getArguments();
		const endPath = args?.get('endPath');
		return session.hangup(
			args?.get('callId') || undefined,
			args?.get('dismiss') === true,
			typeof endPath === 'string' ? endPath.trim() : '',
		);
	}

	getSignature(): FunctionSignature {
		return HANGUP;
	}
}

const MUTE = signature(
	'Mute',
	[Parameter.ofEntry('on', Schema.ofBoolean('on').setDefaultValue(true))],
	"Mutes or unmutes the agent's microphone on the connected call",
).setDocumentation(
	'# UIEngine.Call.Mute\n\nMutes (`on` true) or unmutes (`on` false) the microphone on the connected call and sets `muted` in the state.\n\n## Parameters\n\n- **on** (Boolean, optional, default: true)\n\n' +
		EVENTS_DOC,
);

export class Mute extends CallFunction {
	protected run(context: FunctionExecutionParameters): Promise<CallState> {
		return session.mute(context.getArguments()?.get('on') !== false);
	}

	getSignature(): FunctionSignature {
		return MUTE;
	}
}

const HOLD = signature(
	'Hold',
	[Parameter.ofEntry('on', Schema.ofBoolean('on').setDefaultValue(true))],
	'Puts the connected call on hold or takes it off hold',
).setDocumentation(
	"# UIEngine.Call.Hold\n\nPuts the connected call on hold (`on` true) or takes it off hold (`on` false) and sets `held` in the state. While on hold the customer hears the provider's hold music and the agent's microphone is not sent. In a tab that does not hold the call it is sent to the tab that does. Fails when there is no connected call or the provider cannot hold.\n\n## Parameters\n\n- **on** (Boolean, optional, default: true)\n\n" +
		EVENTS_DOC,
);

export class Hold extends CallFunction {
	protected run(context: FunctionExecutionParameters): Promise<CallState> {
		return session.hold(context.getArguments()?.get('on') !== false);
	}

	getSignature(): FunctionSignature {
		return HOLD;
	}
}

const EXPECT = signature(
	'Expect',
	[
		Parameter.ofEntry('on', Schema.ofBoolean('on').setDefaultValue(true)),
		Parameter.ofEntry('callLogId', Schema.ofString('callLogId').setDefaultValue('')),
	],
	'Tells the call engine the page is placing a call, so the agent leg it rings is not an incoming call',
).setDocumentation(
	"# UIEngine.Call.Expect\n\nClick to call rings the agent's own browser first, and the provider's SDK reports that leg as an incoming call. Run Expect with `on` true just before asking the server to place the call: the next call that rings in this browser within 20 seconds is then taken as the agent's own leg. It is marked `direction` outbound with `ringBack` true (a ring back plays, never the incoming ring, and no incoming call card or alert shows), and the tab holding the phone answers it at once, so no other tab has to. Run it with `on` false when placing the call failed. In a tab that does not hold the call it is sent to the tab that does.\n\n## Parameters\n\n- **on** (Boolean, optional, default: true)\n- **callLogId** (String, optional): the server's id of the call this browser call is: the id the click to call server function returned (run Expect again with it once it answers; the first run, before asking the server, stays as it is), or the id in the incoming call's push. The engine then binds the server's reports to exactly that call instead of guessing from the time they arrived, which a missed call left on the page or two calls close together fooled. It only tells the id: the 20 second claim above is not touched. An id waits 30 seconds for its call to ring here; an id told after the call rang binds it when it rang within the last 20 seconds (5 seconds and still ringing for an incoming call). An id that is never reported by the server within 15 seconds of the call coming up is dropped and the engine goes back to the time rule. With `on` false and a `callLogId`, that id is forgotten. Without `callLogId` nothing changes\n\n" +
		EVENTS_DOC,
);

export class Expect extends CallFunction {
	protected run(context: FunctionExecutionParameters): Promise<CallState> {
		return session.expectOutbound(
			context.getArguments()?.get('on') !== false,
			context.getArguments()?.get('callLogId') || undefined,
		);
	}

	getSignature(): FunctionSignature {
		return EXPECT;
	}
}

const VIEW = signature(
	'View',
	[Parameter.ofEntry('collapsed', Schema.ofAny('collapsed'))],
	'Collapses the call bar to its pill or expands it, in every tab of the site',
).setDocumentation(
	"# UIEngine.Call.View\n\nThe user's choice of how the call bar shows: `collapsed` true keeps it as the small pill, false shows it expanded. One choice for the signed in user in this browser: every open tab follows within a moment and a tab opened later starts the same way. The state's `collapsed` carries it, so the page binds the bar to that. Works without a Connect (the choice is then only remembered).\n\n## Parameters\n\n- **collapsed** (Boolean, optional): true to collapse, false to expand; leave empty to keep the choice\n\n" +
		EVENTS_DOC,
);

export class View extends CallFunction {
	protected run(context: FunctionExecutionParameters): Promise<CallState> {
		const collapsed = context.getArguments()?.get('collapsed');
		return Promise.resolve(
			session.setCallView({
				collapsed: typeof collapsed === 'boolean' ? collapsed : undefined,
			}),
		);
	}

	getSignature(): FunctionSignature {
		return VIEW;
	}
}

const SEND_DTMF = signature(
	'SendDTMF',
	[Parameter.ofEntry('digit', Schema.ofString('digit'))],
	'Presses a keypad key on the connected call, to work through the far end menu',
).setDocumentation(
	'# UIEngine.Call.SendDTMF\n\nSends one keypad tone on the connected call, as if the agent pressed a key on a desk phone: menus on the far end ("press 1 for accounts"), extensions, conference PINs. One key per run; for a sequence run it once per key. In a tab that does not hold the call it is sent to the tab that does. A key the provider refuses fires `error`, never `output`.\n\n## Parameters\n\n- **digit** (String, required): one of `0` to `9`, `*` or `#`\n\n' +
		EVENTS_DOC,
);

export class SendDTMF extends CallFunction {
	protected run(context: FunctionExecutionParameters): Promise<CallState> {
		return session.sendDtmf(String(context.getArguments()?.get('digit') ?? ''));
	}

	getSignature(): FunctionSignature {
		return SEND_DTMF;
	}
}

const AVAILABILITY = signature(
	'Availability',
	[Parameter.ofEntry('available', Schema.ofBoolean('available').setDefaultValue(true))],
	"Takes the agent online or away for calls in the browser; away sends calls to the agent's phone",
).setDocumentation(
	"# UIEngine.Call.Availability\n\nAway (`available` false) signs the browser phone out without closing any tab: the provider then rings the agent's phone instead (on TeleCMI the follow me number). Available signs it in again with a fresh credential. The state's `away` is true while away (status `idle`), the same in every tab, and the choice is remembered for the user in this browser, so a reload or a new tab stays away. Refused while a call is up. In a tab that does not hold the phone it is sent to the tab that does. Bind an Away or Available toggle to the state's `away`.\n\n## Parameters\n\n- **available** (Boolean, optional, default: true)\n\n" +
		EVENTS_DOC,
);

export class Availability extends CallFunction {
	protected run(context: FunctionExecutionParameters): Promise<CallState> {
		return session.setAvailability(context.getArguments()?.get('available') !== false);
	}

	getSignature(): FunctionSignature {
		return AVAILABILITY;
	}
}

const DISCONNECT = signature(
	'Disconnect',
	[],
	'Signs the agent out of the calling provider and resets the call state to idle',
).setDocumentation(
	'# UIEngine.Call.Disconnect\n\nSigns out of the provider\'s SDK, releases its connection and writes `{ status: "idle", muted: false }` to the statePath. Does nothing when there is no connection.\n\n' +
		EVENTS_DOC,
);

export class Disconnect extends CallFunction {
	protected run(): Promise<CallState> {
		return session.disconnect();
	}

	getSignature(): FunctionSignature {
		return DISCONNECT;
	}
}

const SOUND = signature(
	'Sound',
	[
		Parameter.ofEntry('on', Schema.ofAny('on')),
		Parameter.ofEntry('unlock', Schema.ofBoolean('unlock').setDefaultValue(false)),
		Parameter.ofEntry('ringBack', Schema.ofAny('ringBack')),
		Parameter.ofEntry('preview', Schema.ofString('preview').setDefaultValue('')),
		Parameter.ofEntry('ringtone', Schema.ofString('ringtone').setDefaultValue('')),
	],
	'Call sounds: turns them on or off for the user, lets the browser play them, or previews a tone',
).setDocumentation(
	"# UIEngine.Call.Sound\n\nThe call engine plays the call sounds by itself, on every page, from the state of the call in this browser: an incoming ring while an incoming call rings (it starts 0.7 s late and stops when Answer runs or the call is answered, declined or ends), a ring back while the browser leg of a call the user placed is being set up (once that leg is connected the ring back of the network plays alone, nothing is generated over it), and a short tone once when a call ends. Only the tab that holds the call plays them, and only for calls the provider rings in this browser: a call routed to a phone never rings here. This function changes how they play.\n\n## Parameters\n\n- **on** (Boolean, optional): true or false turns call sounds on or off for the signed in user, in every tab, remembered in this browser. The call card still shows the call while sounds are off. Leave empty to keep the setting. The state's `soundOn` shows it\n- **unlock** (Boolean, optional, default: false): browsers block audio until the user interacts with the page; while a ring is due and blocked the state has `audioBlocked: true`. Run Sound with `unlock` true from a click (\"Tap to enable sound\") and the ring starts. In a tab that does not hold the call, the call's sounds then play in this tab\n- **ringBack** (Boolean, optional): false when the far end of a call the user placed answered (the ring back stops); true marks the call here as one the user placed. See also Answer's `ringBack`\n- **preview** (String, optional): `incoming`, `ringBack` or `end` plays that tone with no call (`end` once, the others until `stop`); for test pages\n- **ringtone** (String, optional): the URL of the incoming ring file; default `" +
		'/api/files/static/file/SYSTEM/jslib/exotelBundle/ringtone.wav`. When it cannot be played a generated ring plays\n\n' +
		EVENTS_DOC +
		STATE_DOC,
);

export class Sound extends CallFunction {
	protected run(context: FunctionExecutionParameters): Promise<CallState> {
		const args = context.getArguments();
		const bool = (v: any) =>
			v === true || v === 'true' ? true : v === false || v === 'false' ? false : undefined;
		return session.sound({
			on: bool(args?.get('on')),
			unlock: args?.get('unlock') === true,
			ringBack: bool(args?.get('ringBack')),
			preview: args?.get('preview') || undefined,
			ringtone: args?.get('ringtone') || undefined,
		});
	}

	getSignature(): FunctionSignature {
		return SOUND;
	}
}

const ALERT = signature(
	'Alert',
	[
		Parameter.ofEntry('caller', Schema.ofString('caller').setDefaultValue('')),
		Parameter.ofEntry('deal', Schema.ofString('deal').setDefaultValue('')),
		Parameter.ofEntry('allow', Schema.ofAny('allow')),
	],
	'Hidden tab call alerts: tells the engine who is calling, or asks to allow notifications',
).setDocumentation(
	"# UIEngine.Call.Alert\n\nWhile an incoming call rings in this browser and the tab that holds the call is hidden (another tab or app is in front), the call engine blinks that tab's title between `Incoming call: <caller>` and the page's title and, when the user has already allowed notifications for the site, shows a browser notification \"Incoming call\" with the caller and the deal; clicking it brings the tab forward. Both stop when the call is answered, declined or ends, or the tab is shown. Only the tab that holds the call alerts, only for calls the provider rings in this browser (never for a call routed to a phone, never for the leg of a call the user placed), and the engine never asks for permission during a ring. Without caller details the number from the provider is shown. This function adds what only the page knows.\n\n## Parameters\n\n- **caller** (String, optional): the caller's name (or number) for the call ringing now\n- **deal** (String, optional): a line about the caller's deal, for the notification\n- **allow** (Boolean, optional): true from a click (\"Allow call alerts\"): asks the browser to show notifications when the user has not answered yet; the same answer turns push notifications on when the app has them, so that setting does not ask again. false: the user declined. Either way the state's `alertsOffer` turns false for this user in this browser. Leave empty for neither. Inside the Modlix mobile app there are no browser notifications\n\n## Events\n\n- **output**: The action was accepted\n  - `state` (Any): the call state after it; with `allow`, `alertPermission` is the browser's answer: `granted`, `denied`, `default` (the prompt was closed) or `unsupported`\n- **error**: The action failed; `output` does not fire\n  - `error` (String): why\n  - `state` (Any): the call state, with the same `error`\n\n" +
		STATE_DOC,
);

export class Alert extends CallFunction {
	protected run(context: FunctionExecutionParameters): Promise<CallState> {
		const args = context.getArguments();
		const allow = args?.get('allow');
		return session.callAlert({
			caller: args?.get('caller') || undefined,
			deal: args?.get('deal') || undefined,
			allow:
				allow === true || allow === 'true'
					? true
					: allow === false || allow === 'false'
						? false
						: undefined,
		});
	}

	getSignature(): FunctionSignature {
		return ALERT;
	}
}

const LIVE = signature(
	'Live',
	[
		Parameter.ofEntry('callLogId', Schema.ofString('callLogId')),
		Parameter.ofEntry('status', Schema.ofString('status').setDefaultValue('')),
		Parameter.ofEntry('terminal', Schema.ofAny('terminal')),
		Parameter.ofEntry('dealId', Schema.ofString('dealId').setDefaultValue('')),
		Parameter.ofEntry('direction', Schema.ofString('direction').setDefaultValue('')),
		Parameter.ofEntry('talkDuration', Schema.ofAny('talkDuration')),
		Parameter.ofEntry('at', Schema.ofAny('at')),
		Parameter.ofEntry('answeredAt', Schema.ofAny('answeredAt')),
		Parameter.ofEntry('ringDuration', Schema.ofAny('ringDuration')),
		Parameter.ofEntry('connectionName', Schema.ofAny('connectionName')),
		Parameter.ofEntry('callerId', Schema.ofAny('callerId')),
		Parameter.ofEntry('customerDialCode', Schema.ofAny('customerDialCode')),
		Parameter.ofEntry('customerPhoneNumber', Schema.ofAny('customerPhoneNumber')),
		Parameter.ofEntry('recordingFile', Schema.ofAny('recordingFile')),
		Parameter.ofEntry('provider', Schema.ofAny('provider')),
		Parameter.ofEntry('path', Schema.ofString('path').setDefaultValue('Store.callLive')),
	],
	'Shares what the server says about the call (answered, ended) with every open tab of the site',
).setDocumentation(
	"# UIEngine.Call.Live\n\nThe page runs this when its event stream delivers a call status frame from the server. Each tab of the site has its own stream and a background or freshly opened tab can miss a frame, so the tabs disagreed on the call (one in the call, one still dialling). This merges the frame into one report, forwards it to the other tabs and writes the same report, whole, to `path` in every tab. It only moves forward (ringing, in progress, ended): a late or repeated frame never walks the call back. The tab that holds the call also ends its side of a call the server reports as ended, a couple of seconds after the report, when the browser phone has not (an outgoing call the customer ended). Works without a Connect (it then writes to `path` in this tab only).\n\n## Parameters\n\n- **callLogId** (String, required): the server's id of the call; a frame without one is ignored\n- **status** (String): `INITIATED`, `RINGING`, `IN_PROGRESS` or an end status\n- **terminal** (Boolean): true when the call has ended\n- **dealId**, **direction**, **talkDuration**: as the server sent them\n- **at** (Number): epoch milliseconds when this tab received the frame\n- **answeredAt** (Number, optional): epoch milliseconds when the customer answered, when the page knows it (a status read from the server)\n- **ringDuration**, **connectionName**, **callerId**, **customerDialCode**, **customerPhoneNumber**, **recordingFile**, **provider** (optional): what the server knows about the call so far (ring seconds, the line it used, the customer, the stored recording). A frame without one keeps the value already known for that call\n- **path** (String, default `Store.callLive`): where the report is written\n\nThe report written holds `callLogId`, `dealId`, `direction`, `status`, `terminal`, `talkDuration`, `at` (latest frame), `answeredAt` (the first frame that said in progress, 0 until then) and the details above that are known.\n\n" +
		EVENTS_DOC,
);

export class Live extends CallFunction {
	protected async run(context: FunctionExecutionParameters): Promise<CallState> {
		const args = context.getArguments();
		const tve = context.getValuesMap?.()?.get('Page.') as PageStoreExtractor | undefined;
		return session.liveFrame(
			{
				callLogId: args?.get('callLogId') || undefined,
				status: args?.get('status') ?? '',
				terminal: args?.get('terminal'),
				dealId: args?.get('dealId') || undefined,
				direction: args?.get('direction') || undefined,
				talkDuration: args?.get('talkDuration'),
				at: args?.get('at'),
				answeredAt: args?.get('answeredAt'),
				ringDuration: args?.get('ringDuration'),
				connectionName: args?.get('connectionName'),
				callerId: args?.get('callerId'),
				customerDialCode: args?.get('customerDialCode'),
				customerPhoneNumber: args?.get('customerPhoneNumber'),
				recordingFile: args?.get('recordingFile'),
				provider: args?.get('provider'),
			},
			args?.get('path') || undefined,
			tve?.getPageName?.() ?? GLOBAL_CONTEXT_NAME,
		);
	}

	getSignature(): FunctionSignature {
		return LIVE;
	}
}
