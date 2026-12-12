import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import {
	clock,
	errorOf,
	extensionOf,
	pickRecordingFormat,
	recordingBlocker,
	useVoiceRecorder,
} from '../useVoiceRecorder';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe('recording format', () => {
	it('prefers WebM Opus, then MP4 for Safari', () => {
		expect(pickRecordingFormat(t => t === 'audio/webm;codecs=opus')).toEqual({
			mimeType: 'audio/webm;codecs=opus',
			extension: 'webm',
		});
		expect(pickRecordingFormat(t => t === 'audio/mp4')).toEqual({
			mimeType: 'audio/mp4',
			extension: 'm4a',
		});
	});

	it('lets the browser pick when it supports none or cannot say', () => {
		expect(pickRecordingFormat(() => false)).toEqual({ mimeType: '', extension: 'webm' });
		expect(pickRecordingFormat(undefined)).toEqual({ mimeType: '', extension: 'webm' });
		expect(
			pickRecordingFormat(() => {
				throw new Error('no');
			}),
		).toEqual({ mimeType: '', extension: 'webm' });
	});

	it('names the upload after the format the recorder used', () => {
		expect(extensionOf('audio/mp4;codecs=mp4a.40.2', 'webm')).toBe('m4a');
		expect(extensionOf('audio/webm;codecs=opus', 'm4a')).toBe('webm');
		expect(extensionOf('', 'ogg')).toBe('ogg');
	});
});

describe('errors and clock', () => {
	it('maps the browser errors to plain reasons', () => {
		expect(errorOf({ name: 'NotAllowedError' })).toBe('denied');
		expect(errorOf({ name: 'SecurityError' })).toBe('denied');
		expect(errorOf({ name: 'NotFoundError' })).toBe('noMicrophone');
		expect(errorOf(new Error('x'))).toBe('failed');
	});

	it('says why recording cannot start', () => {
		const g = globalThis as any;
		const saved = { md: g.navigator.mediaDevices, mr: g.MediaRecorder };
		try {
			Object.defineProperty(g.navigator, 'mediaDevices', {
				value: undefined,
				configurable: true,
			});
			g.MediaRecorder = undefined;
			expect(recordingBlocker()).toBe('unsupported');
		} finally {
			Object.defineProperty(g.navigator, 'mediaDevices', {
				value: saved.md,
				configurable: true,
			});
			g.MediaRecorder = saved.mr;
		}
	});

	it('formats minutes and seconds', () => {
		expect(clock(0)).toBe('0:00');
		expect(clock(75.9)).toBe('1:15');
		expect(clock(120)).toBe('2:00');
	});
});

// A fake MediaRecorder and microphone.
class FakeRecorder {
	static isTypeSupported = (t: string) => t === 'audio/webm;codecs=opus';
	static last: FakeRecorder | undefined;
	state = 'inactive';
	mimeType: string;
	ondataavailable: any;
	onstop: any;
	onerror: any;
	constructor(_stream: any, opts?: any) {
		this.mimeType = opts?.mimeType ?? '';
		FakeRecorder.last = this;
	}
	start() {
		this.state = 'recording';
	}
	stop() {
		this.state = 'inactive';
		this.ondataavailable?.({ data: new Blob(['abc'], { type: this.mimeType }) });
		this.onstop?.();
	}
}

describe('useVoiceRecorder', () => {
	let container: HTMLDivElement;
	let root: Root;
	let api: ReturnType<typeof useVoiceRecorder>;
	const track = { stop: jest.fn() };
	const g = globalThis as any;
	let savedMd: any;

	function Probe(props: { max: number; onDone: any; onError: any }) {
		api = useVoiceRecorder({
			maxSeconds: props.max,
			onDone: props.onDone,
			onError: props.onError,
		});
		return <span data-state={api.state} />;
	}

	beforeEach(() => {
		jest.useFakeTimers();
		savedMd = g.navigator.mediaDevices;
		g.MediaRecorder = FakeRecorder;
		Object.defineProperty(g.navigator, 'mediaDevices', {
			value: { getUserMedia: jest.fn(async () => ({ getTracks: () => [track] })) },
			configurable: true,
		});
		track.stop.mockClear();
		container = document.createElement('div');
		document.body.appendChild(container);
		root = createRoot(container);
	});

	afterEach(() => {
		act(() => root.unmount());
		container.remove();
		Object.defineProperty(g.navigator, 'mediaDevices', { value: savedMd, configurable: true });
		jest.useRealTimers();
	});

	it('records, stops by itself at the limit, hands over the audio and frees the microphone', async () => {
		const onDone = jest.fn();
		act(() => root.render(<Probe max={2} onDone={onDone} onError={jest.fn()} />));
		await act(async () => {
			await api.start();
		});
		expect(api.state).toBe('recording');
		expect(FakeRecorder.last?.mimeType).toBe('audio/webm;codecs=opus');
		await act(async () => {
			jest.advanceTimersByTime(2500);
		});
		expect(onDone).toHaveBeenCalledTimes(1);
		const rec = onDone.mock.calls[0][0];
		expect(rec.extension).toBe('webm');
		expect(rec.blob.size).toBeGreaterThan(0);
		expect(track.stop).toHaveBeenCalled();
		expect(api.state).toBe('idle');
	});

	it('cancel drops the recording', async () => {
		const onDone = jest.fn();
		act(() => root.render(<Probe max={60} onDone={onDone} onError={jest.fn()} />));
		await act(async () => {
			await api.start();
		});
		act(() => api.cancel());
		expect(onDone).not.toHaveBeenCalled();
		expect(track.stop).toHaveBeenCalled();
	});

	it('a blocked microphone is reported, not thrown', async () => {
		g.navigator.mediaDevices.getUserMedia = jest.fn(async () => {
			const e: any = new Error('blocked');
			e.name = 'NotAllowedError';
			throw e;
		});
		const onError = jest.fn();
		act(() => root.render(<Probe max={60} onDone={jest.fn()} onError={onError} />));
		await act(async () => {
			await api.start();
		});
		expect(onError).toHaveBeenCalledWith('denied');
		expect(api.state).toBe('idle');
	});
});
