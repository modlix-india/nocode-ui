/** The files an agent made, under its answer: each saved with a click, as the person signed in. */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { InlineDataRenderer } from '../components/InlineDataRenderer';
import { sizeText } from '../components/AgentFiles';
import { mapHistoryToMessages, withPayload } from '../LazyPrompt';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const payload = {
	type: 'agent_files',
	files: [{ path: 'session/Deals by stage.xlsx', name: 'Deals by stage.xlsx', size: 6200 }],
};

describe('agent files', () => {
	let host: HTMLDivElement;
	let root: Root;
	beforeEach(() => {
		host = document.body.appendChild(document.createElement('div'));
		root = createRoot(host);
		URL.createObjectURL = jest.fn(() => 'blob:x');
		URL.revokeObjectURL = jest.fn();
	});
	afterEach(() => {
		act(() => root.unmount());
		host.remove();
	});
	const show = (load: any) =>
		act(() =>
			root.render(
				<InlineDataRenderer
					payload={payload}
					onRespond={() => {}}
					loadFile={load}
					fileIcon="f"
				/>,
			),
		);

	it('saves a file with a click', async () => {
		const load = jest.fn(async () => new Blob(['x']));
		const clicked = jest
			.spyOn(HTMLAnchorElement.prototype, 'click')
			.mockImplementation(() => {});
		show(load);
		expect(host.textContent).toBe('Deals by stage.xlsx6 KB');
		await act(async () => host.querySelector('button')!.click());
		expect(load).toHaveBeenCalledWith('session/Deals by stage.xlsx');
		expect(clicked).toHaveBeenCalledTimes(1);
		clicked.mockRestore();
	});

	it('says so when the file is gone', async () => {
		show(async () => {
			throw new Error('404');
		});
		await act(async () => host.querySelector('button')!.click());
		expect(host.textContent).toContain('Not there any more');
	});

	it('shows the newest list only, and again in a reopened chat', () => {
		const map = { type: 'location_map' };
		const newer = { ...payload, files: [...payload.files, { path: 'session/b', name: 'b' }] };
		expect(withPayload(withPayload([map], payload), newer)).toEqual([map, newer]);
		const messages = mapHistoryToMessages([
			{ turn_number: 1, user_instruction: 'hi', assistant_summary: 'done', data: [payload] },
		]);
		expect(messages[1].data).toEqual([payload]);
	});

	it('writes sizes as people read them', () => {
		expect([sizeText(12), sizeText(6200), sizeText(3 << 20), sizeText()]).toEqual([
			'12 B',
			'6 KB',
			'3.0 MB',
			'',
		]);
	});
});
