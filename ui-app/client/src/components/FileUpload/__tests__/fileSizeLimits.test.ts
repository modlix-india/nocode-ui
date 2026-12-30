import { maxSizeOf, parseSizeRules } from '../fileSizeLimits';

const RULES = parseSizeRules('image/*: 5, VIDEO/*:16 , .amr: 7, audio/*: 16');
const file = (name: string, type = '') => ({ name, type });

test('rules are read in order; entries without a type or a positive size are left out', () => {
	expect(RULES.map(r => r.type)).toEqual(['image/*', 'video/*', '.amr', 'audio/*']);
	expect(parseSizeRules('image/*, : 5, a/b: x, c/d: 0, e/f: -1')).toEqual([]);
	expect(parseSizeRules(undefined)).toEqual([]);
	expect(parseSizeRules('')).toEqual([]);
});

test('a file gets the limit of its own type, and any other file the common one', () => {
	expect(maxSizeOf(file('a.png', 'image/png'), 100, RULES)).toBe(5);
	expect(maxSizeOf(file('a.mp4', 'video/mp4'), 100, RULES)).toBe(16);
	expect(maxSizeOf(file('A.AMR'), 100, RULES)).toBe(7);
	expect(maxSizeOf(file('a.pdf', 'application/pdf'), 100, RULES)).toBe(100);
	expect(maxSizeOf(file('image.pdf', 'application/pdf'), '100', [])).toBe(100);
});

test('no common limit means no limit', () => {
	for (const none of [undefined, '', 0, 'x'])
		expect(maxSizeOf(file('a.pdf'), none, [])).toBeUndefined();
});
