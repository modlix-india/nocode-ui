import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/** Room kept between a floating layer and the window's edges. */
const EDGE = 8;

/**
 * A menu or list drawn over the page next to its anchor (LZT-2938): the add
 * menu and the picker lists. It lives in `document.body`, so no scrolling box
 * of the flow, the side panel or the page can cut it off, and the flow can
 * scroll on its own. It opens below the anchor, or above when there is more
 * room there, stays inside the window, and follows the anchor when anything
 * scrolls or the window resizes.
 *
 * The wrapper carries the component's classes, so the flow's colours (its
 * custom properties) and rules reach what is inside.
 */
export function FloatLayer({
	anchor,
	children,
	matchWidth,
	offsetX = 0,
	gap = 4,
	layerRef,
	extraClass,
}: Readonly<{
	anchor: HTMLElement | null;
	children: React.ReactNode;
	/** The layer is exactly as wide as the anchor (a picker's list). */
	matchWidth?: boolean;
	/** Moves the layer right of the anchor's left edge (the add menu sits beside its "+"). */
	offsetX?: number;
	gap?: number;
	/** The layer's element, for outside-click checks. */
	layerRef?: React.MutableRefObject<HTMLDivElement | null>;
	extraClass?: string;
}>) {
	const own = useRef<HTMLDivElement | null>(null);
	const [pos, setPos] = useState<{ left: number; top: number; width?: number } | undefined>();

	const place = useCallback(() => {
		const el = own.current;
		if (!anchor || !el) return;
		const a = anchor.getBoundingClientRect();
		const vw = window.innerWidth;
		const vh = window.innerHeight;
		const width = matchWidth ? a.width : undefined;
		const w = width ?? el.offsetWidth;
		const h = el.offsetHeight;
		const below = vh - a.bottom - gap - EDGE;
		const above = a.top - gap - EDGE;
		const top = h > below && above > below ? Math.max(EDGE, a.top - gap - h) : a.bottom + gap;
		const left = Math.min(Math.max(EDGE, a.left + offsetX), Math.max(EDGE, vw - w - EDGE));
		setPos(p =>
			p && p.left === left && p.top === top && p.width === width ? p : { left, top, width },
		);
	}, [anchor, matchWidth, offsetX, gap]);

	useLayoutEffect(() => {
		place();
		window.addEventListener('scroll', place, true);
		window.addEventListener('resize', place);
		return () => {
			window.removeEventListener('scroll', place, true);
			window.removeEventListener('resize', place);
		};
	}, [place]);

	// The list's height changes as the user types; place it again after each render.
	useLayoutEffect(() => {
		place();
	});

	if (typeof document === 'undefined') return null;
	return createPortal(
		<div
			ref={el => {
				own.current = el;
				if (layerRef) layerRef.current = el;
			}}
			className={`comp compAutomationFlow _afFloat${extraClass ? ` ${extraClass}` : ''}`}
			style={{
				left: pos?.left ?? -9999,
				top: pos?.top ?? -9999,
				width: pos?.width,
				visibility: pos ? 'visible' : 'hidden',
			}}
		>
			{children}
		</div>,
		document.body,
	);
}
