/**
 * `window.open` for links to the app's own pages (LZT-2762).
 *
 * A tab opened by `window.open(url, '_blank')` keeps a handle on the tab that opened it, so Chrome
 * keeps the two in one renderer process: when one hangs, both hang (Chrome's "Pages Unresponsive"
 * alert then names both). Agents open many deal tabs from the Deals list, and the browser phone
 * lives in one of those tabs, so a busy list could take calling down with it. With `noopener` the
 * new tab gets its own browsing context group and Chrome can give it its own process. An anchor
 * with `target="_blank"` already behaves this way; this does the same for scripted opens.
 *
 * `noopener` is added only when all of these hold, so nothing that talks back to its opener
 * changes:
 * - the target is `_blank` (a named target is a window the page wants to reuse);
 * - no window features were asked for (a sized popup, such as a sign in window, may post back to
 *   its opener);
 * - the address is on this origin (tel:, mailto: and other sites are left as they are).
 * `window.open` returns null with `noopener`, so callers must not need the returned window.
 */
export function shouldOpenWithoutOpener(
	url: string | undefined,
	target: string | undefined,
	features?: string,
): boolean {
	// window.open treats a missing or empty target as _blank.
	if ((target || '_blank') !== '_blank' || !url || features) return false;
	try {
		return new URL(url, window.location.href).origin === window.location.origin;
	} catch {
		return false;
	}
}

export function openWindow(
	url: string | undefined,
	target: string | undefined,
	features?: string,
): void {
	if (shouldOpenWithoutOpener(url, target, features)) window.open(url, '_blank', 'noopener');
	else window.open(url, target, features);
}
