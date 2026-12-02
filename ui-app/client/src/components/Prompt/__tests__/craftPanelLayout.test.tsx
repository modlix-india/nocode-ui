/**
 * With a craft open, the chat and the side panel share what the chats list
 * leaves. Fixed 60% and 40% bases are of the whole row, so with the 260px list
 * open the row overflowed and the root's overflow:hidden cut off the panel's
 * right side and its step text (LZT-2890).
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PromptStyle from '../PromptStyle';

function css(): string {
	return renderToStaticMarkup(<PromptStyle theme={new Map()} />).replace(/\s+/g, ' ');
}

function rule(all: string, selector: string): string {
	const at = all.indexOf(`${selector} {`);
	expect(at).toBeGreaterThanOrEqual(0);
	return all.slice(at, all.indexOf('}', at));
}

describe('craft panel layout', () => {
	it('splits the space left by the chats list instead of the whole row', () => {
		const all = css();
		const main = rule(all, '.comp.compPrompt ._promptMain._hasCraft');
		const panel = rule(all, '.comp.compPrompt ._craftPanel');

		expect(main).toContain('flex: 3 1 0');
		expect(main).toContain('min-width: 0');
		expect(main).not.toMatch(/max-width:\s*60%/);

		expect(panel).toContain('flex: 2 1 0');
		expect(panel).toContain('min-width: 0');
		expect(panel).not.toMatch(/max-width:\s*40%/);
	});
});
