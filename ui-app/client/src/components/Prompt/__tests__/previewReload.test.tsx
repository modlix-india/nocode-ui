/**
 * The preview reloads after the agent writes the page it is showing, and does
 * NOT post a reload when the same write moved it to another page. The new src
 * already loads the new page; a reload posted then lands on the old document
 * still in the frame, whose location.reload() cancels the navigation and leaves
 * the old page on screen under the new page's path.
 */

import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

jest.mock('../../util/draftToken', () => ({
	...jest.requireActual('../../util/draftToken'),
	mintDraftToken: jest.fn(async () => undefined),
	extendDraftToken: jest.fn(async () => undefined),
}));

import { PagePreview } from '../PagePreview';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
// A browser keeps the OLD document's window in the frame while a new src loads,
// and that is the window a reload posted in the same update reaches. jsdom swaps
// the window at once, which would hide the bug, so the frame gets one fixed window.
let post: jest.Mock;

beforeEach(() => {
	post = jest.fn();
	jest.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get').mockReturnValue({
		postMessage: post,
	} as any);
	host = document.createElement('div');
	document.body.appendChild(host);
	root = createRoot(host);
});

afterEach(() => {
	act(() => root.unmount());
	host.remove();
	jest.restoreAllMocks();
});

const view = (pageName: string, reloadSignal: number) => (
	<PagePreview
		appCode="sztyoga"
		pageName={pageName}
		clientCode="SYSTEM"
		surface="live"
		onSurfaceChange={() => {}}
		device="desktop"
		onDeviceChange={() => {}}
		reloadSignal={reloadSignal}
		onClose={() => {}}
	/>
);

describe('PagePreview reload', () => {
	it('reloads the frame when the page it shows was written', async () => {
		await act(async () => root.render(view('home', 0)));
		await act(async () => root.render(view('home', 1)));
		expect(post).toHaveBeenCalledTimes(1);
		expect(post.mock.calls[0][0]).toEqual({ type: 'EDITOR_RELOAD', payload: undefined });
	});

	it('does not post a reload when the same write moved it to another page', async () => {
		await act(async () => root.render(view('classes', 0)));
		await act(async () => root.render(view('home', 1)));
		expect(post).not.toHaveBeenCalled();
		expect((host.querySelector('iframe') as HTMLIFrameElement).getAttribute('src')).toContain(
			'/page/home',
		);
	});

	it('reloads again on the next write to that new page', async () => {
		await act(async () => root.render(view('classes', 0)));
		await act(async () => root.render(view('home', 1)));
		await act(async () => root.render(view('home', 2)));
		expect(post).toHaveBeenCalledTimes(1);
	});
});
