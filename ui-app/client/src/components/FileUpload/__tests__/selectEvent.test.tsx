/**
 * FileUpload select event (LZT-2418): the event runs after the chosen file is in the binding, so it reads the new
 * file; it runs for a dropped file too; and it does not run for a file refused as too big.
 * STUBBED: the store, styles, helper overlays, validation and messages.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const calls: string[] = [];
const store: Record<string, any> = {};
jest.mock('../../../context/StoreContext', () => ({
	PageStoreExtractor: { getForContext: () => ({ getPageName: () => 'p' }) },
	UrlDetailsExtractor: { getForContext: () => ({}) },
	addListenerAndCallImmediately: () => () => {},
	getPathFromLocation: (b: any) => b.value,
	setData: (path: string, v: any) => {
		if (path.startsWith('Store.validations')) return;
		store[path] = v;
		calls.push('set ' + path);
	},
}));
jest.mock('../../util/runEvent', () => ({
	runEvent: async () => {
		calls.push('event sees ' + (store['Page.file']?.name ?? 'nothing'));
	},
}));
jest.mock('../../../util/styleProcessor', () => ({
	processComponentStylePseudoClasses: () => ({}),
}));
jest.mock('../../HelperComponents/HelperComponent', () => ({ HelperComponent: () => null }));
jest.mock('../../HelperComponents/SubHelperComponent', () => ({ SubHelperComponent: () => null }));
jest.mock('../../../util/validationProcessor', () => ({ validate: () => [] }));
const messages: string[] = [];
jest.mock('../../../App/Messages/Messages', () => ({
	MESSAGE_TYPE: { ERROR: 'ERROR' },
	addMessage: (_t: string, m: string) => messages.push(m),
}));

let properties: Record<string, any> = {};
jest.mock('../../util/useDefinition', () => ({
	__esModule: true,
	default: () => ({ properties, key: 'fu', stylePropertiesWithPseudoStates: {} }),
}));

import FileUpload from '../LazyFileUpload';

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
	calls.length = 0;
	messages.length = 0;
	Object.keys(store).forEach(k => delete store[k]);
	host = document.createElement('div');
	document.body.appendChild(host);
	root = createRoot(host);
	properties = {
		uploadViewType: '_droparea_design1',
		uploadType: 'FILE_OBJECT',
		isMultiple: false,
		maxFileSize: 1000,
		onSelectEvent: 'ev1',
		buttonText: 'Choose a file',
	};
});
afterEach(() => {
	act(() => root.unmount());
	host.remove();
});

const render = () =>
	act(() => {
		root.render(
			<FileUpload
				definition={{ key: 'fu', bindingPath: { value: 'Page.file' } } as any}
				context={{ pageName: 'p' } as any}
				locationHistory={[]}
				pageDefinition={{ eventFunctions: { ev1: { name: 'ev1', steps: {} } } } as any}
			/>,
		);
	});

const fileList = (f: File) => ({ 0: f, length: 1, item: () => f }) as unknown as FileList;
const flush = () => act(async () => await new Promise(r => setTimeout(r, 0)));

test('the select event runs after the chosen file is bound', async () => {
	render();
	const input = host.querySelector('input[type="file"]') as HTMLInputElement;
	Object.defineProperty(input, 'files', { value: fileList(new File(['abc'], 'a.jpg')) });
	await act(async () => {
		input.dispatchEvent(new Event('change', { bubbles: true }));
	});
	await flush();
	expect(calls).toEqual(['set Page.file', 'event sees a.jpg']);
});

test('a dropped file is bound and runs the select event', async () => {
	render();
	const area =
		host.querySelector('._dropArea, [class*="drop"], ._droparea_design1') ??
		host.firstElementChild!;
	const ev = new Event('drop', { bubbles: true, cancelable: true }) as any;
	ev.dataTransfer = { files: fileList(new File(['abc'], 'b.pdf')) };
	await act(async () => {
		area.dispatchEvent(ev);
	});
	await flush();
	expect(calls).toEqual(['set Page.file', 'event sees b.pdf']);
});

test('a file refused as too big does not run the select event', async () => {
	render();
	const input = host.querySelector('input[type="file"]') as HTMLInputElement;
	Object.defineProperty(input, 'files', {
		value: fileList(new File(['x'.repeat(2000)], 'big.mp4')),
	});
	await act(async () => {
		input.dispatchEvent(new Event('change', { bubbles: true }));
	});
	await flush();
	expect(calls).toEqual([]);
	expect(messages[0]).toContain('big.mp4');
});

// LZT-2865: a small MP4 whose only video track uses `codec`.
const mp4 = (name: string, codec: string) => {
	const ascii = (s: string) => Array.from(s).map(c => c.charCodeAt(0));
	const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
	const box = (type: string, ...body: number[][]): number[] => {
		const inner = body.flat();
		return [...u32(8 + inner.length), ...ascii(type), ...inner];
	};
	const bytes = [
		...box('ftyp', ascii('isom'), u32(0)),
		...box(
			'moov',
			box(
				'trak',
				box(
					'mdia',
					box('hdlr', u32(0), u32(0), ascii('vide'), u32(0)),
					box('minf', box('stbl', box('stsd', u32(0), u32(1), box(codec, u32(0))))),
				),
			),
		),
	];
	return new File([new Uint8Array(bytes)], name, { type: 'video/mp4' });
};

const pick = async (f: File) => {
	const input = host.querySelector('input[type="file"]') as HTMLInputElement;
	Object.defineProperty(input, 'files', { value: fileList(f) });
	await act(async () => {
		input.dispatchEvent(new Event('change', { bubbles: true }));
	});
	await flush();
	await flush();
};

test('with videoCodecs set, an MP4 in another codec is refused before it is bound', async () => {
	properties = { ...properties, videoCodecs: 'avc1, avc3, mp4a' };
	render();
	await pick(mp4('hevc.mp4', 'hvc1'));
	expect(calls).toEqual([]);
	expect(messages[0]).toContain('hevc.mp4');
	expect(messages[0]).toContain('H.265 (HEVC)');
});

test('with videoCodecs set, an H.264 MP4 is bound and runs the select event', async () => {
	properties = { ...properties, videoCodecs: 'avc1, avc3, mp4a' };
	render();
	await pick(mp4('ok.mp4', 'avc1'));
	expect(calls).toEqual(['set Page.file', 'event sees ok.mp4']);
	expect(messages).toEqual([]);
});

test('without videoCodecs no video is read: an HEVC MP4 is bound as before', async () => {
	render();
	await pick(mp4('hevc.mp4', 'hvc1'));
	expect(calls).toEqual(['set Page.file', 'event sees hevc.mp4']);
});

test('with maxFileSizeByType set, a file over the limit of its own type is refused and told that limit', async () => {
	properties = { ...properties, maxFileSize: 5000000, maxFileSizeByType: 'image/*: 2097152' };
	render();
	await pick(new File([new Uint8Array(3145728)], 'big.png', { type: 'image/png' }));
	expect(calls).toEqual([]);
	expect(messages).toEqual(['File "big.png" (3.0MB) exceeds maximum allowed size of 2.0MB']);
});

test('with maxFileSizeByType set, another type keeps the common limit', async () => {
	properties = { ...properties, maxFileSize: 5000000, maxFileSizeByType: 'image/*: 2097152' };
	render();
	await pick(new File([new Uint8Array(3145728)], 'big.pdf', { type: 'application/pdf' }));
	expect(calls).toEqual(['set Page.file', 'event sees big.pdf']);
	expect(messages).toEqual([]);
});

test('the button look is opt-in: the theme button by default, the small outlined one when asked', () => {
	render();
	const comp = host.querySelector('.compFileUpload') as HTMLElement;
	expect(comp.className).not.toContain('_outlinedSmall');
	properties = { ...properties, buttonLook: '_outlinedSmall' };
	render();
	expect((host.querySelector('.compFileUpload') as HTMLElement).className).toContain(
		'_outlinedSmall',
	);
	properties = { ...properties, buttonLook: '_themeButton' };
	render();
	expect((host.querySelector('.compFileUpload') as HTMLElement).className).not.toContain(
		'_outlinedSmall',
	);
});
