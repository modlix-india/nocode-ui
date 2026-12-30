import type { JSX, ReactNode } from 'react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ComponentDefinition, ComponentProps, LocationHistory } from '../../types/common';
import Children from '../Children';
import { HelperComponent } from '../HelperComponents/HelperComponent';
import { SubHelperComponent } from '../HelperComponents/SubHelperComponent';
import getSrcUrl from '../util/getSrcUrl';

export type SlideEntry = [string, ComponentDefinition, LocationHistory[]];

/** How many slides show on a desktop, a tablet and a phone. A width that is not set takes the wider one's. */
export function perScreen(desktop: any, tablet: any, mobile: any): [number, number, number] {
	const wide = Number(desktop) || 0;
	const middle = Number(tablet) || wide;
	return [wide, middle, Number(mobile) || middle];
}

/** Where a step ends, and where it has to start from so that the slides on the way are there. */
export function nextStop(at: number, by: number, total: number, loop: boolean, visible: number) {
	if (!loop) {
		const last = Math.max(0, Math.ceil(total - visible - 0.01));
		if (by > 0 && at >= last) return { from: at, to: 0 };
		if (by < 0 && at <= 0) return { from: at, to: last };
		return { from: at, to: Math.max(0, Math.min(last, at + by)) };
	}
	let from = ((at % total) + total) % total;
	if (from + by < 0) from += total;
	return { from, to: from + by };
}

type PerScreen<T> = [T, T, T];

/** On or off on a desktop, a tablet and a phone. A width that is not set does as the wider one. */
export function onPerScreen(desktop: any, tablet: any, mobile: any): PerScreen<boolean> {
	const middle = tablet ?? desktop;
	return [!!desktop, !!middle, !!(mobile ?? middle)];
}

interface Settings {
	visible: [number, number, number];
	gap: [number, number, number];
	continuous: boolean;
	loop: boolean;
	fade: boolean;
	up: boolean;
	ownSizes: PerScreen<boolean>;
	centers: PerScreen<boolean>;
	wraps: PerScreen<boolean>;
	rowGap: number;
	sideScale: number;
	sideOpacity: number;
	repeat: boolean;
	heightOfSlide: boolean;
	autoPlay: boolean;
	backward: boolean;
	slideSpeed: number;
	animationDuration: number;
	easing: string;
	slidesToScroll: number;
	pauseOnHover: boolean;
	showArrows: boolean;
	arrowsOnHover: boolean;
	showIndicators: boolean;
	indicatorPosition: string;
	indicatorShape: string;
	indicatorFill: string;
	indicatorShowNumbers: boolean;
	prevImage?: string;
	nextImage?: string;
	analyticsLabel?: string;
}

/**
 * Slides that share the width of the carousel: so many of them on each screen, part of one included, whatever the
 * size of the screen. Their size is all CSS (see SmallCarouselStyle), so nothing is measured and nothing jumps.
 */
export default function FittedSlides({
	entries: given,
	settings,
	resolvedStyles,
	props,
	arrows,
}: Readonly<{
	entries: SlideEntry[];
	settings: Settings;
	resolvedStyles: any;
	props: ComponentProps;
	arrows: [JSX.Element, JSX.Element];
}>) {
	const { definition, context, pageDefinition } = props;
	const { visible, gap, continuous, loop, fade, up, autoPlay, backward, slideSpeed, easing } =
		settings;
	const { ownSizes, centers, wraps } = settings;
	const ownSize = ownSizes.includes(true);
	const center = centers.includes(true);
	// Two or three slides that go round in a wide window: as many of them again as it takes to fill it.
	const once = given.length;
	const times =
		settings.repeat && once && !fade ? Math.floor(Math.max(...visible) / once) + 1 : 1;
	const entries = times > 1 ? Array.from({ length: times }, () => given).flat() : given;
	const total = entries.length;
	const step = Math.max(1, Math.round(settings.slidesToScroll) || 1);
	const duration = Math.max(0, settings.animationDuration);

	// Copies of the first slides after the last one, and in front when the slide in the middle has one at its left: the
	// row never runs out while it goes round.
	const goesRound = (loop || continuous) && !fade;
	const spare = goesRound
		? ownSize
			? total + step
			: 2 * Math.ceil(Math.max(...visible)) + step
		: 0;
	const lead = goesRound && center ? (ownSize ? total : Math.ceil(Math.max(...visible) / 2)) : 0;

	const track = useRef<HTMLDivElement>(null);
	const at = useRef(0);
	const held = useRef(false);
	const drag = useRef<{ x: number; y: number; moved: boolean; id: number } | null>(null);
	const [current, setCurrent] = useState(0);
	const [still, setStill] = useState(!continuous && total <= Math.min(...visible));

	// What the stylesheet says for the width the page has now.
	const now = useCallback((name: string, wide: number) => {
		const said = track.current
			? Number.parseFloat(getComputedStyle(track.current).getPropertyValue(name))
			: Number.NaN;
		return Number.isNaN(said) ? wide : said;
	}, []);

	// Where the row has to be moved to for this slide to stand in its place.
	const placeOf = useCallback(
		(index: number) => {
			const el = track.current;
			const one = el?.children[index + lead] as HTMLElement | undefined;
			if (!el || !one) return 0;
			if (now('--c', +centers[0]))
				return one.offsetLeft - (el.clientWidth - one.offsetWidth) / 2;
			if (loop || !ownSize) return one.offsetLeft;
			const last = el.children[total - 1] as HTMLElement;
			return Math.max(
				0,
				Math.min(one.offsetLeft, last.offsetLeft + last.offsetWidth - el.clientWidth),
			);
		},
		[lead, centers[0], loop, ownSize, total, now],
	);

	const shown = useCallback(() => {
		const el = track.current;
		if (!el) return visible[0];
		if (now('--wrap', +wraps[0])) return total;
		const inMiddle = now('--c', +centers[0]);
		if (!ownSize) {
			const n = now('--n', visible[0]);
			return inMiddle && n < total ? 1 : n;
		}
		const own = [...el.children].slice(lead, lead + total) as HTMLElement[];
		if (!own.length) return 1;
		const end = own[total - 1].offsetLeft + own[total - 1].offsetWidth;
		if (end - own[0].offsetLeft <= el.clientWidth + 1) return total;
		if (inMiddle) return 1;
		const last = own.findIndex(e => end - e.offsetLeft <= el.clientWidth + 1);
		return last < 0 ? 1 : total - last;
	}, [visible[0], ownSize, centers[0], wraps[0], lead, total, now]);

	const place = useCallback(
		(to: number, animate: boolean) => {
			const el = track.current;
			if (!el) return;
			if (fade) {
				// They lie on each other: which one is seen is a class, and the stylesheet fades it.
				at.current = ((to % total) + total) % total;
				setCurrent(at.current);
				return;
			}
			el.style.transition = animate ? `transform ${duration}ms ${easing}` : 'none';
			el.style.setProperty('--at', `${to + lead}`);
			if (ownSize) el.style.setProperty('--x', `${placeOf(to)}px`);
			if (!animate) el.getBoundingClientRect(); // so that the next move starts from here
			at.current = to;
			if (total) setCurrent(((Math.round(to) % total) + total) % total);
		},
		[duration, easing, total, fade, lead, ownSize, placeOf],
	);

	const go = useCallback(
		(by: number) => {
			if (continuous || total <= shown() + 0.01) return;
			const { from, to } = nextStop(at.current, by, total, loop, shown());
			if (from !== at.current) place(from, false);
			place(to, true);
		},
		[continuous, total, loop, shown, place],
	);

	// All of them fit on this screen: nothing to slide, no arrows and no dots.
	useEffect(() => {
		const look = () => {
			const fits = !continuous && total <= shown() + 0.01;
			setStill(fits);
			if (fits && at.current) place(0, false);
			const el = track.current;
			if (!el || !ownSize) return;
			if (!drag.current) place(at.current, false);
			const again = el.children[lead + total] as HTMLElement | undefined;
			if (again)
				el.style.setProperty(
					'--whole',
					`${again.offsetLeft - (el.children[lead] as HTMLElement).offsetLeft}px`,
				);
		};
		look();
		window.addEventListener('resize', look);
		// Slides that keep their own size have it only once their pictures are there.
		const sizes =
			ownSize && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(look) : undefined;
		if (sizes && track.current) for (const e of track.current.children) sizes.observe(e);
		return () => {
			window.removeEventListener('resize', look);
			sizes?.disconnect();
		};
	}, [continuous, total, visible[0], visible[1], visible[2], shown, place, ownSize, lead]);

	useEffect(() => {
		if (!autoPlay || continuous || still || total < 2) return;
		const timer = setInterval(
			() => {
				if (!held.current && !drag.current && !document.hidden) go(backward ? -step : step);
			},
			Math.max(100, slideSpeed + duration),
		);
		return () => clearInterval(timer);
	}, [autoPlay, continuous, still, total, backward, step, slideSpeed, duration, go, current]);

	// The carousel is as high as the slide it shows, not as the highest of them.
	const { heightOfSlide } = settings;
	useEffect(() => {
		const el = track.current;
		const box = el?.parentElement;
		if (!el || !box || !heightOfSlide) return;
		const fit = () => {
			const high = [...el.children]
				.slice(lead + current, lead + current + Math.max(1, Math.ceil(shown() - 0.01)))
				.map(e => (e as HTMLElement).offsetHeight);
			if (high.length) box.style.height = `${Math.max(...high)}px`;
		};
		fit();
		const sizes = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(fit);
		if (sizes) for (const e of el.children) sizes.observe(e);
		return () => {
			sizes?.disconnect();
			box.style.height = '';
		};
	}, [heightOfSlide, current, lead, total, shown]);

	const pull = (px: number) => track.current?.style.setProperty('--drag', `${px}px`);

	const onPointerDown = (e: React.PointerEvent) => {
		if (continuous || still || up || (e.pointerType === 'mouse' && e.button !== 0)) return;
		drag.current = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
	};
	const onPointerMove = (e: React.PointerEvent) => {
		const d = drag.current;
		if (!d || d.id !== e.pointerId) return;
		const dx = e.clientX - d.x;
		if (!d.moved) {
			if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(e.clientY - d.y)) return;
			d.moved = true;
			(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
			let from = at.current;
			if (loop) {
				from = ((from % total) + total) % total;
				if (dx > 0 && from < Math.ceil(shown())) from += total;
			}
			if (!fade) place(from, false);
		}
		if (!fade) pull(dx);
	};
	const onPointerEnd = (e: React.PointerEvent) => {
		const d = drag.current;
		if (!d || d.id !== e.pointerId) return;
		if (!d.moved) {
			drag.current = null;
			return;
		}
		const slides = track.current?.children;
		const here = slides?.[at.current + lead] as HTMLElement | undefined;
		const next = (here?.nextElementSibling ??
			here?.previousElementSibling) as HTMLElement | null;
		const pitch = here && next ? Math.abs(next.offsetLeft - here.offsetLeft) : 0;
		if (fade) {
			const dx = d.x - e.clientX;
			if (Math.abs(dx) > 40) go(Math.sign(dx));
			setTimeout(() => (drag.current = null), 0);
			return;
		}
		const far = pitch ? (d.x - e.clientX) / pitch : 0;
		const most = Math.max(1, Math.floor(shown()));
		let by = Math.round(far);
		if (!by && Math.abs(far) > 0.15) by = Math.sign(far);
		by = Math.max(-most, Math.min(most, by));
		let to = at.current + by;
		if (!loop) to = Math.max(0, Math.min(Math.ceil(total - shown() - 0.01), to));
		place(to, true);
		pull(0);
		setTimeout(() => (drag.current = null), 0); // after the click that ends a pull
	};

	const copies = total ? Array.from({ length: spare }, (_, i) => entries[i % total]) : [];
	const before = total
		? Array.from({ length: lead }, (_, i) => (((i - lead) % total) + total) % total)
		: [];
	const sides = !fade && (settings.sideScale !== 1 || settings.sideOpacity !== 1);
	const slide = (e: SlideEntry, index: number, copy: boolean): ReactNode => (
		<div
			key={`${e[0]}_${index}`}
			className={`_fitSlide ${copy ? '_fitCopy' : ''} ${
				(fade || sides) && ((index % total) + total) % total === current ? '_on' : ''
			}`}
			aria-hidden={copy || (fade && index !== current) || undefined}
			style={resolvedStyles?.slideItem ?? {}}
		>
			<Children
				renderableChildren={{ [e[1].key]: true }}
				context={context}
				pageDefinition={pageDefinition}
				locationHistory={e[2]}
			/>
		</div>
	);

	const vars: Record<string, string | number> = {
		'--count': total,
		'--pace': `${slideSpeed}ms`,
		'--fade': `${duration}ms ${easing}`,
		'--at': lead,
		'--rg': `${settings.rowGap}px`,
	};
	if (sides) {
		vars['--side'] = settings.sideScale;
		vars['--pale'] = settings.sideOpacity;
	}
	visible.forEach((v, i) => (vars[`--n${i + 1}`] = v));
	gap.forEach((v, i) => (vars[`--g${i + 1}`] = `${v}px`));

	// One dot for each step, so fewer than slides when several go by at a time.
	const dotStep = Math.min(step, Math.max(1, once));
	const lit = Math.floor((current % (once || 1)) / dotStep);

	const arrow = (which: 'prevButton' | 'nextButton', picture: string | undefined, by: number) => (
		<div
			className={`_arrowButtons ${which === 'prevButton' ? '_prev' : '_next'}`}
			role="button"
			tabIndex={0}
			aria-label={by < 0 ? 'Previous' : 'Next'}
			style={resolvedStyles?.[which] ?? {}}
			onClick={() => go(by)}
			onKeyDown={e => {
				if (e.key === 'Enter' || e.key === ' ') go(by);
			}}
		>
			{picture ? <img src={getSrcUrl(picture)} alt="" /> : arrows[by < 0 ? 0 : 1]}
			<SubHelperComponent definition={definition} subComponentName={which} />
		</div>
	);

	return (
		<div
			className={`comp compSmallCarousel _fitted ${still ? '_still' : ''} ${fade ? '_fade' : ''} ${up ? '_up' : ''} ${
				ownSize ? '_ownSize' : ''
			} ${center ? '_center' : ''} ${[1, 2, 3]
				.map(
					i =>
						`${centers[i - 1] ? `_c${i} ` : ''}${ownSizes[i - 1] ? `_o${i} ` : ''}${wraps[i - 1] ? `_w${i} ` : ''}`,
				)
				.join('')} ${settings.heightOfSlide ? '_slideHigh' : ''} ${sides ? '_sides' : ''} ${
				settings.arrowsOnHover ? '_showArrowsOnHover' : ''
			}`}
			style={{ ...(vars as React.CSSProperties), ...(resolvedStyles?.comp ?? {}) }}
			onMouseEnter={settings.pauseOnHover ? () => (held.current = true) : undefined}
			onMouseLeave={settings.pauseOnHover ? () => (held.current = false) : undefined}
			data-analytics-label={settings.analyticsLabel || undefined}
		>
			<HelperComponent context={context} definition={definition} />
			<div
				className="_fitWindow"
				style={resolvedStyles?.slidesContainer ?? {}}
				onPointerDown={onPointerDown}
				onPointerMove={onPointerMove}
				onPointerUp={onPointerEnd}
				onPointerCancel={onPointerEnd}
				onDragStart={e => e.preventDefault()}
				onClickCapture={e => {
					if (drag.current?.moved) {
						e.preventDefault();
						e.stopPropagation();
					}
				}}
			>
				<div
					ref={track}
					className={`_fitTrack ${continuous ? '_glide' : ''} ${
						continuous && backward ? '_backward' : ''
					} ${settings.pauseOnHover ? '_pausable' : ''}`}
				>
					{before.map((of, i) => slide(entries[of], i - lead, true))}
					{entries.map((e, i) => slide(e, i, false))}
					{copies.map((e, i) => slide(e, total + i, true))}
				</div>
				<SubHelperComponent definition={definition} subComponentName="slidesContainer" />
			</div>
			{settings.showArrows && !continuous && !still && (
				<>
					{arrow('prevButton', settings.prevImage, -step)}
					{arrow('nextButton', settings.nextImage, step)}
				</>
			)}
			{settings.showIndicators && !continuous && !still && total > 1 && (
				<div
					className={`carousel-indicators indicator-container position-${settings.indicatorPosition}`}
					role="tablist"
					aria-label="Slides"
					style={resolvedStyles?.indicatorContainer ?? {}}
				>
					<SubHelperComponent
						definition={definition}
						subComponentName="indicatorContainer"
					/>
					{given.slice(0, Math.ceil(once / dotStep)).map((e, i) => (
						<div
							key={e[0] + i}
							className={`indicator-button shape-${settings.indicatorShape} fill-${settings.indicatorFill} ${
								i === lit ? 'active' : ''
							}`}
							role="tab"
							tabIndex={0}
							aria-selected={i === lit}
							aria-label={`Go to slide ${i + 1}`}
							style={{
								...(resolvedStyles?.indicatorButton ?? {}),
								...(i === lit ? (resolvedStyles?.indicatorButtonActive ?? {}) : {}),
							}}
							onClick={() => place(i * dotStep, true)}
							onKeyDown={ev => {
								if (ev.key === 'Enter' || ev.key === ' ') place(i * dotStep, true);
							}}
						>
							{settings.indicatorShowNumbers ? i + 1 : ''}
						</div>
					))}
				</div>
			)}
		</div>
	);
}
