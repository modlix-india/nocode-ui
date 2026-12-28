/**
 * FileSelector with a progress bar (CXZ-2254): a refused upload is reported and the upload button comes back,
 * also when the bar had already reached 100%, instead of the box looking as if the file was there.
 * STUBBED: the store, styles, helper overlays, the file browser, messages and axios' calls.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import axios, { AxiosError } from 'axios';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const mockSet: any[][] = [];
jest.mock('../../../context/StoreContext', () => ({
	PageStoreExtractor: { getForContext: () => ({ getPageName: () => 'p' }) },
	UrlDetailsExtractor: { getForContext: () => ({}) },
	addListenerAndCallImmediately: () => () => {},
	getPathFromLocation: (b: any) => b.value,
	getDataFromPath: () => undefined,
	setData: (...a: any[]) => mockSet.push(a),
}));
jest.mock('../../../commonComponents/FileBrowser', () => ({
	FileBrowser: () => null,
	imageURLForFile: async () => 'x',
}));
jest.mock('../../util/runEvent', () => ({ runEvent: async () => {} }));
jest.mock('../../../util/styleProcessor', () => ({
	processComponentStylePseudoClasses: () => ({}),
}));
jest.mock('../../HelperComponents/HelperComponent', () => ({ HelperComponent: () => null }));
jest.mock('../../HelperComponents/SubHelperComponent', () => ({ SubHelperComponent: () => null }));
jest.mock('../../../util/validationProcessor', () => ({ validate: () => [] }));
const mockMessages: any[][] = [];
jest.mock('../../../App/Messages/Messages', () => ({
	MESSAGE_TYPE: { ERROR: 'ERROR' },
	addMessage: (...a: any[]) => mockMessages.push(a),
}));
const mockProperties = {
	designType: 'fileUploadWithProgressBar',
	resourceType: 'static',
	startLocation: '/legal',
	fileUploadSizeLimit: 1000,
};
jest.mock('../../util/useDefinition', () => ({
	__esModule: true,
	default: () => ({ properties: mockProperties, key: 'fs', stylePropertiesWithPseudoStates: {} }),
}));

import component from '../FileSelector';

const FileSelector = component.component as React.FC<any>;
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
	jest.useFakeTimers();
	mockMessages.length = 0;
	mockSet.length = 0;
	jest.spyOn(console, 'error').mockImplementation(() => {});
	host = document.createElement('div');
	document.body.appendChild(host);
	root = createRoot(host);
});
afterEach(() => {
	act(() => root.unmount());
	host.remove();
	jest.restoreAllMocks();
	jest.useRealTimers();
});

test('a refused upload is reported and the upload button comes back', async () => {
	jest.spyOn(axios, 'post').mockImplementation(async (_u, _f, config: any) => {
		config.onUploadProgress({ loaded: 10, total: 10 });
		throw new AxiosError('Network Error', 'ERR_NETWORK');
	});
	await act(async () =>
		root.render(
			<FileSelector
				definition={{ key: 'fs', bindingPath: { value: 'Page.file' } }}
				context={{ pageName: 'p' }}
				locationHistory={[]}
				pageDefinition={{ eventFunctions: {} }}
			/>,
		),
	);
	const input = host.querySelector('input[type="file"]') as HTMLInputElement;
	Object.defineProperty(input, 'files', { value: [new File(['abc'], 'deed.pdf')] });
	await act(async () => {
		input.dispatchEvent(new Event('change', { bubbles: true }));
	});
	await act(async () => {
		await jest.advanceTimersByTimeAsync(2500);
	});
	expect(mockMessages).toHaveLength(1);
	expect(mockMessages[0][1]).toContain('"deed.pdf"');
	expect(host.querySelector('input[type="file"]')).not.toBeNull();
	expect(host.querySelector('._uploadingFileContainer')).toBeNull();
	expect(mockSet.filter(a => a[0] === 'Page.file')).toEqual([]);
});
