import { navigateInApp } from '../../components/util/navigateInApp';
import { navigateTo } from '../../functions/navigateTo';
import { noteNewPage, scrollNewPageToTop } from '../newPageScroll';

// getHref pulls the whole store and component tree in; the path is already absolute here.
jest.mock('../../components/util/getHref', () => ({ getHref: (p: string) => p }));
jest.mock('../../sso/ssoModule', () => ({ isLeavingForBeacon: () => false }));

const TOP = { top: 0, left: 0, behavior: 'instant' };
const at = (path: string) => window.history.replaceState(undefined, '', path);
let scrollTo: jest.SpyInstance, spies: jest.SpyInstance[];

beforeEach(() => {
	at('/home');
	noteNewPage(undefined);
	scrollTo = jest.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
	spies = [
		scrollTo,
		jest.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => (cb(0), 0)),
		jest.spyOn(window.history, 'back').mockImplementation(() => undefined),
		jest.spyOn(window.history, 'forward').mockImplementation(() => undefined),
	];
});
afterEach(() => spies.forEach(s => s.mockRestore()));

describe('a newly opened page starts at the top', () => {
	test.each([
		['a link', () => navigateInApp('/contactUs')],
		['a Navigate step', () => navigateTo('/contactUs')],
		[
			'a Navigate step that drops this page from the history',
			() => navigateTo('/contactUs', { removeThisPageFromHistory: true }),
		],
		['a link with a query', () => navigateInApp('/contactUs?service=lap')],
		[
			'a prefixed address',
			() => (at('/app/CLIENT/page/home'), navigateInApp('/app/CLIENT/page/contactUs')),
		],
	])('%s', (_, go) => {
		go();
		scrollNewPageToTop();
		expect(scrollTo).toHaveBeenCalledWith(TOP);
	});

	test('Back and Forward, which pass no navigation, keep the reader where they were', () => {
		navigateInApp('/contactUs');
		scrollNewPageToTop();
		scrollTo.mockClear();
		at('/home');
		scrollNewPageToTop();
		expect(scrollTo).not.toHaveBeenCalled();
	});

	test.each([
		['a section address', () => navigateInApp('/about#leadership')],
		['another query of the same page', () => navigateInApp('/home?tab=2')],
		['another path of the same page', () => (at('/deal/1'), navigateInApp('/deal/2'))],
		['an address only change', () => navigateTo('/contactUs', { addressOnly: true })],
	])('leaves the scroll alone for %s', (_, go) => {
		go();
		scrollNewPageToTop();
		expect(scrollTo).not.toHaveBeenCalled();
	});

	test('a click whose page never came does not move a later one', () => {
		navigateInApp('/contactUs');
		at('/policies');
		scrollNewPageToTop();
		at('/contactUs');
		scrollNewPageToTop();
		expect(scrollTo).not.toHaveBeenCalled();
	});
});
