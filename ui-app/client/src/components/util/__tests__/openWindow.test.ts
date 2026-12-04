/**
 * LZT-2762: a new tab of the app's own pages opens without an opener, so Chrome can give it its
 * own process and a hang in one tab does not freeze the tab that opened it.
 */
import { openWindow, shouldOpenWithoutOpener } from '../openWindow';
import { navigateTo } from '../../../functions/navigateTo';

let open: jest.SpyInstance;

beforeEach(() => {
	open = jest.spyOn(window, 'open').mockImplementation(() => null);
});

afterEach(() => open.mockRestore());

const origin = window.location.origin;

describe('openWindow', () => {
	test('a same origin new tab gets noopener', () => {
		openWindow('/leadzumptwo/FIN/page/dealProfile/abc', '_blank');
		expect(open).toHaveBeenCalledWith(
			'/leadzumptwo/FIN/page/dealProfile/abc',
			'_blank',
			'noopener',
		);
		openWindow(`${origin}/deals`, '_blank');
		expect(open).toHaveBeenLastCalledWith(`${origin}/deals`, '_blank', 'noopener');
	});

	test('a missing target is a new tab too', () => {
		openWindow('/deals', undefined);
		expect(open).toHaveBeenCalledWith('/deals', '_blank', 'noopener');
	});

	test('other sites, tel and mailto, named targets and popups keep their opener', () => {
		openWindow('https://example.com/x', '_blank');
		expect(open).toHaveBeenLastCalledWith('https://example.com/x', '_blank', undefined);
		openWindow('tel:+919999999999', '_blank');
		expect(open).toHaveBeenLastCalledWith('tel:+919999999999', '_blank', undefined);
		openWindow('mailto:a@b.c', '_blank');
		expect(open).toHaveBeenLastCalledWith('mailto:a@b.c', '_blank', undefined);
		openWindow('/report', 'reportWindow');
		expect(open).toHaveBeenLastCalledWith('/report', 'reportWindow', undefined);
		openWindow('/signin', '_blank', 'width=500,height=600');
		expect(open).toHaveBeenLastCalledWith('/signin', '_blank', 'width=500,height=600');
	});

	test('shouldOpenWithoutOpener', () => {
		expect(shouldOpenWithoutOpener('/a', '_blank')).toBe(true);
		expect(shouldOpenWithoutOpener('', '_blank')).toBe(false);
		expect(shouldOpenWithoutOpener(undefined, '_blank')).toBe(false);
		expect(shouldOpenWithoutOpener('/a', '_self')).toBe(false);
		expect(shouldOpenWithoutOpener('/a', '_blank', 'popup=yes')).toBe(false);
	});
});

describe('navigateTo (the Navigate step)', () => {
	test('target _blank to an app page opens with noopener', () => {
		navigateTo('/dealProfile/abc', { target: '_blank' });
		expect(open).toHaveBeenCalledTimes(1);
		expect(open.mock.calls[0][1]).toBe('_blank');
		expect(open.mock.calls[0][2]).toBe('noopener');
	});

	test('an external address in a new tab is left as before', () => {
		navigateTo('https://example.com/x', { target: '_blank' });
		expect(open).toHaveBeenCalledWith('https://example.com/x', '_blank', undefined);
	});
});
