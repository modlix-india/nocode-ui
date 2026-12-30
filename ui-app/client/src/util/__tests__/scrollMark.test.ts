import { markScroll, scrollMark } from '../scrollMark';

const END = 5000;

beforeEach(() => {
	scrollMark(0, END);
	delete document.documentElement.dataset.scroll;
});

test('says which way the page goes and what it has passed', () => {
	expect(scrollMark(30, END)).toBe('down');
	expect(scrollMark(120, END)).toBe('down 50 100');
	expect(scrollMark(900, END)).toBe('down 50 100 150 200 300 400 600 800');
	expect(scrollMark(210, END)).toBe('up 50 100 150 200');
	expect(scrollMark(0, END)).toBe('up');
});

test('a small move is no turn, but several small ones are', () => {
	scrollMark(500, END);
	expect(scrollMark(498, END)).toMatch(/^down/);
	expect(scrollMark(495, END)).toMatch(/^up/);
	expect(scrollMark(498, END)).toMatch(/^up/);
	expect(scrollMark(499, END)).toMatch(/^down/);
});

test('springing back at the ends is no turn', () => {
	scrollMark(END, END);
	expect(scrollMark(END + 60, END)).toMatch(/^down/);
	expect(scrollMark(END + 10, END)).toMatch(/^down/);
	scrollMark(0, END);
	expect(scrollMark(-60, END)).toBe('up');
	expect(scrollMark(-10, END)).toBe('up');
});

test('writes on the page only when something changed', () => {
	const root = document.documentElement;
	const at = (y: number) => {
		Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
		markScroll();
	};
	Object.defineProperty(root, 'scrollHeight', { value: 9000, configurable: true });
	at(0);
	const watch = new MutationObserver(() => undefined);
	watch.observe(root, { attributes: true });
	at(1000);
	at(1200);
	at(1400);
	expect(watch.takeRecords()).toHaveLength(1);
	expect(root.dataset.scroll).toBe('down 50 100 150 200 300 400 600 800');
	watch.disconnect();
});
