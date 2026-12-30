import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { STORE_PREFIX } from '../../constants';
import { setData } from '../../context/StoreContext';
import { AnalyticsBinder } from '../AnalyticsBinder';
import {
	DEFAULT_CONSENT_COOKIE_NAME,
	getConsentState,
	resetConsent,
	setConsent,
} from '../analyticsConsent';

/**
 * A signed-in user counts as having agreed to analytics, on every app. These hold the limits of
 * that: analytics only, nothing is written down, a no given while signed in is kept, and signing
 * out brings back what the browser had answered.
 */
const TAGS =
	'<script type="text/plain" data-mlx-consent="analytics" data-mlx-beacon="shell" data-src="https://analytics.example.com/a.js"></script>' +
	'<script type="text/plain" data-mlx-consent="marketing" data-src="https://ads.example.com/p.js"></script>';

const live = () =>
	Array.from(document.querySelectorAll('script'))
		.filter(s => s.type !== 'text/plain')
		.map(s => s.getAttribute('src'));

const signIn = (accessToken = 't1') =>
	act(() => setData(`${STORE_PREFIX}.auth`, { user: { id: 7 }, accessToken }));
const signOut = () => act(() => setData(`${STORE_PREFIX}.auth`, undefined, undefined, true));
const application = (enabled = true) =>
	act(() =>
		setData(`${STORE_PREFIX}.application`, {
			appCode: 'testapp',
			properties: { analytics: { enabled } },
		}),
	);

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe('signing in counts as agreeing to analytics', () => {
	let beacon: jest.Mock;
	let page: Root;
	const consentCalls = () => beacon.mock.calls.filter(c => c[0] === 'consent').map(c => c[1]);

	beforeEach(() => {
		window.localStorage.clear();
		document.cookie = `${DEFAULT_CONSENT_COOKIE_NAME}=; path=/; max-age=0`;
		document.head.innerHTML = TAGS;
		beacon = jest.fn();
		(globalThis as any).mlx = beacon;
		signOut();
		application();
		page = createRoot(document.createElement('div'));
		act(() => page.render(<AnalyticsBinder />));
	});

	afterEach(() => {
		// Before the unmount: the binder has to see it, or the next test starts signed in.
		signOut();
		act(() => page.unmount());
		delete (globalThis as any).mlx;
	});

	it('still asks a visitor who is not signed in, and loads nothing', () => {
		expect(getConsentState()).toMatchObject({ decided: false, bySignIn: false });
		expect(live()).toEqual([]);
		expect(consentCalls()).toEqual([]);
	});

	it('starts analytics at sign in, hides the box, and leaves marketing alone', () => {
		signIn();
		expect(getConsentState()).toMatchObject({
			decided: true,
			bySignIn: true,
			categories: { necessary: true, analytics: true, marketing: false },
		});
		expect(live()).toEqual(['https://analytics.example.com/a.js']);
		expect(consentCalls()).toEqual([true]);
	});

	it('writes nothing down', () => {
		signIn();
		expect(window.localStorage.getItem(DEFAULT_CONSENT_COOKIE_NAME)).toBeNull();
		expect(document.cookie).not.toContain(DEFAULT_CONSENT_COOKIE_NAME);
	});

	it('says it once, however often the token is renewed', () => {
		signIn();
		signIn('t2');
		act(() => setData(`${STORE_PREFIX}.auth.accessToken`, 't3'));
		application();
		expect(consentCalls()).toEqual([true]);
	});

	it('stops at sign out and asks again', () => {
		signIn();
		signOut();
		expect(consentCalls()).toEqual([true, false]);
		expect(getConsentState()).toMatchObject({ decided: false, bySignIn: false });
		signIn();
		expect(consentCalls()).toEqual([true, false, true]);
	});

	it('stops at sign out even though that clears the application first', () => {
		signIn();
		act(() => setData(`${STORE_PREFIX}.application`, undefined, undefined, true));
		signOut();
		expect(consentCalls()).toEqual([true, false]);
	});

	it('overrides a no given before signing in, and brings it back at sign out', () => {
		act(() => void setConsent(false));
		signIn();
		expect(getConsentState()).toMatchObject({
			status: 'granted',
			bySignIn: true,
			categories: { necessary: true, analytics: true, marketing: false },
		});
		expect(live()).toEqual(['https://analytics.example.com/a.js']);
		expect(consentCalls()).toEqual([false, true]);
		signOut();
		expect(consentCalls()).toEqual([false, true, false]);
		expect(getConsentState()).toMatchObject({ status: 'denied', bySignIn: false });
	});

	it('leaves marketing as it was answered', () => {
		act(() => void setConsent(true, { analytics: false, marketing: true }));
		signIn();
		expect(getConsentState().categories).toEqual({
			necessary: true,
			analytics: true,
			marketing: true,
		});
		signOut();
		expect(consentCalls().at(-1)).toBe(false);
	});

	it('keeps a no given while signed in, at the next sign in too', () => {
		signIn();
		act(() => void setConsent(false));
		signOut();
		signIn('t2');
		expect(getConsentState()).toMatchObject({ status: 'denied', bySignIn: false });
		expect(consentCalls().at(-1)).toBe(false);
	});

	it('keeps an earlier yes through sign out', () => {
		act(() => void setConsent(true));
		signIn();
		signOut();
		expect(consentCalls()).not.toContain(false);
		expect(getConsentState().decided).toBe(true);
	});

	it('lets a signed-in user open the box and say no', () => {
		signIn();
		act(() => void resetConsent());
		signIn('t2');
		expect(getConsentState().decided).toBe(false);
		act(() => void setConsent(false));
		expect(getConsentState()).toMatchObject({ status: 'denied', bySignIn: false });
		expect(consentCalls().at(-1)).toBe(false);
	});

	it('does nothing on an app with analytics off', () => {
		application(false);
		signIn();
		expect(live()).toEqual([]);
		expect(consentCalls()).toEqual([]);
	});
});
