/**
 * FileBrowser upload (CXZ-2254): a refused file is named in a toast, the other files still go up, and a good
 * upload says nothing. STUBBED: the store, messages and axios' calls.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import axios, { AxiosError } from 'axios';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('../../../context/StoreContext', () => ({ getDataFromPath: () => 'token' }));
jest.mock('../../../App/usedComponents', () => ({ usedComponents: { using: () => {} } }));
jest.mock('../ImageResizer2', () => ({ ImageResizer2: () => null }));
const mockMessages: any[][] = [];
jest.mock('../../../App/Messages/Messages', () => ({
	MESSAGE_TYPE: { ERROR: 'ERROR' },
	addMessage: (...a: any[]) => mockMessages.push(a),
}));

import FileBrowser from '../LazyFileBrowser';

let host: HTMLDivElement;
let root: Root;
const sent: string[] = [];

beforeEach(() => {
	mockMessages.length = 0;
	sent.length = 0;
	jest.spyOn(console, 'error').mockImplementation(() => {});
	jest.spyOn(axios, 'get').mockResolvedValue({ data: { content: [] } });
	jest.spyOn(axios, 'post').mockImplementation(async (_url, form: any) => {
		const name = (form.get('file') as File).name;
		sent.push(name);
		if (name === 'closed.pdf') throw new AxiosError('Network Error', 'ERR_NETWORK');
		if (name === 'big.pdf') throw { response: { status: 413, data: '<html></html>' } };
		return { data: {} };
	});
	host = document.createElement('div');
	document.body.appendChild(host);
	root = createRoot(host);
});
afterEach(() => {
	act(() => root.unmount());
	host.remove();
	jest.restoreAllMocks();
});

async function upload(...names: string[]) {
	await act(async () =>
		root.render(
			<FileBrowser
				{...({
					selectedFile: '',
					onChange: () => {},
					startLocation: '/legal',
					selectionType: '_files',
					allowMultipleSelection: true,
				} as any)}
			/>,
		),
	);
	const input = host.querySelector('._upload input[type="file"]') as HTMLInputElement;
	const files = names.map(n => new File(['abc'], n));
	Object.defineProperty(input, 'files', { value: Object.assign(files, { item: () => null }) });
	await act(async () => {
		input.dispatchEvent(new Event('change', { bubbles: true }));
		await new Promise(r => setTimeout(r, 0));
	});
}

test('a closed connection is reported in a toast that stays', async () => {
	await upload('closed.pdf');
	expect(mockMessages).toHaveLength(1);
	expect(mockMessages[0][0]).toBe('ERROR');
	expect(mockMessages[0][1]).toContain('"closed.pdf"');
	expect(mockMessages[0][1]).toContain('connection closed');
	expect(mockMessages[0][4]).toEqual({ sticky: true });
});

test('of several files only the refused one is reported, and the rest go up', async () => {
	await upload('a.pdf', 'big.pdf', 'b.pdf');
	expect(sent).toEqual(['a.pdf', 'big.pdf', 'b.pdf']);
	expect(mockMessages.map(m => m[1])).toEqual([
		expect.stringMatching(/^"big\.pdf".*larger than this site accepts/),
	]);
});

test('a good upload says nothing', async () => {
	await upload('a.pdf');
	expect(sent).toEqual(['a.pdf']);
	expect(mockMessages).toEqual([]);
});
