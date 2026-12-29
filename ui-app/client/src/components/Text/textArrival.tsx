import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

/**
 * How a text arrives the first time a visitor gets to it: as a whole, or line by line, word by
 * word or letter by letter. It plays once. Before and after it the text is the plain text it
 * always was, so it wraps, is selected, is read out and is edited like any other.
 */
export interface TextArrival {
	arrivalBy?: string;
	arrivalOpacity?: number;
	arrivalX?: string;
	arrivalY?: string;
	arrivalScale?: number;
	arrivalMask?: boolean;
	arrivalDuration?: number;
	arrivalStagger?: number;
	arrivalDelay?: number;
	arrivalOrder?: string;
	arrivalEasing?: string;
	arrivalAt?: number;
}

type Phase = 'PLAIN' | 'WAITING' | 'PLAYING';

const DEFAULTS = { duration: 750, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', at: 88 };

// Scripts whose letters join or stack: cut into single letters they are no longer readable.
const JOINED = /[\u0590-\u08FF\u0900-\u0DFF\u0E00-\u109F\u1780-\u17FF]/;

const number = (value: any, otherwise: number): number => {
	const n = typeof value === 'number' ? value : Number.parseFloat(value);
	return Number.isFinite(n) ? n : otherwise;
};

/** The way the text is cut, or undefined when it does not arrive in any special way. */
export function arrivalUnit(by: string | undefined, text: string): string | undefined {
	if (!text.trim() || !by || !['WHOLE', 'LINES', 'WORDS', 'LETTERS'].includes(by))
		return undefined;
	return by === 'LETTERS' && JOINED.test(text) ? 'WORDS' : by;
}

/** Which piece goes when: the turn of each piece, by its place. A shuffle is the same every time. */
export function turns(count: number, order: string | undefined): number[] {
	const places = Array.from({ length: count }, (_, i) => i);
	if (order === 'END') return places.map(i => count - 1 - i);
	if (order === 'CENTER') return places.map(i => Math.abs(i - (count - 1) / 2));
	if (order !== 'RANDOM') return places;
	let seed = count * 7919 + 17;
	for (let i = count - 1; i > 0; i--) {
		seed = (seed * 48271) % 2147483647;
		const j = seed % (i + 1);
		[places[i], places[j]] = [places[j], places[i]];
	}
	return places;
}

/** The letters as a reader counts them: an accent or a joined emoji is not a letter of its own. */
export function letters(word: string): string[] {
	const Segmenter = (Intl as any).Segmenter;
	if (!Segmenter) return Array.from(word);
	return Array.from(new Segmenter(undefined, { granularity: 'grapheme' }).segment(word)).map(
		(s: any) => s.segment,
	);
}

/** One starting shift for every piece, or several that take turns: "-60%, 35%, 90%". */
const shifts = (value: string | undefined): string[] => {
	const all = String(value ?? '')
		.split(',')
		.map(e => e.trim())
		.filter(e => /^-?[\d.]+(px|%|em|rem|vw|vh)$/.test(e));
	return all.length ? all : ['0px'];
};

function pieceStyle(arrival: TextArrival, i: number, delay: string, phase: Phase) {
	const xs = shifts(arrival.arrivalX);
	const ys = shifts(arrival.arrivalY);
	return {
		'--arriveX': xs[(i * 5) % xs.length],
		'--arriveY': ys[(i * 7) % ys.length],
		'--arriveScale': number(arrival.arrivalScale, 1),
		'--arriveOpacity': number(arrival.arrivalOpacity, 0),
		animationName: '_textArrives',
		animationDuration: `${number(arrival.arrivalDuration, DEFAULTS.duration)}ms`,
		animationTimingFunction: arrival.arrivalEasing || DEFAULTS.easing,
		animationDelay: delay,
		animationFillMode: 'both',
		animationPlayState: phase === 'PLAYING' ? 'running' : 'paused',
	} as React.CSSProperties;
}

const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

function gradientText(el: Element): boolean {
	for (const each of [el, el.querySelector('._textContainer')]) {
		if (!each) continue;
		const style = getComputedStyle(each);
		if ((style.backgroundClip || (style as any).webkitBackgroundClip) === 'text') return true;
	}
	return false;
}

/**
 * The text's own tag. `children` is the plain text as it is drawn at rest; `text` is the same in
 * one string, to be cut while it waits for the visitor and while it plays.
 */
export function ArrivingText({
	tag,
	tagProps,
	text,
	arrival,
	children,
}: Readonly<{
	tag: string;
	tagProps: Record<string, any>;
	text: string;
	arrival: TextArrival;
	children: React.ReactNode[];
}>) {
	const ref = useRef<HTMLElement>(null);
	const unit = arrivalUnit(arrival.arrivalBy, text);
	// The server draws the plain text, and so does the first render here; it is cut before the
	// browser paints.
	const [phase, setPhase] = useState<Phase>('PLAIN');
	const at = Math.min(100, Math.max(1, number(arrival.arrivalAt, DEFAULTS.at)));

	useBeforePaint(() => {
		// The box around it stands still while the text itself moves.
		const el = ref.current?.parentElement;
		if (!unit || !el || typeof IntersectionObserver === 'undefined') return;
		if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
		// Somebody who starts further down has passed it already.
		if (el.getBoundingClientRect().bottom < 0) return;
		// Letters cut out of a text that shows a picture or a gradient through itself are blank.
		if (unit !== 'WHOLE' && gradientText(el)) return;
		setPhase('WAITING');
		const observer = new IntersectionObserver(
			entries => {
				const last = entries.at(-1)!;
				if (!last.isIntersecting && last.boundingClientRect.top > 0) return;
				observer.disconnect();
				setPhase('PLAYING');
			},
			{ rootMargin: `0px 0px -${100 - at}% 0px` },
		);
		observer.observe(el);
		return () => {
			observer.disconnect();
			setPhase('PLAIN');
		};
	}, [unit, at]);

	const words = useMemo(
		() =>
			unit && unit !== 'WHOLE'
				? text.split(/(\s+)/).map(word => ({
						word,
						parts: word.trim() ? (unit === 'LETTERS' ? letters(word) : [word]) : [],
					}))
				: [],
		[unit, text],
	);
	const count = useMemo(() => words.reduce((n, w) => n + w.parts.length, 0), [words]);
	const turn = useMemo(() => turns(count, arrival.arrivalOrder), [count, arrival.arrivalOrder]);
	const stagger = number(arrival.arrivalStagger, 0);
	const delay = number(arrival.arrivalDelay, 0);

	// Which line a word is on is known once it stands on the page, and again if the page turned.
	const [lines, setLines] = useState(1);
	useBeforePaint(() => {
		if (unit !== 'LINES' || phase === 'PLAIN' || !ref.current) return;
		const tops: number[] = [];
		for (const el of Array.from(ref.current.querySelectorAll<HTMLElement>('._arrivingWord'))) {
			const top = el.offsetTop;
			if (!tops.length || top - tops.at(-1)! > el.offsetHeight / 2) tops.push(top);
			el.style.setProperty('--arriveLine', String(tops.length - 1));
		}
		setLines(Math.max(1, tops.length));
	}, [unit, phase, text]);

	useEffect(() => {
		if (phase !== 'PLAYING') return;
		const waits = unit === 'WHOLE' ? 0 : unit === 'LINES' ? lines - 1 : Math.max(0, ...turn);
		const all = delay + waits * stagger + number(arrival.arrivalDuration, DEFAULTS.duration);
		const timer = setTimeout(() => setPhase('PLAIN'), all + 60);
		return () => clearTimeout(timer);
	}, [phase, unit, lines, turn, stagger, delay, arrival.arrivalDuration]);

	const draw = (style: React.CSSProperties | undefined, ...inside: React.ReactNode[]) =>
		React.createElement(
			tag,
			{ ...tagProps, ref, style: { ...tagProps.style, ...style } },
			...inside,
		);
	if (!unit || phase === 'PLAIN') return draw(undefined, ...children);
	if (unit === 'WHOLE') return draw(pieceStyle(arrival, 0, `${delay}ms`, phase), ...children);

	let i = 0;
	const cut = words.map(({ word, parts }, w) => {
		if (!parts.length)
			return word.includes('\n') ? (
				<br key={w} />
			) : (
				<React.Fragment key={w}> </React.Fragment>
			);
		return (
			<span key={w} className={`_arrivingWord ${arrival.arrivalMask ? '_masked' : ''}`}>
				{parts.map((part, p) => {
					const n = i++;
					const wait =
						unit === 'LINES'
							? `calc(${delay}ms + var(--arriveLine, 0) * ${stagger}ms)`
							: `${delay + turn[n] * stagger}ms`;
					// A line moves as one, so its words start from the same place.
					const from = unit === 'LINES' ? 0 : n;
					return (
						<span
							key={p}
							className="_arrivingPiece"
							style={pieceStyle(arrival, from, wait, phase)}
						>
							{part}
						</span>
					);
				})}
			</span>
		);
	});
	return draw(
		undefined,
		<span key="whole" className="_arrivingWhole">
			{text}
		</span>,
		<span key="pieces" aria-hidden="true">
			{cut}
		</span>,
	);
}
