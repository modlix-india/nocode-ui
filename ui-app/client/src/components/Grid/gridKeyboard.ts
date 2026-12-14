import React from 'react';
import { tabKeyTarget } from '../Tabs/tabsKeys';

/**
 * The attributes that make a clickable grid usable from the keyboard and by screen readers (the opt-in
 * `keyboardClickable` property). Nothing is added unless it is on AND the grid has a click handler: a plain
 * grid stays a plain container.
 *
 * The opt-in `ariaRole` property says what the grid is announced as:
 * - NONE (default): a keyboard clickable grid is a button (aria-pressed from `pressed`), any other grid has no role.
 * - LIST / TABLIST: a container: role list, or role tablist for a row of TAB grids (name it with `accessibleName`).
 * - TAB: a keyboard clickable grid is a tab of the closest tablist around it: aria-selected from `pressed`, only the
 *   selected tab is a Tab stop, Enter or Space runs On Click, Left / Right (wrapping), Home and End move to another
 *   tab of that tablist and run its On Click (automatic activation, as the Tabs component).
 */
export function gridKeyboardProps(
	keyboardClickable: boolean | undefined,
	handleClick: (() => void) | undefined,
	accessibleName: string | undefined,
	pressed: boolean | undefined,
	ariaRole?: string | undefined,
): Record<string, any> {
	const out: Record<string, any> = {};
	if (accessibleName) out['aria-label'] = accessibleName;
	if (ariaRole === 'LIST') out.role = 'list';
	else if (ariaRole === 'TABLIST') out.role = 'tablist';
	if (!keyboardClickable || !handleClick) return out;
	const tab = ariaRole === 'TAB';
	out.role = tab ? 'tab' : 'button';
	const known = pressed !== undefined && pressed !== null;
	if (tab) {
		out['aria-selected'] = !!pressed;
		out.tabIndex = known && !pressed ? -1 : 0;
	} else {
		out.tabIndex = 0;
		if (known) out['aria-pressed'] = !!pressed;
	}
	out.onKeyDown = (ev: React.KeyboardEvent) => {
		// only the grid's own key presses: a field inside it keeps its Enter and Space
		if (ev.target !== ev.currentTarget) return;
		if (ev.key === 'Enter' || ev.key === ' ') {
			ev.preventDefault();
			handleClick();
			return;
		}
		if (tab) moveToTab(ev);
	};
	return out;
}

// Left / Right / Home / End on a TAB grid: the other tab of the same tablist takes the focus and is clicked.
function moveToTab(ev: React.KeyboardEvent) {
	const me = ev.currentTarget as HTMLElement;
	const list = me.closest?.('[role="tablist"]');
	if (!list) return;
	const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]')).filter(
		t => t.closest('[role="tablist"]') === list,
	);
	const at = tabs.indexOf(me);
	const next = tabKeyTarget(
		ev.key,
		at,
		tabs.map((_, i) => i),
		false,
	);
	if (next === -1 || next === at) return;
	ev.preventDefault();
	tabs[next].focus();
	tabs[next].click();
}
