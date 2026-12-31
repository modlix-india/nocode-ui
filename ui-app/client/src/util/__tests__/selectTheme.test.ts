import { getDataFromPath, setData } from '../../context/StoreContext';
import { applyPageTheme, pageThemePending, selectTheme } from '../selectTheme';
import { fetchThemeVariables, swapThemeStylesheet } from '../themeSelection';

jest.mock('../themeSelection', () => ({
	...jest.requireActual('../themeSelection'),
	fetchThemeVariables: jest.fn(),
	swapThemeStylesheet: jest.fn(() => Promise.resolve()),
	writeThemeCookie: jest.fn(),
	writeThemePersonalization: jest.fn(() => Promise.resolve()),
}));

const PLAIN = { name: 'home', properties: {} };
const FORCED = { name: 'poster', properties: { theme: 'dark' } };
const worn = () => getDataFromPath('Store.selectedTheme', []);
const chosen = () => getDataFromPath('Store.userTheme', []);

/** The variables of the next theme arrive when the test says so. */
const slowly = () => {
	let ready!: (v: any) => void;
	let fail!: (e: any) => void;
	(fetchThemeVariables as jest.Mock).mockImplementationOnce(
		() => new Promise((res, rej) => ((ready = res), (fail = rej))),
	);
	return { ready: () => ready({}), fail: () => fail(new Error('down')) };
};

beforeEach(() => {
	(fetchThemeVariables as jest.Mock).mockReset().mockResolvedValue({});
	(swapThemeStylesheet as jest.Mock).mockClear();
	setData('Store.application', {
		appCode: 'docs',
		properties: {
			themes: { light: { name: 'light' }, dark: { name: 'dark' }, red: { name: 'red' } },
		},
	});
	setData('Store.selectedTheme', 'light');
	setData('Store.userTheme', 'light');
});

test('an open page does not wait while the theme of a choice is loading', async () => {
	const net = slowly();
	const done = selectTheme('red');
	expect(pageThemePending(PLAIN)).toBe(false);
	expect(worn()).toBe('light');
	net.ready();
	await done;
	expect([worn(), chosen()]).toEqual(['red', 'red']);
	expect(pageThemePending(PLAIN)).toBe(false);
});

test('a page that names its own theme still waits for it', async () => {
	expect(pageThemePending(FORCED)).toBe(true);
	const net = slowly();
	const done = selectTheme('red');
	expect(pageThemePending(FORCED)).toBe(true);
	net.ready();
	await done;
	await applyPageTheme(FORCED);
	expect([worn(), chosen()]).toEqual(['dark', 'red']);
	expect(pageThemePending(FORCED)).toBe(false);
});

test('the next page waits for the theme of the visitor to come back', async () => {
	await applyPageTheme(FORCED);
	expect(pageThemePending(PLAIN)).toBe(true);
	await applyPageTheme(PLAIN);
	expect(worn()).toBe('light');
	expect(pageThemePending(PLAIN)).toBe(false);
});

test('a choice that cannot be loaded leaves everything as it was', async () => {
	const net = slowly();
	const done = selectTheme('red');
	net.fail();
	await expect(done).rejects.toThrow('down');
	expect([worn(), chosen()]).toEqual(['light', 'light']);
	expect(pageThemePending(PLAIN)).toBe(false);
});

test('of two quick choices the last one counts', async () => {
	const first = slowly();
	const one = selectTheme('red');
	const two = selectTheme('dark');
	await two;
	first.ready();
	await one;
	expect([worn(), chosen()]).toEqual(['dark', 'dark']);
	expect(pageThemePending(PLAIN)).toBe(false);
});
