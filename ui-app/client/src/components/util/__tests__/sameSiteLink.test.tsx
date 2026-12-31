import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { inlineMarkdownToHtml } from '../../MarkdownEditor/blockEditor/blocks/inline-html';
import { TextContent } from '../../MarkdownEditor/blockEditor/blocks/TextContent';
import { navigateInApp } from '../navigateInApp';
import { handleSameSiteLinkClick, isSameSiteLink, linkTargetProps } from '../sameSiteLink';

jest.mock('../navigateInApp', () => ({ navigateInApp: jest.fn() }));

const ORIGIN = window.location.origin;
const at = (path: string) => window.history.replaceState(undefined, '', path);
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
let box: HTMLElement;
const link = (href: string) => {
	const content = [{ text: 'go', marks: [{ type: 'link', attrs: { href } }] }] as any;
	act(() => root!.render(<TextContent content={content} />));
	return box.querySelector('a')!;
};
/** Clicks, and says whether the browser would still follow the link. */
const click = (a: Element, how: MouseEventInit = {}) => {
	const e = new MouseEvent('click', { bubbles: true, cancelable: true, ...how });
	let followed = true;
	const stop = (x: Event) => {
		followed = !x.defaultPrevented;
		x.preventDefault();
	};
	window.addEventListener('click', stop, { once: true });
	act(() => void a.dispatchEvent(e));
	return followed;
};

beforeEach(() => {
	(navigateInApp as jest.Mock).mockClear();
	at('/read/one');
	box = document.body.appendChild(document.createElement('div'));
	root = createRoot(box);
});
afterEach(() => {
	act(() => root!.unmount());
	box.remove();
});

describe('which links stay in the tab', () => {
	it.each([
		['/read/two', true],
		['two', true],
		[`${ORIGIN}/read/two?a=1`, true],
		['#prices', true],
		['https://example.com/read/two', false],
		['//example.com/x', false],
		['mailto:a@example.com', false],
		['tel:+15550100', false],
		['/api/files/static/file/SYSTEM/docs/a.pdf', false],
		['api/files/secured/file/SYSTEM/docs/a.pdf', false],
		[`${ORIGIN}/app/CLIENT/api/files/static/file/a.pdf`, false],
		['/apis/overview', true],
		['http://', false],
		['', false],
		[undefined, false],
	])('%s: %s', (href, same) => {
		expect(isSameSiteLink(href)).toBe(same);
		expect(linkTargetProps(href).target).toBe(same ? undefined : '_blank');
	});
});

describe('a click in the text', () => {
	it('moves to a page of the same app without loading it again', () => {
		const a = link(`${ORIGIN}/read/two?a=1#top`);
		expect(a.hasAttribute('target')).toBe(false);
		expect(click(a)).toBe(false);
		expect(navigateInApp).toHaveBeenCalledWith('/read/two?a=1#top');
	});

	it('leaves another site to its own tab', () => {
		const a = link('https://example.com/x');
		expect([a.getAttribute('target'), a.getAttribute('rel')]).toEqual([
			'_blank',
			'noopener noreferrer',
		]);
		expect(click(a)).toBe(true);
		expect(navigateInApp).not.toHaveBeenCalled();
	});

	it.each([{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { button: 1 }])(
		'leaves %j to the browser',
		how => {
			expect(click(link('/read/two'), how)).toBe(true);
			expect(navigateInApp).not.toHaveBeenCalled();
		},
	);

	it('leaves a section of this page and a page of another app to the browser', () => {
		const e = () => ({
			preventDefault: jest.fn(),
			metaKey: false,
			ctrlKey: false,
			button: 0,
			currentTarget: null,
		});
		expect(handleSameSiteLinkClick(e(), '#prices')).toBe(false);
		at('/appone/ACME/page/read/one');
		expect(handleSameSiteLinkClick(e(), '/apptwo/ACME/page/home')).toBe(false);
		expect(handleSameSiteLinkClick(e(), '/appone/ACME/page/read/two')).toBe(true);
		expect(navigateInApp).toHaveBeenCalledTimes(1);
	});

	it('does not follow a link while the text is being written', () => {
		const text = document.createElement('div');
		text.setAttribute('contenteditable', 'true');
		const a = text.appendChild(document.createElement('a'));
		const e = {
			preventDefault: jest.fn(),
			metaKey: false,
			ctrlKey: false,
			button: 0,
			currentTarget: a,
		};
		expect(handleSameSiteLinkClick(e, '/read/two')).toBe(false);
		expect(e.preventDefault).not.toHaveBeenCalled();
	});
});

it('table cells follow the same rule', () => {
	expect(inlineMarkdownToHtml('[a](/read/two)')).toContain('<a href="/read/two">a</a>');
	expect(inlineMarkdownToHtml('[a](https://example.com)')).toContain('target="_blank"');
});
