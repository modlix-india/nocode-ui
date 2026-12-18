// A button that shows only its left icon or image: no label text, no right icon and no
// shortcut chip (a loading spinner counts as the icon). The theme gives the left icon a right margin that separates it from a
// label (buttonLeftIconMargin, 5px or 10px). With no label nothing follows the icon, so
// the margin only pushed the icon off the centre of the button.
export function isIconOnlyButton({
	label,
	hasLeftIconOrImage,
	hasRightIconOrImage,
	hasShortcut,
}: {
	label: unknown;
	hasLeftIconOrImage: boolean;
	hasRightIconOrImage: boolean;
	hasShortcut: boolean;
}): boolean {
	if (!hasLeftIconOrImage || hasRightIconOrImage || hasShortcut) return false;
	return String(label ?? '').trim() === '';
}
