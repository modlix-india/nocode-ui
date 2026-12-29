/*
 * After `UIEngine.Navigate` with `addressOnly` the address bar and the router disagree: a wizard
 * opened on /newCampaign shows /newCampaign/<id>, and the router still has /newCampaign.
 *
 * The usual way to open a link (push, back, forward 100ms later) then goes wrong. The "back" lands
 * on /newCampaign/<id>, which the router never opened, so that page starts to load; the "forward"
 * clears its store while the On Load is still running, and the On Load does not run again. The
 * page is left without the values its first steps had set (ADZ-2828).
 *
 * So a link followed from such an address opens in one step instead.
 */
let shown: string | undefined;
let reopened = 0;

const current = () =>
	`${globalThis.location.pathname}${globalThis.location.search}${globalThis.location.hash}`;

/** The address bar was just changed on its own; the router does not know this address. */
export function addressShownOnly(): void {
	shown = current();
}

/**
 * Grows by one each time a link is opened from an address the router does not know. It goes into
 * `Store.urlDetails`, so that a link to the very address the page was opened with still counts as
 * another visit.
 */
export function reopenedCount(): number {
	return reopened;
}

/**
 * Opens `href` (of this origin) when the address bar was changed on its own, and says so.
 * `false` means the router knows the address: nothing was done, navigate the usual way.
 */
export function openFromShownAddress(href: string): boolean {
	const from = shown;
	shown = undefined;
	// Any other move since then (the browser's back button, another link) has told the router.
	if (from === undefined || from !== current()) return false;

	reopened++;
	// A key of its own: the router tells its readers nothing when address, state and key are the same.
	globalThis.history.pushState({ key: `reopened${reopened}` }, '', href);
	globalThis.dispatchEvent(new PopStateEvent('popstate', { state: globalThis.history.state }));
	return true;
}
