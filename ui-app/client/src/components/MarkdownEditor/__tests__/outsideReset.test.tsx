/**
 * LZ-860: after a comment with pictures was posted, the pictures stayed in the comment box
 * and the next Comment click sent nothing until text was typed.
 *
 * The page clears the bound value to "" after the post. The editor skipped any value it had
 * written in its last 20 saves, so once the box had been empty earlier in the visit (a letter
 * typed and deleted, a picture removed), the page's clear looked like the editor's own echo
 * and was ignored: the pictures stayed on screen while the stored text was empty.
 *
 * REAL: LazyMarkdownEditor's store write and listener. The store is a small synchronous stand-in
 * (the real one calls listeners synchronously too) and the block editor is a stub that shows
 * how many pictures its document holds.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { createDocument } from '../blockEditor/core/document';
import { markdownToBlocks } from '../blockEditor/markdown';

const mockStore: Record<string, any> = {};
const mockListeners: { path: string; cb: (p: string, v: any) => void }[] = [];
const mockEditor: { onChange?: (doc: any) => void; resets: number } = { resets: 0 };

jest.mock('../../../context/StoreContext', () => ({
	__esModule: true,
	getPathFromLocation: (loc: any) => loc.value,
	getDataFromPath: (path: string) => mockStore[path],
	setData: (path: string, value: any, _ctx?: string, deleteKey?: boolean) => {
		if (deleteKey) delete mockStore[path];
		else mockStore[path] = value;
		mockListeners.filter(l => l.path === path).forEach(l => l.cb(path, mockStore[path]));
	},
	addListenerAndCallImmediately: (_page: string, cb: any, path: string) => {
		const l = { path, cb };
		mockListeners.push(l);
		cb(path, mockStore[path]);
		return () => mockListeners.splice(mockListeners.indexOf(l), 1);
	},
	PageStoreExtractor: { getForContext: () => ({ getPageName: () => 'item' }) },
	UrlDetailsExtractor: { getForContext: () => ({}) },
}));

jest.mock('../../util/useDefinition', () => ({
	__esModule: true,
	default: () => ({ properties: { editType: ['editDoc'] }, stylePropertiesWithPseudoStates: {} }),
}));

jest.mock('../../HelperComponents/HelperComponent', () => ({
	HelperComponent: () => null,
}));

jest.mock('../../util/runEvent', () => ({ runEvent: jest.fn() }));

jest.mock('../blockEditor/BlockEditor', () => {
	const R = require('react');
	return {
		BlockEditor: R.forwardRef((props: any, ref: any) => {
			const [doc, setDoc] = R.useState(props.initialDocument);
			// A user edit: the editor shows it and reports it, like the real one.
			mockEditor.onChange = (d: any) => {
				setDoc(d);
				props.onChange(d);
			};
			R.useImperativeHandle(ref, () => ({
				setDocument: (d: any) => {
					mockEditor.resets++;
					setDoc(d);
				},
			}));
			const pictures = doc.blocks.filter((b: any) => b.type === 'image').length;
			return R.createElement('div', { 'data-testid': 'editor', 'data-pictures': pictures });
		}),
	};
});

// eslint-disable-next-line import/first
import MarkdownEditor from '../LazyMarkdownEditor';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const PATH = 'Page.it.newComment';
const PICTURE = '![shot.png](api/files/secured/file/SYSTEM/loopzump/items/1/pasted_a.png)';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
	jest.useFakeTimers();
	for (const k of Object.keys(mockStore)) delete mockStore[k];
	mockListeners.length = 0;
	mockEditor.resets = 0;
	container = document.createElement('div');
	document.body.appendChild(container);
	root = createRoot(container);
	act(() =>
		root.render(
			<MarkdownEditor
				definition={{ key: 'imCommentEditor', type: 'MarkdownEditor', bindingPath: { type: 'VALUE', value: PATH } } as any}
				locationHistory={[]}
				context={{ pageName: 'item' } as any}
				pageDefinition={{} as any}
			/>,
		),
	);
});

afterEach(() => {
	act(() => root.unmount());
	container.remove();
	jest.useRealTimers();
});

// What the block editor reports as the user edits, then the save after the typing pause.
function edit(markdown: string) {
	act(() => {
		mockEditor.onChange!(createDocument(markdown ? markdownToBlocks(markdown) : undefined));
		jest.advanceTimersByTime(200);
	});
}

const pictures = () =>
	Number(container.querySelector('[data-testid="editor"]')!.getAttribute('data-pictures'));

test('the page clearing the box after a post empties it, even when the box was empty earlier', () => {
	edit('a');
	edit(''); // a letter typed and deleted: the editor saved an empty box
	edit(PICTURE);
	expect(mockStore[PATH]).toBe(PICTURE);
	expect(pictures()).toBe(1);

	act(() => {
		const { setData } = require('../../../context/StoreContext');
		setData(PATH, '', 'item'); // the page's clear after the comment is saved
	});

	expect(mockEditor.resets).toBe(1);
	expect(pictures()).toBe(0);
	expect(mockStore[PATH]).toBe('');
});

test("the editor's own saves do not reload it", () => {
	edit('a');
	edit('');
	edit(PICTURE);
	edit('hello');
	expect(mockStore[PATH]).toBe('hello');
	expect(mockEditor.resets).toBe(0);
});

test('a picture comment can be written again after the clear, and is saved', () => {
	edit(PICTURE);
	act(() => {
		const { setData } = require('../../../context/StoreContext');
		setData(PATH, '', 'item');
	});
	expect(pictures()).toBe(0);

	edit(PICTURE);
	expect(mockStore[PATH]).toBe(PICTURE);
});
