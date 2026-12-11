/**
 * LZT-2938 (11 Dec, tester): no scroll bars on the flow, the side panel or inside a card, and one
 * maximum height per card kind in the builder views (a short text keeps its natural height); the
 * chat's compact flow keeps natural heights.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import AutomationFlowStyle from '../AutomationFlowStyle';

const css = renderToStaticMarkup(<AutomationFlowStyle theme={new Map()} />);
const P = '.comp.compAutomationFlow';

describe('scroll bars', () => {
	it('are hidden on the flow, the panel and inside cards', () => {
		expect(css).toContain(
			`${P} ._afFlow, ${P} ._afPanel, ${P} ._afCardMain { scrollbar-width: none; }`,
		);
		expect(css).toMatch(/_afCardMain::-webkit-scrollbar \{ display: none; \}/);
		expect(css).not.toMatch(/_afFlow:hover/);
	});
	it('keep the flow and the panel scrollable', () => {
		expect(css).toMatch(
			/_afRoot\._fit \._afFlow \{ max-height: var\(--_afFitH\); overflow: auto;/,
		);
		expect(css).toMatch(/overflow-y: auto;/);
	});
});

describe('card heights', () => {
	it('have a maximum per kind outside the compact flow, and only a longer text scrolls inside the card', () => {
		expect(css).toContain(
			`${P} ._afRoot:not(._compact) ._afCard { max-height: var(--_afCardHeight); }`,
		);
		expect(css).toMatch(/_afCard\._wait, .* \{ max-height: var\(--_afShortCardHeight\); \}/s);
		expect(css).toContain(
			`${P} ._afRoot:not(._compact) ._afCardMain { align-self: stretch; overflow-y: auto; overscroll-behavior: contain; }`,
		);
		expect(css).toContain('--_afCardHeight: 200px;');
		expect(css).toContain('--_afShortCardHeight: 200px;');
		expect(css).not.toMatch(/_afCard \{ height: var\(--_afCardHeight\)/);
	});
});
