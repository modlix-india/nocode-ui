/**
 * The focus attributes of one repeated item's wrapper. By default every item is a Tab stop announced as a
 * button (the old behaviour). With the opt-in `plainItems` property the wrapper is a plain container: no Tab
 * stop and no role, so an item that holds its own buttons or links is not a button inside a button, and an
 * item that renders nothing is not an invisible, nameless Tab stop. With `plainItems` and the opt-in
 * `ariaRole` LIST the wrapper is a list item of the repeater's list.
 */
export function repeaterItemProps(
	plainItems: boolean | undefined,
	ariaRole?: string | undefined,
): Record<string, any> {
	if (plainItems) return ariaRole === 'LIST' ? { role: 'listitem' } : {};
	return { tabIndex: 0, role: 'button', onKeyDown: () => {} };
}

/**
 * The role and name of the repeater itself. By default it is not announced (role none, the old behaviour).
 * With `ariaRole` LIST it is a list (role list) that screen readers count ("list, 6 items"), named by
 * `accessibleName` (aria-label) when that is set.
 */
export function repeaterListProps(
	ariaRole: string | undefined,
	accessibleName: string | undefined,
): Record<string, any> {
	const out: Record<string, any> = { role: ariaRole === 'LIST' ? 'list' : 'none' };
	if (accessibleName) out['aria-label'] = accessibleName;
	return out;
}
