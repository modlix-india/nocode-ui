import React, { act } from 'react';
import { createRoot } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('../../Children', () => ({
	__esModule: true,
	default: ({ renderableChildren }: any) => <p>{Object.keys(renderableChildren)[0]}</p>,
}));
jest.mock('../../HelperComponents/HelperComponent', () => ({ HelperComponent: () => null }));
jest.mock('../../HelperComponents/SubHelperComponent', () => ({ SubHelperComponent: () => null }));
jest.mock('../../util/getSrcUrl', () => ({ __esModule: true, default: (e: string) => e }));

import FittedSlides, { nextStop, onPerScreen, perScreen } from '../FittedSlides';

const base = {
	visible: [1, 1, 1] as [number, number, number],
	gap: [0, 0, 0] as [number, number, number],
	continuous: false,
	loop: true,
	fade: false,
	up: false,
	ownSizes: [false, false, false] as [boolean, boolean, boolean],
	centers: [false, false, false] as [boolean, boolean, boolean],
	wraps: [false, false, false] as [boolean, boolean, boolean],
	rowGap: 0,
	sideScale: 1,
	sideOpacity: 1,
	repeat: false,
	heightOfSlide: false,
	autoPlay: false,
	backward: false,
	slideSpeed: 1000,
	animationDuration: 200,
	easing: 'ease',
	slidesToScroll: 1,
	pauseOnHover: false,
	showArrows: true,
	arrowsOnHover: false,
	showIndicators: true,
	indicatorPosition: 'bottom',
	indicatorShape: 'round',
	indicatorFill: 'solid',
	indicatorShowNumbers: false,
};

const show = (names: string, settings: Partial<typeof base> = {}): HTMLElement => {
	const box = document.body.appendChild(document.createElement('div'));
	act(() =>
		createRoot(box).render(
			<FittedSlides
				entries={names.split('').map(k => [k, { key: k } as any, []])}
				settings={{ ...base, ...settings }}
				resolvedStyles={{}}
				props={{ definition: { key: 'x' }, context: {}, pageDefinition: {} } as any}
				arrows={[<i key="p" />, <i key="n" />]}
			/>,
		),
	);
	return box;
};
const click = (e: Element | null) =>
	act(() => void e!.dispatchEvent(new MouseEvent('click', { bubbles: true })));

const own = (c: HTMLElement) =>
	[...c.querySelectorAll('._fitSlide:not(._fitCopy)')].map(e => e.textContent).join('');
const all = (c: HTMLElement) =>
	[...c.querySelectorAll('._fitSlide')].map(e => e.textContent).join('');
const at = (c: HTMLElement) =>
	(c.querySelector('._fitTrack') as HTMLElement).style.getPropertyValue('--at');
const active = (c: HTMLElement) =>
	[...c.querySelectorAll('.indicator-button')].findIndex(e => e.classList.contains('active'));

describe('settings of the slides', () => {
	it('takes the wider screen for a width that is not set', () => {
		expect(perScreen(4, undefined, undefined)).toEqual([4, 4, 4]);
		expect(perScreen('3', 2, '')).toEqual([3, 2, 2]);
	});
	it('does on a phone as on the wider screen unless told', () => {
		expect(onPerScreen(true, undefined, false)).toEqual([true, true, false]);
		expect(onPerScreen(undefined, undefined, true)).toEqual([false, false, true]);
	});
	it('goes round, or stops at the last slide', () => {
		expect(nextStop(4, 1, 5, true, 1)).toEqual({ from: 4, to: 5 });
		expect(nextStop(5, 1, 5, true, 1)).toEqual({ from: 0, to: 1 });
		expect(nextStop(0, -1, 5, true, 1)).toEqual({ from: 5, to: 4 });
		expect(nextStop(2, 1, 5, false, 3)).toEqual({ from: 2, to: 0 });
		expect(nextStop(1, 3, 5, false, 3)).toEqual({ from: 1, to: 2 });
	});
});

describe('the slides on the page', () => {
	it('moves with its arrows and dots, and marks the dot', () => {
		const c = show('abc');
		expect(own(c)).toBe('abc');
		click(c.querySelector('._next'));
		expect(at(c)).toBe('1');
		expect(active(c)).toBe(1);
		click(c.querySelectorAll('.indicator-button')[2]);
		expect(active(c)).toBe(2);
		click(c.querySelector('._next'));
		expect(at(c)).toBe('3'); // on to the copy of the first one
		expect(active(c)).toBe(0);
	});

	it('moves by itself, the other way too', () => {
		jest.useFakeTimers();
		const c = show('abc', { autoPlay: true });
		act(() => void jest.advanceTimersByTime(1250));
		expect(active(c)).toBe(1);
		const d = show('abc', { autoPlay: true, backward: true });
		act(() => void jest.advanceTimersByTime(1250));
		expect(active(d)).toBe(2);
		jest.useRealTimers();
	});

	it('stands still without arrows and dots when all of them fit', () => {
		const c = show('ab', { visible: [3, 3, 3] });
		expect(c.querySelector('._still')).not.toBeNull();
		expect(c.querySelector('._arrowButtons')).toBeNull();
		expect(active(c)).toBe(-1);
	});

	it('shows a few slides again to fill a wide row, with a dot for each once', () => {
		const c = show('ab', { visible: [3.9, 3.9, 3.9], repeat: true });
		expect(own(c)).toBe('abab');
		expect(c.querySelector('._still')).toBeNull();
		expect(c.querySelectorAll('.indicator-button')).toHaveLength(2);
	});

	it('shows all of them in rows, with nothing to slide', () => {
		const c = show('abcdef', { visible: [3, 3, 1], wraps: [true, true, false] });
		expect(c.querySelector('._w1._w2:not(._w3)')).not.toBeNull();
		expect(c.querySelector('._still')).not.toBeNull();
		expect(c.querySelector('._arrowButtons')).toBeNull();
	});

	it('has a dot for each step when several slides go by at a time', () => {
		const c = show('abcdef', { visible: [3, 3, 3], slidesToScroll: 3 });
		expect(c.querySelectorAll('.indicator-button')).toHaveLength(2);
		click(c.querySelectorAll('.indicator-button')[1]);
		expect(at(c)).toBe('3');
		expect(active(c)).toBe(1);
	});

	it('fades: one slide seen, no copies', () => {
		const c = show('abc', { fade: true });
		expect(all(c)).toBe('abc');
		expect(c.querySelectorAll('._on')).toHaveLength(1);
		click(c.querySelector('._prev'));
		expect(c.querySelector('._on')!.textContent).toBe('c');
	});

	it('has a slide at the left of the first one when that stands in the middle', () => {
		const c = show('abc', { centers: [true, true, true], visible: [1.4, 1.4, 1.4] });
		expect(all(c).startsWith('cabc')).toBe(true);
		click(c.querySelector('._next'));
		expect(at(c)).toBe('2');
		expect(active(c)).toBe(1);
	});

	it('marks the current slide and its copies when the others are smaller', () => {
		const c = show('abc', { sideScale: 0.8 });
		expect([...c.querySelectorAll('._on')].every(e => e.textContent === 'a')).toBe(true);
		expect(c.querySelector('._sides')).not.toBeNull();
	});
});
