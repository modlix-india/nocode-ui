/**
 * Popup drawer CSS: the rules only target `._drawer`, so a popup without the property is
 * styled exactly as before. REAL: PopupStyles and the style processor.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PopupStyles from '../PopupStyles';

describe('PopupStyles drawer rules', () => {
	const css = renderToStaticMarkup(<PopupStyles theme={new Map()} />);

	it('makes a drawer full height and flush to its edge', () => {
		expect(css).toContain('._drawer.backdrop { align-items: stretch; padding: 0;');
		expect(css).toMatch(/\._drawer\.backdrop > \.modal \{[^}]*height: 100%;/);
		expect(css).toMatch(
			/\._drawer\._right_top\.backdrop > \.modal[^{]*\{[^}]*border-top-right-radius: 0;/,
		);
	});

	it('slides in from the named side and stops for reduced motion', () => {
		expect(css).toContain('@keyframes popupDrawerFromRight');
		expect(css).toContain('@keyframes popupDrawerFromLeft');
		expect(css).toMatch(
			/prefers-reduced-motion: reduce\)[^@]*_drawer\.backdrop > \.modal \{ animation: none; \}/,
		);
	});

	it('leaves the non drawer rules untouched', () => {
		expect(css).toContain(
			'._right_top.backdrop { align-items: flex-start; justify-content: flex-end; }',
		);
		// every rule that sets the drawer's full height is scoped to ._drawer
		const rules = css.split('}').filter(r => r.includes('height: 100%'));
		expect(rules.length).toBeGreaterThan(0);
		rules.forEach(r => expect(r.substring(0, r.indexOf('{'))).toContain('._drawer'));
	});
});

describe('PopupStyles drawer closing rules', () => {
	const css = renderToStaticMarkup(<PopupStyles theme={new Map()} />);

	it('slides a closing drawer out the way it came and lets clicks through', () => {
		expect(css).toContain('._drawer._closing.backdrop { pointer-events: none; }');
		expect(css).toContain('@keyframes popupDrawerToRight');
		expect(css).toContain('@keyframes popupDrawerToLeft');
		expect(css).toMatch(
			/\._drawer\._closing\._right_top\.backdrop > \.modal[^{]*\{ animation-name: popupDrawerToRight; \}/,
		);
	});
});

describe('PopupStyles nonModal rules', () => {
	const css = renderToStaticMarkup(<PopupStyles theme={new Map()} />);

	it('drops the dim and lets pointer events through the backdrop', () => {
		expect(css).toContain(
			'._nonModal.backdrop { background: transparent; backdrop-filter: none; pointer-events: none; }',
		);
		expect(css).toContain(
			'._nonModal.backdrop:not(._closing) > .modal { pointer-events: auto; }',
		);
	});

	it('still dims every popup without the property (theme default backdrop)', () => {
		expect(css).toMatch(/\.comp\.compPopup \.backdrop\s*\{[^}]*background:\s*#33333345/);
	});

	it('scopes every pointer-events: none rule to _nonModal or _closing', () => {
		const rules = css.split('}').filter(r => r.includes('pointer-events: none'));
		expect(rules.length).toBe(2);
		rules.forEach(r =>
			expect(r.substring(0, r.indexOf('{'))).toMatch(/\._nonModal|\._closing/),
		);
	});

	it('wins over the theme backdrop rules by one class', () => {
		const nonModalAt = css.indexOf('._nonModal.backdrop {');
		expect(nonModalAt).toBeGreaterThan(-1);
		// the theme rule is `.comp.compPopup .backdrop`; ours adds ._nonModal to the same element
		expect(css.substring(css.lastIndexOf('\n', nonModalAt), nonModalAt)).toContain(
			'.comp.compPopup ',
		);
	});
});
