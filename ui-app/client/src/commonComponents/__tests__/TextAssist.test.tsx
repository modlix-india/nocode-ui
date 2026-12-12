import axios from 'axios';
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import CommonInputText from '../CommonInputText';
import TextAssist, { errorMessage, insertText } from '../TextAssist';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('axios');
jest.mock('../../functions/call/auth', () => ({ authHeaders: () => ({ Authorization: 'tok' }) }));
jest.mock('../../components/HelperComponents/SubHelperComponent', () => ({
	SubHelperComponent: () => null,
}));
jest.mock('../../components/HelperComponents/HelperComponent', () => ({
	HelperComponent: () => null,
}));

const recorder = {
	state: 'idle',
	elapsed: 0,
	start: jest.fn(),
	stop: jest.fn(),
	cancel: jest.fn(),
	onDone: undefined as any,
	onError: undefined as any,
};
jest.mock('../../util/useVoiceRecorder', () => {
	const real = jest.requireActual('../../util/useVoiceRecorder');
	return {
		...real,
		useVoiceRecorder: (o: any) => {
			recorder.onDone = o.onDone;
			recorder.onError = o.onError;
			return recorder;
		},
	};
});

const post = axios.post as jest.Mock;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
	post.mockReset();
	recorder.state = 'idle';
	recorder.start.mockClear();
	container = document.createElement('div');
	document.body.appendChild(container);
	root = createRoot(container);
});

afterEach(() => {
	act(() => root.unmount());
	container.remove();
});

// The status line and the suggestion render in a portal on body, so look in the whole document.
const q = <T extends Element = HTMLElement>(sel: string) =>
	document.querySelector<T & HTMLElement>(sel);

describe('insertText', () => {
	it('appends after a space when there is no caret', () => {
		expect(insertText('', 'hello')).toBe('hello');
		expect(insertText('Met him.', 'call back Monday')).toBe('Met him. call back Monday');
		expect(insertText('Line one\n', 'two')).toBe('Line one\ntwo');
	});

	it('puts the words in at the caret, or over the selection', () => {
		expect(insertText('Call Monday', 'back on', { start: 5, end: 5 })).toBe(
			'Call back on Monday',
		);
		expect(insertText('Call X Monday', 'back on', { start: 5, end: 6 })).toBe(
			'Call back on Monday',
		);
		expect(insertText('Done', 'today', { start: 4, end: 4 })).toBe('Done today');
		expect(insertText('Done.', 'today', { start: 4, end: 4 })).toBe('Done today.');
	});

	it('ignores empty speech', () => {
		expect(insertText('keep', '  ')).toBe('keep');
	});
});

describe('errorMessage', () => {
	it('shows the server reason, else a plain one', () => {
		expect(
			errorMessage(
				{ response: { status: 403, data: { detail: 'Voice input is turned off.' } } },
				'x',
			),
		).toBe('Voice input is turned off.');
		expect(errorMessage({}, 'x')).toMatch(/Could not reach the server/);
		expect(errorMessage({ response: { status: 500, data: '<html>' } }, 'fallback')).toBe(
			'fallback',
		);
	});
});

describe('CommonInputText with no trailing actions', () => {
	it('renders exactly as before (no assist buttons, no assist class)', () => {
		act(() =>
			root.render(
				<CommonInputText
					id="f"
					readOnly={false}
					value="x"
					translations={{}}
					context={{ pageName: 'p' } as any}
					definition={{ key: 'f' } as any}
					designType="_default"
					colorScheme="_primary"
					cssPrefix="comp compTextArea"
					inputType="TextArea"
				/>,
			),
		);
		expect(q('._textAssist')).toBeNull();
		expect(q('.comp')!.className).not.toMatch(/_hasTextAssist/);
	});
});

function Field(props: {
	initial?: string;
	disabled?: boolean;
	voice?: boolean;
	improve?: boolean;
}) {
	const [value, setValue] = React.useState(props.initial ?? '');
	return (
		<>
			<span id="value">{value}</span>
			<TextAssist
				value={value}
				onApply={setValue}
				disabled={props.disabled}
				voiceInput={props.voice ?? true}
				improveText={props.improve ?? true}
			/>
		</>
	);
}

describe('TextAssist', () => {
	it('shows nothing while the field is disabled (an edit-on-request field not in edit mode)', () => {
		act(() => root.render(<Field disabled />));
		expect(q('._textAssist')).toBeNull();
	});

	it('shows only the buttons that are turned on', () => {
		act(() => root.render(<Field voice={false} />));
		expect(q('._voiceButton')).toBeNull();
		expect(q('._improveButton')).not.toBeNull();
	});

	it('mic starts recording; the text comes back into the field and nothing else happens', async () => {
		post.mockResolvedValue({ data: { text: 'call back on Monday' } });
		act(() => root.render(<Field initial="Met the buyer." />));
		act(() => q<HTMLButtonElement>('._voiceButton')!.click());
		expect(recorder.start).toHaveBeenCalled();
		await act(async () => {
			await recorder.onDone({
				blob: new Blob(['a']),
				mimeType: 'audio/webm',
				extension: 'webm',
				seconds: 2,
			});
		});
		expect(post.mock.calls[0][0]).toBe('/api/ai/leadzump/dictation');
		expect(post.mock.calls[0][1]).toBeInstanceOf(FormData);
		expect(post.mock.calls[0][2].headers.Authorization).toBe('tok');
		expect(q('#value')!.textContent).toBe('Met the buyer. call back on Monday');
		expect(q('._textAssistStatus')!.textContent).toMatch(/Text added/);
	});

	it('a blocked microphone says so plainly', () => {
		act(() => root.render(<Field />));
		act(() => recorder.onError('denied'));
		expect(q('._textAssistStatus')!.textContent).toMatch(/Microphone access is blocked/);
		expect(q('._textAssistStatus')!.getAttribute('role')).toBe('alert');
	});

	it('Improve keeps the original until accepted, lets the suggestion be edited, and can undo', async () => {
		post.mockResolvedValue({ data: { text: 'Site visit is on Monday.', changed: true } });
		act(() => root.render(<Field initial="site visit monday" />));
		await act(async () => {
			q<HTMLButtonElement>('._improveButton')!.click();
		});
		expect(post.mock.calls[0][0]).toBe('/api/ai/leadzump/text/improve');
		expect(post.mock.calls[0][1]).toEqual({
			text: 'site visit monday',
			kind: 'comment',
			language: 'auto',
		});
		// The field still holds the person's own text.
		expect(q('#value')!.textContent).toBe('site visit monday');
		const box = q<HTMLTextAreaElement>('._textAssistSuggestion')!;
		expect(box.value).toBe('Site visit is on Monday.');
		const buttons = Array.from(document.querySelectorAll('button'));
		act(() => buttons.find(b => b.textContent === 'Use this')!.click());
		expect(q('#value')!.textContent).toBe('Site visit is on Monday.');
		act(() =>
			Array.from(document.querySelectorAll('button'))
				.find(b => b.textContent === 'Undo')!
				.click(),
		);
		expect(q('#value')!.textContent).toBe('site visit monday');
	});

	it('Keep mine leaves the field alone', async () => {
		post.mockResolvedValue({ data: { text: 'Better.', changed: true } });
		act(() => root.render(<Field initial="better" />));
		await act(async () => {
			q<HTMLButtonElement>('._improveButton')!.click();
		});
		act(() =>
			Array.from(document.querySelectorAll('button'))
				.find(b => b.textContent === 'Keep mine')!
				.click(),
		);
		expect(q('#value')!.textContent).toBe('better');
		expect(q('._textAssistSuggestion')).toBeNull();
	});

	it('Improve is off on an empty field, and a server refusal is shown', async () => {
		act(() => root.render(<Field initial="" />));
		expect(q<HTMLButtonElement>('._improveButton')!.disabled).toBe(true);
		post.mockRejectedValue({
			response: { status: 402, data: { detail: "You're out of tokens." } },
		});
		act(() => root.render(<Field key="2" initial="hello" />));
		await act(async () => {
			q<HTMLButtonElement>('._improveButton')!.click();
		});
		expect(q('._textAssistStatus')!.textContent).toMatch(/out of tokens/);
	});
});
