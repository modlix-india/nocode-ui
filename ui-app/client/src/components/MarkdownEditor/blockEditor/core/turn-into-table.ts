import { createBlock, type Block } from './types';

/**
 * "Turn into" Table (LZ-868): turn a paragraph, or several selected blocks, into a table without switching to
 * Markdown mode.
 *
 * Each line becomes a row. A line with tabs (a row copied from a spreadsheet), with " | " or a leading pipe (a
 * markdown row typed by hand) or with commas is split into cells; any other line is one cell. Rows are padded to the
 * same width, at least two columns, and a single line gets an empty row under it so there is somewhere to type. The
 * first row is the header, as in a table inserted from the "/" menu.
 */

const textOf = (b: Block): string => (b.content ?? []).map(s => s.text).join('');

/** Blocks whose words can become cells. Pictures, tables, dividers and containers are never turned into a table:
 *  their content would be lost. */
const NOT_TEXT = new Set([
	'image',
	'embed',
	'divider',
	'table',
	'toc',
	'columns',
	'column',
	'tabs',
	'tab',
	'customComponent',
]);
export const isTextType = (type: string): boolean => !NOT_TEXT.has(type);
export const isTextBlock = (b: Block): boolean => isTextType(b.type);

export function cellsOf(line: string): string[] {
	const t = line.trim();
	if (t.includes('\t')) return t.split('\t').map(c => c.trim());
	if (t.startsWith('|') || t.includes(' | ')) {
		return t
			.replace(/^\|/, '')
			.replace(/\|$/, '')
			.split('|')
			.map(c => c.trim());
	}
	if (t.includes(',')) return t.split(',').map(c => c.trim());
	return [t];
}

export function rowsFromLines(lines: string[]): string[][] {
	// A markdown separator row (| --- | --- |) is not data.
	const kept = lines
		.map(l => l.trim())
		.filter(l => l && !/^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/.test(l));
	const rows = kept.map(cellsOf);
	if (rows.length === 0) rows.push(['']);
	const width = Math.max(2, ...rows.map(r => r.length));
	const padded = rows.map(r => [...r, ...new Array<string>(width - r.length).fill('')]);
	if (padded.length === 1) padded.push(new Array<string>(width).fill(''));
	return padded;
}

/** One table block holding the text of `blocks`, a row per line, in document order. */
export function tableFromBlocks(blocks: Block[]): Block {
	const lines = blocks.flatMap(b => textOf(b).split('\n'));
	return createBlock('table', '', { tableData: rowsFromLines(lines), tableHeader: true });
}
