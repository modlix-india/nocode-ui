import axios from 'axios';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { authHeaders } from '../functions/call/auth';
import {
	clock,
	useVoiceRecorder,
	VoiceRecorderError,
	VoiceRecording,
} from '../util/useVoiceRecorder';

/**
 * Voice input and "Improve text" for a TextArea or TextBox (LZT-2990). Both are opt-in properties of the field
 * (voiceInput, improveText); with neither on, nothing here is rendered and the field is exactly as before.
 *
 * - The microphone records (tap to start, tap to stop, stops by itself at the limit), posts the recording to the
 *   speech to text route and puts the text in at the cursor, or at the end when the field was never clicked into.
 * - Improve sends the field's text to the improve route and shows the suggestion in an editable box. The field keeps
 *   the person's own text until they choose "Use this"; after that an Undo puts it back.
 *
 * Nothing is saved: the text goes into the field the same way typing does, and the page's own Save still decides.
 */

export const DEFAULT_VOICE_URL = '/api/ai/leadzump/dictation';
export const DEFAULT_IMPROVE_URL = '/api/ai/leadzump/text/improve';
export const DEFAULT_VOICE_MAX_SECONDS = 120;
export const DEFAULT_MIC_ICON = 'fa fa-solid fa-microphone';
export const DEFAULT_MIC_ACTIVE_ICON = 'fa fa-solid fa-stop';
export const DEFAULT_IMPROVE_ICON = 'fa fa-solid fa-wand-magic-sparkles';

export interface TextSelection {
	start: number;
	end: number;
}

export interface TextAssistProps {
	value: string;
	onApply: (text: string) => void;
	disabled?: boolean;
	getSelection?: () => TextSelection | undefined;
	focusInput?: () => void;
	maxChars?: number;
	voiceInput?: boolean;
	voiceInputUrl?: string;
	voiceMaxSeconds?: number;
	voiceLanguage?: string;
	improveText?: boolean;
	improveTextUrl?: string;
	improveTextKind?: string;
	microphoneIcon?: string;
	microphoneActiveIcon?: string;
	improveTextIcon?: string;
	styles?: any;
}

const RECORDER_MESSAGES: Record<VoiceRecorderError, string> = {
	unsupported: 'This browser cannot record audio. Try a recent Chrome, Safari, Edge or Firefox.',
	insecure: 'Voice input needs a secure (https) page.',
	denied: 'Microphone access is blocked. Allow the microphone for this site in your browser settings, then try again.',
	noMicrophone: 'No microphone was found. Connect one and try again.',
	failed: 'Recording could not start. Try again.',
};

/** The text with `addition` put in at the selection (replacing it), or at the end; spaces kept sensible. */
export function insertText(current: string, addition: string, selection?: TextSelection): string {
	const add = (addition ?? '').trim();
	if (!add) return current ?? '';
	const text = current ?? '';
	if (!selection) {
		if (!text.trim()) return add;
		const base = text.replace(/[ \t]+$/, '');
		return base + (/\n$/.test(base) ? '' : ' ') + add;
	}
	const start = Math.max(0, Math.min(selection.start, text.length));
	const end = Math.max(start, Math.min(selection.end, text.length));
	const before = text.slice(0, start);
	const after = text.slice(end);
	const spaceBefore = before && !/\s$/.test(before) ? ' ' : '';
	const spaceAfter = after && !/^[\s.,!?;:)]/.test(after) ? ' ' : '';
	return before + spaceBefore + add + spaceAfter + after;
}

/** The reason the server gave, in its words, or a plain one. */
export function errorMessage(e: any, fallback: string): string {
	const data = e?.response?.data;
	const detail = typeof data?.detail === 'string' ? data.detail : undefined;
	const message = typeof data?.message === 'string' ? data.message : undefined;
	if (detail || message) return (detail ?? message)!;
	if (e?.response?.status === 413) return 'The recording is too long. Keep it under two minutes.';
	if (!e?.response) return 'Could not reach the server. Check your connection and try again.';
	return fallback;
}

export default function TextAssist(props: Readonly<TextAssistProps>) {
	const {
		value,
		onApply,
		disabled,
		getSelection,
		focusInput,
		maxChars,
		voiceInput,
		voiceInputUrl,
		voiceMaxSeconds,
		voiceLanguage,
		improveText,
		improveTextUrl,
		improveTextKind,
		microphoneIcon,
		microphoneActiveIcon,
		improveTextIcon,
		styles = {},
	} = props;

	const maxSeconds =
		voiceMaxSeconds && voiceMaxSeconds > 0
			? Math.min(voiceMaxSeconds, DEFAULT_VOICE_MAX_SECONDS)
			: DEFAULT_VOICE_MAX_SECONDS;
	const [busy, setBusy] = useState<'' | 'transcribing' | 'improving'>('');
	const [status, setStatus] = useState<{ text: string; error?: boolean } | undefined>();
	const [suggestion, setSuggestion] = useState<string | undefined>();
	const [undo, setUndo] = useState<{ before: string; after: string } | undefined>();
	const valueRef = useRef(value);
	valueRef.current = value;
	const panelRef = useRef<HTMLTextAreaElement>(null);
	const anchorRef = useRef<HTMLDivElement>(null);
	const floatRef = useRef<HTMLDivElement>(null);
	const [place, setPlace] = useState<{ top: number; left: number; width: number } | undefined>();
	const alive = useRef(true);
	useEffect(
		() => () => {
			alive.current = false;
		},
		[],
	);

	const fit = (text: string) =>
		maxChars && text.length > maxChars ? text.slice(0, maxChars) : text;

	const apply = (text: string) => {
		const fitted = fit(text);
		onApply(fitted);
		if (fitted.length < text.length)
			setStatus({
				text: `Some text was cut to fit the ${maxChars} character limit.`,
				error: true,
			});
		return fitted;
	};

	const onRecorded = async (recording: VoiceRecording) => {
		if (!recording.blob.size) {
			setStatus({ text: 'Nothing was recorded. Try again.', error: true });
			return;
		}
		setBusy('transcribing');
		setStatus({ text: 'Turning your speech into text…' });
		const form = new FormData();
		form.append('file', recording.blob, `voice.${recording.extension}`);
		form.append('language', voiceLanguage || 'auto');
		try {
			const response = await axios.post(voiceInputUrl || DEFAULT_VOICE_URL, form, {
				headers: authHeaders(),
			});
			if (!alive.current) return;
			const text = String(response?.data?.text ?? '').trim();
			if (!text) {
				setStatus({
					text: 'No speech was heard. Try again, a little closer to the microphone.',
					error: true,
				});
				return;
			}
			apply(insertText(valueRef.current, text, getSelection?.()));
			setUndo(undefined);
			setStatus({ text: 'Text added. Check it before you save.' });
			focusInput?.();
		} catch (e) {
			if (!alive.current) return;
			setStatus({
				text: errorMessage(e, 'The recording could not be turned into text. Try again.'),
				error: true,
			});
		} finally {
			if (alive.current) setBusy('');
		}
	};

	const recorder = useVoiceRecorder({
		maxSeconds,
		onDone: onRecorded,
		onError: err => setStatus({ text: RECORDER_MESSAGES[err], error: true }),
	});

	// Leaving edit mode (an edit-on-request field) or the field turning read only drops a recording in progress.
	useEffect(() => {
		if (disabled && recorder.state !== 'idle') recorder.cancel();
		if (disabled) setSuggestion(undefined);
	}, [disabled]);

	// An information line (not an error) and the Undo sit over whatever is under the field, often its Save
	// row, so they go by themselves: the line after a few seconds, the Undo after a little longer.
	useEffect(() => {
		if (!status || status.error || busy !== '' || suggestion !== undefined) return;
		const t = setTimeout(() => setStatus(undefined), undo ? 10000 : 4000);
		return () => clearTimeout(t);
	}, [status, busy, suggestion, undo]);

	useEffect(() => {
		if (!undo) return;
		const t = setTimeout(() => setUndo(undefined), 10000);
		return () => clearTimeout(t);
	}, [undo]);

	// Typing after an Improve makes the undo meaningless.
	useEffect(() => {
		if (undo && value !== undo.after) setUndo(undefined);
	}, [value]);

	useEffect(() => {
		if (suggestion !== undefined) panelRef.current?.focus();
	}, [suggestion !== undefined]);

	const recording = recorder.state === 'recording' || recorder.state === 'stopping';
	const working = busy !== '' || recorder.state === 'requesting';

	const onMic = () => {
		if (recording) {
			recorder.stop();
			return;
		}
		setStatus(undefined);
		setSuggestion(undefined);
		recorder.start();
	};

	const onImprove = async () => {
		const text = (valueRef.current ?? '').trim();
		if (!text) {
			setStatus({ text: 'Type or dictate something first.', error: true });
			return;
		}
		setBusy('improving');
		setStatus({ text: 'Improving your text…' });
		setSuggestion(undefined);
		try {
			const response = await axios.post(
				improveTextUrl || DEFAULT_IMPROVE_URL,
				{ text, kind: improveTextKind || 'comment', language: voiceLanguage || 'auto' },
				{ headers: authHeaders() },
			);
			if (!alive.current) return;
			const better = String(response?.data?.text ?? '').trim();
			if (!better || response?.data?.changed === false || better === text) {
				setStatus({ text: 'Your text already reads well. Nothing to change.' });
				return;
			}
			setStatus(undefined);
			setSuggestion(better);
		} catch (e) {
			if (!alive.current) return;
			setStatus({
				text: errorMessage(e, 'The text could not be improved. Try again.'),
				error: true,
			});
		} finally {
			if (alive.current) setBusy('');
		}
	};

	const accept = () => {
		if (suggestion === undefined) return;
		const before = valueRef.current;
		const after = apply(suggestion);
		setSuggestion(undefined);
		setUndo({ before, after });
		setStatus({ text: 'Text replaced. Check it before you save.' });
		focusInput?.();
	};

	const discard = () => {
		setSuggestion(undefined);
		setStatus(undefined);
		focusInput?.();
	};

	const undoImprove = () => {
		if (!undo) return;
		onApply(undo.before);
		setUndo(undefined);
		setStatus({ text: 'Your original text is back.' });
		focusInput?.();
	};

	const panelOpen = suggestion !== undefined || !!status || !!undo;

	// The status line and the suggestion float on the page (a portal on body, fixed under the field, or above
	// it when there is no room below), so a sheet or card that clips its overflow cannot cut them off.
	useLayoutEffect(() => {
		if (!panelOpen) {
			setPlace(undefined);
			return;
		}
		const measure = () => {
			const anchor = anchorRef.current;
			const field = (anchor?.closest('.comp') as HTMLElement | null) ?? anchor;
			if (!field) return;
			const r = field.getBoundingClientRect();
			const h = floatRef.current?.offsetHeight ?? 0;
			const vw = window.innerWidth;
			const vh = window.innerHeight;
			let top = r.bottom + 4;
			if (h && top + h > vh - 8 && r.top - 4 - h >= 8) top = r.top - 4 - h;
			const width = Math.max(220, Math.min(r.width, vw - 16));
			const left = Math.min(Math.max(8, r.left), Math.max(8, vw - width - 8));
			setPlace(p =>
				p && p.top === top && p.left === left && p.width === width
					? p
					: { top, left, width },
			);
		};
		measure();
		// Once more after the panel has its height. setTimeout, not requestAnimationFrame: test DOMs may lack it.
		const frame = setTimeout(measure, 0);
		window.addEventListener('scroll', measure, true);
		window.addEventListener('resize', measure);
		return () => {
			clearTimeout(frame);
			window.removeEventListener('scroll', measure, true);
			window.removeEventListener('resize', measure);
		};
	}, [panelOpen, suggestion, status, undo]);

	if (disabled && !working && !recording) return null;

	// Keep the caret and selection in the field when a button is pressed with the mouse or a finger.
	const keepFocus = (e: React.MouseEvent) => e.preventDefault();

	const micLabel = recording
		? 'Stop recording and add the text'
		: busy === 'transcribing'
			? 'Turning speech into text'
			: 'Speak instead of typing';

	return (
		<>
			<div className="_textAssist" ref={anchorRef} style={styles.textAssist ?? {}}>
				{recording ? (
					<span className="_textAssistTimer" aria-hidden="true">
						<span className="_recordingDot" />
						{clock(recorder.elapsed)} / {clock(maxSeconds)}
					</span>
				) : undefined}
				{recording ? (
					<button
						type="button"
						className="_textAssistButton _cancelRecording"
						aria-label="Cancel recording"
						title="Cancel recording"
						onMouseDown={keepFocus}
						onClick={() => {
							recorder.cancel();
							setStatus({ text: 'Recording cancelled.' });
						}}
					>
						<i className="fa fa-solid fa-xmark" />
					</button>
				) : undefined}
				{voiceInput ? (
					<button
						type="button"
						className={`_textAssistButton _voiceButton ${recording ? '_recording' : ''} ${
							busy === 'transcribing' ? '_busy' : ''
						}`}
						style={styles.voiceButton ?? {}}
						aria-label={micLabel}
						aria-pressed={recording}
						title={micLabel}
						disabled={disabled || (working && !recording) || busy === 'improving'}
						onMouseDown={keepFocus}
						onClick={onMic}
						onKeyDown={e => {
							if (e.key === 'Escape' && recording) {
								e.preventDefault();
								recorder.cancel();
								setStatus({ text: 'Recording cancelled.' });
							}
						}}
					>
						<i
							className={
								busy === 'transcribing' || recorder.state === 'requesting'
									? 'fa fa-solid fa-spinner fa-spin'
									: recording
										? microphoneActiveIcon || DEFAULT_MIC_ACTIVE_ICON
										: microphoneIcon || DEFAULT_MIC_ICON
							}
						/>
					</button>
				) : undefined}
				{improveText ? (
					<button
						type="button"
						className={`_textAssistButton _improveButton ${busy === 'improving' ? '_busy' : ''}`}
						style={styles.improveButton ?? {}}
						aria-label="Improve text: fix spelling, grammar and punctuation"
						title="Improve text"
						disabled={disabled || working || recording || !(value ?? '').trim()}
						onMouseDown={keepFocus}
						onClick={onImprove}
					>
						<i
							className={
								busy === 'improving'
									? 'fa fa-solid fa-spinner fa-spin'
									: improveTextIcon || DEFAULT_IMPROVE_ICON
							}
						/>
					</button>
				) : undefined}
			</div>
			{panelOpen && typeof document !== 'undefined'
				? createPortal(
						<div
							ref={floatRef}
							className="_textAssistPanel"
							style={{
								...(styles.textAssistPanel ?? {}),
								top: place?.top ?? 0,
								left: place?.left ?? 0,
								width: place?.width ?? 320,
								visibility: place ? 'visible' : 'hidden',
							}}
						>
							{suggestion !== undefined ? (
								<div
									className="_textAssistSuggestionBox"
									role="group"
									aria-label="Suggested text"
									onKeyDown={e => {
										if (e.key === 'Escape') {
											e.preventDefault();
											discard();
										}
									}}
								>
									<div className="_textAssistTitle">
										Suggested text (you can edit it)
									</div>
									<textarea
										ref={panelRef}
										className="_textAssistSuggestion"
										value={suggestion}
										rows={Math.min(
											8,
											Math.max(3, Math.ceil(suggestion.length / 60)),
										)}
										onChange={e => setSuggestion(e.target.value)}
										aria-label="Suggested text"
									/>
									<div className="_textAssistActions">
										<button
											type="button"
											className="_textAssistLink"
											onClick={discard}
										>
											Keep mine
										</button>
										<button
											type="button"
											className="_textAssistPrimary"
											onClick={accept}
										>
											Use this
										</button>
									</div>
								</div>
							) : undefined}
							{status || undo ? (
								<div
									className={`_textAssistStatus ${status?.error ? '_error' : ''}`}
									role={status?.error ? 'alert' : 'status'}
									aria-live="polite"
								>
									{status ? <span>{status.text}</span> : undefined}
									{undo ? (
										<button
											type="button"
											className="_textAssistLink"
											onClick={undoImprove}
										>
											Undo
										</button>
									) : undefined}
									{status && !working ? (
										<button
											type="button"
											className="_textAssistDismiss"
											aria-label="Dismiss"
											onClick={() => {
												setStatus(undefined);
												setUndo(undefined);
											}}
										>
											<i className="fa fa-solid fa-xmark" />
										</button>
									) : undefined}
								</div>
							) : undefined}
						</div>,
						document.body,
					)
				: undefined}
		</>
	);
}

/** The look of the assist buttons and panel under `prefix` (TextArea and TextBox include it in their CSS). */
export function textAssistCss(prefix: string): string {
	return `
		${prefix}._hasTextAssist { position: relative; }
		${prefix} ._textAssist {
			display: flex;
			align-items: center;
			gap: 2px;
			align-self: flex-end;
			flex-shrink: 0;
		}
		${prefix} ._textAssistButton {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			width: 32px;
			height: 32px;
			border: none;
			border-radius: 50%;
			background: transparent;
			color: inherit;
			opacity: 0.75;
			cursor: pointer;
			font-size: 15px;
			padding: 0;
			touch-action: manipulation;
		}
		${prefix} ._textAssistButton:hover:not(:disabled),
		${prefix} ._textAssistButton:focus-visible {
			opacity: 1;
			background: rgba(127, 127, 127, 0.15);
			outline: none;
		}
		${prefix} ._textAssistButton:focus-visible { box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.6); }
		${prefix} ._textAssistButton:disabled { opacity: 0.35; cursor: default; }
		${prefix} ._textAssistButton._recording {
			opacity: 1;
			color: #fff;
			background: #d93025;
		}
		${prefix} ._textAssistTimer {
			display: inline-flex;
			align-items: center;
			gap: 6px;
			font-size: 12px;
			font-variant-numeric: tabular-nums;
			padding: 0 4px;
			white-space: nowrap;
		}
		${prefix} ._recordingDot {
			width: 8px;
			height: 8px;
			border-radius: 50%;
			background: #d93025;
			animation: _textAssistPulse 1s ease-in-out infinite;
		}
		@keyframes _textAssistPulse { 50% { opacity: 0.3; } }
		._textAssistPanel {
			position: fixed;
			z-index: 10000;
			box-sizing: border-box;
			display: flex;
			flex-direction: column;
			gap: 8px;
			font-size: 13px;
			line-height: 1.4;
		}
		._textAssistSuggestionBox {
			display: flex;
			flex-direction: column;
			gap: 8px;
			padding: 12px;
			border-radius: 8px;
			background: #fff;
			color: #1f2937;
			border: 1px solid rgba(0, 0, 0, 0.12);
			box-shadow: 0 6px 20px rgba(0, 0, 0, 0.12);
		}
		._textAssistTitle { font-weight: 600; font-size: 12px; opacity: 0.8; }
		._textAssistSuggestion {
			width: 100%;
			box-sizing: border-box;
			font: inherit;
			font-size: 14px;
			color: inherit;
			background: rgba(127, 127, 127, 0.06);
			border: 1px solid rgba(0, 0, 0, 0.12);
			border-radius: 6px;
			padding: 8px;
			resize: vertical;
		}
		._textAssistActions { display: flex; justify-content: flex-end; align-items: center; gap: 12px; }
		._textAssistPrimary {
			border: none;
			border-radius: 6px;
			padding: 6px 14px;
			background: #1f2937;
			color: #fff;
			font: inherit;
			font-weight: 600;
			cursor: pointer;
		}
		._textAssistLink {
			border: none;
			background: transparent;
			color: inherit;
			font: inherit;
			text-decoration: underline;
			cursor: pointer;
			padding: 2px 4px;
		}
		._textAssistStatus {
			display: flex;
			align-items: center;
			gap: 8px;
			padding: 6px 10px;
			border-radius: 6px;
			background: #fff;
			color: #1f2937;
			border: 1px solid rgba(0, 0, 0, 0.1);
			box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
		}
		._textAssistStatus > span { flex: 1; }
		._textAssistStatus._error { color: #b3261e; border-color: rgba(179, 38, 30, 0.35); }
		._textAssistDismiss {
			border: none;
			background: transparent;
			color: inherit;
			opacity: 0.6;
			cursor: pointer;
			padding: 2px;
		}
	`;
}
