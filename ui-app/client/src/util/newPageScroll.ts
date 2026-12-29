import { processLocation } from './locationProcessor';

/**
 * A page opened by a click starts at the top, as a full page load does.
 *
 * The app changes page without a document load, so the browser never resets the scroll and the
 * new page opened as far down as the old one had been read. Only a click through the two in-app
 * navigations (`navigateInApp`, `navigateTo`) is noted here: Back and Forward pass neither, so
 * the browser still puts the reader back where they were. A `#section` address is left to the
 * scroll in RenderEngineContainer, and a change of query or path within the same page is not a
 * new page.
 */
let openingPath: string | undefined;

const pageNameOf = (url: { pathname: string; search: string; hash: string }) =>
	processLocation(url as Location).pageName ?? '';

export function noteNewPage(href: string | undefined): void {
	openingPath = undefined;
	if (!href) return;
	try {
		const next = new URL(href, window.location.href);
		if (next.origin !== window.location.origin || next.hash) return;
		if (pageNameOf(next) !== pageNameOf(window.location)) openingPath = next.pathname;
	} catch {
		// Not an address the app can open, so there is no page to start at the top.
	}
}

/** Called when a different page has been put on screen. */
export function scrollNewPageToTop(): void {
	const path = openingPath;
	openingPath = undefined;
	if (path === undefined || path !== window.location.pathname || window.location.hash) return;

	const toTop = () => window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
	toTop();
	// The browser may restore the entry's own scroll just after the popstate that brought the
	// page in, so say it once more on the next frame.
	window.requestAnimationFrame(() => {
		if (window.location.pathname === path && !window.location.hash) toTop();
	});
}
