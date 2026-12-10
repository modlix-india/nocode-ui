/**
 * The flow's and the side panel's scroll bars show only on hover or focus (LZT-2938, the tester's
 * 10 Dec ask), the way the deal filter rail does (LZT-2909): thin, transparent until hovered.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import AutomationFlowStyle from '../AutomationFlowStyle';

const css = renderToStaticMarkup(<AutomationFlowStyle theme={new Map()} />);

describe('scroll bars of the flow and the panel', () => {
	it('are thin and transparent until hovered or focused', () => {
		expect(css).toContain(
			'._afFlow, .comp.compAutomationFlow ._afPanel { scrollbar-width: thin; scrollbar-color: transparent transparent; }',
		);
		expect(css).toMatch(
			/_afPanel:focus-within \{ scrollbar-color: var\(--_afRail\) transparent; \}/,
		);
		expect(css).toMatch(/_afFlow:hover::-webkit-scrollbar-thumb/);
	});
	it('keep the flow and the panel scrollable', () => {
		expect(css).toMatch(
			/_afRoot\._fit \._afFlow \{ max-height: var\(--_afFitH\); overflow: auto;/,
		);
		expect(css).toMatch(/overflow-y: auto;/);
	});
});
