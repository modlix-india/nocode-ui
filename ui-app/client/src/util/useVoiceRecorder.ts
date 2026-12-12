import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Records a short voice note in the browser (MediaRecorder) for a field's voice input (LZT-2990).
 *
 * The recording is handed to `onDone` as one Blob and never kept: the field posts it to the speech to text route and
 * forgets it. The microphone is released as soon as recording stops or is cancelled, so the browser's "in use"
 * indicator goes away (iOS asks again in each session).
 */

export type VoiceRecorderState = 'idle' | 'requesting' | 'recording' | 'stopping';

export type VoiceRecorderError = 'unsupported' | 'insecure' | 'denied' | 'noMicrophone' | 'failed';

export interface VoiceRecording {
	blob: Blob;
	mimeType: string;
	/** The file extension matching the format, for the upload's file name. */
	extension: string;
	seconds: number;
}

// Chrome, Firefox and Android record WebM/Opus; Safari (iOS 14.3+) records MP4/AAC.
const FORMATS: Array<[string, string]> = [
	['audio/webm;codecs=opus', 'webm'],
	['audio/webm', 'webm'],
	['audio/mp4', 'm4a'],
	['audio/ogg;codecs=opus', 'ogg'],
	['audio/aac', 'aac'],
];

/** The first recording format the browser supports, or '' to let it pick (its default is WebM nearly everywhere). */
export function pickRecordingFormat(isTypeSupported?: (type: string) => boolean): {
	mimeType: string;
	extension: string;
} {
	if (isTypeSupported) {
		for (const [mimeType, extension] of FORMATS) {
			try {
				if (isTypeSupported(mimeType)) return { mimeType, extension };
			} catch {
				// A browser that throws on the question does not support it.
			}
		}
	}
	return { mimeType: '', extension: 'webm' };
}

export function extensionOf(mimeType: string | undefined, fallback: string): string {
	const type = (mimeType ?? '').toLowerCase();
	if (type.includes('webm')) return 'webm';
	if (type.includes('mp4') || type.includes('m4a')) return 'm4a';
	if (type.includes('ogg')) return 'ogg';
	if (type.includes('aac')) return 'aac';
	return fallback;
}

/** Why recording cannot start in this browser, or undefined when it can. */
export function recordingBlocker(): VoiceRecorderError | undefined {
	const g = globalThis as any;
	if (g.isSecureContext === false) return 'insecure';
	if (!g.navigator?.mediaDevices?.getUserMedia || typeof g.MediaRecorder !== 'function')
		return 'unsupported';
	return undefined;
}

export function errorOf(e: any): VoiceRecorderError {
	const name = e?.name ?? '';
	if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError')
		return 'denied';
	if (
		name === 'NotFoundError' ||
		name === 'DevicesNotFoundError' ||
		name === 'OverconstrainedError'
	)
		return 'noMicrophone';
	return 'failed';
}

export function useVoiceRecorder({
	maxSeconds,
	onDone,
	onError,
}: {
	maxSeconds: number;
	onDone: (recording: VoiceRecording) => void;
	onError: (error: VoiceRecorderError) => void;
}) {
	const [state, setState] = useState<VoiceRecorderState>('idle');
	const [elapsed, setElapsed] = useState(0);
	const recorderRef = useRef<any>(null);
	const streamRef = useRef<MediaStream | null>(null);
	const chunksRef = useRef<Blob[]>([]);
	const startedRef = useRef(0);
	const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
	const cancelledRef = useRef(false);
	const callbacks = useRef({ onDone, onError });
	callbacks.current = { onDone, onError };

	const release = useCallback(() => {
		if (timerRef.current) clearInterval(timerRef.current);
		timerRef.current = null;
		streamRef.current?.getTracks().forEach(t => t.stop());
		streamRef.current = null;
	}, []);

	const stop = useCallback(() => {
		const recorder = recorderRef.current;
		if (!recorder || recorder.state === 'inactive') return;
		setState('stopping');
		try {
			recorder.stop();
		} catch {
			release();
			setState('idle');
		}
	}, [release]);

	const cancel = useCallback(() => {
		cancelledRef.current = true;
		const recorder = recorderRef.current;
		if (recorder && recorder.state !== 'inactive') {
			try {
				recorder.stop();
			} catch {
				// Already stopped.
			}
		}
		release();
		recorderRef.current = null;
		setState('idle');
		setElapsed(0);
	}, [release]);

	const start = useCallback(async () => {
		if (recorderRef.current && recorderRef.current.state !== 'inactive') return;
		const blocker = recordingBlocker();
		if (blocker) {
			callbacks.current.onError(blocker);
			return;
		}
		const g = globalThis as any;
		cancelledRef.current = false;
		setState('requesting');
		let stream: MediaStream;
		try {
			stream = await g.navigator.mediaDevices.getUserMedia({ audio: true });
		} catch (e) {
			setState('idle');
			callbacks.current.onError(errorOf(e));
			return;
		}
		if (cancelledRef.current) {
			stream.getTracks().forEach(t => t.stop());
			return;
		}
		streamRef.current = stream;
		const format = pickRecordingFormat(g.MediaRecorder.isTypeSupported?.bind(g.MediaRecorder));
		let recorder: any;
		try {
			recorder = new g.MediaRecorder(
				stream,
				format.mimeType ? { mimeType: format.mimeType } : undefined,
			);
		} catch {
			release();
			setState('idle');
			callbacks.current.onError('failed');
			return;
		}
		chunksRef.current = [];
		recorder.ondataavailable = (e: any) => {
			if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
		};
		recorder.onstop = () => {
			const seconds = (Date.now() - startedRef.current) / 1000;
			release();
			recorderRef.current = null;
			setState('idle');
			setElapsed(0);
			if (cancelledRef.current) return;
			const mimeType = recorder.mimeType || format.mimeType || 'audio/webm';
			const blob = new Blob(chunksRef.current, { type: mimeType });
			chunksRef.current = [];
			callbacks.current.onDone({
				blob,
				mimeType,
				extension: extensionOf(mimeType, format.extension),
				seconds,
			});
		};
		recorder.onerror = () => {
			release();
			recorderRef.current = null;
			setState('idle');
			setElapsed(0);
			callbacks.current.onError('failed');
		};
		recorderRef.current = recorder;
		startedRef.current = Date.now();
		setElapsed(0);
		recorder.start(1000);
		setState('recording');
		timerRef.current = setInterval(() => {
			const s = (Date.now() - startedRef.current) / 1000;
			setElapsed(Math.floor(s));
			if (s >= maxSeconds) stop();
		}, 250);
	}, [maxSeconds, release, stop]);

	// Leaving the page (or the field) mid-recording drops the recording and frees the microphone.
	useEffect(() => cancel, [cancel]);

	return { state, elapsed, start, stop, cancel };
}

/** 75 -> "1:15" */
export function clock(seconds: number): string {
	const s = Math.max(0, Math.floor(seconds));
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
