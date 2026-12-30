import React from 'react';
import { StyleResolution } from '../../types/common';
import { processStyleDefinition, processStyleValueWithFunction } from '../../util/styleProcessor';

import { styleProperties, styleDefaults } from './smallCarouselStyleProperties';
const PREFIX = '.comp.compSmallCarousel';

// A slide in the middle, slides of their own width and all slides in rows: each may be so on one screen only.
function fittedAt(i: number): string {
	const on = `${PREFIX}._fitted`;
	const rules = `
        ${on} { --c: 0; --wrap: 0; }
        ${on}._c${i} { --c: 1; }
        ${on} ._fitSlide { flex: 0 0 calc(var(--step) - var(--g)); }
        ${on}._o${i} ._fitSlide { flex: 0 0 auto; }
        ${on} ._fitTrack { flex-wrap: nowrap; width: 100%; --step: calc((100% + var(--g)) / var(--n)); }
        ${on}._w${i} { --wrap: 1; }
        ${on}._w${i} ._fitTrack { flex-wrap: wrap; width: calc(100% + var(--g)); height: auto; row-gap: var(--rg); transform: none; --step: calc(100% / var(--n) - 0.02px); }
        ${on}._w${i} ._fitCopy { display: none; }`;
	return i === 1
		? rules
		: `@media screen and (max-width: ${i === 2 ? 1024 : 640}px) {${rules}\n    }`;
}

export default function SmallCarouselStyle({
	theme,
}: Readonly<{ theme: Map<string, Map<string, string>> }>) {
	// Theme value for this component's own chrome, falling back to the literal it
	// replaced. The fallback is what makes this safe on a theme that predates the
	// variable: an absent value renders exactly as the hardcoded CSS did. Resolved
	// through processStyleValueWithFunction so a theme value that is itself a
	// `<var>` reference still resolves.
	const all = theme.get(StyleResolution.ALL) ?? new Map<string, string>();
	const t = (variable: string, fallback: string) =>
		all.get(variable) ? processStyleValueWithFunction(`<${variable}>`, all) : fallback;

	const css =
		`
    ${PREFIX} {
        width: 100%;
        height: 100%;
        display: flex;
        position: relative;
    }

    ${PREFIX}._vertical {
        flex-direction: column;
    }

    ${PREFIX} ._slidesContainer {
        overflow: hidden;
        display: block;
        position: relative;
        flex: 1;
    }

    ${PREFIX} ._slideItem {
        width: fit-content;
        height: fit-content;
    }

    ${PREFIX} ._slideItemContainer {
        display: flex;
        position: absolute;
        justify-content: center;
        align-items: center;
    }

    ${PREFIX} ._arrowButtons {
        cursor: pointer;
        display: flex;
        position: relative;
        color: #5555;
        width: 2.5vw;
        height: 2.5vw;
        background: none;
        border: none;
        border-radius: 0;
        box-shadow: none;
        padding: 0;
        margin: 0;
        min-width: 0;
        min-height: 0;
    }


    ${PREFIX}._horizontal._centerArrow ._arrowButtons { align-items: center; }
    ${PREFIX}._horizontal._topArrow ._arrowButtons { align-items: flex-start; }
    ${PREFIX}._horizontal._bottomArrow ._arrowButtons { align-items: flex-end; }
    ${PREFIX}._horizontal._outsideArrow._leftArrow ._arrowButtons._prev { order: 1; }
    ${PREFIX}._horizontal._outsideArrow._leftArrow ._arrowButtons._next { order: 2; }
    ${PREFIX}._horizontal._outsideArrow._leftArrow ._slidesContainer { order: 3; }
    ${PREFIX}._horizontal._outsideArrow._rightArrow ._arrowButtons._prev { order: 2; }
    ${PREFIX}._horizontal._outsideArrow._rightArrow ._arrowButtons._next { order: 3; }
    ${PREFIX}._horizontal._outsideArrow._rightArrow ._slidesContainer { order: 1; }

    ${PREFIX}._vertical._leftArrow ._arrowButtons { justify-content: flex-start; }
    ${PREFIX}._vertical._rightArrow ._arrowButtons { justify-content: flex-end; }
    ${PREFIX}._vertical._middleArrow ._arrowButtons { justify-content: center; }
    ${PREFIX}._vertical._outsideArrow._topArrow ._arrowButtons._prev { order: 1; }
    ${PREFIX}._vertical._outsideArrow._topArrow ._arrowButtons._next { order: 2; }
    ${PREFIX}._vertical._outsideArrow._topArrow ._slidesContainer { order: 3; }
    ${PREFIX}._vertical._outsideArrow._bottomArrow ._arrowButtons._prev { order: 2; }
    ${PREFIX}._vertical._outsideArrow._bottomArrow ._arrowButtons._next { order: 3; }
    ${PREFIX}._vertical._outsideArrow._bottomArrow ._slidesContainer { order: 1; }

    ${PREFIX}._insideArrow ._arrowButtons { z-index: 1;}

    ${PREFIX}._vertical._insideArrow._centerArrow ._arrowButtons { position: absolute; width: 100%; }
    ${PREFIX}._vertical._insideArrow._centerArrow ._arrowButtons._prev { top: 0; }
    ${PREFIX}._vertical._insideArrow._centerArrow ._arrowButtons._next { bottom: 0; }

    ${PREFIX}._vertical._insideArrow ._arrowButtonGroup { position: absolute; width: 100%;}
    ${PREFIX}._vertical._insideArrow._topArrow ._arrowButtonGroup { top: 0; }
    ${PREFIX}._vertical._insideArrow._bottomArrow ._arrowButtonGroup { bottom: 0; }

    ${PREFIX}._horizontal._insideArrow._middleArrow ._arrowButtons { position: absolute; height: 100%;}
    ${PREFIX}._horizontal._insideArrow._middleArrow ._arrowButtons._prev { left: 0; }
    ${PREFIX}._horizontal._insideArrow._middleArrow ._arrowButtons._next { right: 0; }

    ${PREFIX}._horizontal._insideArrow ._arrowButtonGroup { position: absolute; display: flex; height: 100%}
    ${PREFIX}._horizontal._insideArrow._leftArrow ._arrowButtonGroup { left: 0; }
    ${PREFIX}._horizontal._insideArrow._rightArrow ._arrowButtonGroup { right: 0; }

    ${PREFIX}._showArrowsOnHover ._arrowButtons { visibility: hidden; }
    ${PREFIX}._showArrowsOnHover:hover ._arrowButtons { visibility: visible; }

    ${PREFIX} .carousel-indicators {
        z-index: 10;
        gap: 8px;
        user-select: none;
    }
    ${PREFIX} .carousel-indicators.position-bottom {
        flex-direction: row;
        justify-content: center;
        align-items: center;
        position: absolute;
        left: 0;
        right: 0;
        bottom: 8px;
    }
    ${PREFIX} .carousel-indicators.position-top {
        flex-direction: row;
        justify-content: center;
        align-items: center;
        position: absolute;
        left: 0;
        right: 0;
        top: 8px;
    }
    ${PREFIX} .carousel-indicators.position-left {
        flex-direction: column;
        justify-content: center;
        align-items: flex-start;
        position: absolute;
        left: 8px;
        top: 0;
        bottom: 0;
    }
    ${PREFIX} .carousel-indicators.position-right {
        flex-direction: column;
        justify-content: center;
        align-items: flex-end;
        position: absolute;
        right: 8px;
        top: 0;
        bottom: 0;
    }
    ${PREFIX} .carousel-indicators > div {
        transition: background 0.2s, color 0.2s, border 0.2s;
        display: flex;
        justify-content: center;
        align-items: center;
        font-size: 0.2em;
    }

    ${PREFIX} .carousel-indicators > div[style*='background: ${t('fontColorThree', '#888')}'] {
        box-shadow: 0 0 0 2px #8884, 0 2px 8px #0002;
    }

    ${PREFIX} .indicator-nav-btn {
        background: none;
        border: none;
        color: ${t('fontColorThree', '#888')};
        border-radius: 0;
        width: auto;
        height: auto;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 1em;
        margin: 0 2px;
        cursor: pointer;
        transition: color 0.2s;
        outline: none;
        box-shadow: none;
        padding: 0;
    }
    ${PREFIX} .indicator-nav-btn:hover, ${PREFIX} .indicator-nav-btn:focus {
        color: ${t('fontColorOne', '#333')};
    }
    ${PREFIX} .carousel-indicators.position-left .indicator-nav-btn,
    ${PREFIX} .carousel-indicators.position-right .indicator-nav-btn {
        margin: 2px 0;
    }

    ${PREFIX} .indicator-container {
        display: flex;
        justify-content: center;
        align-items: center;
        gap: 8px;
        user-select: none;
    }
    ${PREFIX} .indicator-button {
        width: 16px;
        height: 16px;
        display: flex;
        justify-content: center;
        align-items: center;
        border: 2px solid #E3E6EA;
        color: ${t('colorTwo', '#18398A')};
        font-weight: normal;
        cursor: pointer;
        margin: 2px;
        box-sizing: border-box;
        outline: none;
        background: ${t('colorSeven', '#fff')};
        transition: background 0.25s, color 0.25s, border 0.25s, box-shadow 0.25s;
        box-shadow: none;
    }
    ${PREFIX} .indicator-button.active {
        background: ${t('colorOne', '#18398A')};
        color: ${t('colorSeven', '#fff')};
        font-weight: bold;
        border-color: ${t('colorOne', '#18398A')};
        box-shadow: 0 4px 24px 0 #18398A22;
        outline: none;
    }
    ${PREFIX} .indicator-button.shape-circle {
        border-radius: 50%;
    }
    ${PREFIX} .indicator-button.shape-square {
        border-radius: 4px;
    }
    ${PREFIX} .indicator-button.shape-dash {
        border-radius: 2px;
        width: 24px;
        height: 6px;
    }
    ${PREFIX} .indicator-button.shape-none {
        border: none;
        background: none;
        width: 24px;
        height: 16px;
    }
    ${PREFIX} .indicator-button.fill-outline {
        background: ${t('colorSeven', '#fff')};
    }
    ${PREFIX} .indicator-button.fill-solid:not(.active) {
        background: #E3E6EA;
    }

    /* So many slides on each screen (FittedSlides): --n of them share the width, --g apart, and --at is the first. */
    ${PREFIX}._fitted { display: block; height: auto; --n: var(--n1); --g: var(--g1); }
    @media screen and (max-width: 1024px) { ${PREFIX}._fitted { --n: var(--n2); --g: var(--g2); } }
    @media screen and (max-width: 640px) { ${PREFIX}._fitted { --n: var(--n3); --g: var(--g3); } }
    ${PREFIX}._fitted ._fitWindow { position: relative; width: 100%; height: 100%; overflow: hidden; touch-action: pan-y; }
    ${PREFIX}._fitted ._fitTrack {
        display: flex;
        width: 100%;
        height: 100%;
        --step: calc((100% + var(--g)) / var(--n));
        transform: translateX(calc(var(--at, 0) * -1 * var(--step) + var(--drag, 0px)));
    }
    ${PREFIX}._fitted ._fitSlide {
        display: flex;
        flex-direction: column;
        flex: 0 0 calc(var(--step) - var(--g));
        margin-right: var(--g);
        min-width: 0;
        box-sizing: border-box;
    }
    ${PREFIX}._fitted._center ._fitTrack {
        transform: translateX(calc(var(--at, 0) * -1 * var(--step) + var(--c) * (100% - var(--step) + var(--g)) / 2 + var(--drag, 0px)));
    }
    ${PREFIX}._fitted._ownSize ._fitTrack { transform: translateX(calc(var(--x, 0px) * -1 + var(--drag, 0px))); }
    ${[1, 2, 3].map(fittedAt).join('\n')}
    ${PREFIX}._fitted._up ._fitTrack { flex-direction: column; transform: translateY(calc(var(--at, 0) * -1 * var(--step))); }
    ${PREFIX}._fitted._up ._fitSlide { margin-right: 0; margin-bottom: var(--g); min-height: 0; }
    ${PREFIX}._fitted._slideHigh ._fitWindow { transition: height var(--fade); }
    ${PREFIX}._fitted._slideHigh ._fitTrack { align-items: flex-start; height: auto; }
    ${PREFIX}._fitted._sides ._fitSlide { transform: scale(var(--side)); opacity: var(--pale); transition: transform var(--fade), opacity var(--fade); }
    ${PREFIX}._fitted._sides ._fitSlide._on { transform: none; opacity: 1; }
    ${PREFIX}._fitted._fade ._fitTrack { display: grid; grid-template-columns: minmax(0, 1fr); transform: none; }
    ${PREFIX}._fitted._fade ._fitSlide {
        grid-area: 1 / 1;
        margin-right: 0;
        opacity: 0;
        visibility: hidden;
        transition: opacity var(--fade), visibility var(--fade);
    }
    ${PREFIX}._fitted._fade ._fitSlide._on { opacity: 1; visibility: visible; transition: opacity var(--fade); }
    ${PREFIX}._fitted._still ._fitCopy { display: none; }
    ${PREFIX}._fitted ._glide { animation: _fitGlide calc(var(--count) * var(--pace)) linear infinite; }
    ${PREFIX}._fitted ._glide._backward { animation-direction: reverse; }
    ${PREFIX}._fitted ._glide._pausable:hover { animation-play-state: paused; }
    @keyframes _fitGlide {
        from { transform: translateX(0); }
        to { transform: translateX(calc(var(--count) * -1 * var(--step))); }
    }
    ${PREFIX}._fitted._ownSize ._glide { animation-name: _fitGlideOwn; }
    @keyframes _fitGlideOwn {
        from { transform: translateX(0); }
        to { transform: translateX(calc(var(--whole, 0px) * -1)); }
    }
    ${PREFIX}._fitted._up ._glide { animation-name: _fitGlideUp; }
    @keyframes _fitGlideUp {
        from { transform: translateY(0); }
        to { transform: translateY(calc(var(--count) * -1 * var(--step))); }
    }
    ${PREFIX}._fitted ._arrowButtons {
        position: absolute;
        top: 50%;
        transform: translateY(-50%);
        z-index: 1;
        align-items: center;
        justify-content: center;
    }
    ${PREFIX}._fitted ._arrowButtons._prev { left: 0; }
    ${PREFIX}._fitted ._arrowButtons._next { right: 0; }
    ${PREFIX}._fitted ._arrowButtons img { width: 100%; height: 100%; }

    ` + processStyleDefinition(PREFIX, styleProperties, styleDefaults, theme);
	return <style id="SmallCarouselCss">{css}</style>;
}
