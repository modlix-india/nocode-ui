// ============================================================
// LZ-864: where a picture or a file goes when it is pasted.
// ============================================================
//
// Lines typed one under another, with no blank line between them, are ONE paragraph
// holding line breaks. A picture pasted with the caret on one of those lines used to go
// after the whole paragraph, so with the caret under "[Screenshot 1]" it landed below
// "[Screenshot 3]". `openLineAtCaret` opens an empty paragraph at the caret's line instead,
// splitting the paragraph around it, for the picture to take:
// - an empty line between two lines is taken by the picture (the line breaks either side
//   of it go with it), so no blank line is left behind;
// - on a line with text, the split is at the END of that line, so a word is never cut;
// - on the last line, or in a paragraph with no line break, nothing is split (null) and
//   the picture goes after the block as it always has.

import type { EditorDocument, Selection } from './types';
import { createBlock, getTextLength } from './types';
import { findBlock, insertBlockAfter, splitContent, updateBlock } from './document';

export function openLineAtCaret(
	doc: EditorDocument,
	sel: Selection,
): { doc: EditorDocument; blockId: string } | null {
	const block = findBlock(doc, sel.focus.blockId);
	if (!block || block.type !== 'paragraph' || block.children.length > 0) return null;
	const text = block.content.map(s => s.text).join('');
	if (!text.includes('\n')) return null;

	const offset = Math.max(0, Math.min(sel.focus.offset, text.length));
	const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
	const nextBreak = text.indexOf('\n', offset);
	const lineEnd = nextBreak === -1 ? text.length : nextBreak;
	const emptyLine = lineStart === lineEnd;
	if (!emptyLine && lineEnd === text.length) return null;

	// The text kept above the picture and the text moved below it, each without the one
	// line break that separated it from the picture's line.
	const beforeEnd = emptyLine ? Math.max(0, lineStart - 1) : lineEnd;
	const afterStart = Math.min(text.length, lineEnd + 1);
	const [before] = splitContent(block.content, beforeEnd);
	const [, after] = splitContent(block.content, afterStart);

	const line = createBlock('paragraph');
	let next: EditorDocument;
	if (getTextLength(before) > 0) {
		next = updateBlock(doc, block.id, b => ({ ...b, content: before }));
		next = insertBlockAfter(next, block.id, line);
	} else {
		// Nothing above: the paragraph itself becomes the open line.
		next = updateBlock(doc, block.id, () => line);
	}
	if (getTextLength(after) > 0) {
		next = insertBlockAfter(next, line.id, {
			...createBlock('paragraph', '', { ...block.props }),
			content: after,
		});
	}
	return { doc: next, blockId: line.id };
}

/**
 * After a picture placed in an opened line, an empty line right under it with the caret
 * in it, so a second picture pasted straight away lands under the first, in the same gap.
 */
export function lineUnder(
	doc: EditorDocument,
	blockId: string,
): { doc: EditorDocument; caret: Selection } {
	const line = createBlock('paragraph');
	return {
		doc: insertBlockAfter(doc, blockId, line),
		caret: {
			anchor: { blockId: line.id, offset: 0 },
			focus: { blockId: line.id, offset: 0 },
		},
	};
}
