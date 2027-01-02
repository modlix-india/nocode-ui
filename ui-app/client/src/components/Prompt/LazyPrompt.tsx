import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ComponentProps } from '../../types/common';
import {
	PageStoreExtractor,
	UrlDetailsExtractor,
	addListenerAndCallImmediately,
	getDataFromPath,
	getPathFromLocation,
	setData,
	setData as setStoreData,
} from '../../context/StoreContext';
import useDefinition from '../util/useDefinition';
import { processComponentStylePseudoClasses } from '../../util/styleProcessor';
import { HelperComponent } from '../HelperComponents/HelperComponent';
import { SubHelperComponent } from '../HelperComponents/SubHelperComponent';
import { propertiesDefinition, stylePropertiesDefinition } from './promptProperties';
import { useComponentShortcut } from '../../shortcuts/useComponentShortcut';
import { getTranslations } from '../util/getTranslations';
import { runEvent } from '../util/runEvent';
import { flattenUUID } from '../util/uuid';
import { ChatMessage } from './components/ChatMessage';
import { splitReply, type AgentStart } from './replyParts';
import { ThinkingBlock } from './components/ThinkingBlock';
import { WorkSummary } from './components/WorkSummary';
import {
	DEFAULT_ERROR_TEXT,
	DEFAULT_THINKING_TEXT,
	answerStartAfter,
	splitWork,
} from './collapseWork';
import { AgentGroup } from './components/AgentGroup';
import { StepCard } from './components/StepCard';
import {
	StepInfo,
	buildStepRows,
	mergeStepInfo,
	parseStepInfo,
	stopRunningInMessages,
} from './stepCard';
import { ThinkingScope, ThinkingShared } from './thinkingShared';
import {
	ActionBlock,
	applyToolOutcome,
	applyCardResult,
	cardToolUseId,
	ConfirmationAction,
	isAwaitingAnswer,
	markConfirmationExpired,
} from './components/ActionBlock';
import { InputBar } from './components/InputBar';
import { newChatAsked } from './newChatSignal';
import { SessionList, Session } from './components/SessionList';
import { AgentKeeps, keepsThings } from './components/AgentKeeps';
import { CraftCard } from './components/CraftCard';
import { CraftPanel } from './components/CraftPanel';
import type { CraftData } from './components/CraftPanel';
import { CraftRenderer } from './components/CraftRenderer';
import { InlineDataPayload, InlineDataRenderer } from './components/InlineDataRenderer';
import AttachmentThumb from './components/AttachmentThumb';
import { Attachment, splitTurnAttachments, toChatAttachments } from './attachments';
import { SavedNotice } from './components/SavedNotice';
import { SavedObject, isBuilderObject } from './savedNotice';
import { newSteerId, postSteer } from './steer';
import { NOT_SEEN, sessionChange } from './sessionWatch';
import { PendingDraftBar } from './components/PendingDraftBar';
import { LOCAL_STORE_PREFIX, STORE_PREFIX } from '../../constants';
import { personalizationEvent } from '../util/personalization';
import { getHref } from '../util/getHref';
import { PagePreview, type PreviewSurface } from './PagePreview';
import { serialiseActiveData } from './editorContext';
import { readPendingPrompt } from './pendingPrompt';
import { modelListPlace, visibleBand, type ModelListPlace } from './modelListRoom';
import {
	DraftDescriptor,
	applyDraftPatch,
	collectDescriptors,
	draftPayload,
	matchDescriptor,
	snapshotBaseline,
} from './openDrafts';
import { agentBaseUrl, learningBaseUrl, toDraftMode } from './draftMode';
import { LlmEffective, sourceLabel, urlClientCodeOf } from './llmSettings';
import { navigateInApp } from '../util/navigateInApp';
import { startDragShield } from '../../functions/utils';

interface Message {
	id: string;
	role: 'user' | 'assistant';
	content: string;
	toolCalls?: ToolCall[];
	agentSpans?: AgentSpan[];
	attachments?: Attachment[];
	thinking?: string;
	turnNumber?: number;
	feedbackRating?: number; // -1 = thumbs down, 0 = neutral, 1 = thumbs up
	suggestions?: {
		options: Array<{ label: string; value: string }>;
		mode: 'single' | 'multi';
	};
	data?: Array<{ type: string; [k: string]: any }>;
	dataConfirmed?: boolean;
	dataConfirmedMeta?: Record<string, any>;
	craftIds?: string[];
	confirmationActions?: ConfirmationAction[];
	/** How far this reply had got as each sub-agent started, so its card is drawn there. */
	agentStarts?: AgentStart[];
	/**
	 * A steer (a message sent mid-run) that the agent has not acknowledged yet.
	 * Drawn faded: it is on its way to a turn already in progress, and only the
	 * agent can say whether it arrived in time to be read.
	 */
	pending?: boolean;
	/** Collapse Work: where the text written after the last tool begins (the answer). */
	answerFrom?: number;
	/** Collapse Work: the reply failed; its friendly error text is shown instead. */
	failed?: boolean;
	/** Collapse Work: the technical error, drawn inside the folded working. */
	errorDetail?: string;
	/** How long the turn took, from the history's timing receipt. */
	durationMs?: number;
}

interface ToolCall {
	id: string;
	toolName: string;
	displayName: string;
	summary: string;
	success?: boolean;
	isRunning: boolean;
	agentId?: string; // sub-agent that produced this tool call (if any)
	startedAt?: number;
	endedAt?: number;
	updates?: string[]; // accumulated tool_update messages (mini-log)
	/** The plain words the server wrote for this step (stepCard). */
	step?: StepInfo;
	/** ADZ-1998 (Stop Ends Steps): the reply stopped while this step still ran. */
	stopped?: boolean;
	/** A saved turn keeps how long the tool took, since its start and end are gone. */
	durationMs?: number;
	/** The saved turn's own id for the tool, which a `kind: "step"` record names. */
	toolUseId?: string;
}

interface AgentSpan {
	/** The per-spawn key it is stored under, and that its AgentStart names. */
	key: string;
	agentId: string;
	label: string;
	parentId: string;
	parentToolUseId?: string;
	// v5 (2026-05-25): this sub-agent's OWN tool_use_id, used by tool_update
	// routing as the primary key. parentToolUseId is now legacy fallback.
	agentToolUseId?: string;
	status: 'running' | 'success' | 'error';
	startedAt: number;
	endedAt?: number;
	durationMs?: number;
	tokensIn?: number;
	tokensOut?: number;
	stepCount?: number;
	summary?: string;
	toolCalls: ToolCall[];
	thinking?: string;
	statusText?: string; // live progress text from tool_update (e.g. "Analyzing results…")
}

interface TokenUsage {
	input_tokens: number;
	output_tokens: number;
	total_tokens: number;
	context_used: number;
	context_limit: number;
	context_percent: number;
	cache_read_tokens?: number;
	turns: number;
}

// Fallback only — the server sends the real limit with every usage payload
// (CONTEXT_LIMIT_DEFAULT). DeepSeek V4 documents a 1M window; the old 48000
// here dated from the 64K era and made the bar read far fuller than it was.
const DEFAULT_CONTEXT_LIMIT = 1_000_000;

/** "64,228 of 1,000,000 tokens in context" — the absolute numbers behind the bar. */
function formatContextTitle(used: number, limit: number): string {
	return `${used.toLocaleString()} of ${limit.toLocaleString()} tokens in context`;
}

/**
 * Total tokens read across the whole session, and how many of them were served
 * from the provider's prompt cache. The agent re-sends the conversation on every
 * tool round-trip, so the total runs far ahead of the context size — the cache
 * share is what shows that most of those re-reads were cheap.
 */
function formatTokensTitle(total: number, cacheRead?: number): string {
	const base = `${total.toLocaleString()} tokens read this session`;
	if (!cacheRead) return base;
	const pct = total > 0 ? Math.round((cacheRead / total) * 100) : 0;
	return `${base}\n${cacheRead.toLocaleString()} (${pct}%) served from prompt cache`;
}

/**
 * A choice the agent asked with clickable chips that the user has not answered yet, as the session
 * history returns it. The chips arrive once, live, at the end of the reply; without this a reload
 * dropped them and left "still waiting on your folder pick" with nothing to click (2026-10-22).
 */
interface PendingChoice {
	turn?: number;
	question?: string;
	options?: Array<{ label: string; value: string }>;
	/** A question that takes several picks (present_options mode multi) reopens as one. */
	mode?: 'single' | 'multi';
}

/** A new widget joins the message's; a newer list of the agent's files replaces the one before it. */
export function withPayload(
	shown: InlineDataPayload[] | undefined,
	payload: InlineDataPayload,
): InlineDataPayload[] {
	const rest =
		payload.type === 'agent_files'
			? (shown ?? []).filter(p => p.type !== 'agent_files')
			: (shown ?? []);
	return [...rest, payload];
}

export function mapHistoryToMessages(history: any[], pending?: PendingChoice | null): Message[] {
	// Sort by turn_number ascending to guarantee chronological order
	const sorted = [...history].sort((a, b) => (a.turn_number ?? 0) - (b.turn_number ?? 0));
	const msgs: Message[] = [];
	for (let i = 0; i < sorted.length; i++) {
		const h = sorted[i];
		const turnNumber = h.turn_number ?? i + 1;
		const attached = splitTurnAttachments(h.attachments, i);
		if (h.user_instruction) {
			msgs.push({
				id: `hist_user_${i}`,
				role: 'user',
				content: h.user_instruction,
				turnNumber,
				attachments: attached.user,
			});
		}
		if (h.assistant_summary) {
			const toolCalls: ToolCall[] = [];
			let durationMs: number | undefined;
			let answerFrom: number | undefined;
			if (h.tool_calls_json) {
				try {
					const parsed = JSON.parse(h.tool_calls_json);
					for (const tc of parsed) {
						// The turn's timing receipt, not a tool: kept as the turn's duration,
						// and where the answer begins (Collapse Work folds the text before it).
						if (tc?.kind === 'timing') {
							if (typeof tc.ms === 'number') durationMs = tc.ms;
							if (typeof tc.answer_from === 'number') answerFrom = tc.answer_from;
							continue;
						}
						// A step record (stepCard): the plain words for a tool that was
						// saved with the turn. It rides on the tool's own entry (`step`),
						// or, as its own record, names the tool by `tool_use_id`.
						if (tc?.kind === 'step') {
							const info = parseStepInfo(tc.step ?? tc);
							const owner = toolCalls.find(t => t.toolUseId === tc.tool_use_id);
							if (owner) {
								owner.step = mergeStepInfo(owner.step, info);
								continue;
							}
						}
						toolCalls.push({
							id: `hist_tc_${i}_${toolCalls.length}`,
							toolName: tc.tool ?? 'unknown',
							displayName: tc.display_name || tc.tool || 'unknown',
							summary: tc.summary ?? '',
							success: tc.success,
							isRunning: false,
							toolUseId: tc.tool_use_id,
							step: parseStepInfo(tc.step),
							...(typeof tc.ms === 'number' ? { durationMs: tc.ms } : {}),
						});
					}
				} catch {
					// Skip unparseable tool_calls_json
				}
			}
			msgs.push({
				id: `hist_asst_${i}`,
				role: 'assistant',
				content: h.assistant_summary,
				toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
				...(durationMs !== undefined ? { durationMs } : {}),
				...(answerFrom !== undefined ? { answerFrom } : {}),
				turnNumber,
				feedbackRating: h.feedback_rating,
				attachments: attached.assistant,
				...(h.data?.length ? { data: h.data } : {}),
			});
		}
	}
	const last = msgs[msgs.length - 1];
	if (
		pending?.options?.length &&
		last?.role === 'assistant' &&
		(pending.turn === undefined || pending.turn === last.turnNumber)
	) {
		last.suggestions = {
			options: pending.options,
			mode: pending.mode === 'multi' ? 'multi' : 'single',
		};
	}
	return msgs;
}

/**
 * Edit on a sent message (LZT-2877) works on whole turns: a steer joined a turn
 * that was already running, and cutting the chat back to it would also drop the
 * message that turn opened with. So a steer gets no Edit, queued or read.
 */
export function canEditMessage(msg: Pick<Message, 'id' | 'role' | 'pending'>): boolean {
	return msg.role === 'user' && !msg.pending && !msg.id.startsWith('steer_');
}

/**
 * The server turn a user message opened, for Edit. A reopened chat has it on the
 * message; a message sent here gets it only on its reply (the `feedback_request`
 * at the end of the turn), which comes straight after it. Undefined when neither
 * says (the reply failed, or never came).
 */
export function editTurnOf(messages: Message[], messageId: string): number | undefined {
	const idx = messages.findIndex(m => m.id === messageId);
	if (idx < 0) return undefined;
	const msg = messages[idx];
	if (msg.turnNumber !== undefined) return msg.turnNumber;
	const next = messages[idx + 1];
	return next?.role === 'assistant' ? next.turnNumber : undefined;
}

interface SSEEventContext {
	assistantMsgId: string;
	currentText: string;
	toolCalls: Map<string, ToolCall>;
	agentSpans: Map<string, AgentSpan>;
	setText: (t: string) => void;
	setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
	setSessionId: (id: string | null) => void;
	setUsage: React.Dispatch<React.SetStateAction<TokenUsage | null>>;
	showToolCalls: boolean;
	/** Collapse Work: keep where the answer starts, and fold errors into the working. */
	collapseWork?: boolean;
	setFeedbackTurn: (turn: { sessionId: string; turnNumber: number }) => void;
	setCrafts: React.Dispatch<React.SetStateAction<Map<string, CraftData>>>;
	setActiveCraftId: React.Dispatch<React.SetStateAction<string | null>>;
	onComplete?: string;
	completeBindingPath?: string;
	props: Readonly<ComponentProps>;
	runEvent: any;
	/** Apply a change the agent held in an open draft instead of saving. */
	onDraftPatch: (data: any) => void;
	/** A write that really did save, so anything showing that object is stale. */
	onObjectChanged: (data: any) => void;
	/**
	 * These events are being seen for the second time: the server is replaying
	 * a turn we reattached to (see the AI service's run_manager). Everything
	 * that merely describes the turn is applied again, which is how the message
	 * gets rebuilt; anything that acts on the world outside this chat is not,
	 * because it already happened when the events first went out.
	 */
	replaying: boolean;
	/** Note that a tool ran, so the next text starts a new paragraph. */
	markToolRan?: () => void;
	/** Whether a tool ran since the last text arrived; reading it clears it. */
	takeToolRan?: () => boolean;
}

// Helper: update the assistant message with current toolCalls + agentSpans state.
function flushMessageState(ctx: SSEEventContext) {
	const flatToolCalls = Array.from(ctx.toolCalls.values());
	const spans = Array.from(ctx.agentSpans.values());
	ctx.setMessages(prev =>
		prev.map(m =>
			m.id === ctx.assistantMsgId ? { ...m, toolCalls: flatToolCalls, agentSpans: spans } : m,
		),
	);
}

// Spans are keyed by their unique per-spawn id (agent_tool_use_id), so one
// agent can hold several spans in a single turn (e.g. an orchestrator retry
// after a refused run). Events that carry only agent_id route to that agent's
// latest span, preferring one still running.
function spanForAgent(ctx: SSEEventContext, agentId?: string): AgentSpan | undefined {
	if (!agentId) return undefined;
	let latest: AgentSpan | undefined;
	let latestRunning: AgentSpan | undefined;
	for (const span of ctx.agentSpans.values()) {
		if (span.agentId !== agentId) continue;
		latest = span;
		if (span.status === 'running') latestRunning = span;
	}
	return latestRunning ?? latest;
}

// The orchestrator's own tool rows: a sub-agent's tools render inside its card,
// and the tool that spawned an agent is replaced by that card.
function orchestratorToolCalls(msg: Message): ToolCall[] {
	const hidden = new Set<string>();
	for (const sp of msg.agentSpans ?? []) {
		for (const tc of sp.toolCalls) hidden.add(tc.id);
		if (sp.parentToolUseId) hidden.add(sp.parentToolUseId);
	}
	return (msg.toolCalls ?? []).filter(tc => !hidden.has(tc.id));
}

function processSSEEvent(eventType: string, data: any, ctx: SSEEventContext) {
	switch (eventType) {
		case 'text': {
			// Text on either side of a tool call arrives as one stream, so "I'll read it
			// first." and the answer after the read would run together with no space.
			const incoming: string = data.text ?? '';
			const afterTool = ctx.takeToolRan?.() ?? false;
			const gap =
				afterTool &&
				ctx.currentText &&
				!/\s$/.test(ctx.currentText) &&
				!/^\s/.test(incoming)
					? '\n\n'
					: '';
			const newText = ctx.currentText + gap + incoming;
			ctx.setText(newText);
			// Collapse Work draws the text after the last tool as the answer and
			// folds the rest away. Blank text after a tool leaves the next text to
			// start the answer.
			const answerFrom = ctx.collapseWork
				? answerStartAfter(ctx.currentText + gap, incoming, afterTool)
				: undefined;
			if (ctx.collapseWork && afterTool && answerFrom === undefined) ctx.markToolRan?.();
			ctx.setMessages(prev =>
				prev.map(m =>
					m.id === ctx.assistantMsgId
						? {
								...m,
								content: newText,
								...(answerFrom !== undefined ? { answerFrom } : {}),
							}
						: m,
				),
			);
			break;
		}
		case 'thinking': {
			const agentId = data.agent_id;
			const span = spanForAgent(ctx, agentId);
			if (span) {
				span.thinking = (span.thinking ?? '') + (data.text ?? '');
				flushMessageState(ctx);
			} else {
				ctx.setMessages(prev =>
					prev.map(m =>
						m.id === ctx.assistantMsgId
							? { ...m, thinking: (m.thinking ?? '') + (data.text ?? '') }
							: m,
					),
				);
			}
			break;
		}
		case 'agent_started': {
			const agentId = data.agent_id;
			if (!agentId) break;
			// Key by the per-spawn id, NOT agent_id: the same agent may run
			// twice in one turn, and keying by agent_id clobbered the first
			// span (its card vanished and its spawn tool row un-suppressed).
			const spanKey = data.agent_tool_use_id || data.parent_tool_use_id || agentId;
			ctx.agentSpans.set(spanKey, {
				key: spanKey,
				agentId,
				label: data.label ?? agentId,
				parentId: data.parent_id ?? 'root',
				parentToolUseId: data.parent_tool_use_id || undefined,
				agentToolUseId: data.agent_tool_use_id || undefined,
				status: 'running',
				startedAt: Date.now(),
				toolCalls: [],
			});
			flushMessageState(ctx);
			// Recorded so the text written before this card is drawn above it.
			ctx.setMessages(prev =>
				prev.map(m =>
					m.id === ctx.assistantMsgId
						? {
								...m,
								agentStarts: [
									...(m.agentStarts ?? []),
									{
										spanKey,
										contentLength: m.content.length,
										thinkingLength: (m.thinking ?? '').length,
									},
								],
							}
						: m,
				),
			);
			break;
		}
		case 'agent_finished': {
			const agentId = data.agent_id;
			const span = spanForAgent(ctx, agentId);
			if (span) {
				span.status = data.status === 'error' ? 'error' : 'success';
				span.endedAt = Date.now();
				// || not ??: a backend that omits duration sends 0, which must
				// fall back to the measured elapsed time (the "0s" card bug).
				span.durationMs = data.duration_ms || span.endedAt - span.startedAt;
				span.tokensIn = data.tokens_in ?? 0;
				span.tokensOut = data.tokens_out ?? 0;
				span.stepCount = data.step_count ?? span.toolCalls.length;
				span.summary = data.summary ?? '';
				// v5 (2026-05-25): clear lingering statusText only when a summary
				// is present. If summary is empty (error / no-result), keep the last
				// statusText so the row still reads as informative on its final state.
				if (span.summary) span.statusText = undefined;
				flushMessageState(ctx);
			}
			break;
		}
		case 'agent_usage': {
			const agentId = data.agent_id;
			const span = spanForAgent(ctx, agentId);
			if (span) {
				span.tokensIn = data.tokens_in ?? span.tokensIn;
				span.tokensOut = data.tokens_out ?? span.tokensOut;
				flushMessageState(ctx);
			}
			break;
		}
		case 'tool_start': {
			ctx.markToolRan?.();
			if (!ctx.showToolCalls) break;
			const agentId = data.agent_id;
			const tc: ToolCall = {
				id: data.tool_use_id ?? `tc_${Date.now()}`,
				toolName: data.tool_name ?? 'unknown',
				displayName: data.display_name || data.tool_name || 'unknown',
				summary: '',
				isRunning: true,
				agentId,
				startedAt: Date.now(),
				step: parseStepInfo(data.step),
			};
			ctx.toolCalls.set(tc.id, tc);
			// If this tool belongs to a known sub-agent span, also nest it there.
			const span = spanForAgent(ctx, agentId);
			if (span) span.toolCalls.push(tc);
			flushMessageState(ctx);
			break;
		}
		case 'tool_update': {
			if (!ctx.showToolCalls) break;
			const tuId = data.tool_use_id ?? '';
			const msg = data.message ?? '';
			// spans win over the direct tool match — legacy updates carry the
			// SPAWN tool's tuid (also a running toolCall, rendered suppressed).
			// agent's own tuid (v5) checked before legacy spawn tuid.
			const spanFor = (field: 'agentToolUseId' | 'parentToolUseId') => {
				for (const [, span] of ctx.agentSpans) {
					if (span.status === 'running' && span[field] && span[field] === tuId)
						return span;
				}
				return undefined;
			};
			let span = spanFor('agentToolUseId');
			if (!span) {
				span = spanFor('parentToolUseId');
				if (span && !(window as any).__promptLegacyRouteWarned) {
					(window as any).__promptLegacyRouteWarned = true;
					// eslint-disable-next-line no-console
					console.debug(
						'[prompt] tool_update routed via legacy parentToolUseId (pre-v5 backend)',
					);
				}
			}
			if (span) {
				span.statusText = msg;
				flushMessageState(ctx);
				break;
			}
			const tuTc = ctx.toolCalls.get(tuId);
			if (tuTc && tuTc.isRunning) {
				if (!tuTc.updates) tuTc.updates = [];
				tuTc.updates.push(msg);
				flushMessageState(ctx);
			}
			break;
		}
		case 'tool_result': {
			const tcId = data.tool_use_id ?? '';
			// An approval card shows what the run really did with its tool: done,
			// failed, denied or expired. Never the click alone (LZ-828). Runs even
			// when tool rows are hidden: the card is always shown.
			if (tcId) {
				ctx.setMessages(prev =>
					applyToolOutcome(prev, tcId, data.success, data.summary ?? ''),
				);
			}
			if (!ctx.showToolCalls) break;
			const existing = ctx.toolCalls.get(tcId);
			if (existing) {
				existing.summary = data.summary ?? '';
				existing.success = data.success;
				existing.isRunning = false;
				existing.endedAt = Date.now();
				existing.step = mergeStepInfo(existing.step, parseStepInfo(data.step));
				flushMessageState(ctx);
			}
			break;
		}
		case 'done': {
			if (data.session_id) {
				ctx.setSessionId(data.session_id);
			}
			if (data.usage) {
				const u = data.usage;
				const input = u.input_tokens ?? 0;
				const output = u.output_tokens ?? 0;
				const contextUsed = u.context_used ?? 0;
				const contextLimit = u.context_limit ?? DEFAULT_CONTEXT_LIMIT;
				const contextPercent =
					u.context_percent ??
					(contextLimit > 0
						? Math.min(Math.round((contextUsed / contextLimit) * 100), 100)
						: 0);
				const cacheRead = u.cache_read_tokens ?? 0;
				ctx.setUsage({
					input_tokens: input,
					output_tokens: output,
					total_tokens: u.total_tokens ?? input + cacheRead + output,
					context_used: contextUsed,
					context_limit: contextLimit,
					context_percent: contextPercent,
					cache_read_tokens: cacheRead,
					turns: u.turns ?? 0,
				});
			}
			break;
		}
		case 'feedback_request': {
			const fbSessionId = data.session_id;
			const fbTurnNumber = data.turn_number ?? 0;
			if (fbSessionId) {
				ctx.setFeedbackTurn({ sessionId: fbSessionId, turnNumber: fbTurnNumber });
				ctx.setMessages(prev =>
					prev.map(m =>
						m.id === ctx.assistantMsgId ? { ...m, turnNumber: fbTurnNumber } : m,
					),
				);
			}
			break;
		}
		case 'suggestions': {
			const options = data.options ?? [];
			const mode = data.mode ?? 'single';
			if (options.length > 0) {
				ctx.setMessages(prev =>
					prev.map(m =>
						m.id === ctx.assistantMsgId ? { ...m, suggestions: { options, mode } } : m,
					),
				);
			}
			break;
		}
		case 'data': {
			if (data?.type) {
				ctx.setMessages(prev =>
					prev.map(m =>
						m.id === ctx.assistantMsgId
							? { ...m, data: withPayload(m.data, data as any) }
							: m,
					),
				);
			}
			break;
		}
		case 'complete': {
			// A one-shot: onComplete is what redirects the page or persists the
			// result. Reattaching to a turn that already completed must not fire
			// it a second time.
			if (ctx.replaying) break;

			// Automatically update the store if a binding path is provided
			if (ctx.completeBindingPath) {
				setData(ctx.completeBindingPath, data, ctx.props.context.pageName);
			}

			if (ctx.onComplete) {
				const completeEvent = ctx.props.pageDefinition.eventFunctions?.[ctx.onComplete];
				if (completeEvent) {
					ctx.runEvent(
						completeEvent,
						ctx.onComplete,
						ctx.props.context.pageName,
						ctx.props.locationHistory,
						ctx.props.pageDefinition,
					);
				}
			}
			break;
		}
		case 'craft': {
			const craftId = data.id;
			if (craftId) {
				const isAppend = data.append === true;
				const textDelta = data.text_delta;
				const newBlocks = data.blocks ?? [];
				// an inline craft is drawn in its message; the agent sends `inline` on every event of it
				const inline = data.inline === true;

				ctx.setCrafts(prev => {
					const next = new Map(prev);
					let craft: CraftData;

					if (textDelta && next.has(craftId)) {
						// delta goes to block_id if given, else trailing text block
						const existing = next.get(craftId)!;
						const blocks = [...existing.blocks];
						const targetId = data.block_id;
						const idx = targetId
							? blocks.findIndex(b => (b as any).id === targetId)
							: blocks.length - 1;
						if (idx >= 0 && blocks[idx]?.type === 'text') {
							blocks[idx] = {
								...blocks[idx],
								content: (blocks[idx].content ?? '') + textDelta,
							};
						} else {
							blocks.push({
								...(targetId ? { id: targetId } : {}),
								type: 'text',
								content: textDelta,
							});
						}
						craft = { ...existing, blocks };
					} else if (isAppend && next.has(craftId)) {
						// keyed upsert: same id replaces (even within this batch), no id appends
						const existing = next.get(craftId)!;
						const blocks = [...existing.blocks];
						const at = new Map<string, number>();
						blocks.forEach((b, i) => {
							const bid = (b as any).id;
							if (bid != null && bid !== '') at.set(String(bid), i);
						});
						for (const nb of newBlocks) {
							const bid = (nb as any).id;
							const key = bid != null && bid !== '' ? String(bid) : undefined;
							const idx = key !== undefined ? at.get(key) : undefined;
							if (idx !== undefined) {
								blocks[idx] = nb;
							} else {
								blocks.push(nb);
								if (key !== undefined) at.set(key, blocks.length - 1);
							}
						}
						craft = {
							...existing,
							title: data.title ?? existing.title,
							blocks,
						};
					} else {
						// Create or replace craft
						craft = {
							id: craftId,
							title: data.title ?? 'Craft',
							blocks: newBlocks,
							message_id: data.message_id ?? ctx.assistantMsgId,
							...(inline ? { inline } : {}),
						};
					}

					next.set(craftId, craft);
					return next;
				});

				if (!inline) ctx.setActiveCraftId(craftId);

				// link craft to message; already linked → return prev, no re-render
				ctx.setMessages(prev => {
					const m = prev.find(x => x.id === ctx.assistantMsgId);
					if (!m || m.craftIds?.includes(craftId)) return prev;
					return prev.map(x =>
						x.id !== ctx.assistantMsgId
							? x
							: { ...x, craftIds: [...(x.craftIds ?? []), craftId] },
					);
				});
			}
			break;
		}
		case 'draft_patch': {
			ctx.onDraftPatch(data);
			break;
		}
		case 'object_changed': {
			ctx.onObjectChanged(data);
			break;
		}
		case 'confirmation_request': {
			// Capture session_id early so handleActionResponse can POST /confirm
			// before the stream ends (session_id is normally set in the 'done' event)
			if (data.session_id) {
				ctx.setSessionId(data.session_id);
			}
			const action: ConfirmationAction = {
				confirmationId: data.confirmation_id ?? '',
				message: data.message ?? '',
				toolName: data.tool_name ?? '',
				displayName: data.display_name ?? '',
				details: data.details ?? {},
				options: Array.isArray(data.options)
					? data.options
					: [
							{ label: 'Approve', value: 'approve' },
							{ label: 'Deny', value: 'deny' },
						],
				toolUseId: '',
				status: 'pending',
			};
			action.toolUseId = data.tool_use_id || cardToolUseId(action);
			ctx.setMessages(prev =>
				prev.map(m =>
					m.id === ctx.assistantMsgId
						? {
								...m,
								confirmationActions: [...(m.confirmationActions ?? []), action],
							}
						: m,
				),
			);
			break;
		}
		case 'confirmation_result': {
			ctx.setMessages(prev =>
				applyCardResult(prev, data.confirmation_id ?? '', data.status, data.note),
			);
			break;
		}
		case 'confirmation_expired': {
			// Nothing waits on this card any more (no answer in time, or the run
			// was stopped). Keep it on screen, buttons off, saying so (LZT-1952).
			const expiredId = data.confirmation_id ?? '';
			if (!expiredId) break;
			ctx.setMessages(prev => markConfirmationExpired(prev, expiredId, data.reason));
			break;
		}
		case 'error': {
			if (ctx.collapseWork) {
				// The chat shows its Error Text; the raw message goes in the folded working.
				const detail = data.message ?? 'Unknown error';
				ctx.setMessages(prev =>
					prev.map(m =>
						m.id === ctx.assistantMsgId
							? { ...m, failed: true, errorDetail: detail }
							: m,
					),
				);
				break;
			}
			const errText = ctx.currentText + `\n\n*Error: ${data.message ?? 'Unknown error'}*`;
			ctx.setText(errText);
			ctx.setMessages(prev =>
				prev.map(m => (m.id === ctx.assistantMsgId ? { ...m, content: errText } : m)),
			);
			break;
		}
	}
}

function SuggestionButtons({
	suggestions,
	onSelect,
	disabled,
}: Readonly<{
	suggestions: NonNullable<Message['suggestions']>;
	onSelect: (text: string, attachments?: Attachment[], displayText?: string) => void;
	disabled: boolean;
}>) {
	const [selected, setSelected] = React.useState<Set<string>>(new Set());

	if (suggestions.mode === 'single') {
		return (
			<div className="_suggestions">
				{suggestions.options.map(opt => (
					<button
						key={opt.value}
						className="_suggestionButton"
						onClick={() => onSelect(opt.value, undefined, opt.label)}
						disabled={disabled}
						type="button"
					>
						{opt.label}
					</button>
				))}
			</div>
		);
	}

	// Multi-select mode
	const handleToggle = (value: string) => {
		setSelected(prev => {
			const next = new Set(prev);
			if (next.has(value)) next.delete(value);
			else next.add(value);
			return next;
		});
	};

	const handleConfirm = () => {
		if (selected.size === 0) return;
		const picked = suggestions.options.filter(o => selected.has(o.value));
		const sendText = picked.map(o => o.value).join(', ');
		const displayText = picked.map(o => o.label).join(', ');
		onSelect(sendText, undefined, displayText);
	};

	return (
		<div className="_suggestions">
			{suggestions.options.map(opt => (
				<button
					key={opt.value}
					className={`_suggestionButton${selected.has(opt.value) ? ' _selected' : ''}`}
					onClick={() => handleToggle(opt.value)}
					disabled={disabled}
					type="button"
				>
					{opt.label}
				</button>
			))}
			{selected.size > 0 && (
				<button
					className="_suggestionButton _suggestionsConfirm"
					onClick={handleConfirm}
					disabled={disabled}
					type="button"
				>
					Confirm
				</button>
			)}
		</div>
	);
}

/**
 * What a conversation is about, as the server recorded it.
 *
 * The agent stamps the app and page its writes landed on onto the session, so
 * this is the durable answer to "what was this chat working on" -- durable in a
 * way the browser is not. `context_json` arrives as a JSON STRING rather than an
 * object, which is easy to miss: reading `session.context` finds nothing and
 * fails silently, leaving every reopened chat with no context.
 *
 * Everything here is best-effort. A session that predates these keys, or one
 * whose context will not parse, simply has no context to offer.
 */
function readSessionContext(session: any): { app?: string; page?: string; apps: string[] } {
	const raw = session?.context_json ?? session?.context;
	let ctx: any = raw;
	if (typeof raw === 'string') {
		try {
			ctx = JSON.parse(raw);
		} catch {
			return { apps: [] };
		}
	}
	if (!ctx || typeof ctx !== 'object') return { apps: [] };
	const app = typeof ctx.focus_app_code === 'string' ? ctx.focus_app_code.trim() : '';
	const page = typeof ctx.focus_page_name === 'string' ? ctx.focus_page_name.trim() : '';
	// Every app this conversation wrote to, which is what the pending-draft bar
	// wants: the focus app is only the most recent of them.
	const apps = Array.isArray(ctx.written_app_codes)
		? ctx.written_app_codes.filter((a: any) => typeof a === 'string' && a.trim()).map(String)
		: [];
	return { app: app || undefined, page: page || undefined, apps };
}

/**
 * Usage of a reopened chat, from the stored session. The total counts cache
 * reads, as the live `done` event does (input + cache_read + output): without
 * them the same chat read 38,614 tokens when the answer arrived and 2,518 once
 * reopened, since most of each prompt is served from the provider's cache.
 */
function extractUsageFromSession(session: any): TokenUsage | null {
	if (!session) return null;
	const input = session.total_input_tokens ?? 0;
	const output = session.total_output_tokens ?? 0;
	const cacheRead = session.total_cache_read_tokens ?? 0;
	const contextUsed = session.context_tokens_used ?? 0;
	const contextLimit = session.context_limit ?? DEFAULT_CONTEXT_LIMIT;
	const contextPercent = contextLimit > 0 ? Math.round((contextUsed / contextLimit) * 100) : 0;
	if (input === 0 && output === 0 && (session.turn_count ?? 0) === 0) return null;
	return {
		input_tokens: input,
		output_tokens: output,
		total_tokens: input + cacheRead + output,
		context_used: contextUsed,
		context_limit: contextLimit,
		context_percent: Math.min(contextPercent, 100),
		cache_read_tokens: cacheRead,
		turns: session.turn_count ?? 0,
	};
}

function getContextLevel(percent: number): string {
	if (percent >= 90) return ' _critical';
	if (percent >= 70) return ' _warning';
	return '';
}

function UsageBar({ usage }: Readonly<{ usage: TokenUsage }>) {
	const contextClass = `_usageContext${getContextLevel(usage.context_percent)}`;
	return (
		<div className="_usageBar">
			<span
				className="_usageTokens"
				title={formatTokensTitle(usage.total_tokens, usage.cache_read_tokens)}
			>
				{usage.total_tokens.toLocaleString()} tokens
			</span>
			<span className="_usageSeparator" />
			<span className="_usageTurns">
				{usage.turns} {usage.turns === 1 ? 'turn' : 'turns'}
			</span>
			<span className="_usageSeparator" />
			<span
				className={contextClass}
				title={formatContextTitle(usage.context_used, usage.context_limit)}
			>
				{usage.context_percent}% context
			</span>
			<div
				className="_usageContextBar"
				title={formatContextTitle(usage.context_used, usage.context_limit)}
			>
				<div
					className="_usageContextFill"
					style={{ width: `${Math.min(usage.context_percent, 100)}%` }}
				/>
			</div>
		</div>
	);
}

function ModelSelector({
	models,
	selectedModel,
	onSelectModel,
	disabled,
	title,
}: Readonly<{
	models: { id: string; name: string }[];
	selectedModel: string;
	onSelectModel: (id: string) => void;
	disabled: boolean;
	title?: string;
}>) {
	const [open, setOpen] = useState(false);
	const ref = useRef<HTMLDivElement>(null);

	// Close on outside click
	useEffect(() => {
		if (!open) return;
		const handler = (e: MouseEvent) => {
			if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
		};
		document.addEventListener('mousedown', handler);
		return () => document.removeEventListener('mousedown', handler);
	}, [open]);

	const listRef = useRef<HTMLDivElement>(null);
	const [place, setPlace] = useState<ModelListPlace | undefined>();

	// Layout effect : the list must not be painted at its uncut height first.
	useLayoutEffect(() => {
		if (!open) return;
		const fit = () => {
			const list = listRef.current;
			if (!ref.current || !list) return;
			setPlace(
				modelListPlace(
					ref.current.getBoundingClientRect(),
					visibleBand(ref.current),
					// The whole list with its borders, even while it is cut down.
					list.scrollHeight + list.offsetHeight - list.clientHeight,
				),
			);
		};
		fit();
		window.addEventListener('resize', fit);
		return () => window.removeEventListener('resize', fit);
	}, [open, models.length]);

	const selectedLabel = models.find(m => m.id === selectedModel)?.name ?? 'Auto';

	return (
		<div className="_modelSelector" ref={ref}>
			<button
				className="_modelSelectorButton"
				onClick={() => !disabled && setOpen(o => !o)}
				disabled={disabled}
				type="button"
				title={title}
			>
				<span className="_modelSelectorLabel">{selectedLabel}</span>
				<i className="fa fa-chevron-down _modelSelectorChevron" />
			</button>
			{open && (
				<div
					ref={listRef}
					className={`_modelSelectorDropdown${place?.below ? ' _below' : ''}`}
					style={place && { maxHeight: place.maxHeight }}
				>
					<button
						className={`_modelSelectorOption${!selectedModel ? ' _active' : ''}`}
						onClick={() => {
							onSelectModel('');
							setOpen(false);
						}}
						type="button"
					>
						<span className="_modelOptionName">Auto</span>
						{!selectedModel && <i className="fa fa-check _modelOptionCheck" />}
					</button>
					{models.map(m => (
						<button
							key={m.id}
							className={`_modelSelectorOption${selectedModel === m.id ? ' _active' : ''}`}
							onClick={() => {
								onSelectModel(m.id);
								setOpen(false);
							}}
							type="button"
						>
							<span className="_modelOptionName">{m.name}</span>
							{selectedModel === m.id && (
								<i className="fa fa-check _modelOptionCheck" />
							)}
						</button>
					))}
				</div>
			)}
		</div>
	);
}

const SCROLL_BOTTOM_THRESHOLD_PX = 50;

// Below this the session sidebar stops being a column beside the chat and becomes a
// drawer over it. 640px leaves ~380px of conversation next to a 260px sidebar, which
// is about the narrowest that still reads as two panes.
const SESSIONS_OVERLAY_BELOW_PX = 640;

// Silence longer than this means the connection is dead, not the agent quiet:
// the service sends a keepalive every 15s while a run is attached.
const STREAM_TIMEOUT_MS = 45_000;

// How many times a dropped connection is rejoined before giving up and falling
// back to polling the transcript. The run itself is unaffected either way:
// it keeps working with nobody watching.
const MAX_RECONNECT_ATTEMPTS = 3;

// Multiplied by the attempt number, so the gaps are 1s, 2s, 3s. Long enough
// for a blip to pass, short enough that a rejoin still feels like the stream
// never stopped.
const RECONNECT_BACKOFF_MS = 1_000;

export default function LazyPrompt(props: Readonly<ComponentProps>) {
	const {
		definition: { bindingPath, bindingPath2, bindingPath3, bindingPath4, bindingPath5 },
	} = props;
	const pageExtractor = PageStoreExtractor.getForContext(props.context.pageName);
	const urlExtractor = UrlDetailsExtractor.getForContext(props.context.pageName);
	const [hover, setHover] = useState(false);

	const {
		key,
		properties: {
			agentEndpoint = '/api/ai/appbuilder/chat',
			placeholder = 'Ask anything',
			steerPlaceholder = 'Send a message to steer the agent...',
			welcomeMessage = 'What can I help with?',
			initialPrompt = '',
			openFullPageName = '',
			initialSessionId = '',
			enablePreview = false,
			contextSurface = '',
			targetAppCode = '',
			activeObject = '',
			openTabs = '',
			openTabIds = '',
			activeDataPath = '',
			openDraftsPath = '',
			draftMode = 'DRAFT',
			showDraftReview = false,
			draftWorkspaceUrl = '/workspace/{{appCode}}',
			draftWorkspaceLabel = 'Open in workspace',
			showSessions = true,
			sessionsMode = '_auto',
			newChatLabel = 'New chat',
			yourChatsLabel = 'Your chats',
			deleteConfirmMessage = 'Delete this chat? This action cannot be undone.',
			showModelSelector = false,
			showSettingsButton = false,
			settingsButtonVisibility = true,
			settingsUrl = '',
			selectedProviders = [],
			showToolCalls = true,
			collapseWork = false,
			stepCard = false,
			stopEndsSteps = false,
			rememberThinking = false,
			thinkingText = DEFAULT_THINKING_TEXT,
			errorText = DEFAULT_ERROR_TEXT,
			enablePersonalization = true,
			sessionsPerPage = 20,
			messagesPerPage = 20,
			sidebarToggleIcon = 'fa fa-bars',
			newChatTopIcon = 'fa fa-pen-to-square',
			openFullIcon = 'fa fa-up-right-and-down-left-from-center',
			previewIcon = 'fa fa-window-restore',
			previewReloadIcon = 'fa fa-rotate-right',
			newChatSidebarIcon = 'fa fa-plus',
			sendIcon = 'fa fa-arrow-up',
			stopIcon = 'fa fa-stop',
			addAttachmentIcon = 'fa fa-plus',
			removeAttachmentIcon = 'fa fa-xmark',
			fileIcon = 'fa fa-file',
			expiredAttachmentIcon = 'fa fa-clock-rotate-left',
			copyIcon = 'fa fa-clone',
			copySuccessIcon = 'fa fa-check',
			renameIcon = 'fa fa-pen',
			deleteIcon = 'fa fa-trash',
			toolRunningIcon = 'fa fa-circle-notch fa-spin',
			toolSuccessIcon = 'fa fa-check',
			toolErrorIcon = 'fa fa-xmark',
			expandIcon = 'fa fa-chevron-down',
			collapseIcon = 'fa fa-chevron-up',
			scrollToBottomIcon = 'fa fa-arrow-down',
			enableVoiceInput = true,
			videoUploadPath = '',
			videoMaxSizeMB = 1024,
			microphoneIcon = 'fa fa-microphone',
			microphoneActiveIcon = 'fa fa-stop',
			enableFeedback = true,
			enableEditMessage = true,
			editMessageIcon = 'fa fa-pen',
			thumbsUpIcon = 'fa fa-thumbs-up',
			thumbsDownIcon = 'fa fa-thumbs-down',
			quickActionLayout = '_list',
			quickActionLabels = [],
			quickActionPrompts = [],
			quickActionIcons = [],
			readOnly,
			onMessage,
			onError,
			onComplete,
			// Named apart from the React `onObjectSaved` escape hatch below: that
			// one is a callback a parent COMPONENT passes, this one is an event
			// function a PAGE names, and a page definition cannot carry a function.
			onObjectSaved: onObjectSavedEvent,
			onSessionSwitch,
			shortcutKey,
			shortcutScope,
			shortcutPriority,
			shortcutGroup,
			shortcutAction,
			onShortcut,
			allowInInput,
		} = {},
		stylePropertiesWithPseudoStates,
	} = useDefinition(
		props.definition,
		propertiesDefinition,
		stylePropertiesDefinition,
		props.locationHistory,
		pageExtractor,
		urlExtractor,
	);
	// The textarea lives inside InputBar; hand it a ref so a shortcut can focus it
	// rather than letting resolveFocusTarget guess at the first focusable descendant,
	// which would be a toolbar button.
	const promptInputRef = useRef<HTMLTextAreaElement>(null);

	const { aria: shortcutAria, hint: shortcutHint } = useComponentShortcut({
		props,
		componentKey: key,
		shortcutKey,
		shortcutScope,
		shortcutPriority,
		shortcutGroup,
		shortcutAction,
		onShortcut,
		allowInInput,
		fallbackLabel: 'Prompt',
		disabled: !!readOnly,
		elementRef: promptInputRef,
	});

	const completeBindingPath = useMemo(
		() =>
			bindingPath
				? getPathFromLocation(bindingPath, props.locationHistory, pageExtractor)
				: undefined,
		[bindingPath, props.locationHistory, pageExtractor],
	);

	const changedBindingPath = useMemo(
		() =>
			bindingPath2
				? getPathFromLocation(bindingPath2, props.locationHistory, pageExtractor)
				: undefined,
		[bindingPath2, props.locationHistory, pageExtractor],
	);

	/**
	 * Where the page that sent the user here left the question to open with.
	 *
	 * A handoff through the store rather than through the URL. /ai/<prompt> could
	 * not carry a real one: a couple of paragraphs of what to build is well past
	 * what a path segment survives, so long prompts arrived truncated or not at
	 * all. Worse, the address bar kept holding it, so every refresh started the
	 * whole build again in a new session. This is read once and cleared as it is
	 * sent, which leaves a refresh nothing to fire.
	 */
	const pendingPromptPath = useMemo(
		() =>
			bindingPath3
				? getPathFromLocation(bindingPath3, props.locationHistory, pageExtractor)
				: undefined,
		[bindingPath3, props.locationHistory, pageExtractor],
	);

	const resolvedPlaceholder = getTranslations(placeholder, props.pageDefinition.translations);

	const resolvedSteerPlaceholder = getTranslations(
		steerPlaceholder,
		props.pageDefinition.translations,
	);

	const resolvedWelcomeMessage = getTranslations(
		welcomeMessage,
		props.pageDefinition.translations,
	);

	const resolvedNewChatLabel = getTranslations(newChatLabel, props.pageDefinition.translations);

	const resolvedYourChatsLabel = getTranslations(
		yourChatsLabel,
		props.pageDefinition.translations,
	);

	const resolvedDeleteConfirmMessage = getTranslations(
		deleteConfirmMessage,
		props.pageDefinition.translations,
	);

	const styleProperties = processComponentStylePseudoClasses(
		props.pageDefinition,
		{ hover },
		stylePropertiesWithPseudoStates,
	);

	const [messages, setMessages] = useState<Message[]>([]);
	const [isStreaming, setIsStreaming] = useState(false);
	const [sessionId, _setSessionId] = useState<string | null>(null);
	const sessionIdRef = useRef<string | null>(null);
	const setSessionId = useCallback((id: string | null) => {
		sessionIdRef.current = id;
		_setSessionId(id);
	}, []);
	// Lets a React host follow the conversation, so it can reopen the same one in
	// another presentation (the draft agent's docked, floating and windowed modes).
	const onSessionChange = (props as any).onSessionChange as
		((id: string | null) => void) | undefined;
	useEffect(() => {
		onSessionChange?.(sessionId);
	}, [sessionId, onSessionChange]);
	// The page follows the conversation too: the Session Binding, then On Session
	// Change (sessionWatch.ts says when).
	const sessionBindingPath = useMemo(
		() =>
			bindingPath4
				? getPathFromLocation(bindingPath4, props.locationHistory, pageExtractor)
				: undefined,
		[bindingPath4, props.locationHistory, pageExtractor],
	);
	const heardSessionRef = useRef<string | null | typeof NOT_SEEN>(NOT_SEEN);
	useEffect(() => {
		const change = sessionChange(heardSessionRef.current, sessionId);
		heardSessionRef.current = sessionId;
		if (!change) return;
		if (sessionBindingPath) setData(sessionBindingPath, change.value, props.context.pageName);
		if (!change.fire || !onSessionSwitch) return;
		const switchEvent = props.pageDefinition.eventFunctions?.[onSessionSwitch];
		if (switchEvent)
			runEvent(
				switchEvent,
				onSessionSwitch,
				props.context.pageName,
				props.locationHistory,
				props.pageDefinition,
			);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [sessionId]);
	const [sessions, setSessions] = useState<Session[]>([]);
	const [feedbackTurn, setFeedbackTurn] = useState<{
		sessionId: string;
		turnNumber: number;
	} | null>(null);
	const [sidebarOpen, setSidebarOpen] = useState(true);
	const [usage, setUsage] = useState<TokenUsage | null>(null);
	const [isAtBottom, setIsAtBottom] = useState(true);

	// Craft panel state
	const [crafts, setCrafts] = useState<Map<string, CraftData>>(new Map());
	const [activeCraftId, setActiveCraftId] = useState<string | null>(null);
	// Derive activeCraft from the crafts Map so it never drifts out of sync.
	// (Previously a separate useState updated inside setCrafts' updater — a
	// React anti-pattern that caused appended blocks to occasionally drop.)
	const activeCraft = activeCraftId ? (crafts.get(activeCraftId) ?? null) : null;

	// Model selector state
	const [availableModels, setAvailableModels] = useState<{ id: string; name: string }[]>([]);
	const [pickedModel, setPickedModel] = useState<string>('');
	// Where the models come from: the client's own AI settings, its managing
	// client's, this site's, or the default.
	const [modelsSource, setModelsSource] = useState<LlmEffective>({ source: 'platform' });

	const filteredModels = useMemo(() => {
		// A client's own settings already list exactly what it allows.
		if (!selectedProviders.length || modelsSource.source !== 'platform') return availableModels;
		const providerSet = new Set(selectedProviders.map((p: string) => p.toLowerCase()));
		return availableModels.filter(m => providerSet.has(m.id.split(':')[0]));
	}, [availableModels, selectedProviders, modelsSource.source]);

	// A remembered pick the AI settings no longer offer means Auto, not a model
	// the server would refuse.
	const selectedModel = filteredModels.some(m => m.id === pickedModel) ? pickedModel : '';

	// Session pagination state
	const [totalSessions, setTotalSessions] = useState(0);
	const [loadingMoreSessions, setLoadingMoreSessions] = useState(false);

	// Message pagination state
	const [totalMessages, setTotalMessages] = useState(0);
	const [messagesOffset, setMessagesOffset] = useState(0);
	const [loadingMoreMessages, setLoadingMoreMessages] = useState(false);

	// Draft state
	// What to PUT INTO the input, and a counter saying "now".
	//
	// Only this component's own pushes live here: a session switch, a send that
	// clears the box, a refused send that hands the message back. Keystrokes
	// deliberately do NOT, because the input already holds what the user typed
	// and mirroring it here made the two owners fight (see InputBar's
	// `textRevision`) as well as re-rendering the whole chat on every letter.
	const [textPush, setTextPush] = useState<{ text: string; rev: number }>({
		text: '',
		rev: 0,
	});
	// What the box holds right now, wherever it came from: our own pushes and
	// the user's keystrokes both land here. Needed because text handed BACK to
	// the box (a steer the agent never read) must not wipe out something typed
	// since. See `handBackText`.
	const liveInputRef = useRef('');
	const setDraftText = useCallback((text: string) => {
		liveInputRef.current = text;
		setTextPush(prev => ({ text, rev: prev.rev + 1 }));
	}, []);

	/**
	 * Steers this tab has sent on the current run and the agent has not yet
	 * acknowledged: id → text.
	 *
	 * Queued is not delivered. The agent emits a `steer` event when the text
	 * actually reaches the model, and that is what promotes the faded bubble to
	 * a real one. Anything still in here when the run ends never got read, so
	 * the text goes back to the input box rather than sitting on screen looking
	 * like part of the conversation.
	 */
	const pendingSteersRef = useRef<Map<string, string>>(new Map());

	/**
	 * A message that missed its run entirely: the server said there was nothing
	 * in progress to steer. Sent as an ordinary message as soon as this tab
	 * agrees the run is over.
	 */
	const queuedSendRef = useRef<string>('');

	/**
	 * Put text the agent never read back where the user can send it again,
	 * without wiping out whatever they have typed since it left the box.
	 */
	const handBackText = useCallback(
		(text: string) => {
			if (!text) return;
			const current = liveInputRef.current.trim();
			setDraftText(current ? `${current}\n\n${text}` : text);
		},
		[setDraftText],
	);

	/**
	 * A craft block putting a reference into the box (a flow card's
	 * `About the step "...": `), ready for the user to finish the sentence.
	 * Replaces what is there rather than appending: the reference is the start
	 * of a new message, and a half-typed one about another step is not.
	 */
	const seedChatInput = useCallback(
		(text: string) => {
			setDraftText(text);
			promptInputRef.current?.focus();
		},
		[setDraftText],
	);
	// What a craft block that embeds a page component (the KIRun editor) needs of the page.
	const craftHost = useMemo(
		() => ({
			context: props.context,
			pageDefinition: props.pageDefinition,
			locationHistory: props.locationHistory ?? [],
		}),
		[props.context, props.pageDefinition, props.locationHistory],
	);
	const saveDraftTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	const messagesContainerRef = useRef<HTMLDivElement>(null);
	const messagesInnerRef = useRef<HTMLDivElement>(null);
	const abortControllerRef = useRef<AbortController | null>(null);
	/**
	 * True while the stream is being let go of ON PURPOSE: Stop, a session
	 * switch, a new chat, an unmount.
	 *
	 * This is the ONLY thing that distinguishes deliberate from accidental,
	 * and the distinction decides whether the run is rejoined or reported as a
	 * failure. It cannot be read off the error: a dropped socket surfaces as
	 * `TypeError: network error` in Chrome, `Load failed` in Safari and an
	 * AbortError when our own watchdog pulls the plug, so an error-name test
	 * would have to enumerate every browser's wording and would still fail
	 * open on the next one. Anything that reaches a catch with this flag down
	 * is a lost connection to a run that is still working.
	 */
	const deliberateAbortRef = useRef(false);
	/** Let go of the current stream without ending the run behind it. */
	const releaseStream = useCallback(() => {
		deliberateAbortRef.current = true;
		abortControllerRef.current?.abort();
		abortControllerRef.current = null;
	}, []);
	const shouldAutoScrollRef = useRef(true);
	const prevMessageCountRef = useRef(0);
	const lastTouchYRef = useRef(0);
	const wasNewSessionRef = useRef(false);
	const isNavigatingRef = useRef(false);

	// Polling for PROCESSING sessions
	const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

	// Sidebar resize state
	const [sidebarWidth, setSidebarWidth] = useState(260);
	const isResizingRef = useRef(false);
	const sidebarRef = useRef<HTMLDivElement>(null);

	// Sessions layout. The sidebar is a 260px column, so beside a chat docked in a
	// side panel there is nothing left for the conversation. Measure the component
	// rather than the viewport: a 340px panel on a 2560px screen is narrow, and no
	// media query can see that.
	const rootRef = useRef<HTMLDivElement>(null);
	const [isNarrow, setIsNarrow] = useState(false);

	useEffect(() => {
		if (sessionsMode !== '_auto' || !rootRef.current) return;
		const observer = new ResizeObserver(entries => {
			const width = entries[0]?.contentRect.width ?? 0;
			// Only act on a real measurement: a hidden or unmounted panel reports 0
			// and must not flip the layout underneath the user.
			if (width > 0) setIsNarrow(width < SESSIONS_OVERLAY_BELOW_PX);
		});
		observer.observe(rootRef.current);
		return () => observer.disconnect();
	}, [sessionsMode]);

	const overlaySessions = sessionsMode === '_overlay' || (sessionsMode === '_auto' && isNarrow);

	// Whether the sidebar was left open is a preference worth remembering, but only
	// as a sidebar. As a drawer it sits ON TOP of the conversation, so restoring it
	// open would hide the chat behind the history every time the panel is opened.
	// Kept here so the preference survives for when there is room for a column again.
	const preferredSidebarOpenRef = useRef<boolean | undefined>(undefined);
	// Read from the personalization callback, which fires outside render.
	const overlaySessionsRef = useRef(overlaySessions);
	overlaySessionsRef.current = overlaySessions;

	useEffect(() => {
		if (overlaySessions) setSidebarOpen(false);
		else if (preferredSidebarOpenRef.current !== undefined)
			setSidebarOpen(preferredSidebarOpenRef.current);
	}, [overlaySessions]);

	// Every thinking block's shared open/closed choice (rememberThinking): undefined until
	// the person clicks one, or until personalization says what they chose last time.
	const [thinkingOpen, setThinkingOpen] = useState<boolean | undefined>(undefined);

	// Personalization: persist sidebar width
	const personalizationBindingPath = enablePersonalization
		? `${STORE_PREFIX}.personalization.${props.context.pageName}.${flattenUUID(key)}`
		: undefined;

	useEffect(
		() =>
			personalizationEvent({
				prefix: 'prompt',
				personalizationBindingPath,
				key,
				locationHistory: props.locationHistory,
				pageExtractor,
				onLoad: data => {
					if (typeof data.selectedModel === 'string') setPickedModel(data.selectedModel);
					if (data.sidebarWidth) setSidebarWidth(data.sidebarWidth);
					if (data.previewWidth) setPreviewWidth(data.previewWidth);
					if (data.previewSurface === 'draft' || data.previewSurface === 'live')
						setPreviewSurface(data.previewSurface);
					if (data.previewDevice) setPreviewDevice(data.previewDevice);
					if (typeof data.thinkingOpen === 'boolean') setThinkingOpen(data.thinkingOpen);
					// Only whether the pane was wanted, never which page: that is per
					// conversation and is restored from the session scope instead.
					if (data.previewOpen !== undefined)
						preferredPreviewOpenRef.current = data.previewOpen;
					if (data.sidebarOpen !== undefined) {
						preferredSidebarOpenRef.current = data.sidebarOpen;
						// Never reopen a drawer over the chat: this arrives async, so
						// it would otherwise undo the close above whenever the GET
						// resolves after the layout has settled on overlay.
						if (!overlaySessionsRef.current) setSidebarOpen(data.sidebarOpen);
					}
				},
			}),
		[personalizationBindingPath],
	);

	// Sidebar resize handlers
	const handleResizeStart = useCallback(
		(e: React.MouseEvent) => {
			e.preventDefault();
			isResizingRef.current = true;

			const startX = e.clientX;
			const startWidth = sidebarWidth;
			// The preview pane on the other side of the chat is an iframe. Without
			// the shield the drag freezes the moment the pointer reaches it, and the
			// mouseup that lands in the frame never gets back here to end it.
			const releaseShield = startDragShield('col-resize');

			const handleMouseMove = (ev: MouseEvent) => {
				if (!isResizingRef.current) return;
				const newWidth = Math.max(180, Math.min(500, startWidth + (ev.clientX - startX)));
				setSidebarWidth(newWidth);
			};

			const handleMouseUp = () => {
				if (!isResizingRef.current) return;
				isResizingRef.current = false;
				document.removeEventListener('mousemove', handleMouseMove);
				document.removeEventListener('mouseup', handleMouseUp);
				releaseShield();
				document.body.style.cursor = '';
				document.body.style.userSelect = '';

				// Save to personalization
				if (personalizationBindingPath) {
					const current =
						getDataFromPath(
							personalizationBindingPath,
							props.locationHistory,
							pageExtractor,
						) ?? {};
					setStoreData(
						personalizationBindingPath,
						{
							...current,
							sidebarWidth: sidebarRef.current?.offsetWidth ?? sidebarWidth,
						},
						pageExtractor.getPageName(),
					);
				}
			};

			document.addEventListener('mousemove', handleMouseMove);
			document.addEventListener('mouseup', handleMouseUp);
			document.body.style.cursor = 'col-resize';
			document.body.style.userSelect = 'none';
		},
		[sidebarWidth, personalizationBindingPath, props.locationHistory, pageExtractor],
	);

	// ── Page preview ────────────────────────────────────────────────────────
	// The page the agent is working on, rendered beside the chat. State lives here
	// rather than in the pane so it survives the pane being closed and reopened,
	// and so one place decides what is being previewed.
	const [previewOpen, setPreviewOpen] = useState(false);
	const [previewWidth, setPreviewWidth] = useState(720);
	const [previewSurface, setPreviewSurface] = useState<PreviewSurface>('draft');
	const [previewDevice, setPreviewDevice] = useState('desktop');
	// What the agent last touched, which is what the preview points at.
	const [previewTarget, setPreviewTarget] = useState<
		{ appCode: string; pageName: string } | undefined
	>();
	// Bumped whenever a write lands on the page being shown, so the pane reloads.
	const [previewReload, setPreviewReload] = useState(0);
	const previewRef = useRef<HTMLDivElement>(null);
	// The preview URL carries a clientCode segment. The logged-in client is the
	// right one: it is whose copy of the app the agent has been writing to.
	const previewClientCode = (getDataFromPath(
		'Store.auth.loggedInClientCode',
		[],
		pageExtractor,
	) ?? 'SYSTEM') as string;
	const previewOpenRef = useRef(previewOpen);
	// What personalization said, applied only once a target exists.
	const preferredPreviewOpenRef = useRef<boolean | undefined>(undefined);
	previewOpenRef.current = previewOpen;
	const previewTargetRef = useRef(previewTarget);
	previewTargetRef.current = previewTarget;

	/** Merge one patch into the personalization document. */
	const savePreferences = useCallback(
		(patch: Record<string, any>) => {
			if (!personalizationBindingPath) return;
			const current =
				getDataFromPath(personalizationBindingPath, props.locationHistory, pageExtractor) ??
				{};
			setStoreData(
				personalizationBindingPath,
				{ ...current, ...patch },
				pageExtractor.getPageName(),
			);
		},
		[personalizationBindingPath, props.locationHistory, pageExtractor],
	);

	const thinkingShared = useMemo<ThinkingShared | undefined>(
		() =>
			rememberThinking
				? {
						open: thinkingOpen,
						set: (open: boolean) => {
							setThinkingOpen(open);
							savePreferences({ thinkingOpen: open });
						},
					}
				: undefined,
		[rememberThinking, thinkingOpen, savePreferences],
	);

	const openPreview = useCallback(() => {
		setPreviewOpen(true);
		// Kiran's call: the sessions list has to go. Three columns in one pane
		// leaves the chat too narrow to read, and the list is the one of the three
		// nobody is looking at while they watch a page being built. Routed through
		// the ref rather than the preference so reopening the chat later still
		// restores whatever the user actually chose.
		setSidebarOpen(false);
		savePreferences({ previewOpen: true });
	}, [savePreferences]);

	const closePreview = useCallback(() => {
		setPreviewOpen(false);
		savePreferences({ previewOpen: false });
	}, [savePreferences]);

	const changePreviewSurface = useCallback(
		(s: PreviewSurface) => {
			setPreviewSurface(s);
			savePreferences({ previewSurface: s });
		},
		[savePreferences],
	);

	const changePreviewDevice = useCallback(
		(d: string) => {
			setPreviewDevice(d);
			savePreferences({ previewDevice: d });
		},
		[savePreferences],
	);

	/**
	 * The pane was pointed somewhere else from its path box.
	 *
	 * Adopted as the target rather than left inside the pane, so a write landing
	 * on the page now being shown still reloads it, and so the button that reopens
	 * a closed pane names the page the user last looked at.
	 */
	const retargetPreview = useCallback((t: { appCode: string; pageName: string }) => {
		setPreviewTarget(prev =>
			prev?.appCode === t.appCode && prev?.pageName === t.pageName ? prev : t,
		);
	}, []);

	// The pane is on the right, so dragging LEFT widens it.
	const handlePreviewResizeStart = useCallback(
		(e: React.MouseEvent) => {
			e.preventDefault();
			const startX = e.clientX;
			const startWidth = previewRef.current?.offsetWidth ?? previewWidth;
			let latest = startWidth;
			// The grip sits on the pane's left edge, a few pixels from the iframe it
			// resizes: narrowing the pane means dragging straight into that frame.
			// The shield is what keeps the pointer in this document while it happens.
			const releaseShield = startDragShield('col-resize');

			const onMove = (ev: MouseEvent) => {
				// Upper bound is a share of the window, not a constant: the point of
				// the drag is to trade chat for page, and a fixed 1400 would leave no
				// chat at all on a laptop.
				const max = Math.max(420, window.innerWidth - 380);
				latest = Math.max(360, Math.min(max, startWidth + (startX - ev.clientX)));
				setPreviewWidth(latest);
			};
			const onUp = () => {
				document.removeEventListener('mousemove', onMove);
				document.removeEventListener('mouseup', onUp);
				releaseShield();
				document.body.style.cursor = '';
				document.body.style.userSelect = '';
				savePreferences({ previewWidth: latest });
			};

			document.addEventListener('mousemove', onMove);
			document.addEventListener('mouseup', onUp);
			document.body.style.cursor = 'col-resize';
			document.body.style.userSelect = 'none';
		},
		[previewWidth, savePreferences],
	);

	// Sidebar toggle with personalization
	const handleSidebarToggle = useCallback(() => {
		setSidebarOpen(prev => {
			const newOpen = !prev;
			if (personalizationBindingPath) {
				const current =
					getDataFromPath(
						personalizationBindingPath,
						props.locationHistory,
						pageExtractor,
					) ?? {};
				setStoreData(
					personalizationBindingPath,
					{ ...current, sidebarOpen: newOpen },
					pageExtractor.getPageName(),
				);
			}
			return newOpen;
		});
	}, [personalizationBindingPath, props.locationHistory, pageExtractor]);

	// A React host that signs the agent in separately from the app passes its own
	// headers. The draft agent does: on a draft host, Store.auth is the draft APP's
	// user, and the agent must act as the builder instead.
	const authHeadersOverride = (props as any).authHeaders as
		(() => Record<string, string>) | undefined;

	const getAuthHeaders = useCallback(() => {
		if (authHeadersOverride) return authHeadersOverride();
		// Store.auth carries `accessToken` / `loggedInClientCode`; there is no `token`
		// or `clientCode` on it. Reading those sent an empty Authorization on every AI
		// call, which only ever worked because the gateway fell back to the auth
		// cookie — so anywhere the cookie is absent the whole chat 401s.
		const token =
			getDataFromPath('Store.auth.accessToken', [], pageExtractor) ??
			getDataFromPath(`${LOCAL_STORE_PREFIX}.AuthToken`, []) ??
			'';
		const clientCode =
			getDataFromPath('Store.auth.loggedInClientCode', [], pageExtractor) ?? '';
		const appCode =
			getDataFromPath(
				`${STORE_PREFIX}.application.appCode`,
				props.locationHistory,
				pageExtractor,
			) ?? '';
		return {
			'Content-Type': 'application/json',
			Authorization: token ? `Bearer ${token}` : '',
			clientCode: clientCode as string,
			appCode: appCode as string,
			// Lets the AI service fall back to this site's own AI settings.
			urlClientCode: urlClientCodeOf(props.locationHistory, pageExtractor),
		};
	}, [pageExtractor, props.locationHistory, authHeadersOverride]);

	// A file the agent made in this chat (InlineDataRenderer, `agent_files`).
	const loadAgentFile = useCallback(
		async (path: string) => {
			const at = path.split('/').map(encodeURIComponent).join('/');
			const response = await fetch(
				`${agentBaseUrl(agentEndpoint)}/sessions/${sessionId}/files/${at}`,
				{ headers: getAuthHeaders() },
			);
			if (!response.ok) throw new Error(`${response.status}`);
			return response.blob();
		},
		[agentEndpoint, sessionId, getAuthHeaders],
	);

	// What the hosting page has open. Rebuilt on every render so it always reflects
	// the tab the user is on now, not the one they were on when the chat mounted.
	// Built per send rather than memoised: the tab's rows change underneath us as
	// the user filters and pages, and the agent should be told what is on screen
	// now, not what was there when the chat last rendered.
	// A React host can add to it at send time (the draft agent names the page and
	// any component picked on it). Read per send, so a new selection never rebuilds
	// the definition and so never remounts the chat.
	const editorContextExtra = (props as any).editorContextExtra as
		(() => Record<string, string> | undefined) | undefined;

	const buildEditorContext = useCallback(() => {
		const ctx: Record<string, string> = {};
		if (contextSurface) ctx.surface = contextSurface;
		if (targetAppCode) ctx.app_code = targetAppCode;
		if (activeObject) ctx.active_object = activeObject;
		if (openTabs) ctx.open_tabs = openTabs;
		if (openTabIds) ctx.open_tab_ids = openTabIds;
		for (const [k, v] of Object.entries(editorContextExtra?.() ?? {})) if (v) ctx[k] = v;

		if (activeDataPath) {
			const data = serialiseActiveData(
				getDataFromPath(activeDataPath, props.locationHistory, pageExtractor),
			);
			if (data) ctx.active_data = data;
		}
		return Object.keys(ctx).length ? ctx : undefined;
	}, [
		contextSurface,
		targetAppCode,
		activeObject,
		openTabs,
		openTabIds,
		activeDataPath,
		editorContextExtra,
		props.locationHistory,
		pageExtractor,
	]);

	// ── Open drafts ──────────────────────────────────────────────────────────
	// What the surrounding surface has open and unsaved. The agent reads these
	// instead of the saved versions and holds its writes in them, so the user can
	// look at a change before committing it. A surface that declares nothing gets
	// exactly the behaviour this component always had.

	// An escape hatch for a host that renders this component directly in React
	// rather than from a page definition (the page editor's docked panel), so it
	// can react to a write that really did save. A definition cannot carry a
	// callback, and this is not worth a store round trip.
	const onObjectSaved = (props as any).onObjectSaved as ((d: any) => void) | undefined;

	// The saved version of each open object, to measure the user's edits against.
	// Deep copies on purpose: the store hands out live references, and a baseline
	// that moves with the thing it measures reports everything as clean.
	const draftBaselines = useRef<Map<string, { id: string; version: any; doc: any }>>(new Map());

	const readDescriptors = useCallback(
		(): DraftDescriptor[] =>
			openDraftsPath
				? collectDescriptors(
						getDataFromPath(openDraftsPath, props.locationHistory, pageExtractor),
						openDraftsPath,
					)
				: [],
		[openDraftsPath, props.locationHistory, pageExtractor],
	);

	// Prefer a baseline the surface already keeps (the workspace stores the saved
	// copy of each tab next to its draft). It is the same thing this component
	// would otherwise snapshot, but it is maintained by whatever does the saving,
	// so it cannot drift the way an inferred one can.
	const baselineFor = useCallback(
		(d: DraftDescriptor, doc: any) => {
			if (d.baselinePath) {
				const held = getDataFromPath(d.baselinePath, props.locationHistory, pageExtractor);
				if (held) return held;
			}
			// Re-snapshot when a different object arrives, or when this one was saved
			// underneath us. Without the version check, everything the user saves
			// stays in the overlay forever and is re-sent as unsaved work.
			const held = draftBaselines.current.get(d.path);
			if (!held || held.id !== String(doc.id) || held.version !== doc.version)
				draftBaselines.current.set(d.path, {
					id: String(doc.id),
					version: doc.version,
					doc: snapshotBaseline(doc),
				});
			return draftBaselines.current.get(d.path)?.doc;
		},
		[props.locationHistory, pageExtractor],
	);

	const buildOpenDrafts = useCallback(() => {
		const out: any[] = [];
		for (const d of readDescriptors()) {
			const doc = getDataFromPath(d.path, props.locationHistory, pageExtractor);
			if (!doc?.id) continue;
			const payload = draftPayload(d, doc, baselineFor(d, doc));
			if (payload) out.push(payload);
		}
		return out;
	}, [readDescriptors, baselineFor, props.locationHistory, pageExtractor]);

	// Patches arrive one per tool call, and a single turn can make a dozen. Applied
	// as they land, each is a separate write of a document that reaches 1.4MB, and
	// every write wakes every store listener in the editor. That is wasteful on its
	// own and it is the most likely source of the intermittent "maximum update
	// depth" React throws mid-turn. So they are queued and flushed once a frame:
	// the user cannot perceive the difference, and the editor sees one update.
	const pendingPatches = useRef<Map<string, any[]>>(new Map());
	const flushHandle = useRef<number | null>(null);

	const flushDraftPatches = useCallback(() => {
		flushHandle.current = null;
		const queued = pendingPatches.current;
		pendingPatches.current = new Map();

		for (const [path, patches] of queued) {
			const current = getDataFromPath(path, props.locationHistory, pageExtractor);
			let next = current;
			for (const patch of patches) next = applyDraftPatch(next, patch);
			if (next === current) continue;
			setData(path, next, props.context.pageName);
		}
	}, [props.locationHistory, props.context.pageName, pageExtractor]);

	const handleDraftPatch = useCallback(
		(data: any) => {
			const target = matchDescriptor(readDescriptors(), data, path =>
				getDataFromPath(path, props.locationHistory, pageExtractor),
			);
			if (!target || !data?.patch) return;

			const queue = pendingPatches.current.get(target.path) ?? [];
			queue.push(data.patch);
			pendingPatches.current.set(target.path, queue);

			if (flushHandle.current === null)
				flushHandle.current = requestAnimationFrame(flushDraftPatches);
		},
		[readDescriptors, flushDraftPatches, props.locationHistory, pageExtractor],
	);

	// Never strand a patch: a turn that ends between the queue and the frame would
	// otherwise leave the canvas one edit behind what the agent says it did.
	useEffect(
		() => () => {
			if (flushHandle.current !== null) cancelAnimationFrame(flushHandle.current);
		},
		[],
	);

	// A write that really did save. Nothing to apply, but the surface may be
	// showing the object, and the sharpest case is a theme edited from the page
	// editor: saved app-wide, invisible on the canvas until something refetches it.
	const [savedObjects, setSavedObjects] = useState<SavedObject[]>([]);

	// Apps this chat has left unpublished work in, and the page the preview shows.
	//
	// Both are facts about a CONVERSATION, so both live on the session and nowhere
	// else. They were in LocalStore, keyed by component, which broke twice over: a
	// brand-new chat opened announcing "1 change waiting in the monkbars draft"
	// about work another chat had done, and the same key would have restored a
	// preview of a page this conversation never touched. Keying by session id
	// fixed the first but not the second: the browser is not where a conversation
	// lives, so reopening the same chat anywhere else still came back blank.
	//
	// The server already records both -- `focus_app_code`, `focus_page_name` and
	// `written_app_codes` on the session -- so that is the only source. In memory
	// during a live turn, read back from the session on resume, and there is
	// deliberately no browser copy to go stale or leak sideways.
	const [pendingApps, setPendingApps] = useState<string[]>([]);
	const rememberPendingApp = useCallback((appCode: string) => {
		// Capped: this is a hint about where to look, not a history.
		setPendingApps(prev => (prev.includes(appCode) ? prev : [appCode, ...prev].slice(0, 5)));
	}, []);
	const forgetPendingApps = useCallback((appCodes: string[]) => {
		setPendingApps(prev => {
			const next = prev.filter(a => !appCodes.includes(a));
			return next.length === prev.length ? prev : next;
		});
	}, []);

	/**
	 * Adopt the context of the conversation being opened, or clear it.
	 *
	 * Called from the two places the conversation changes -- opening one and
	 * starting a new one -- rather than from an effect on the session id. An
	 * effect ran AFTER the fetch that had just set this and cleared it again,
	 * which is the whole reason the server's answer kept vanishing.
	 */
	const adoptSessionContext = useCallback((session: any) => {
		const ctx = readSessionContext(session);
		setPendingApps(ctx.apps.slice(0, 5));
		setPreviewTarget(
			ctx.app && ctx.page ? { appCode: ctx.app, pageName: ctx.page } : undefined,
		);
		// A conversation with nothing to show must not leave the pane open over
		// the next one; with a target it may reopen, if that is the preference.
		setPreviewOpen(!!(ctx.app && ctx.page) && !!preferredPreviewOpenRef.current);
		// The per-turn notice belongs to the turn that produced it.
		setSavedObjects([]);
	}, []);
	const handleObjectChanged = useCallback(
		(data: any) => {
			if (!data?.kind) return;
			const draft = data.draft === true;
			// A POST is a create: the one write that cannot go to a draft.
			const created = String(data.operation ?? '').toUpperCase() === 'POST';
			// The notice is the app builder's; a page signal kind (AdZump's productPick) is not a saved definition.
			if (isBuilderObject(data.kind))
				setSavedObjects(prev =>
					prev.some(
						o =>
							o.kind === data.kind &&
							o.name === (data.name ?? '') &&
							o.draft === draft,
					)
						? prev
						: [...prev, { kind: data.kind, name: data.name ?? '', draft, created }],
				);
			// A drafted change needs somewhere to be reviewed from. A surface with
			// editor tabs has one already; this remembers the app so a surface
			// WITHOUT tabs can show a review bar, and remembers it in LocalStore so
			// the bar comes back after a refresh. The draft outlives the tab it was
			// announced in, so the note about it has to as well.
			if (draft && data.app_code) rememberPendingApp(data.app_code);

			// A page write is the one thing the preview can show. Aim it at that
			// page, and if the pane is already open on the same page, reload it so
			// the change appears without anyone asking.
			//
			// Only when `enablePreview` is on: on a docked sidekick this state would
			// be maintained for a pane that never renders.
			if (enablePreview && data.kind === 'page' && data.app_code && data.name) {
				const next = { appCode: String(data.app_code), pageName: String(data.name) };
				const prev = previewTargetRef.current;
				const samePage = prev?.appCode === next.appCode && prev?.pageName === next.pageName;
				if (!samePage) setPreviewTarget(next);
				// A drafted write is only visible on the draft surface, so follow it
				// there rather than leaving the pane on Live showing the old page and
				// looking like the change did not happen.
				if (draft) setPreviewSurface('draft');
				if (previewOpenRef.current) setPreviewReload(n => n + 1);
				else if (preferredPreviewOpenRef.current) openPreview();
			}
			// A parent component can take a callback; a page cannot, so it gets the
			// same news through the store and an event. Both fire: the page editor
			// uses the callback, the workspace uses the event, and neither knows
			// about the other.
			onObjectSaved?.(data);

			if (changedBindingPath) {
				// Append, reading the CURRENT store value rather than replaying
				// component state, because the handler drains the list and the
				// component's own `savedObjects` never shrinks. Read-modify-write is
				// safe here: SSE events arrive one at a time on one connection.
				const existing = getDataFromPath(
					changedBindingPath,
					props.locationHistory,
					pageExtractor,
				);
				const queue = Array.isArray(existing) ? existing : [];
				setData(
					changedBindingPath,
					[
						...queue,
						{
							kind: data.kind,
							id: data.id ?? '',
							name: data.name ?? '',
							appCode: data.app_code ?? '',
							operation: data.operation ?? '',
							draft,
						},
					],
					props.context.pageName,
				);
			}

			if (onObjectSavedEvent) {
				const savedEvent = props.pageDefinition.eventFunctions?.[onObjectSavedEvent];
				if (savedEvent)
					runEvent(
						savedEvent,
						onObjectSavedEvent,
						props.context.pageName,
						props.locationHistory,
						props.pageDefinition,
					);
			}
		},
		[
			onObjectSaved,
			onObjectSavedEvent,
			changedBindingPath,
			enablePreview,
			openPreview,
			props.locationHistory,
			props.context.pageName,
			props.pageDefinition,
			pageExtractor,
		],
	);

	// handleSend closes over these four, and they are rebuilt whenever the declared
	// descriptors or the page definition change. Naming them in handleSend's
	// dependency array fixes the stale closure but makes handleSend itself churn,
	// and that churn reached InputBar as a "Maximum update depth exceeded" crash.
	// Refs give the current value with a stable identity, which is what this
	// actually needs: the send should use whatever is true when it runs.
	const buildOpenDraftsRef = useRef(buildOpenDrafts);
	// Normalized here rather than at the send, so a page definition still holding
	// the old boolean cannot put a `false` on the wire, where the server would
	// read it as DRAFT and quietly start drafting a surface that asked for live.
	const draftModeRef = useRef(toDraftMode(draftMode));
	const handleDraftPatchRef = useRef(handleDraftPatch);
	const handleObjectChangedRef = useRef(handleObjectChanged);
	buildOpenDraftsRef.current = buildOpenDrafts;
	draftModeRef.current = toDraftMode(draftMode);
	handleDraftPatchRef.current = handleDraftPatch;
	handleObjectChangedRef.current = handleObjectChanged;

	// Sessions are scoped per user + client + agent server side. When the chat is
	// working on a specific app, narrow the history to that app so each workspace
	// gets its own list instead of one shared pile.
	const sessionScopeQuery = targetAppCode ? `&app_code=${encodeURIComponent(targetAppCode)}` : '';

	// Fetch sessions list
	const fetchSessions = useCallback(async () => {
		try {
			const baseUrl = agentBaseUrl(agentEndpoint);
			const response = await fetch(
				`${baseUrl}/sessions?limit=${sessionsPerPage}${sessionScopeQuery}`,
				{
					headers: getAuthHeaders(),
				},
			);
			if (response.ok) {
				const data = await response.json();
				let items: Session[] = [];
				if (Array.isArray(data)) items = data;
				else if (Array.isArray(data?.items)) items = data.items;
				setSessions(items);
				setTotalSessions(data?.total ?? items.length);
			}
		} catch {
			// Silently fail - sessions are optional
		}
	}, [agentEndpoint, getAuthHeaders, sessionsPerPage, sessionScopeQuery]);

	useEffect(() => {
		fetchSessions();
	}, [fetchSessions]);

	// Fetch available models when model selector is enabled
	useEffect(() => {
		if (!showModelSelector) return;
		(async () => {
			try {
				const baseUrl = agentBaseUrl(agentEndpoint);
				const response = await fetch(`${baseUrl}/models`, {
					headers: getAuthHeaders(),
				});
				if (response.ok) {
					const data = await response.json();
					const models = Array.isArray(data?.models) ? data.models : [];
					setAvailableModels(models);
					setModelsSource({
						source: data?.source ?? 'platform',
						sourceClientCode: data?.sourceClientCode,
					});
				}
			} catch {
				// Silently fail — model selector is optional
			}
		})();
	}, [showModelSelector, agentEndpoint, getAuthHeaders]);

	const onSelectModel = useCallback(
		(id: string) => {
			setPickedModel(id);
			if (!personalizationBindingPath) return;
			const current =
				getDataFromPath(personalizationBindingPath, props.locationHistory, pageExtractor) ??
				{};
			setStoreData(
				personalizationBindingPath,
				{ ...current, selectedModel: id },
				pageExtractor.getPageName(),
			);
		},
		[personalizationBindingPath, props.locationHistory, pageExtractor],
	);

	// handleScroll: only re-sticks auto-scroll when at bottom.
	// Never un-sticks here — wheel/touch do that (human-only, so programmatic
	// scroll can't trip it). Scrollbar-drag fires only 'scroll', which we don't
	// trust, so it won't un-stick — accepted tradeoff to keep the race impossible.
	const handleScroll = useCallback(() => {
		const container = messagesContainerRef.current;
		if (!container) return;

		const atBottom =
			container.scrollHeight - container.scrollTop <=
			container.clientHeight + SCROLL_BOTTOM_THRESHOLD_PX;

		// Re-engage auto-scroll when user scrolls back to bottom
		if (atBottom) {
			shouldAutoScrollRef.current = true;
		}
		setIsAtBottom(prev => (prev === atBottom ? prev : atBottom));
	}, []);

	const handleScrollToBottom = useCallback(() => {
		const container = messagesContainerRef.current;
		if (!container) return;

		shouldAutoScrollRef.current = true;
		isNavigatingRef.current = false;
		setIsAtBottom(true);

		// Smooth glide — deliberate button click, so animate (streaming snaps).
		container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
	}, []);

	// Auto-scroll to bottom on new messages (but not when loading earlier).
	// Uses container.scrollTo instead of scrollIntoView to avoid scrolling
	// ancestor elements when the chat is embedded in a scrollable page.
	useEffect(() => {
		const container = messagesContainerRef.current;
		if (!container) return;

		const isNewMessage = messages.length !== prevMessageCountRef.current;
		prevMessageCountRef.current = messages.length;

		// An empty chat holds only the welcome text, which scrolls on a short panel:
		// it is read from its first line, not followed to its last (LZ-870).
		if (!messages.length) {
			container.scrollTop = 0;
			return;
		}

		if (!shouldAutoScrollRef.current) return;

		// Instant scroll while the same message streams (keeps up with fast models).
		// Smooth scroll only when a genuinely new message appears.
		const behavior: ScrollBehavior = isNavigatingRef.current
			? 'auto'
			: isNewMessage
				? 'smooth'
				: 'auto';

		requestAnimationFrame(() => {
			if (shouldAutoScrollRef.current && container) {
				container.scrollTo({ top: container.scrollHeight, behavior });
				isNavigatingRef.current = false;
			}
		});
	}, [messages]);

	// Follow the conversation as it grows, not only when a message changes. A
	// reply keeps typing after its last event, and its chips and copy buttons
	// arrive once it has, so none of that touches `messages` and the effect above
	// never sees it (live 2026-09-29: the chips were left under the input box).
	// Images and cards that open late grow it the same way.
	useEffect(() => {
		const container = messagesContainerRef.current;
		const inner = messagesInnerRef.current;
		if (!container || !inner) return;
		const observer = new ResizeObserver(() => {
			if (prevMessageCountRef.current && shouldAutoScrollRef.current)
				container.scrollTo({ top: container.scrollHeight });
		});
		observer.observe(inner);
		return () => observer.disconnect();
	}, []);

	// Only human-initiated wheel/touch un-stick auto-scroll — programmatic
	// scrollTo never fires them, so the smooth-scroll race can't happen.
	const handleWheel = useCallback((e: React.WheelEvent) => {
		// Only upward scroll un-sticks (deltaY < 0 = viewing older content)
		if (e.deltaY < 0) {
			shouldAutoScrollRef.current = false;
		}
	}, []);

	const handleTouchStart = useCallback((e: React.TouchEvent) => {
		lastTouchYRef.current = e.touches[0]?.clientY ?? 0;
	}, []);

	const handleTouchMove = useCallback((e: React.TouchEvent) => {
		const currentY = e.touches[0]?.clientY ?? 0;
		// Finger moves down on screen → content scrolls up → viewing older content
		if (currentY > lastTouchYRef.current) {
			shouldAutoScrollRef.current = false;
		}
		lastTouchYRef.current = currentY;
	}, []);

	// Restore draft when session changes — but NOT while streaming,
	// because the `done` event updates sessionId and would wipe
	// whatever the user typed in the input while waiting.
	const isStreamingRef = useRef(isStreaming);
	isStreamingRef.current = isStreaming;
	useEffect(() => {
		if (isStreamingRef.current) return;
		const draftKey = sessionId ?? '_new';
		const draft = getDataFromPath(`LocalStore.promptDrafts.${draftKey}`, [], pageExtractor);
		setDraftText(draft?.text ?? '');
	}, [sessionId, pageExtractor]);

	// Load more sessions
	const handleLoadMoreSessions = useCallback(async () => {
		if (loadingMoreSessions) return;
		setLoadingMoreSessions(true);
		try {
			const newOffset = sessions.length;
			const baseUrl = agentBaseUrl(agentEndpoint);
			const response = await fetch(
				`${baseUrl}/sessions?limit=${sessionsPerPage}&offset=${newOffset}${sessionScopeQuery}`,
				{ headers: getAuthHeaders() },
			);
			if (response.ok) {
				const data = await response.json();
				const newItems: Session[] = Array.isArray(data?.items) ? data.items : [];
				setSessions(prev => [...prev, ...newItems]);
				setTotalSessions(data?.total ?? totalSessions);
			}
		} catch {
			// Silently fail
		} finally {
			setLoadingMoreSessions(false);
		}
	}, [
		loadingMoreSessions,
		sessions.length,
		agentEndpoint,
		sessionsPerPage,
		getAuthHeaders,
		totalSessions,
		sessionScopeQuery,
	]);

	// Stop polling for a PROCESSING session
	const stopPolling = useCallback(() => {
		if (pollingRef.current) {
			clearInterval(pollingRef.current);
			pollingRef.current = null;
		}
	}, []);

	// Start polling a PROCESSING session for updates
	const startPolling = useCallback(
		(pollSessionId: string) => {
			stopPolling();
			setIsStreaming(true);

			const poll = async () => {
				try {
					const baseUrl = agentBaseUrl(agentEndpoint);
					const response = await fetch(
						`${baseUrl}/sessions/${pollSessionId}?limit=${messagesPerPage}&offset=0`,
						{ headers: getAuthHeaders() },
					);
					if (!response.ok) return;

					const data = await response.json();
					const history = Array.isArray(data.history) ? data.history : [];
					setMessages(mapHistoryToMessages(history, data.pending_choice));
					setTotalMessages(data.total_history ?? history.length);
					setUsage(extractUsageFromSession(data.session));

					const status = data.session?.status;
					if (status !== 'PROCESSING') {
						stopPolling();
						setIsStreaming(false);
						fetchSessions();
					}
				} catch {
					// Will retry on next interval
				}
			};

			poll();
			pollingRef.current = setInterval(poll, 3000);
		},
		[agentEndpoint, getAuthHeaders, messagesPerPage, stopPolling, fetchSessions],
	);

	// Which session this surface was last watching a run on. The sidekick is on
	// four pages (page editor, workspace, org, ai) and each keeps its own note,
	// so reopening one rejoins the run it was showing rather than whichever run
	// of the user's happens to be newest.
	const activeRunPath = `${LOCAL_STORE_PREFIX}.promptActiveRuns.${props.context.pageName}_${flattenUUID(key)}`;

	const rememberActiveRun = useCallback(
		(runSessionId: string) => {
			setData(activeRunPath, { sessionId: runSessionId }, props.context.pageName);
		},
		[activeRunPath, props.context.pageName],
	);

	/**
	 * Drop the note, unless it has moved on to another run.
	 *
	 * `expected` guards against clearing a record written after the caller
	 * started: the restore below reads the note, asks the server about it, and
	 * only then decides to clear, and a message sent in that window has
	 * already replaced the note with its own run.
	 */
	const forgetActiveRun = useCallback(
		(expected?: string) => {
			if (expected) {
				const record = getDataFromPath(activeRunPath, [], pageExtractor);
				if (record?.sessionId && record.sessionId !== expected) return;
			}
			setData(activeRunPath, undefined, props.context.pageName);
		},
		[activeRunPath, props.context.pageName, pageExtractor],
	);

	/**
	 * Read an agent SSE stream to its end, folding every event into the message
	 * on screen.
	 *
	 * Shared by the send that starts a run and the attach that rejoins one:
	 * both carry the same event stream, and the only difference is that an
	 * attach opens by replaying the turn so far. `replay_start` therefore wipes
	 * this message back to empty before the replay lands, because whatever it holds
	 * came from an earlier read of the same events, and rebuilding is what
	 * makes reattaching idempotent.
	 */
	const consumeStream = useCallback(
		async (
			response: Response,
			assistantMsgId: string,
			initialSessionId: string | null,
		): Promise<{ sessionId: string | null; timedOut: boolean; ended: boolean }> => {
			const reader = response.body?.getReader();
			if (!reader) throw new Error('No response body');

			const decoder = new TextDecoder();
			let buffer = '';
			let assistantText = '';
			let toolRan = false;
			let toolCalls = new Map<string, ToolCall>();
			let agentSpans = new Map<string, AgentSpan>();
			let receivedSessionId = initialSessionId;
			let replaying = false;
			let ended = false;
			let timedOut = false;
			// The assistant message being written INTO, which is not always the
			// one this stream opened with: a steer closes the current bubble and
			// starts another underneath it, so the conversation reads in the
			// order it happened.
			let liveAssistantMsgId = assistantMsgId;
			// Messages this stream added after that opening one (a steer's bubble
			// and the assistant bubble that follows it). A replay rebuilds the
			// turn from nothing, so these are torn down first and recreated as
			// the same events come round again.
			let spawned: string[] = [];

			// Watchdog: detect dead connections (server keepalives every 15s)
			let lastDataAt = Date.now();
			const watchdog = setInterval(() => {
				if (Date.now() - lastDataAt > STREAM_TIMEOUT_MS) {
					timedOut = true;
					abortControllerRef.current?.abort();
					clearInterval(watchdog);
				}
			}, 5_000);

			// eventType is preserved across reader.read() chunks because a
			// single SSE event ("event: foo\ndata: ...\n\n") can be split
			// at any byte boundary. Resetting per-chunk dropped the data
			// line whenever a network read landed between the header and
			// the data, intermittently silently losing craft events.
			let eventType = '';
			try {
				while (true) {
					// The read is guarded on its own, not by the catch around
					// the whole loop, so that only a failure of the CONNECTION
					// is read as one. A throw from the event handling below is
					// a bug in this file and must stay an error: swallowing it
					// here would reattach, replay the same event, throw again,
					// and turn a crash into a reconnect loop.
					let chunk: ReadableStreamReadResult<Uint8Array>;
					try {
						chunk = await reader.read();
					} catch (err: any) {
						// Deliberate: Stop, a session switch, an unmount. The
						// caller asked for this and owns what happens next.
						if (deliberateAbortRef.current) throw err;
						// Everything else is the connection dying under a run
						// that is still working — our watchdog's abort on
						// silence, or the socket simply going away mid-read
						// (`TypeError: network error` in Chrome, `Load failed`
						// in Safari). Report it as a timeout so the caller
						// rejoins and replays.
						//
						// This used to rethrow, which made an ordinary blip
						// terminal: an "Error: network error" bubble, an idle
						// panel, and a 409 on the user's next message because
						// the run they had been told had failed was still
						// going.
						timedOut = true;
						break;
					}
					const { done, value } = chunk;
					if (done) break;
					lastDataAt = Date.now();

					buffer += decoder.decode(value, { stream: true });
					const lines = buffer.split('\n');
					buffer = lines.pop() ?? '';

					for (const line of lines) {
						if (line.startsWith('event: ')) {
							eventType = line.slice(7).trim();
							continue;
						}
						if (line === '') {
							eventType = '';
							continue;
						}
						if (!line.startsWith('data: ') || !eventType) continue;

						let data: any;
						try {
							data = JSON.parse(line.slice(6));
						} catch {
							eventType = '';
							continue;
						}
						const type = eventType;
						eventType = '';

						if (data.session_id) receivedSessionId = data.session_id;

						if (type === 'replay_start') {
							replaying = true;
							assistantText = '';
							toolCalls = new Map();
							agentSpans = new Map();
							const stale = spawned;
							spawned = [];
							liveAssistantMsgId = assistantMsgId;
							setMessages(prev =>
								prev
									.filter(m => !stale.includes(m.id))
									.map(m =>
										m.id === assistantMsgId
											? {
													...m,
													content: '',
													thinking: undefined,
													toolCalls: [],
													agentSpans: [],
													agentStarts: undefined,
													suggestions: undefined,
													data: undefined,
													answerFrom: undefined,
													failed: undefined,
													errorDetail: undefined,
												}
											: m,
									),
							);
							if (data.session_id) {
								setSessionId(data.session_id);
								// Noted as early as possible: for a brand new chat
								// this is the first moment the id exists, and a
								// refresh a second later needs it to find the run.
								rememberActiveRun(data.session_id);
								if (data.session_id !== initialSessionId) {
									// A chat this new is not in the sidebar yet, and
									// the list used to be refreshed only once the
									// turn ended. Switching away before then left
									// the run going with no way back to it.
									fetchSessions();
								}
							}
							continue;
						}

						if (type === 'replay_end') {
							replaying = false;
							// The run's own done event is inside the replay when
							// the turn is already over, so this flag, not the
							// stream ending, is what says nothing more is coming.
							if (data.running === false) ended = true;
							continue;
						}

						if (type === 'steer') {
							const steerId = data.id ?? '';
							const steerText = data.text ?? '';
							const queuedText = pendingSteersRef.current.get(steerId);

							if (data.applied === false) {
								// It never reached the model. Only this tab's own
								// unanswered steers are acted on: one replayed
								// from an earlier attach has already been dealt
								// with, and taking it again would put old text
								// back in the box.
								if (queuedText !== undefined) {
									pendingSteersRef.current.delete(steerId);
									setMessages(prev => prev.filter(m => m.id !== steerId));
									handBackText(queuedText);
								}
								continue;
							}

							pendingSteersRef.current.delete(steerId);
							const nextAssistantId = `${assistantMsgId}_after_${steerId}`;
							setMessages(prev => {
								// Confirm the faded bubble, or draw it for the
								// first time: an attach, or another tab's steer,
								// arrives with no bubble on screen at all.
								const withSteer = prev.some(m => m.id === steerId)
									? prev.map(m =>
											m.id === steerId
												? { ...m, content: steerText, pending: false }
												: m,
										)
									: [
											...prev,
											{
												id: steerId,
												role: 'user' as const,
												content: steerText,
											},
										];
								if (withSteer.some(m => m.id === nextAssistantId)) return withSteer;
								return [
									...withSteer,
									{
										id: nextAssistantId,
										role: 'assistant' as const,
										content: '',
										toolCalls: [],
										agentSpans: [],
									},
								];
							});
							// Everything after this belongs to the new bubble.
							spawned = [...spawned, steerId, nextAssistantId];
							liveAssistantMsgId = nextAssistantId;
							assistantText = '';
							toolCalls = new Map();
							agentSpans = new Map();
							continue;
						}

						if (type === 'done') ended = true;

						processSSEEvent(type, data, {
							assistantMsgId: liveAssistantMsgId,
							currentText: assistantText,
							toolCalls,
							agentSpans,
							setText: (newText: string) => {
								assistantText = newText;
							},
							setMessages,
							setSessionId,
							setUsage,
							showToolCalls,
							collapseWork,
							setFeedbackTurn: turn => setFeedbackTurn(turn),
							setCrafts,
							setActiveCraftId,
							onComplete,
							completeBindingPath,
							props,
							runEvent,
							onDraftPatch: handleDraftPatchRef.current,
							onObjectChanged: handleObjectChangedRef.current,
							replaying,
							markToolRan: () => {
								toolRan = true;
							},
							takeToolRan: () => {
								const ran = toolRan;
								toolRan = false;
								return ran;
							},
						});
					}
				}
			} finally {
				clearInterval(watchdog);
			}

			// A steer with no verdict by the time the run is genuinely over was
			// never read: the worker died, or it arrived in the gap between the
			// agent's last check and the end of the stream. Hand it back rather
			// than leaving a faded bubble on screen forever. Only on a real end
			// A timed-out connection is about to reattach and replay, and the
			// verdict may be in what it replays.
			if (ended && pendingSteersRef.current.size) {
				const orphaned = Array.from(pendingSteersRef.current.entries());
				pendingSteersRef.current.clear();
				const ids = new Set(orphaned.map(([id]) => id));
				setMessages(prev => prev.filter(m => !ids.has(m.id)));
				handBackText(orphaned.map(([, text]) => text).join('\n\n'));
			}

			return { sessionId: receivedSessionId, timedOut, ended };
		},
		[
			showToolCalls,
			collapseWork,
			onComplete,
			completeBindingPath,
			rememberActiveRun,
			fetchSessions,
			setSessionId,
			handBackText,
			props,
		],
	);

	/**
	 * Rejoin a run already in progress on the server.
	 *
	 * The agent keeps working with nobody attached, so a refresh, a closed
	 * panel or a switch to another session costs only the view of it. This is
	 * how that view comes back: the service replays the turn so far and then
	 * streams the rest live.
	 *
	 * Returns false when there is nothing to rejoin (it finished and was
	 * forgotten, or the worker holding it died), which is the caller's cue to
	 * fall back to the persisted transcript.
	 */
	const attachToRun = useCallback(
		async (attachSessionId: string): Promise<boolean> => {
			if (!attachSessionId) return false;
			stopPolling();

			const baseUrl = agentBaseUrl(agentEndpoint);
			let assistantMsgId = '';
			let attempt = 0;
			// Polling owns the streaming state once it takes over, so the
			// cleanup below must not immediately unset what it just set.
			let handedOff = false;

			try {
				while (attempt <= MAX_RECONNECT_ATTEMPTS) {
					// A new stream: nobody has asked to let go of THIS one yet.
					deliberateAbortRef.current = false;
					abortControllerRef.current = new AbortController();
					const response = await fetch(`${baseUrl}/attach`, {
						method: 'POST',
						headers: getAuthHeaders(),
						body: JSON.stringify({ session_id: attachSessionId }),
						signal: abortControllerRef.current.signal,
					});

					if (!response.ok) {
						// 404 is the ordinary answer for "that run is over".
						if (response.status === 404) forgetActiveRun();
						return false;
					}

					setIsStreaming(true);
					shouldAutoScrollRef.current = true;
					setIsAtBottom(true);

					if (!assistantMsgId) {
						assistantMsgId = `asst_attach_${Date.now()}`;
						setMessages(prev => [
							...prev,
							{
								id: assistantMsgId,
								role: 'assistant',
								content: '',
								toolCalls: [],
								agentSpans: [],
							},
						]);
					}

					const result = await consumeStream(response, assistantMsgId, attachSessionId);
					if (!result.timedOut) break;

					// The connection died, not the run. Rejoin it: the replay
					// rebuilds this message, so nothing is shown twice.
					attempt += 1;
					if (attempt > MAX_RECONNECT_ATTEMPTS) {
						handedOff = true;
						startPolling(attachSessionId);
						return true;
					}
					// Back off before retrying. A timeout used to be the only
					// way here and took 45s to notice, which spaced the
					// attempts on its own; a socket that dies mid-read reports
					// instantly, and without this a connection that is flapping
					// would spend all three attempts inside a second and fall
					// through to polling while the network was still settling.
					await new Promise(resolve =>
						setTimeout(resolve, RECONNECT_BACKOFF_MS * attempt),
					);
				}

				forgetActiveRun();
				await fetchSessions();
				return true;
			} catch (err: any) {
				// Deliberately let go of. The run is untouched and whoever
				// aborted us owns what happens next.
				if (err?.name === 'AbortError') return true;
				return false;
			} finally {
				if (!handedOff) setIsStreaming(false);
				abortControllerRef.current = null;
			}
		},
		[
			agentEndpoint,
			getAuthHeaders,
			consumeStream,
			stopPolling,
			startPolling,
			fetchSessions,
			forgetActiveRun,
		],
	);

	// Select a session and load its history
	const handleSelectSession = useCallback(
		async (selectedSessionId: string) => {
			// Already viewing this session, which counts as landed: a URL naming the
			// chat that is already open has got what it asked for.
			if (selectedSessionId === sessionId) return true;

			stopPolling();
			// Let go of whatever this panel was watching. Only the view ends:
			// the run it was attached to carries on, and picking that session
			// again rejoins it.
			releaseStream();
			setIsStreaming(false);
			// Steers belong to the run they were sent into. Rejoining that chat
			// replays them with the agent's verdict; carrying them across to
			// this one would attach them to the wrong conversation.
			pendingSteersRef.current.clear();
			shouldAutoScrollRef.current = true;
			isNavigatingRef.current = true;
			setIsAtBottom(true);
			// A drawer has done its job once a chat is picked, and it is sitting on
			// top of that chat. Not routed through handleSidebarToggle: this is not a
			// preference to remember.
			if (overlaySessions) setSidebarOpen(false);

			try {
				const baseUrl = agentBaseUrl(agentEndpoint);
				const response = await fetch(
					`${baseUrl}/sessions/${selectedSessionId}?limit=${messagesPerPage}&offset=0`,
					{ headers: getAuthHeaders() },
				);
				if (response.ok) {
					const data = await response.json();
					setSessionId(selectedSessionId);

					const history = Array.isArray(data.history) ? data.history : [];
					setMessages(mapHistoryToMessages(history, data.pending_choice));
					setTotalMessages(data.total_history ?? history.length);
					setMessagesOffset(0);
					setUsage(extractUsageFromSession(data.session));

					// What this conversation was about, taken from the SESSION rather
					// than from this browser. The agent records the app and page its
					// writes landed on, so reopening a chat anywhere -- another browser,
					// another machine -- gets its context back. LocalStore is only a
					// same-browser fast path, and the server wins over it.
					// What this conversation is about, from the SESSION. The agent
					// records the app and page its writes landed on, so reopening a chat
					// anywhere -- another browser, another machine -- gets its context
					// back. `context_json` arrives as a JSON STRING, not an object, which
					// is easy to miss: reading `session.context` finds nothing and fails
					// silently, leaving every reopened chat blank.
					adoptSessionContext(data.session);
					// Same as handleNewChat: the previous session's panel must
					// not carry over into the one being opened.
					setCrafts(new Map());
					setActiveCraftId(null);

					// Still working? Rejoin the run, which replays the turn so
					// far and then streams the rest live. Polling the
					// transcript is the fallback for when there is no run left
					// to rejoin: it finished and was forgotten, or the worker
					// holding it died, in which case a PROCESSING session that
					// has not been touched in a minute is simply over.
					if (data.session?.status === 'PROCESSING') {
						const attached = await attachToRun(selectedSessionId);
						if (!attached) {
							const updatedAt = data.session?.updated_at;
							const isStale =
								updatedAt && Date.now() - new Date(updatedAt).getTime() > 60_000;
							if (!isStale) {
								startPolling(selectedSessionId);
							}
						}
					}
					return true;
				}
			} catch {
				// Silently fail
			}
			// Reported rather than thrown. The sessions list has always ignored a
			// failed open and can afford to: the chat the user was already looking
			// at is still there. A session named in a URL has nothing to fall back
			// to, so that caller has to be able to tell it did not land.
			return false;
		},
		[
			sessionId,
			adoptSessionContext,
			agentEndpoint,
			getAuthHeaders,
			messagesPerPage,
			stopPolling,
			startPolling,
			attachToRun,
			overlaySessions,
			releaseStream,
		],
	);

	/**
	 * Rejoin the run this surface was watching when it went away.
	 *
	 * The agent does not stop when the panel does, so a refresh, a navigation
	 * or a closed sidekick costs only the view of the turn. Runs, not sessions,
	 * are what gets restored: a chat that had finished is left alone, and the
	 * user opens it from the history like any other.
	 */
	const restoreAttemptedRef = useRef(false);
	// Whether the restore has had its say yet. State, not a ref, because the
	// opening prompt below waits on it: a ref would leave that effect with no
	// reason to run again once a restore finds nothing to rejoin, and a prompt
	// handed over for sending would sit there unsent.
	const [restoreSettled, setRestoreSettled] = useState(false);
	useEffect(() => {
		if (restoreAttemptedRef.current) return;
		restoreAttemptedRef.current = true;

		const record = readOnly ? undefined : getDataFromPath(activeRunPath, [], pageExtractor);
		const restoreSessionId = record?.sessionId;
		if (!restoreSessionId) {
			setRestoreSettled(true);
			return;
		}

		(async () => {
			try {
				const baseUrl = agentBaseUrl(agentEndpoint);
				const response = await fetch(`${baseUrl}/runs`, { headers: getAuthHeaders() });
				if (!response.ok) return;
				const data = await response.json();
				const live: any[] = Array.isArray(data?.runs) ? data.runs : [];
				if (!live.some(r => r.session_id === restoreSessionId)) {
					// Over and done with while we were away.
					forgetActiveRun(restoreSessionId);
					return;
				}
				// The user got in first, typing and sending while this was still
				// asking. Their new chat wins; restoring over it would replace
				// what they are looking at with a different conversation.
				if (isStreamingRef.current || sessionIdRef.current) return;
				await handleSelectSession(restoreSessionId);
			} catch {
				// Offline or the service is down. Nothing to restore into.
			} finally {
				setRestoreSettled(true);
			}
		})();
		// Once, on mount. Everything it reads is either a ref or stable for the
		// life of the component.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// A session handed over in the URL, by the `openFullPageName` link on a docked
	// sidekick. Reopens that conversation here, and if the agent is still working
	// `handleSelectSession` rejoins the run, so handing over mid-turn replays the
	// turn so far and then carries on live.
	//
	// Sequenced after the restore above for the same reason the initial prompt is:
	// a restore also starts from an empty chat, and both racing to open a session
	// would attach twice. Once the restore settles, either it found a live run of
	// its own -- in which case `sessionIdRef` is set and this stands down -- or
	// there was nothing to rejoin and the URL wins.
	// Settles exactly like `restoreSettled`, and for the same reason: the initial
	// prompt must not fire into the empty chat of a session that is still loading,
	// or a handed-over conversation gains a question nobody asked.
	const [urlSessionSettled, setUrlSessionSettled] = useState(false);
	const urlSessionOpenedRef = useRef(false);
	useEffect(() => {
		if (urlSessionOpenedRef.current) return;
		if (!restoreSettled) return;
		const wanted = initialSessionId?.trim();
		// Nothing to open, or nowhere to open it: settle so the initial prompt and
		// the handed-over prompt are not held up behind a session that is not coming.
		if (!wanted || readOnly || isStreamingRef.current || sessionIdRef.current) {
			setUrlSessionSettled(true);
			return;
		}

		urlSessionOpenedRef.current = true;
		(async () => {
			try {
				if (await handleSelectSession(wanted)) return;
				// Someone else's session, a deleted one, or a typo. Say so in the
				// transcript, the way a stream error is reported, rather than leaving
				// an empty chat that looks like a new one and silently is.
				setMessages([
					{
						id: `sys-${Date.now()}`,
						role: 'assistant',
						content:
							'*That conversation could not be opened. It may have been deleted, or it belongs to someone else. This is a new chat.*',
					},
				]);
			} finally {
				setUrlSessionSettled(true);
			}
		})();
	}, [restoreSettled, readOnly, initialSessionId, handleSelectSession]);

	const handleNewChat = useCallback(() => {
		stopPolling();
		// As in handleSelectSession: stop watching, do not stop the run.
		releaseStream();
		if (overlaySessions) setSidebarOpen(false);
		setIsStreaming(false);
		shouldAutoScrollRef.current = true;
		isNavigatingRef.current = true;
		setIsAtBottom(true);
		setSessionId(null);
		setMessages([]);
		setUsage(null);
		setTotalMessages(0);
		setMessagesOffset(0);
		setFeedbackTurn(null);
		// Crafts belong to the session being left - keeping them rendered the
		// old panel over the fresh chat until the next craft event replaced it.
		setCrafts(new Map());
		setActiveCraftId(null);
		// Context belongs to the conversation being left. Nothing to erase from
		// storage: it was never written anywhere, so clearing the state is the
		// whole job.
		setPreviewTarget(undefined);
		setPreviewOpen(false);
		setPendingApps([]);
		setSavedObjects([]);
	}, [stopPolling, overlaySessions, releaseStream]);

	// The New Chat Binding (opt-in): a page that writes a value there starts a new
	// conversation, as the New chat button does (the AdZump craft's "Start over").
	// The path is cleared at once, so a reload or a re-render never asks again.
	const newChatPath = useMemo(
		() =>
			bindingPath5
				? getPathFromLocation(bindingPath5, props.locationHistory, pageExtractor)
				: undefined,
		[bindingPath5, props.locationHistory, pageExtractor],
	);
	const handleNewChatRef = useRef(handleNewChat);
	handleNewChatRef.current = handleNewChat;
	useEffect(() => {
		if (!newChatPath) return;
		return addListenerAndCallImmediately(
			props.context.pageName,
			(_, value) => {
				if (!newChatAsked(value)) return;
				setData(newChatPath, undefined, props.context.pageName);
				handleNewChatRef.current();
			},
			newChatPath,
		);
	}, [newChatPath, props.context.pageName]);

	// Delete a session
	const handleDeleteSession = useCallback(
		async (deleteSessionId: string) => {
			try {
				const baseUrl = agentBaseUrl(agentEndpoint);
				await fetch(`${baseUrl}/sessions/${deleteSessionId}`, {
					method: 'DELETE',
					headers: getAuthHeaders(),
				});
				setSessions(prev => prev.filter(s => s.session_id !== deleteSessionId));
				setTotalSessions(prev => Math.max(0, prev - 1));
				// If the deleted session was active, clear chat + its panel
				if (sessionId === deleteSessionId) {
					setSessionId(null);
					setMessages([]);
					setTotalMessages(0);
					setMessagesOffset(0);
					setCrafts(new Map());
					setActiveCraftId(null);
				}
			} catch {
				// Silently fail
			}
		},
		[agentEndpoint, getAuthHeaders, sessionId],
	);

	// Rename a session
	const handleRenameSession = useCallback(
		async (renameSessionId: string, newTitle: string) => {
			try {
				const baseUrl = agentBaseUrl(agentEndpoint);
				const response = await fetch(`${baseUrl}/sessions/${renameSessionId}`, {
					method: 'PATCH',
					headers: getAuthHeaders(),
					body: JSON.stringify({ title: newTitle }),
				});
				if (response.ok) {
					setSessions(prev =>
						prev.map(s =>
							s.session_id === renameSessionId ? { ...s, title: newTitle } : s,
						),
					);
				}
			} catch {
				// Silently fail
			}
		},
		[agentEndpoint, getAuthHeaders],
	);

	// Load earlier messages
	const handleLoadEarlierMessages = useCallback(async () => {
		if (loadingMoreMessages || !sessionId) return;
		setLoadingMoreMessages(true);

		const container = messagesContainerRef.current;
		const prevScrollHeight = container?.scrollHeight ?? 0;

		try {
			const newOffset = messagesOffset + messagesPerPage;
			const baseUrl = agentBaseUrl(agentEndpoint);
			const response = await fetch(
				`${baseUrl}/sessions/${sessionId}?limit=${messagesPerPage}&offset=${newOffset}`,
				{ headers: getAuthHeaders() },
			);
			if (response.ok) {
				const data = await response.json();
				const olderMessages = mapHistoryToMessages(data.history ?? []);

				shouldAutoScrollRef.current = false;
				setMessages(prev => [...olderMessages, ...prev]);
				setMessagesOffset(newOffset);
				setTotalMessages(data.total_history ?? totalMessages);

				// Preserve scroll position after prepending
				requestAnimationFrame(() => {
					if (container) {
						const newScrollHeight = container.scrollHeight;
						container.scrollTop = newScrollHeight - prevScrollHeight;
					}
				});
			}
		} catch {
			// Silently fail
		} finally {
			setLoadingMoreMessages(false);
		}
	}, [
		loadingMoreMessages,
		sessionId,
		messagesOffset,
		messagesPerPage,
		agentEndpoint,
		getAuthHeaders,
		totalMessages,
	]);

	// Draft change handler (debounced save to localStorage)
	const handleDraftChange = useCallback(
		(text: string) => {
			// Not pushed back into the input: it is already there. All this owes
			// the keystroke is the debounced save, so the draft survives a
			// refresh, and a note of what the box holds for handBackText.
			liveInputRef.current = text;
			if (saveDraftTimeoutRef.current) {
				clearTimeout(saveDraftTimeoutRef.current);
			}
			saveDraftTimeoutRef.current = setTimeout(() => {
				const draftKey = sessionId ?? '_new';
				if (text.trim()) {
					setData(
						`LocalStore.promptDrafts.${draftKey}`,
						{ text },
						props.context.pageName,
					);
				} else {
					setData(
						`LocalStore.promptDrafts.${draftKey}`,
						undefined,
						props.context.pageName,
					);
				}
			}, 500);
		},
		[sessionId, props.context.pageName],
	);

	const handleSend = useCallback(
		async (text: string, attachments?: Attachment[], displayText?: string) => {
			if (isStreaming || readOnly) return;
			stopPolling();

			wasNewSessionRef.current = sessionId === null;

			const userMsg: Message = {
				id: `user_${Date.now()}`,
				role: 'user',
				content: displayText ?? text,
				attachments,
			};
			setMessages(prev => [...prev, userMsg]);
			setIsStreaming(true);
			shouldAutoScrollRef.current = true;
			setIsAtBottom(true);

			// Clear draft — cancel any pending debounce first
			if (saveDraftTimeoutRef.current) {
				clearTimeout(saveDraftTimeoutRef.current);
				saveDraftTimeoutRef.current = null;
			}
			const draftKey = sessionId ?? '_new';
			setDraftText('');
			setData(`LocalStore.promptDrafts.${draftKey}`, undefined, props.context.pageName);

			const headers = getAuthHeaders();
			let receivedSessionId = sessionId;
			const controller = new AbortController();

			try {
				// A new stream: nobody has asked to let go of THIS one yet.
				deliberateAbortRef.current = false;
				abortControllerRef.current = controller;

				const editorContext = buildEditorContext();
				const drafts = buildOpenDraftsRef.current();
				const body: any = {
					message: text,
					session_id: sessionId,
					...(selectedModel ? { model: selectedModel } : {}),
					...(targetAppCode ? { app_code: targetAppCode } : {}),
					...(editorContext ? { editor_context: editorContext } : {}),
					...(drafts.length ? { open_drafts: drafts } : {}),
					// ALWAYS sent, never omitted. The server defaults an absent or
					// unrecognised value to DRAFT, so leaving this out would silently
					// draft the edits of a surface that asked to write live.
					draft_mode: draftModeRef.current,
				};

				if (attachments?.length) {
					// The shared mapping: a file off this machine goes as base64, one picked from the
					// static or secured files as its url.
					body.attachments = await toChatAttachments(attachments);
				}

				const response = await fetch(agentEndpoint, {
					method: 'POST',
					headers,
					body: JSON.stringify(body),
					signal: controller.signal,
				});

				if (response.status === 409) {
					// A run is already going on this session, started by another
					// tab or by this one before a refresh. Rejoin it rather than
					// putting a second agent on the same history, and hand the
					// message back, because it was not delivered.
					setMessages(prev => prev.filter(m => m.id !== userMsg.id));
					setDraftText(displayText ?? text);
					setIsStreaming(false);
					// Polling is the fallback, exactly as on the timed-out path
					// below: the attach itself can fail on the same bad
					// connection that sent us here, and dropping it silently
					// left the panel idle in front of a run still working.
					const rejoined = await attachToRun(sessionId ?? '');
					if (!rejoined && sessionId) startPolling(sessionId);
					return;
				}

				if (!response.ok) {
					throw new Error(`HTTP ${response.status}: ${response.statusText}`);
				}

				const assistantMsgId = `asst_${Date.now()}`;
				setMessages(prev => [
					...prev,
					{
						id: assistantMsgId,
						role: 'assistant',
						content: '',
						toolCalls: [],
						agentSpans: [],
					},
				]);

				const result = await consumeStream(response, assistantMsgId, sessionId);
				receivedSessionId = result.sessionId;

				// The connection died, not the run: it is still working on the
				// server, so rejoin it instead of settling for a polled
				// transcript. Polling is what attachToRun falls back to.
				if (result.timedOut && receivedSessionId) {
					if (!(await attachToRun(receivedSessionId))) {
						startPolling(receivedSessionId);
					}
					return;
				}

				if (result.timedOut) {
					// Died before anything came back that named the session, so
					// there is no run to rejoin and nothing to poll. This is the
					// one case where a lost connection is still worth reporting.
					// Both bubbles come back out and the text goes to the box,
					// as on the 409 path: the message never reached a run, so
					// the honest state is the one before it was sent.
					forgetActiveRun();
					setMessages(prev =>
						prev.filter(m => m.id !== assistantMsgId && m.id !== userMsg.id),
					);
					handBackText(displayText ?? text);
					throw new Error('Connection lost before the chat started');
				}

				forgetActiveRun();
				// The reply is done: settle it now, not after the session list
				// below comes back (its chips and copy buttons waited on that).
				setIsStreaming(false);

				// Refresh sessions after a message exchange
				await fetchSessions();

				if (onMessage) {
					const messageEvent = props.pageDefinition.eventFunctions?.[onMessage];
					if (messageEvent) {
						await runEvent(
							messageEvent,
							onMessage,
							props.context.pageName,
							props.locationHistory,
							props.pageDefinition,
						);
					}
				}
			} catch (err: any) {
				if (err.name === 'AbortError') {
					// Someone let go on purpose: Stop, a session switch, an
					// unmount. A dead connection never reaches here: it comes
					// back as `timedOut` and is rejoined above.
					return;
				}

				const errorMsg: Message = {
					id: `err_${Date.now()}`,
					role: 'assistant',
					content: collapseWork ? '' : `Error: ${err.message ?? 'Connection failed'}`,
					...(collapseWork
						? { failed: true, errorDetail: err.message ?? 'Connection failed' }
						: {}),
				};
				setMessages(prev => [...prev, errorMsg]);

				if (onError) {
					const errorEvent = props.pageDefinition.eventFunctions?.[onError];
					if (errorEvent) {
						await runEvent(
							errorEvent,
							onError,
							props.context.pageName,
							props.locationHistory,
							props.pageDefinition,
						);
					}
				}
			} finally {
				// Only while this send still owns the stream. The reply settles
				// before the session list refreshes, so a chip click or a queued
				// steer can start the next send in between, and resetting here
				// would switch that run off while it streams. Stop, a new chat and
				// a rejoin let go themselves and leave nothing to reset.
				if (abortControllerRef.current === controller) {
					setIsStreaming(false);
					abortControllerRef.current = null;
				}
			}
		},
		[
			isStreaming,
			readOnly,
			agentEndpoint,
			sessionId,
			selectedModel,
			targetAppCode,
			buildEditorContext,
			// buildOpenDrafts, draftMode, handleDraftPatch and handleObjectChanged
			// are deliberately NOT here: they are read through refs above, which is
			// what keeps the send current without rebuilding it on every render.
			showToolCalls,
			collapseWork,
			onMessage,
			onError,
			onComplete,
			completeBindingPath,
			getAuthHeaders,
			fetchSessions,
			startPolling,
			stopPolling,
			consumeStream,
			attachToRun,
			forgetActiveRun,
			handBackText,
			props.context.pageName,
			props.locationHistory,
			props.pageDefinition,
		],
	);

	/**
	 * Send a message into the turn that is already running.
	 *
	 * POST /chat is not an option here: it answers 409 for the whole length of a
	 * run, because two agents interleaving tool calls and history writes on one
	 * session corrupt both. So this rides the control channel instead, and the
	 * agent folds the text into the conversation at its next turn boundary.
	 *
	 * The bubble drawn here is faded until the agent acknowledges it with a
	 * `steer` event, which is the only proof the model actually read it. Text
	 * that never earns one comes back to the input box.
	 */
	const handleSteer = useCallback(
		async (text: string) => {
			const trimmed = text.trim();
			if (!trimmed || readOnly) return;

			const sid = sessionIdRef.current;
			if (!sid) {
				// A brand new chat whose id has not come back yet: there is no
				// run to address. Send it the moment this one is over.
				queuedSendRef.current = trimmed;
				return;
			}

			const steerId = newSteerId();
			pendingSteersRef.current.set(steerId, trimmed);
			setMessages(prev => [
				...prev,
				{ id: steerId, role: 'user', content: trimmed, pending: true },
			]);
			shouldAutoScrollRef.current = true;
			setIsAtBottom(true);

			const posted = await postSteer({
				baseUrl: agentBaseUrl(agentEndpoint),
				headers: getAuthHeaders(),
				sessionId: sid,
				text: trimmed,
				steerId,
			});
			if (posted === 'queued') return;

			pendingSteersRef.current.delete(steerId);
			setMessages(prev => prev.filter(m => m.id !== steerId));
			if (posted === 'missed') {
				// The run finished between the user typing and pressing send.
				// Nothing was steered and nothing was lost: send it as an
				// ordinary message once this tab agrees it is over.
				queuedSendRef.current = trimmed;
				return;
			}
			handBackText(trimmed);
		},
		[readOnly, agentEndpoint, getAuthHeaders, handBackText],
	);

	/**
	 * One send for the input box: a new message when nothing is running, a steer
	 * when something is. Attachments ride only the first: /steer carries text.
	 */
	const handleUserSend = useCallback(
		(text: string, attachments?: Attachment[]) => {
			liveInputRef.current = '';
			if (isStreaming) {
				handleSteer(text);
				return;
			}
			handleSend(text, attachments);
		},
		[isStreaming, handleSteer, handleSend],
	);

	/**
	 * Send in the editor of a sent message (LZT-2877): rewrite that turn in place.
	 *
	 * The chat lives on the server turn by turn, and the model is fed every saved
	 * turn on each request. So the server first drops the edited message's turn and
	 * every turn after it, then this sends the new text as an ordinary message: its
	 * answer takes the old one's place, here and in the reopened chat. What the
	 * agent already did on the old messages is not undone. Resolves false (and
	 * changes nothing here) when the server could not cut the chat back.
	 */
	const handleEditMessage = useCallback(
		async (messageId: string, text: string): Promise<boolean> => {
			if (isStreaming || readOnly) return false;
			const idx = messages.findIndex(m => m.id === messageId);
			if (idx < 0) return false;
			const original = messages[idx];
			const sid = sessionIdRef.current ?? sessionId;
			let remaining: number | undefined;

			if (sid) {
				const baseUrl = agentBaseUrl(agentEndpoint);
				const headers = getAuthHeaders();
				try {
					let turn = editTurnOf(messages, messageId);
					if (turn === undefined) {
						// Its reply never said which turn it was (it failed): ask the
						// saved chat for the newest turn that opened with this text.
						// None at all means the server never kept it: nothing to cut.
						const res = await fetch(
							`${baseUrl}/sessions/${sid}?limit=${messagesPerPage}&offset=0`,
							{ headers },
						);
						if (!res.ok) return false;
						const data = await res.json();
						const hit = [...(data.history ?? [])]
							.reverse()
							.find((h: any) => h.user_instruction === original.content);
						turn = hit?.turn_number;
					}
					if (turn !== undefined) {
						const res = await fetch(`${baseUrl}/sessions/${sid}/truncate`, {
							method: 'POST',
							headers,
							body: JSON.stringify({ from_turn: turn }),
						});
						if (!res.ok) return false;
						const data = await res.json();
						if (typeof data.total_history === 'number') remaining = data.total_history;
					}
				} catch {
					return false;
				}
			}

			const kept = messages.slice(0, idx);
			setMessages(prev => {
				const at = prev.findIndex(m => m.id === messageId);
				return at < 0 ? prev : prev.slice(0, at);
			});
			if (remaining !== undefined) {
				// "Load earlier messages" pages back from the newest saved turn, so
				// it must count only the turns still here.
				const keptTurns = new Set(kept.map(m => m.turnNumber).filter(n => n !== undefined))
					.size;
				setTotalMessages(remaining);
				setMessagesOffset(keptTurns - messagesPerPage);
			}
			handleSend(
				text,
				original.attachments?.filter(a => !a.expired),
			);
			return true;
		},
		[
			isStreaming,
			readOnly,
			messages,
			sessionId,
			agentEndpoint,
			getAuthHeaders,
			messagesPerPage,
			handleSend,
		],
	);

	// Flush a message that missed its run (see `queuedSendRef`) the moment this
	// tab sees the run end. Deliberately not sent while streaming: that is the
	// 409 this whole path exists to avoid.
	useEffect(() => {
		if (isStreaming || readOnly) return;
		const queued = queuedSendRef.current;
		if (!queued) return;
		queuedSendRef.current = '';
		handleSend(queued);
	}, [isStreaming, readOnly, handleSend]);

	// An opening question handed in by the page the user came from: left at
	// `pendingPromptPath` for this chat to take, or given literally as
	// `initialPrompt`. Guarded by a ref rather than the dependency list: handleSend
	// is rebuilt on nearly every state change, so a plain dependency would resend
	// on each stream tick. Only ever fires into an empty chat.
	const initialSentRef = useRef(false);
	useEffect(() => {
		if (initialSentRef.current) return;
		// A restore has an empty chat too, right up to the moment the rejoined
		// turn lands. Sending into it would start a second run. A session named in
		// the URL is the same hazard: it is still loading and still looks empty.
		if (!restoreSettled || !urlSessionSettled) return;
		if (messages.length > 0 || isStreaming || readOnly) return;

		// Read here rather than on mount, and cleared in the same tick as the
		// send: a handed-over prompt is the only copy there is, so it is spent
		// only when there is actually a send to spend it on.
		// A handed-over `{ text, display }` sends text and shows display (pendingPrompt.ts).
		const handedOver = pendingPromptPath
			? readPendingPrompt(
					getDataFromPath(pendingPromptPath, props.locationHistory, pageExtractor),
				)
			: undefined;
		const text = handedOver ? handedOver.text : initialPrompt;
		if (!text || typeof text !== 'string') return;

		initialSentRef.current = true;
		if (pendingPromptPath && handedOver)
			setData(pendingPromptPath, undefined, props.context.pageName);
		handleSend(text, undefined, handedOver?.display);
	}, [
		restoreSettled,
		urlSessionSettled,
		initialPrompt,
		pendingPromptPath,
		messages.length,
		isStreaming,
		readOnly,
		handleSend,
		props.locationHistory,
		props.context.pageName,
		pageExtractor,
	]);

	// A docked chat stays open while the page around it changes, so a button on
	// that page ("Summarize this item") hands its question over while the chat
	// already holds a conversation. Taken into that conversation once the agent
	// is idle; one that arrives mid-turn waits for the turn to end.
	const [pendingTick, setPendingTick] = useState(0);
	useEffect(() => {
		if (!pendingPromptPath) return;
		return addListenerAndCallImmediately(
			props.context.pageName,
			() => setPendingTick(t => t + 1),
			pendingPromptPath,
		);
	}, [pendingPromptPath, props.context.pageName]);
	useEffect(() => {
		if (!pendingPromptPath || (!initialSentRef.current && messages.length === 0)) return;
		if (!restoreSettled || !urlSessionSettled || isStreaming || readOnly) return;
		const pending = readPendingPrompt(
			getDataFromPath(pendingPromptPath, props.locationHistory, pageExtractor),
		);
		if (!pending) return;
		initialSentRef.current = true;
		setData(pendingPromptPath, undefined, props.context.pageName);
		handleSend(pending.text, undefined, pending.display);
	}, [pendingTick, isStreaming, restoreSettled, urlSessionSettled]);

	const handleStop = useCallback(() => {
		releaseStream();
		stopPolling();
		setIsStreaming(false);

		// Letting go of the stream here means the agent's verdict on any steer
		// in flight will never be seen, so settle them now: a stopped run reads
		// nothing more, and the text belongs back in the box.
		if (pendingSteersRef.current.size) {
			const orphaned = Array.from(pendingSteersRef.current.entries());
			pendingSteersRef.current.clear();
			const ids = new Set(orphaned.map(([id]) => id));
			setMessages(prev => prev.filter(m => !ids.has(m.id)));
			handBackText(orphaned.map(([, text]) => text).join('\n\n'));
		}
		// Deliberately ended, so there is nothing to rejoin on the next load.
		forgetActiveRun();

		// Tell the backend to stop the agent loop. This is now the ONLY thing
		// that ends a run: dropping the stream leaves it working, which is what
		// lets the panel close and the page refresh without losing the turn.
		const sid = sessionIdRef.current;
		if (sid) {
			const baseUrl = agentBaseUrl(agentEndpoint);
			fetch(`${baseUrl}/stop`, {
				method: 'POST',
				headers: getAuthHeaders(),
				body: JSON.stringify({ session_id: sid }),
			}).catch(() => {});
		}
	}, [stopPolling, agentEndpoint, getAuthHeaders, forgetActiveRun, handBackText, releaseStream]);

	// ADZ-1998 (Stop Ends Steps): nothing is streaming any more (Stop, or the reply ended or was
	// let go of), so a step still drawn as running never gets its result: it ends as stopped.
	useEffect(() => {
		if (isStreaming || !stopEndsSteps || !stepCard) return;
		setMessages(prev => stopRunningInMessages(prev, Date.now()));
	}, [isStreaming, stopEndsSteps, stepCard]);

	useEffect(() => {
		return () => {
			// Stop watching, on purpose, without a /stop: the run outlives this
			// component and the note in LocalStore is what finds it again.
			releaseStream();
			stopPolling();
			if (saveDraftTimeoutRef.current) {
				clearTimeout(saveDraftTimeoutRef.current);
			}
		};
	}, [stopPolling, releaseStream]);

	// Feedback handler — calls POST /api/ai/learning/feedback
	const handleFeedback = useCallback(
		async (messageId: string, turnNumber: number, rating: number) => {
			const targetSessionId = sessionId ?? feedbackTurn?.sessionId;
			if (!targetSessionId || !enableFeedback) return;

			// Optimistically update the message's feedback rating
			setMessages(prev =>
				prev.map(m => (m.id === messageId ? { ...m, feedbackRating: rating } : m)),
			);

			try {
				await fetch(`${learningBaseUrl(agentEndpoint)}/feedback`, {
					method: 'POST',
					headers: getAuthHeaders(),
					body: JSON.stringify({
						session_id: targetSessionId,
						turn_number: turnNumber,
						rating,
						feedback_type: 'RATING',
					}),
				});
			} catch {
				// Revert on failure
				setMessages(prev =>
					prev.map(m => (m.id === messageId ? { ...m, feedbackRating: undefined } : m)),
				);
			}
		},
		[sessionId, feedbackTurn, enableFeedback, agentEndpoint, getAuthHeaders],
	);

	// Confirmation response handler — updates action status and sends choice to POST /confirm
	const handleActionResponse = useCallback(
		async (confirmationId: string, approved: boolean, selectedValue: string) => {
			const sid = sessionIdRef.current;
			if (!sid) return;

			// Only a card the server has not decided yet is touched: an expiry or
			// the tool's result may land while the click is still travelling.
			const update = (patch: Partial<ConfirmationAction>) =>
				setMessages(prev =>
					prev.map(m => ({
						...m,
						confirmationActions: m.confirmationActions?.map(a =>
							a.confirmationId === confirmationId && a.status === 'pending'
								? { ...a, ...patch }
								: a,
						),
					})),
				);

			// Buttons off while the click travels. The card never says "Approved"
			// from the click: only the tool's result row does that, once the change
			// was really made (LZT-1952, LZ-828: a 200 from a worker that does not
			// hold the run showed "Approved: Link Items", the run then expired and
			// nothing was written).
			update({ sending: true, selectedValue });

			try {
				const baseUrl = agentBaseUrl(agentEndpoint);
				const response = await fetch(`${baseUrl}/confirm`, {
					method: 'POST',
					headers: getAuthHeaders(),
					body: JSON.stringify({
						confirmation_id: confirmationId,
						session_id: sid,
						approved,
						selected: selectedValue,
					}),
				});
				// 404 / 410: nothing was waiting for this answer (detail.status is
				// "expired"). The card had timed out, or the run behind it stopped
				// or ended, so the click did nothing.
				if (response.status === 404 || response.status === 410) {
					update({ sending: false, status: 'expired', expiredReason: 'late' });
					return;
				}
				if (!response.ok) {
					// Not taken: leave the card answerable so they can click again.
					update({ sending: false });
					return;
				}
				// Taken. What happened is told by the run: the tool's result row, or
				// `confirmation_expired` if the answer never reached it.
				update({ sending: false, sent: true });
			} catch {
				// Network failure: let them try again. If it never arrives the
				// server expires the card and says so.
				update({ sending: false });
			}
		},
		[agentEndpoint, getAuthHeaders],
	);

	const hasEarlierMessages =
		totalMessages > 0 && messagesOffset + messagesPerPage < totalMessages;

	return (
		<div
			ref={rootRef}
			className={`comp compPrompt${overlaySessions ? ' _overlaySessions' : ''}`}
			style={styleProperties.comp ?? {}}
			onMouseEnter={() => setHover(true)}
			onMouseLeave={() => setHover(false)}
		>
			<HelperComponent context={props.context} definition={props.definition} />

			{showSessions && (
				<SessionList
					sessions={sessions}
					activeSessionId={sessionId}
					onSelectSession={handleSelectSession}
					onNewChat={handleNewChat}
					onDeleteSession={handleDeleteSession}
					onRenameSession={handleRenameSession}
					isOpen={sidebarOpen}
					onToggle={handleSidebarToggle}
					definition={props.definition}
					styleProperties={styleProperties}
					hasMore={sessions.length < totalSessions}
					loadingMore={loadingMoreSessions}
					onLoadMore={handleLoadMoreSessions}
					newChatLabel={resolvedNewChatLabel ?? newChatLabel}
					yourChatsLabel={resolvedYourChatsLabel ?? yourChatsLabel}
					deleteConfirmMessage={resolvedDeleteConfirmMessage ?? deleteConfirmMessage}
					sidebarWidth={sidebarWidth}
					sidebarRef={sidebarRef}
					onResizeStart={handleResizeStart}
					newChatSidebarIcon={newChatSidebarIcon}
					renameIcon={renameIcon}
					deleteIcon={deleteIcon}
					footer={
						keepsThings(agentBaseUrl(agentEndpoint)) && (
							<AgentKeeps
								baseUrl={agentBaseUrl(agentEndpoint)}
								getHeaders={getAuthHeaders}
								refreshOn={sessions}
								onOpenChat={handleSelectSession}
								deleteIcon={deleteIcon ?? 'fa fa-trash'}
							/>
						)
					}
				/>
			)}

			<div
				className={`_promptMain${messages.length === 0 && !hasEarlierMessages ? ' _promptEmpty' : ''}${activeCraftId ? ' _hasCraft' : ''}`}
			>
				{(showSessions || sessionId) && (
					<div className="_promptTopBar">
						{showSessions && (
							<button
								className="_sidebarToggle"
								onClick={handleSidebarToggle}
								title="Toggle sessions"
								type="button"
								aria-label="Toggle sessions"
							>
								<i className={sidebarToggleIcon} aria-hidden="true" />
							</button>
						)}
						<div className="_promptTopRight">
							{enablePreview && previewTarget && !previewOpen && (
								<button
									className="_promptPreviewOpenButton"
									onClick={openPreview}
									title={`Show /${previewTarget.pageName} beside the chat`}
									type="button"
									aria-label="Show the page beside the chat"
								>
									<i className={previewIcon} aria-hidden="true" />
								</button>
							)}
							{openFullPageName && sessionId && (
								// An anchor, not a button: a new browser tab keeps whatever
								// this panel is docked beside alive -- most sharply the
								// workspace's open tab set -- and it makes the link
								// ctrl-clickable and middle-clickable for free.
								//
								// Gated on `sessionId` because there is nothing to hand over
								// before one exists: the id arrives with the first turn's
								// `done` event.
								<a
									className="_promptOpenFullButton"
									href={getHref(
										`/${openFullPageName}/${sessionId}`,
										window.location,
									)}
									target="_blank"
									rel="noopener noreferrer"
									title="Continue this chat on a full page"
									aria-label="Continue this chat on a full page"
								>
									<i className={openFullIcon} aria-hidden="true" />
								</a>
							)}
							{sessionId && (
								<button
									className="_newChatTopButton"
									onClick={handleNewChat}
									title="New chat"
									type="button"
									aria-label="New chat"
								>
									<i className={newChatTopIcon} aria-hidden="true" />
								</button>
							)}
						</div>
					</div>
				)}

				<SavedNotice
					objects={savedObjects}
					draftMode={toDraftMode(draftMode)}
					onDismiss={() => setSavedObjects([])}
				/>

				<div
					className="_promptMessages"
					ref={messagesContainerRef}
					onScroll={handleScroll}
					onWheel={handleWheel}
					onTouchStart={handleTouchStart}
					onTouchMove={handleTouchMove}
					style={styleProperties.messagesContainer ?? {}}
				>
					<SubHelperComponent
						definition={props.definition}
						subComponentName="messagesContainer"
					/>
					<ThinkingScope
						className="_promptMessagesInner"
						ref={messagesInnerRef}
						shared={thinkingShared}
					>
						{hasEarlierMessages && (
							<button
								className="_loadEarlierMessages"
								onClick={handleLoadEarlierMessages}
								disabled={loadingMoreMessages}
							>
								{loadingMoreMessages ? 'Loading...' : 'Load earlier messages'}
							</button>
						)}
						{messages.length === 0 && !hasEarlierMessages && (
							<div className="_emptyState">
								<h2 className="_emptyTitle">
									{resolvedWelcomeMessage ?? welcomeMessage}
								</h2>
							</div>
						)}
						{messages.map(msg => {
							const isLatest = msg.id === messages.at(-1)?.id;
							const isLive = isStreaming && msg.role === 'assistant' && isLatest;
							// Collapse Work: the thinking, tools, agent cards and in-between
							// text fold into one line; only the answer shows under it.
							const folded = collapseWork && msg.role === 'assistant';
							const split = folded ? splitWork(msg, isLive, errorText) : undefined;
							const waitingOnUser = (msg.confirmationActions ?? []).some(
								isAwaitingAnswer,
							);
							// Step card: the turn's tools are the rows of one card (helpers
							// under the step that spawned them), so the parts carry neither.
							const stepData =
								stepCard && showToolCalls && msg.role === 'assistant'
									? buildStepRows(msg.toolCalls ?? [], msg.agentSpans ?? [])
									: undefined;
							const stepRunning = !!stepData?.rows.some(r => r.status === 'running');
							const parts =
								msg.role === 'assistant'
									? splitReply(
											{
												thinking: msg.thinking ?? '',
												content: split ? split.work : msg.content,
												toolCalls: stepData
													? []
													: orchestratorToolCalls(msg),
												agentSpans: stepData
													? (msg.agentSpans ?? []).filter(sp =>
															stepData.looseSpans.includes(sp.key),
														)
													: (msg.agentSpans ?? []),
											},
											msg.agentStarts ?? [],
										)
									: [];
							const answer = parts.at(-1);
							const agentRunning = (msg.agentSpans ?? []).some(
								sp => sp.status === 'running',
							);
							const working =
								agentRunning || (msg.toolCalls ?? []).some(tc => tc.isRunning);
							const partsView = parts.map((part, i) => {
								const isAnswer = i === parts.length - 1;
								return (
									<React.Fragment key={`${msg.id}-part-${i}`}>
										<ThinkingBlock
											isActive={
												// The card's pulsing dot shows a running agent.
												isAnswer &&
												isLive &&
												!agentRunning &&
												!stepRunning &&
												(!part.content ||
													part.toolCalls.some(tc => tc.isRunning))
											}
											toolCalls={showToolCalls ? part.toolCalls : []}
											reasoningContent={part.thinking || undefined}
											expandIcon={expandIcon}
											collapseIcon={collapseIcon}
											componentKey={key ?? ''}
											styles={styleProperties}
										/>
										{(folded || !isAnswer) &&
											part.content &&
											// the answer streams in after the card, not as lines beside it
											!(stepData && folded && isLive) && (
												<ChatMessage
													role="assistant"
													content={part.content}
													componentKey={key ?? ''}
													styles={styleProperties}
													definition={props.definition}
													showActions={false}
												/>
											)}
										{part.agentSpans.length > 0 && (
											<AgentGroup
												spans={part.agentSpans}
												expandIcon={expandIcon}
												collapseIcon={collapseIcon}
												componentKey={key ?? ''}
												styles={styleProperties}
											/>
										)}
									</React.Fragment>
								);
							});
							const stepCardView = stepData?.rows.length ? (
								<StepCard
									rows={stepData.rows}
									expandIcon={expandIcon}
									collapseIcon={collapseIcon}
									onAction={message => handleSend(message)}
									actionsDisabled={isStreaming}
								/>
							) : null;
							return (
								<React.Fragment key={msg.id}>
									{msg.attachments?.length ? (
										<div className="_messageAttachments">
											{msg.attachments.map(att => (
												<AttachmentThumb
													key={att.id}
													type={att.type}
													name={att.name}
													url={att.url}
													expired={att.expired}
													fileIcon={fileIcon}
													expiredIcon={expiredAttachmentIcon}
												/>
											))}
										</div>
									) : null}
									{folded ? (
										<WorkSummary
											live={isLive}
											waiting={waitingOnUser}
											thinkingText={thinkingText}
											durationMs={msg.durationMs}
											steps={
												stepData?.rows.length ||
												(msg.toolCalls?.length ?? 0)
											}
											hasDetails={
												!!split?.work.trim() ||
												!!msg.thinking ||
												!!msg.toolCalls?.length ||
												!!msg.agentSpans?.length ||
												!!msg.errorDetail
											}
											expandIcon={expandIcon}
											collapseIcon={collapseIcon}
											liveBody={!!stepCardView}
											hideLiveHeader={!!stepCardView}
											wide={!!stepCardView}
											labelSeparator={stepCardView ? ', ' : undefined}
										>
											{stepCardView}
											{partsView}
											{msg.errorDetail && (
												<div className="_workError">
													Error: {msg.errorDetail}
												</div>
											)}
										</WorkSummary>
									) : (
										<>
											{stepCardView}
											{partsView}
										</>
									)}
									{!(folded && isLive) && (
										<ChatMessage
											role={msg.role}
											content={
												split
													? split.answer
													: answer
														? answer.content
														: msg.content
											}
											pending={msg.pending}
											copyText={
												split
													? split.answer
													: parts
															.map(part => part.content)
															.filter(Boolean)
															.join('\n\n')
											}
											componentKey={key ?? ''}
											styles={styleProperties}
											isStreaming={isLive}
											working={working}
											definition={props.definition}
											copyIcon={copyIcon}
											copySuccessIcon={copySuccessIcon}
											enableFeedback={!!enableFeedback}
											feedbackRating={msg.feedbackRating}
											turnNumber={msg.turnNumber}
											messageId={msg.id}
											onFeedback={handleFeedback}
											thumbsUpIcon={thumbsUpIcon}
											thumbsDownIcon={thumbsDownIcon}
											onEdit={
												enableEditMessage &&
												!readOnly &&
												canEditMessage(msg)
													? (text: string) =>
															handleEditMessage(msg.id, text)
													: undefined
											}
											editDisabled={isStreaming}
											editIcon={editMessageIcon}
											footer={
												msg.suggestions && (
													<SuggestionButtons
														suggestions={msg.suggestions}
														onSelect={handleSend}
														disabled={isStreaming || !isLatest}
													/>
												)
											}
										>
											{msg.data?.map((payload, i) => (
												<InlineDataRenderer
													key={`${msg.id}-data-${i}`}
													payload={payload}
													loadFile={loadAgentFile}
													fileIcon={fileIcon}
													confirmed={msg.dataConfirmed}
													confirmedMeta={msg.dataConfirmedMeta}
													disabled={isStreaming || !isLatest}
													onRespond={(sendText, displayText, meta) => {
														setMessages(prev =>
															prev.map(m =>
																m.id === msg.id
																	? {
																			...m,
																			dataConfirmed: true,
																			dataConfirmedMeta: meta,
																		}
																	: m,
															),
														);
														handleSend(
															sendText,
															undefined,
															displayText,
														);
													}}
												/>
											))}
											{msg.craftIds?.map(craftId => {
												const craft = crafts.get(craftId);
												if (!craft?.inline) return null;
												// drawn again later (same id): it shows in the latest message only
												const holders = messages.filter(m =>
													m.craftIds?.includes(craftId),
												);
												if (
													holders.length &&
													holders[holders.length - 1].id !== msg.id
												)
													return null;
												return (
													<div
														key={`${msg.id}-craft-${craftId}`}
														className="_inlineCraft"
													>
														<CraftRenderer
															blocks={craft.blocks}
															definition={props.definition}
															styleProperties={styleProperties}
															sessionId={sessionId}
															agentEndpoint={agentEndpoint}
															onSend={handleSend}
															getAuthHeaders={getAuthHeaders}
															inline
															onOpenPanel={() =>
																setActiveCraftId(craftId)
															}
															onSeedInput={seedChatInput}
															host={craftHost}
														/>
													</div>
												);
											})}
										</ChatMessage>
									)}
									{msg.confirmationActions?.map(action => (
										<ActionBlock
											key={action.confirmationId}
											action={action}
											onRespond={handleActionResponse}
										/>
									))}
								</React.Fragment>
							);
						})}
						{/* "The agent is starting on your message", so only for a message
						    it has started on. A queued steer (`pending`) is last in the
						    list while the reply ABOVE it is still being written, and the
						    indicator under it read as a second answer starting in
						    parallel with the first (QA-0471). It is answered after the
						    current step, in its own reply, and the bubble says so. */}
						{isStreaming &&
							messages.at(-1)?.role === 'user' &&
							!messages.at(-1)?.pending &&
							(collapseWork ? (
								<WorkSummary
									live
									thinkingText={thinkingText}
									steps={0}
									hasDetails={false}
								/>
							) : (
								<ThinkingBlock
									isActive={true}
									toolCalls={[]}
									toolRunningIcon={toolRunningIcon}
									toolSuccessIcon={toolSuccessIcon}
									toolErrorIcon={toolErrorIcon}
									expandIcon={expandIcon}
									collapseIcon={collapseIcon}
								/>
							))}
					</ThinkingScope>
				</div>

				{Array.from(crafts.values()).some(c => !c.inline) && !activeCraftId && (
					<div className="_craftCardsBar">
						{Array.from(crafts.values())
							.filter(c => !c.inline)
							.map(c => {
								const subtitle = c.blocks.find(
									(b: any) => b.type === 'badge',
								)?.label;
								return (
									<CraftCard
										key={c.id}
										title={c.title}
										subtitle={subtitle}
										onClick={() => setActiveCraftId(c.id)}
										definition={props.definition}
										styleProperties={styleProperties}
									/>
								);
							})}
					</div>
				)}
				<div className="_scrollToBottomAnchor">
					<button
						className={`_scrollToBottom${isAtBottom || !messages.length ? ' _hidden' : ''}`}
						onClick={handleScrollToBottom}
						title="Scroll to bottom"
						type="button"
						aria-label="Scroll to bottom"
					>
						<i className={scrollToBottomIcon} aria-hidden="true" />
					</button>
				</div>
				{showDraftReview && pendingApps.length > 0 && (
					<PendingDraftBar
						appCodes={pendingApps}
						getAuthHeaders={getAuthHeaders}
						onEmpty={forgetPendingApps}
						workspaceUrlPattern={draftWorkspaceUrl}
						workspaceLabel={draftWorkspaceLabel}
					/>
				)}
				{enablePreview && previewTarget && !previewOpen && (
					<div className="_promptPreviewOffer">
						<i className="fa fa-window-restore" aria-hidden="true" />
						<span>
							Changed <strong>{previewTarget.pageName}</strong>. See it next to the
							chat?
						</span>
						<button
							type="button"
							className="_promptPreviewOfferGo"
							onClick={openPreview}
						>
							Show the page
						</button>
					</div>
				)}
				<div className="_promptInputWrapper">
					{(props as any).inputAddon}
					<InputBar
						appCode={targetAppCode}
						placeholder={resolvedPlaceholder ?? placeholder}
						steerPlaceholder={resolvedSteerPlaceholder ?? steerPlaceholder}
						disabled={!!readOnly}
						isStreaming={isStreaming}
						onSend={handleUserSend}
						onStop={handleStop}
						definition={props.definition}
						styleProperties={styleProperties}
						initialText={textPush.text}
						textRevision={textPush.rev}
						onTextChange={handleDraftChange}
						sendIcon={sendIcon}
						stopIcon={stopIcon}
						addAttachmentIcon={addAttachmentIcon}
						removeAttachmentIcon={removeAttachmentIcon}
						fileIcon={fileIcon}
						enableVoiceInput={enableVoiceInput}
						videoUploadPath={videoUploadPath}
						videoMaxSizeMB={videoMaxSizeMB}
						microphoneIcon={microphoneIcon}
						microphoneActiveIcon={microphoneActiveIcon}
						textareaRef={promptInputRef}
						ariaKeyShortcuts={shortcutAria}
						shortcutHint={shortcutHint?.(styleProperties?.shortcutHint)}
					/>
					<div className="_promptBottomBar">
						{showModelSelector && filteredModels.length > 0 && (
							<ModelSelector
								models={filteredModels}
								selectedModel={selectedModel}
								onSelectModel={onSelectModel}
								disabled={isStreaming}
								title={sourceLabel(modelsSource)}
							/>
						)}
						{showSettingsButton && !!settingsButtonVisibility && settingsUrl && (
							<a
								className="_settingsButton"
								href={getHref(settingsUrl, window.location)}
								onClick={e => {
									if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0)
										return;
									e.preventDefault();
									navigateInApp(getHref(settingsUrl, window.location));
								}}
								title="Settings"
								aria-label="Settings"
							>
								<i className="fa fa-gear" aria-hidden="true" />
							</a>
						)}
						{usage && !collapseWork && <UsageBar usage={usage} />}
					</div>
				</div>

				{messages.length === 0 && !hasEarlierMessages && quickActionLabels.length > 0 && (
					<div
						className={`_quickActions ${quickActionLayout}`}
						role="group"
						aria-label="Quick actions"
					>
						{quickActionLabels.map((label: string, i: number) => {
							const prompt = quickActionPrompts[i] ?? '';
							const icon = quickActionIcons[i] ?? '';
							const isDisabled = !prompt;
							if (!label) return null;
							return (
								<button
									key={i}
									className={`_quickActionItem${isDisabled ? ' _quickActionDisabled' : ''}`}
									onClick={isDisabled ? undefined : () => handleSend(prompt)}
									disabled={isDisabled || isStreaming}
									type="button"
									aria-label={isDisabled ? `${label} - coming soon` : label}
								>
									{icon && (
										<i
											className={`${icon} _quickActionIcon`}
											aria-hidden="true"
										/>
									)}
									<span className="_quickActionLabel">{label}</span>
									{isDisabled && (
										<span className="_quickActionBadge" aria-hidden="true">
											Soon
										</span>
									)}
								</button>
							);
						})}
					</div>
				)}
			</div>
			{enablePreview && previewOpen && previewTarget && (
				<div
					className="_promptPreviewPane"
					ref={previewRef}
					style={{ width: `${previewWidth}px` }}
				>
					<button
						className="_promptPreviewResizer"
						onMouseDown={handlePreviewResizeStart}
						aria-label="Resize the preview"
					/>
					<PagePreview
						appCode={previewTarget.appCode}
						pageName={previewTarget.pageName}
						clientCode={previewClientCode}
						surface={previewSurface}
						onSurfaceChange={changePreviewSurface}
						device={previewDevice}
						onDeviceChange={changePreviewDevice}
						reloadSignal={previewReload}
						onTargetChange={retargetPreview}
						onClose={closePreview}
						reloadIcon={previewReloadIcon}
					/>
				</div>
			)}
			{activeCraft && (
				<CraftPanel
					craft={activeCraft}
					onClose={() => setActiveCraftId(null)}
					definition={props.definition}
					styleProperties={styleProperties}
					sessionId={sessionId}
					agentEndpoint={agentEndpoint}
					onSend={handleSend}
					getAuthHeaders={getAuthHeaders}
					onSeedInput={seedChatInput}
					host={craftHost}
				/>
			)}
		</div>
	);
}
