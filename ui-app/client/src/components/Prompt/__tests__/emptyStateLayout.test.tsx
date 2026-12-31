/**
 * Before the first message the welcome text gives up its room and scrolls, so
 * the input box and its buttons stay inside a short panel. It could not shrink
 * and pushed them below the bottom edge on laptop screens (LZ-870).
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PromptStyle from '../PromptStyle';

function rule(selector: string): string {
	const all = renderToStaticMarkup(<PromptStyle theme={new Map()} />).replace(/\s+/g, ' ');
	const at = all.indexOf(`${selector} {`);
	expect(at).toBeGreaterThanOrEqual(0);
	return all.slice(at, all.indexOf('}', at));
}

describe('empty chat layout', () => {
	it('lets the welcome text shrink and scroll', () => {
		const messages = rule('.comp.compPrompt ._promptEmpty ._promptMessages');
		expect(messages).toContain('flex: 0 1 auto');
		expect(messages).toContain('min-height: 0');
		expect(messages).not.toContain('overflow: visible');
		// Centred, text taller than its box would lose its first lines above the scroll.
		expect(messages).toContain('align-items: flex-start');
	});

	it('never shrinks the input box', () => {
		expect(rule('.comp.compPrompt ._promptInputWrapper')).toContain('flex-shrink: 0');
	});

	// At 175% and 200% browser zoom a laptop screen is about 400px high: at full size
	// the welcome text and the quick actions were cut there.
	it('makes the welcome text and the quick actions compact on a short screen', () => {
		const all = renderToStaticMarkup(<PromptStyle theme={new Map()} />).replace(/\s+/g, ' ');
		const short = all.slice(all.indexOf('@media (max-height: 680px)'));
		expect(short).toContain('._promptEmpty ._emptyTitle { font-size: 18px; }');
		expect(short).toContain('._promptEmpty ._quickActions._list { flex-direction: row;');
		expect(short).toContain('@media (max-height: 480px)');
		// The same specificity as the full size rules, so it has to come after them.
		expect(all.indexOf('@media (max-height: 680px)')).toBeGreaterThan(
			all.indexOf('._inputContainer textarea {'),
		);
	});
});
