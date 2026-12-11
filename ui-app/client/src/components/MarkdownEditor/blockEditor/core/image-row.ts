import type { Block, EditorDocument } from './types';

/**
 * Pictures side by side (LZ-868).
 *
 * The editor already stores a row of pictures: consecutive image blocks with `inline: true` are written on one
 * markdown line (`![a](x) ![b](y)`), which the read view shows side by side, and such a line loads back the same
 * way. Nothing in the editor could make one, so people switched to Markdown mode. These helpers decide which image
 * blocks change when a picture is placed beside its neighbour or stacked again.
 */

/** The list of blocks that holds `id` (the document's top level, or a parent's children), or null. */
export function siblingsOf(doc: EditorDocument, id: string): Block[] | null {
	const search = (blocks: Block[]): Block[] | null => {
		for (const b of blocks) {
			if (b.id === id) return blocks;
			const inner = b.children?.length ? search(b.children) : null;
			if (inner) return inner;
		}
		return null;
	};
	return search(doc.blocks);
}

const isImage = (b: Block | undefined): b is Block => !!b && b.type === 'image';
const isInlineImage = (b: Block | undefined) => isImage(b) && b.props.inline === true;

/** True when the picture has another picture right before or after it, so it can sit beside it. */
export function hasImageNeighbour(doc: EditorDocument, id: string): boolean {
	const list = siblingsOf(doc, id);
	if (!list) return false;
	const i = list.findIndex(b => b.id === id);
	return isImage(list[i - 1]) || isImage(list[i + 1]);
}

/**
 * The `inline` value each image block should get so the picture `id` is placed side by side (`on`) or stacked
 * (`!on`). Placing joins it with the picture before it, or the one after when none is before. Stacking takes it out
 * of its row, and a picture left alone in a row is stacked too, so no single picture stays marked as part of a row.
 * Only blocks whose value changes are listed.
 */
export function sideBySideChanges(
	doc: EditorDocument,
	id: string,
	on: boolean,
): { id: string; inline: boolean }[] {
	const list = siblingsOf(doc, id);
	if (!list) return [];
	const i = list.findIndex(b => b.id === id);
	if (!isImage(list[i])) return [];
	const next = new Map<string, boolean>(
		list.filter(isImage).map(b => [b.id, b.props.inline === true]),
	);
	if (on) {
		const partner = isImage(list[i - 1])
			? list[i - 1]
			: isImage(list[i + 1])
				? list[i + 1]
				: undefined;
		if (!partner) return [];
		next.set(id, true);
		next.set(partner.id, true);
	} else {
		next.set(id, false);
	}
	// A picture marked inline with no inline picture beside it is a row of one: stack it.
	const inlineAt = (k: number) => isImage(list[k]) && next.get(list[k].id) === true;
	list.forEach((b, k) => {
		if (isImage(b) && next.get(b.id) && !inlineAt(k - 1) && !inlineAt(k + 1))
			next.set(b.id, false);
	});
	return list
		.filter(isImage)
		.filter(b => (b.props.inline === true) !== next.get(b.id))
		.map(b => ({ id: b.id, inline: next.get(b.id) === true }));
}

export { isInlineImage };
