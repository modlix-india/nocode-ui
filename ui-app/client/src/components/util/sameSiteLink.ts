import { navigateInApp } from './navigateInApp';

/*
 * Links written in a page's text (the markdown editor and its read only view).
 *
 * A link to another page of the same site opens in the same tab, as every other link of the site
 * does. Another site, a mail address and a file (`/api/...`) keep their own tab: leaving for one
 * of those should not take the page away from the reader.
 */
export function isSameSiteLink(href: string | undefined): boolean {
	const url = parse(href);
	return (
		!!url &&
		/^https?:$/.test(url.protocol) &&
		url.origin === window.location.origin &&
		!/(^|\/)api\//.test(url.pathname)
	);
}

/** `target` and `rel` for such an anchor: nothing for the same site, a tab of its own otherwise. */
export function linkTargetProps(href: string | undefined): { target?: string; rel?: string } {
	return isSameSiteLink(href) ? {} : { target: '_blank', rel: 'noopener noreferrer' };
}

/**
 * onClick for such an anchor: a plain click on a page of this app moves there without loading the
 * app again. Anything else is left to the browser: Cmd, Ctrl, Shift or middle click, a click while
 * the text is being written, a section of this page (`#prices`) and a page of another app on the
 * same host. Returns true when it took the click over.
 */
export function handleSameSiteLinkClick(
	e: {
		preventDefault: () => void;
		metaKey: boolean;
		ctrlKey: boolean;
		shiftKey?: boolean;
		altKey?: boolean;
		button: number;
		currentTarget: EventTarget | null;
	},
	href: string | undefined,
): boolean {
	if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
	if (!isSameSiteLink(href)) return false;
	const el = e.currentTarget as HTMLElement | null;
	if (el?.closest?.('[contenteditable="true"]')) return false;

	const url = parse(href)!;
	const here = window.location;
	if (url.hash && url.pathname === here.pathname && url.search === here.search) return false;
	if (appPart(url.pathname) !== appPart(here.pathname)) return false;

	e.preventDefault();
	navigateInApp(url.pathname + url.search + url.hash);
	return true;
}

/** What stands before `/page/` in an address that names its app and client, else nothing. */
function appPart(pathname: string): string {
	const i = pathname.indexOf('/page/');
	return i < 0 ? '' : pathname.slice(0, i);
}

function parse(href: string | undefined): URL | undefined {
	if (!href?.trim()) return undefined;
	try {
		return new URL(href.trim(), window.location.href);
	} catch {
		return undefined;
	}
}
