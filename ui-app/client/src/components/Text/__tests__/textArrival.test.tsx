/** A text that arrives in pieces: how it is cut, in which order, and that it is plain text before and after. */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { ArrivingText, arrivalUnit, letters, turns } from '../textArrival';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let seen: (entry: any) => void = () => {};
class Observer {
	constructor(callback: (entries: any[]) => void) {
		seen = entry => callback([entry]);
	}
	observe() {}
	disconnect() {}
}

const tag = (arrival: any, text = 'Master plan') => (
	<div>
		<ArrivingText tag="h2" tagProps={{ className: 'c' }} text={text} arrival={arrival}>
			{[text]}
		</ArrivingText>
	</div>
);

describe('how the text is cut', () => {
	it('only when asked, and never into letters that join', () => {
		expect(arrivalUnit(undefined, 'Hi')).toBeUndefined();
		expect(arrivalUnit('NONE', 'Hi')).toBeUndefined();
		expect(arrivalUnit('LETTERS', ' ')).toBeUndefined();
		expect(arrivalUnit('LETTERS', 'Hi')).toBe('LETTERS');
		expect(arrivalUnit('LETTERS', 'नमस्ते')).toBe('WORDS');
		expect(letters('e\u0301a')).toHaveLength(2);
	});

	it('in an order every piece has one turn in', () => {
		expect(turns(3, undefined)).toEqual([0, 1, 2]);
		expect(turns(3, 'END')).toEqual([2, 1, 0]);
		expect(turns(3, 'CENTER')).toEqual([1, 0, 1]);
		const shuffled = turns(12, 'RANDOM');
		expect([...shuffled].sort((a, b) => a - b)).toEqual(turns(12, 'START'));
		expect(shuffled).not.toEqual(turns(12, 'START'));
		expect(turns(12, 'RANDOM')).toEqual(shuffled);
	});
});

describe('on the page', () => {
	let container: HTMLDivElement;
	let root: Root;
	let calm = false;

	beforeEach(() => {
		jest.useFakeTimers();
		calm = false;
		(globalThis as any).IntersectionObserver = Observer;
		(window as any).matchMedia = () => ({ matches: calm });
		container = document.createElement('div');
		document.body.append(container);
		root = createRoot(container);
	});
	afterEach(() => {
		act(() => root.unmount());
		container.remove();
		jest.useRealTimers();
	});

	const pieces = () => Array.from(container.querySelectorAll<HTMLElement>('._arrivingPiece'));

	it('waits, plays when the visitor gets there, and is plain text again', () => {
		act(() =>
			root.render(tag({ arrivalBy: 'LETTERS', arrivalStagger: 30, arrivalDuration: 500 })),
		);
		expect(
			pieces()
				.map(p => p.textContent)
				.join(''),
		).toBe('Masterplan');
		expect(pieces()[0].style.animationPlayState).toBe('paused');
		expect(pieces()[3].style.animationDelay).toBe('90ms');
		act(() => seen({ isIntersecting: false, boundingClientRect: { top: 2000 } }));
		expect(pieces()[0].style.animationPlayState).toBe('paused');
		act(() => seen({ isIntersecting: true, boundingClientRect: { top: 700 } }));
		expect(pieces()[0].style.animationPlayState).toBe('running');
		act(() => {
			jest.advanceTimersByTime(700);
		});
		expect(pieces().length).toBe(10); // the last letter is still on its way
		act(() => {
			jest.advanceTimersByTime(200);
		});
		expect(container.querySelector('h2')!.innerHTML).toBe('Master plan');
	});

	it('keeps a line break and moves a whole text on its own tag', () => {
		act(() => root.render(tag({ arrivalBy: 'LINES', arrivalMask: true }, 'Into the\nwild')));
		expect(container.querySelectorAll('br')).toHaveLength(1);
		expect(container.querySelectorAll('._masked')).toHaveLength(3);
		act(() => root.render(tag({ arrivalBy: 'WHOLE', arrivalY: '26px' })));
		const h2 = container.querySelector('h2')!;
		expect(h2.innerHTML).toBe('Master plan');
		expect(h2.style.getPropertyValue('--arriveY')).toBe('26px');
	});

	it('stays still for a visitor who asked for less motion', () => {
		calm = true;
		act(() => root.render(tag({ arrivalBy: 'LETTERS' })));
		expect(container.querySelector('h2')!.innerHTML).toBe('Master plan');
	});

	it('leaves the server the plain text', () => {
		expect(renderToString(tag({ arrivalBy: 'LETTERS' }))).toContain('>Master plan</h2>');
	});
});
