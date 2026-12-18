import axios from 'axios';
import { useEffect, useState } from 'react';
import { LOCAL_STORE_PREFIX } from '../../constants';
import { getDataFromPath } from '../../context/StoreContext';

/**
 * Which agent the page editor's sidekick talks to.
 *
 * A website (security app type SITE) is the site agent's work: it has the site
 * toolbox (site plan, look, nav, lead form, the site check) and none of the app
 * tools. Everything else stays on the AppBuilder agent. The security service
 * decides the same way for billing: a SITE app is SiteZump's.
 *
 * Only the AppBuilder default is swapped. A host page that points its sidekick
 * at some other agent on purpose keeps that agent whatever it is editing.
 */

export const APPBUILDER_CHAT = '/api/ai/appbuilder/chat';
export const SITEZUMP_CHAT = '/api/ai/sitezump/chat';

/** The endpoint for an app of this type: the site agent for a SITE app, else as configured. */
export function sidekickEndpointFor(endpoint: string, appType: string | undefined): string {
	if ((appType ?? '').toUpperCase() !== 'SITE') return endpoint;
	const q = endpoint.indexOf('?');
	const path = q < 0 ? endpoint : endpoint.slice(0, q);
	if (path.replace(/\/+$/, '') !== APPBUILDER_CHAT) return endpoint;
	return SITEZUMP_CHAT + (q < 0 ? '' : endpoint.slice(q));
}

/** True when `sidekickEndpointFor` moved the chat to the site agent. */
export function isSiteAgent(endpoint: string): boolean {
	return endpoint.split('?')[0] === SITEZUMP_CHAT;
}

/** One lookup per app per page load: the type does not change while the editor is open. */
const appTypes = new Map<string, Promise<string | undefined>>();

/**
 * The security app type (APP, SITE, POSTER) of `appCode`, read from
 * `/api/security/applications/appCode/{appCode}` (any reader of the app may ask).
 * Undefined while loading and when the lookup fails, which keeps the old
 * behaviour: the AppBuilder agent.
 */
export function fetchAppType(appCode: string): Promise<string | undefined> {
	let p = appTypes.get(appCode);
	if (!p) {
		p = axios
			.get(`/api/security/applications/appCode/${encodeURIComponent(appCode)}`, {
				headers: { Authorization: getDataFromPath(`${LOCAL_STORE_PREFIX}.AuthToken`, []) },
			})
			.then(r => (typeof r.data?.appType === 'string' ? r.data.appType : undefined))
			.catch(() => {
				// Not cached: a failed lookup (signed out, a blip) may succeed next time.
				appTypes.delete(appCode);
				return undefined;
			});
		appTypes.set(appCode, p);
	}
	return p;
}

/** React hook over `fetchAppType`; only asks when `enabled`. */
export function useAppType(appCode: string | undefined, enabled: boolean): string | undefined {
	const [appType, setAppType] = useState<string | undefined>();
	useEffect(() => {
		setAppType(undefined);
		if (!enabled || !appCode) return;
		let live = true;
		fetchAppType(appCode).then(t => live && setAppType(t));
		return () => {
			live = false;
		};
	}, [appCode, enabled]);
	return appType;
}

/** Testing seam. */
export function resetAppTypesForTests(): void {
	appTypes.clear();
}
