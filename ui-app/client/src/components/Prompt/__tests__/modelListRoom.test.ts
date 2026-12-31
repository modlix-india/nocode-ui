import { modelListPlace, visibleBand } from '../modelListRoom';

describe('modelListPlace (LZT-3170)', () => {
	test('opens above at its full height when there is room', () => {
		expect(modelListPlace({ top: 804, bottom: 827 }, { top: 185, bottom: 912 }, 520)).toEqual({
			below: false,
			maxHeight: 480,
		});
	});

	test('is cut down to the room above when that is the roomier side', () => {
		expect(modelListPlace({ top: 416, bottom: 439 }, { top: 185, bottom: 535 }, 520)).toEqual({
			below: false,
			maxHeight: 217,
		});
	});

	test('opens below when only that side has the room', () => {
		expect(modelListPlace({ top: 200, bottom: 223 }, { top: 100, bottom: 900 }, 520)).toEqual({
			below: true,
			maxHeight: 480,
		});
	});

	test('a short list stays above although there is more room below', () => {
		expect(modelListPlace({ top: 200, bottom: 223 }, { top: 100, bottom: 700 }, 80).below).toBe(
			false,
		);
	});

	test('never asks for a negative height', () => {
		expect(modelListPlace({ top: 5, bottom: 28 }, { top: 0, bottom: 30 }, 520).maxHeight).toBe(
			0,
		);
	});
});

describe('visibleBand', () => {
	const box = (style: string, top: number, bottom: number, parent: HTMLElement) => {
		const el = document.createElement('div');
		el.setAttribute('style', style);
		el.getBoundingClientRect = () => ({ top, bottom }) as DOMRect;
		parent.appendChild(el);
		return el;
	};

	beforeEach(() => {
		Object.defineProperty(document.documentElement, 'clientHeight', {
			value: 600,
			configurable: true,
		});
		document.body.innerHTML = '';
	});

	test('is the window less what the clipping boxes hide', () => {
		const chat = box('overflow-y: hidden', 185, 584, document.body);
		const plain = box('', 300, 310, chat);
		expect(visibleBand(box('', 400, 420, plain))).toEqual({ top: 185, bottom: 584 });
	});

	test('boxes outside a fixed one do not count', () => {
		const page = box('overflow-y: auto', 200, 300, document.body);
		const fixed = box('position: fixed', 50, 550, page);
		expect(visibleBand(box('', 400, 420, fixed))).toEqual({ top: 0, bottom: 600 });
	});
});
