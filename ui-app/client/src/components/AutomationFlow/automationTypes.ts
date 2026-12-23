/**
 * The Automation document, its catalog, a run and a check report, as the core
 * service serves them (`/api/core/automations`, `/api/core/eventRuns/automations`).
 *
 * Everything is optional on purpose: the component draws whatever half-made
 * document it is handed (a draft the agent is still writing, a template with
 * blanks), so nothing here may assume a field is present.
 */

export type NodeType = 'ACTION' | 'WAIT' | 'CHECK' | 'SPLIT' | 'JOIN' | 'END' | 'ASK';

export interface ConditionLeaf {
	field: string;
	operator: string;
	value?: any;
	toValue?: any;
	negate?: boolean;
}

export interface ConditionGroup {
	operator: 'AND' | 'OR';
	conditions: Array<ConditionGroup | ConditionLeaf>;
	negate?: boolean;
}

export type Condition = ConditionGroup | ConditionLeaf;

export interface TriggerRef {
	key: string;
	filter?: ConditionGroup;
	/** The trigger's settings (LZT-3074), by the names its catalog entry's `params` declare. */
	params?: Record<string, any>;
	/**
	 * LZT-3078: how long a run waits for answers to its questions before it finishes as "No
	 * answer" (an ISO period), when the trigger offers it (`CatalogTrigger.finishAfter`).
	 */
	finishAfter?: string;
}

export interface AutomationNode {
	type: NodeType;
	title?: string;
	// ACTION
	action?: string;
	params?: Record<string, any>;
	onFail?: 'STOP' | 'CONTINUE';
	// WAIT
	for?: string;
	until?: string;
	untilEvent?: TriggerRef;
	timeout?: string;
	/** Wait until a time worked out from the run (LZT-3031): a date and time, moved by an offset. */
	untilTime?: UntilTime;
	/** What a WAIT does when its time has already passed: go on now (default) or leave by `missed`. */
	ifPassed?: 'skip' | 'now';
	// CHECK
	condition?: ConditionGroup;
	// ASK (LZT-3075): `action` and `params` as an ACTION's, then the reply it waits for.
	/** What answers the question: the action's catalog `ask` block without `rows`/`rowsFrom`. */
	reply?: AskReply;
	/** One row per quick reply button of the message, in its order; a typed question has one `any` row. */
	rows?: AskRow[];
	/** LZT-3079: the stage the answer reaches; `id` never changes, a rename changes `name` on every question. */
	stage?: AskStage;
	/** LZT-3078: "No answer after": when the reminder runs (an ISO period); else the reply's default. */
	remindAfter?: string;
	[key: string]: any;
}

/** What answers an ASK: the event, and where in its data the question, row, label, text and time are. */
export interface AskReply {
	event?: string;
	question?: string;
	row?: string;
	label?: string;
	text?: string;
	at?: string;
	/** The action's output naming the question (the outbox row). */
	asked?: string;
	/** The event raised when the question is answered. */
	answered?: string;
	/** LZT-3078: the action run once when the question has no answer for `remindAfter`. */
	remind?: string;
	/** LZT-3078: the default "No answer after" (an ISO period). */
	remindAfter?: string;
	/** LZT-3078: the output field that is true when the message was refused at once. */
	failed?: string;
	/** LZT-3078: the status event that says a message failed, and where it names the message. */
	status?: { event?: string; message?: string; field?: string; failed?: string | string[] };
	/** LZT-3078: the action run when the question was not delivered. */
	onFailed?: string;
	/** LZT-3077: the action run the first time a reply is not an answer. */
	notAnswer?: string;
	/** LZT-3077 round 1, retired 22 Dec: a question with buttons got the "Other answer" row. Ignored. */
	other?: boolean;
}

/** A catalog action's `ask` block (LZT-3075): the reply, and where the question's rows come from. */
export interface CatalogAsk extends AskReply {
	rows?: OptionsRef;
	/** The param whose value the rows function is called with (`{<rowsFrom>: value}`). */
	rowsFrom?: string;
}

export interface AskRow {
	id: string;
	/** The button's place in the message (0 based); absent on the typed row. */
	index?: number;
	text: string;
	/** The typed question's one row, "Any answer". */
	any?: boolean;
	/** LZT-3077 round 1, retired 22 Dec: the "Other answer" row. A saved one is dropped on opening. */
	other?: boolean;
}

export interface AskStage {
	id: string;
	name: string;
	counts?: boolean;
}

/** The ASK's link to what follows the question, where the rows that go on meet. */
export const ASK_NEXT_BRANCH = 'next';
/** The typed question's one row. */
export const ANY_ROW = 'any';
export const ANY_ROW_LABEL = 'Any answer';
/** LZT-3077 round 1, retired 22 Dec: the "Other answer" row's id, only to recognise a saved one. */
export const OTHER_ROW = 'other';
/** LZT-3078: the default "No answer after". */
export const DEFAULT_REMIND_AFTER = 'PT30M';

/**
 * A WAIT's `untilTime` (LZT-3031, engine-spec.md): `from` a date and time of the run
 * (`{{trigger.x}}` or `{{steps.<step>.x}}`), moved by `offset` (an ISO period, a leading "-"
 * means before), then set to the clock time `at` ("18:00") on that day, then moved out of the
 * `quiet` hours to their end.
 */
export interface UntilTime {
	from?: string;
	offset?: string;
	at?: string;
	tz?: string;
	quiet?: { from?: string; to?: string };
}

/** The branch a WAIT with `ifPassed: 'skip'` leaves by when its time had already passed. */
export const MISSED_BRANCH = 'missed';

export interface Transition {
	from: string;
	to: string;
	branch?: string;
}

export interface AutomationDoc {
	name?: string;
	title?: string;
	appCode?: string;
	clientCode?: string;
	paused?: boolean;
	isTemplate?: boolean;
	category?: string;
	trigger?: TriggerRef;
	entry?: { subjectPath?: string; oncePerSubject?: boolean };
	exitWhen?: Array<TriggerRef>;
	start?: string;
	nodes?: Record<string, AutomationNode>;
	transitions?: Array<Transition>;
	[key: string]: any;
}

export interface OptionsRef {
	namespace: string;
	name: string;
}

export interface CatalogField {
	name: string;
	label: string;
	type?: string;
	options?: OptionsRef;
	/** The key of a sibling field whose chosen value narrows this field's options. */
	dependsOn?: string;
}

export interface CatalogTrigger {
	key: string;
	title: string;
	sentence: string;
	description?: string;
	category?: string;
	subject?: string;
	subjectPath?: string;
	fields?: Array<CatalogField>;
	/**
	 * Settings the automation picks for this trigger (LZT-3074), kept in `trigger.params` and
	 * picked like an action's params. One with `match` narrows when a run starts.
	 */
	params?: Array<CatalogParam>;
	/** The setting of which only one live automation may hold each value. */
	oneLivePer?: string;
	/** LZT-3078: the default "Finish after ... without an answer"; the panel offers it only when set. */
	finishAfter?: string;
	/** LZT-3081: events that stop every run of this trigger, with the words they end it with. */
	stopWhen?: Array<{ event: string; outcome?: string; words?: string }>;
	/** LZT-3080: what an automation held by this trigger's runs shows. */
	holdsWaiting?: string;
}

export interface CatalogParam {
	name: string;
	label: string;
	type?: string;
	required?: boolean;
	/**
	 * LZT-3082 (a trigger setting): picks one of the automation's own question stages, all of them
	 * or only those that count as qualification stages. The value is the stage's id.
	 */
	stages?: 'counting' | 'all';
	/** LZT-3082: the check's words when this required setting is not picked. */
	requiredMessage?: string;
	/** LZT-3082: the check's words when the picked stage is gone or no longer counts. */
	goneMessage?: string;
	options?: OptionsRef;
	/** A fixed list to pick from (a built-in action's, such as the app's notifications). */
	choices?: PickOption[];
	variables?: boolean;
	/** A trigger setting only (LZT-3074): the event's field the picked value must equal. */
	match?: string;
	/**
	 * An OBJECT param whose keys come from this options function (LZT-3079): one box per key,
	 * the function called with `{<keysFrom>: params[keysFrom]}`.
	 */
	keys?: OptionsRef;
	keysFrom?: string;
}

export interface CatalogOutput {
	name: string;
	label: string;
	type?: string;
	/** Where a condition on this output finds its choices (a stage, a person). */
	options?: OptionsRef;
	/** The name of a sibling output whose value narrows this output's options. */
	dependsOn?: string;
}

export interface CatalogAction {
	key: string;
	title: string;
	sentence: string;
	builtIn?: boolean;
	/** False for an app function the app does not offer to automations (a builder's catalog only). */
	offered?: boolean;
	category?: string;
	params?: Array<CatalogParam>;
	outputs?: Array<CatalogOutput>;
	idempotent?: boolean;
	/** An action that asks a question (LZT-3075): the "Ask a question" step runs it. */
	ask?: CatalogAsk;
}

export interface Catalog {
	appCode?: string;
	triggers?: Array<CatalogTrigger>;
	actions?: Array<CatalogAction>;
}

export type RunStatus = 'RUNNING' | 'WAITING' | 'DONE' | 'FAILED' | 'CANCELLED';

export type RunLogStatus =
	| 'STARTED'
	| 'DONE'
	| 'FAILED'
	| 'WAITING'
	| 'RETRY'
	| 'TIMED_OUT'
	| 'HAPPENED'
	| 'CANCELLED'
	| 'ANSWERED'
	| 'REMINDED'
	| 'NOT_ANSWER'
	| 'HELD'
	| 'RELEASED';

export interface RunLogEntry {
	node?: string;
	status: RunLogStatus | string;
	at?: string | number;
	until?: string | number;
	branch?: string;
	error?: string;
	/** An ASK's answer (LZT-3075), on its ANSWERED line. */
	answer?: string;
}

export interface AutomationRun {
	id?: string;
	automation?: string;
	status?: RunStatus | string;
	subject?: string;
	waits?: Record<string, { kind?: string; until?: string | number }>;
	log?: Array<RunLogEntry>;
	context?: { trigger?: any; steps?: any; answers?: Record<string, any> };
	/** The questions the run asked (LZT-3075), by step. */
	asks?: Record<string, { question?: string; askedAt?: number; answer?: any }>;
	/** Each stage's current name (LZT-3079), from the runs list. */
	stageNames?: Record<string, string>;
	test?: boolean;
	draft?: boolean;
	error?: string;
	/** LZT-3078, LZT-3081: how it ended beyond its status (NO_ANSWER, SEND_FAILED, TAKEN_OVER); `error` words it. */
	outcome?: string;
	/** LZT-3081: who a stop names (the person who took the chat over). */
	by?: string;
	/** LZT-3080: set while the run is held: what it waits for. */
	held?: string;
}

export interface CheckIssue {
	code?: string;
	node?: string;
	message: string;
}

export interface CheckReport {
	ok?: boolean;
	errors?: Array<CheckIssue>;
	warnings?: Array<CheckIssue>;
}

/** An option a picker offers, as an options function answers it. */
export interface PickOption {
	label: string;
	value: any;
}

/** A value a param or a condition may refer to, offered by label in "Insert". */
export interface Variable {
	path: string;
	/** What a sentence shows: "the message was read". */
	label: string;
	/** The step an output comes from, added by pickers to tell two outputs apart. */
	group?: string;
	type?: string;
	options?: OptionsRef;
	/** The path of the sibling variable whose chosen value narrows these options. */
	dependsOn?: string;
}

/** The key the WHEN card is selected under. Never a node key: node keys are `stepN`-like. */
export const TRIGGER_KEY = '__trigger';
