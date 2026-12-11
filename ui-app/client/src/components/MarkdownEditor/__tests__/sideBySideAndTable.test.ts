/**
 * LZ-868: in the Description box, pictures can be placed side by side and "Turn into" offers Table, without
 * switching to Markdown mode.
 */
import { createDocument } from '../blockEditor/core/document';
import { createBlock, type Block } from '../blockEditor/core/types';
import { hasImageNeighbour, sideBySideChanges } from '../blockEditor/core/image-row';
import {
	cellsOf,
	isTextBlock,
	isTextType,
	rowsFromLines,
	tableFromBlocks,
} from '../blockEditor/core/turn-into-table';
import { blocksToMarkdown, markdownToBlocks } from '../blockEditor/markdown';

const img = (src: string, inline = false): Block =>
	createBlock('image', '', inline ? { src, alt: src, inline: true } : { src, alt: src });

describe('side by side pictures', () => {
	test('a picture next to another picture can sit beside it; a lone picture cannot', () => {
		const a = img('a.png');
		const b = img('b.png');
		const p = createBlock('paragraph', 'text');
		const lone = img('c.png');
		const doc = createDocument([a, b, p, lone]);
		expect(hasImageNeighbour(doc, a.id)).toBe(true);
		expect(hasImageNeighbour(doc, b.id)).toBe(true);
		expect(hasImageNeighbour(doc, lone.id)).toBe(false);
	});

	test('placing joins the picture with the one before it, or after when none is before', () => {
		const a = img('a.png');
		const b = img('b.png');
		const doc = createDocument([a, b]);
		expect(sideBySideChanges(doc, b.id, true)).toEqual(
			expect.arrayContaining([
				{ id: a.id, inline: true },
				{ id: b.id, inline: true },
			]),
		);
		expect(sideBySideChanges(doc, a.id, true)).toHaveLength(2);
		expect(sideBySideChanges(createDocument([img('x.png')]), 'nope', true)).toEqual([]);
	});

	test('stacking takes the picture out, and a row of one left behind is stacked too', () => {
		const a = img('a.png', true);
		const b = img('b.png', true);
		const doc = createDocument([a, b]);
		const changes = sideBySideChanges(doc, b.id, false);
		expect(changes).toEqual(
			expect.arrayContaining([
				{ id: a.id, inline: false },
				{ id: b.id, inline: false },
			]),
		);
		const c = img('c.png', true);
		const three = createDocument([img('a.png', true), img('b.png', true), c]);
		// Taking the last of three out leaves the first two as a row.
		expect(sideBySideChanges(three, c.id, false)).toEqual([{ id: c.id, inline: false }]);
	});

	test('a row is saved on one markdown line and loads back as a row', () => {
		const a = img('https://x/a.png', true);
		const b = img('https://x/b.png', true);
		const md = blocksToMarkdown([a, b, createBlock('paragraph', 'after')]);
		expect(md.split('\n')[0]).toBe(
			'![https://x/a.png](https://x/a.png) ![https://x/b.png](https://x/b.png)',
		);
		const back = markdownToBlocks(md);
		const images = back.filter(x => x.type === 'image');
		expect(images).toHaveLength(2);
		expect(blocksToMarkdown(back)).toBe(md);
	});

	test('stacked pictures stay on their own lines', () => {
		const md = blocksToMarkdown([img('https://x/a.png'), img('https://x/b.png')]);
		expect(md).toContain(
			'![https://x/a.png](https://x/a.png)\n\n![https://x/b.png](https://x/b.png)',
		);
	});
});

describe('Turn into Table', () => {
	test('cells split on tabs, pipes or commas; other lines are one cell', () => {
		expect(cellsOf('Name\tRole\tTeam')).toEqual(['Name', 'Role', 'Team']);
		expect(cellsOf('| Name | Role |')).toEqual(['Name', 'Role']);
		expect(cellsOf('a | b')).toEqual(['a', 'b']);
		expect(cellsOf('red, green')).toEqual(['red', 'green']);
		expect(cellsOf('just words')).toEqual(['just words']);
	});

	test('rows are padded to the same width, at least two columns, separator rows dropped', () => {
		expect(rowsFromLines(['| a | b | c |', '| --- | --- | --- |', '| 1 | 2 |'])).toEqual([
			['a', 'b', 'c'],
			['1', '2', ''],
		]);
	});

	test('one paragraph becomes a header row with its text and an empty row to type in', () => {
		const t = tableFromBlocks([createBlock('paragraph', 'Release checklist')]);
		expect(t.type).toBe('table');
		expect(t.props.tableHeader).toBe(true);
		expect(t.props.tableData).toEqual([
			['Release checklist', ''],
			['', ''],
		]);
	});

	test('several selected lines become one row each, and the table saves as markdown', () => {
		const t = tableFromBlocks([
			createBlock('paragraph', 'Env\tURL'),
			createBlock('paragraph', 'dev\thttps://dev.example.com'),
			createBlock('bulletItem', 'stage\thttps://stage.example.com'),
		]);
		expect(t.props.tableData).toEqual([
			['Env', 'URL'],
			['dev', 'https://dev.example.com'],
			['stage', 'https://stage.example.com'],
		]);
		const md = blocksToMarkdown([t]);
		expect(md).toContain('| Env');
		expect(md).toContain('| dev');
	});

	test('pictures, tables and dividers are never turned into a table', () => {
		expect(isTextType('paragraph')).toBe(true);
		expect(isTextType('bulletItem')).toBe(true);
		expect(isTextType('image')).toBe(false);
		expect(isTextType('table')).toBe(false);
		expect(isTextType('divider')).toBe(false);
		expect(isTextBlock(img('a.png'))).toBe(false);
	});

	test('a multi line paragraph gives a row per line', () => {
		const t = tableFromBlocks([createBlock('paragraph', 'a, b\nc, d')]);
		expect(t.props.tableData).toEqual([
			['a', 'b'],
			['c', 'd'],
		]);
	});
});
