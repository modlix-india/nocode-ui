/**
 * When a chat answer finishes streaming the input box takes the focus back, so the person can type the next
 * message. It does so only while the focus is in the chat itself (or nowhere, on the page body): a control
 * elsewhere on the page that the person, or the page, moved the focus to (a picker, a panel button) keeps it.
 */
export function shouldRefocusInput(
	active: Element | null | undefined,
	input: HTMLElement | null | undefined,
): boolean {
	if (!input) return false;
	if (
		!active ||
		active === input.ownerDocument?.body ||
		active === input.ownerDocument?.documentElement
	)
		return true;
	const chat = input.closest('.compPrompt') ?? input;
	return chat.contains(active);
}
