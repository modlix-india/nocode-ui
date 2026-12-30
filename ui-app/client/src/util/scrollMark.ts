/**
 * Says on `<html>` which way the page is being scrolled and how far down it is, for style
 * sheets: `data-scroll="down 50 100"`. A scroll timeline knows where the page is, but not which
 * way it goes, and a top bar that leaves on the way down and returns on the way up needs both:
 *
 *   :root[data-scroll~="down"][data-scroll~="100"] { --bar: 0px -100%; }
 *
 * Nothing is there until the first scroll. The attribute is written only when it changes, so a
 * long scroll costs one or two writes and a page without such a rule nothing.
 */
export const SCROLL_STEPS = [50, 100, 150, 200, 300, 400, 600, 800];

/** A smaller move is a finger resting on the glass, not a turn. */
const TURN_PX = 4;

let direction = '';
let from = 0;

/** Pure but for the turn it remembers. `y` is where the page is, `end` how far it can go. */
export function scrollMark(y: number, end: number): string {
	// Pulled past either end (iOS), the page springs back: that is not a turn.
	const at = Math.max(0, Math.min(y, Math.max(0, end)));
	if (at === 0) {
		direction = direction && 'up';
		from = 0;
	} else if (direction === 'down' ? at > from : direction === 'up' && at < from) {
		from = at;
	} else if (Math.abs(at - from) >= TURN_PX) {
		direction = at > from ? 'down' : 'up';
		from = at;
	}
	return direction && [direction, ...SCROLL_STEPS.filter(step => at >= step)].join(' ');
}

export function markScroll(): void {
	const root = document.documentElement;
	const mark = scrollMark(window.scrollY, root.scrollHeight - window.innerHeight);
	if (mark && root.dataset.scroll !== mark) root.dataset.scroll = mark;
}
