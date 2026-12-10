/**
 * LZ-864: lines typed one under another are one paragraph with line breaks. A picture pasted
 * with the caret on one of those lines went after the whole paragraph: with the caret under
 * "[Screenshot 1]" it landed below "[Screenshot 3]".
 *
 * REAL: BlockEditor's paste handler and `openLineAtCaret`. The paragraph is split at the
 * caret's line and the picture goes between the halves; an empty line is taken by the picture.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { BlockEditor, BlockEditorRef } from '../blockEditor';
import { createDocument } from '../blockEditor/core/document';
import { openLineAtCaret } from '../blockEditor/core/open-line';

jest.mock('../../../context/StoreContext', () => ({
	getDataFromPath: () => undefined,
	UrlDetailsExtractor: { getForContext: () => ({}) },
	PageStoreExtractor: { getForContext: () => ({}) },
}));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let editorRef: React.RefObject<BlockEditorRef | null>;

beforeAll(() => {
	(globalThis as any).ResizeObserver ??= class {
		observe() {}
		unobserve() {}
		disconnect() {}
	};
	globalThis.matchMedia ??= ((q: string) => ({
		matches: false,
		media: q,
		addEventListener() {},
		removeEventListener() {},
		addListener() {},
		removeListener() {},
		onchange: null,
		dispatchEvent: () => false,
	})) as any;
});

beforeEach(() => {
	container = document.createElement('div');
	document.body.appendChild(container);
	root = createRoot(container);
	editorRef = React.createRef<BlockEditorRef>();
});

afterEach(() => {
	act(() => root.unmount());
	container.remove();
});

const paragraph = (id: string, text: string, marks?: any[]) =>
	({
		id,
		type: 'paragraph',
		content: text ? [{ text, ...(marks ? { marks } : {}) }] : [],
		children: [],
		props: {},
	}) as any;

function render(blocks: any[]) {
	act(() =>
		root.render(<BlockEditor ref={editorRef} initialDocument={createDocument(blocks)} />),
	);
}

function caretIn(blockId: string, offset: number) {
	act(() =>
		editorRef.current!.focus({
			anchor: { blockId, offset },
			focus: { blockId, offset },
		}),
	);
}

const png = () => new File([new Uint8Array([137, 80, 78, 71])], 'shot.png', { type: 'image/png' });

function pasteImage() {
	const file = png();
	const ev = new Event('paste', { bubbles: true, cancelable: true }) as any;
	ev.clipboardData = {
		files: [file],
		items: [{ type: 'image/png', kind: 'file', getAsFile: () => file }],
		types: ['Files'],
		getData: () => '',
	};
	act(() => {
		container.querySelector<HTMLElement>('.mde-editor')!.dispatchEvent(ev);
	});
}

const doc = () => editorRef.current!.getDocument();
/** Each block as `image`, `''` (an empty line) or its text. */
const shape = () =>
	doc().blocks.map(b => (b.type === 'image' ? 'image' : b.content.map(s => s.text).join('')));

const S = '[Screenshot 1: login]\n[Screenshot 2: list]\n[Screenshot 3: detail]';
const endOf1 = '[Screenshot 1: login]'.length;

test('caret at the end of the first placeholder: the picture goes right under it', () => {
	render([paragraph('p1', S)]);
	caretIn('p1', endOf1);
	pasteImage();
	expect(shape()).toEqual([
		'[Screenshot 1: login]',
		'image',
		'',
		'[Screenshot 2: list]\n[Screenshot 3: detail]',
	]);
	// the caret waits on the line under the picture
	expect(editorRef.current!.getSelection()?.focus.blockId).toBe(doc().blocks[2].id);
});

test('caret in the middle of a placeholder: the split is at the end of that line, no word is cut', () => {
	render([paragraph('p1', S)]);
	caretIn('p1', 5);
	pasteImage();
	expect(shape()[0]).toBe('[Screenshot 1: login]');
	expect(shape()[1]).toBe('image');
});

test('an empty line between placeholders is taken by the picture', () => {
	render([paragraph('p1', '[Screenshot 1]\n\n[Screenshot 2]\n[Screenshot 3]')]);
	caretIn('p1', '[Screenshot 1]\n'.length);
	pasteImage();
	expect(shape()).toEqual(['[Screenshot 1]', 'image', '', '[Screenshot 2]\n[Screenshot 3]']);
});

test('the empty first line of a paragraph (Enter after a placeholder) is taken by the picture', () => {
	render([paragraph('p0', '[Screenshot 1]'), paragraph('p1', '\n[Screenshot 2]\n[Screenshot 3]')]);
	caretIn('p1', 0);
	pasteImage();
	expect(shape()).toEqual(['[Screenshot 1]', 'image', '', '[Screenshot 2]\n[Screenshot 3]']);
});

test('two pictures pasted in the same gap stay there, one after the other', () => {
	render([paragraph('p1', S)]);
	caretIn('p1', endOf1);
	pasteImage();
	const first = doc().blocks[1].id;
	pasteImage();
	expect(shape()).toEqual([
		'[Screenshot 1: login]',
		'image',
		'image',
		'',
		'[Screenshot 2: list]\n[Screenshot 3: detail]',
	]);
	expect(doc().blocks[1].id).toBe(first);
	// and a third still stacks under them
	pasteImage();
	expect(shape().slice(0, 5)).toEqual(['[Screenshot 1: login]', 'image', 'image', 'image', '']);
});

test('a picture under each placeholder in turn keeps every placeholder in order', () => {
	render([paragraph('p1', S)]);
	caretIn('p1', endOf1);
	pasteImage();
	const rest = doc().blocks[3];
	caretIn(rest.id, '[Screenshot 2: list]'.length);
	pasteImage();
	const texts = shape().filter(t => t !== 'image' && t !== '');
	expect(texts).toEqual(['[Screenshot 1: login]', '[Screenshot 2: list]', '[Screenshot 3: detail]']);
	expect(shape().filter(t => t === 'image')).toHaveLength(2);
	expect(shape().indexOf('[Screenshot 2: list]')).toBeLessThan(shape().lastIndexOf('image'));
});

test('caret on the last line: the picture goes after the paragraph, as before', () => {
	render([paragraph('p1', S)]);
	caretIn('p1', S.length);
	pasteImage();
	expect(shape()).toEqual([S, 'image', '']);
});

test('a one line paragraph is not split', () => {
	render([paragraph('p1', 'above'), paragraph('p2', 'below')]);
	caretIn('p1', 5);
	pasteImage();
	expect(shape()).toEqual(['above', 'image', 'below']);
});

describe('openLineAtCaret', () => {
	const sel = (blockId: string, offset: number) => ({
		anchor: { blockId, offset },
		focus: { blockId, offset },
	});

	test('keeps marks on both halves and the paragraph props on the lower half', () => {
		const bold = [{ type: 'bold' }];
		const d = createDocument([
			{ ...paragraph('p1', 'one\ntwo', bold), props: { align: 'center' } } as any,
		]);
		const out = openLineAtCaret(d, sel('p1', 3))!;
		const [a, line, b] = out.doc.blocks;
		expect(a.id).toBe('p1');
		expect(a.content).toEqual([{ text: 'one', marks: bold }]);
		expect(line.id).toBe(out.blockId);
		expect(line.content).toEqual([]);
		expect(b.content).toEqual([{ text: 'two', marks: bold }]);
		expect(b.props).toEqual({ align: 'center' });
	});

	test('does nothing outside a multi-line paragraph or on its last line', () => {
		const d = createDocument([
			paragraph('p1', 'single'),
			paragraph('p2', 'a\nb'),
			{ id: 'h1', type: 'heading1', content: [{ text: 'x\ny' }], children: [], props: {} } as any,
		]);
		expect(openLineAtCaret(d, sel('p1', 2))).toBeNull();
		expect(openLineAtCaret(d, sel('p2', 3))).toBeNull();
		expect(openLineAtCaret(d, sel('h1', 0))).toBeNull();
	});
});
