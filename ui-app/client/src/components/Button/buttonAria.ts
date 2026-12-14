/**
 * Opt-in ARIA state of a button. `expanded` (aria-expanded) is for a button that shows or hides something, such
 * as "Show all" / "Show fewer": true while the thing it controls is open, false while it is closed. Left out
 * (undefined or null) the button has no aria-expanded, as before.
 */
export function buttonAriaProps(expanded: boolean | undefined | null): Record<string, any> {
	if (expanded === undefined || expanded === null) return {};
	return { 'aria-expanded': !!expanded };
}
