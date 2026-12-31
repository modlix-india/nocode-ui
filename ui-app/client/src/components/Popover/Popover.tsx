import React, { useState } from 'react';
import { MOUSE_LEAVE_CLOSE_DELAY, openFloating } from '../util/floatingLayer';
import {
	addListenerAndCallImmediately,
	getPathFromLocation,
	PageStoreExtractor,
	setData,
	UrlDetailsExtractor,
} from '../../context/StoreContext';
import { HelperComponent } from '../HelperComponents/HelperComponent';
import { ComponentPropertyDefinition, ComponentProps } from '../../types/common';
import { propertiesDefinition, stylePropertiesDefinition } from './popoverProperties';
import { Component } from '../../types/common';
import PopoverStyle from './PopoverStyle';
import useDefinition from '../util/useDefinition';
import Children from '../Children';
import Portal from '../Portal';
import { processComponentStylePseudoClasses } from '../../util/styleProcessor';
import getPositions from '../util/getPositions';
import { SubHelperComponent } from '../HelperComponents/SubHelperComponent';
import { styleProperties, styleDefaults } from './popoverStyleProperties';
import { IconHelper } from '../util/IconHelper';
import { closeAfterClick, isPanelActionClick } from './insideClick';
export interface PortalCoordinates {
	left?: number;
	top?: number;
	right?: number;
	bottom?: number;
}

function Popover(props: Readonly<ComponentProps>) {
	const {
		pageDefinition: { translations },
		pageDefinition,
		definition,
		definition: { children, key, bindingPath },
		locationHistory,
		context,
	} = props;
	const pageExtractor = PageStoreExtractor.getForContext(context.pageName);
	const urlExtractor = UrlDetailsExtractor.getForContext(context.pageName);
	const {
		properties: {
			isReadonly,
			position,
			showTip,
			closeOnLeave,
			showInDesign,
			closeOnOutsideClick,
			closeOnInsideClick,
			closeOnEscape,
			focusOnOpen,
			showOnHover,
		} = {},
		stylePropertiesWithPseudoStates,
	} = useDefinition(
		definition,
		propertiesDefinition,
		stylePropertiesDefinition,
		locationHistory,
		pageExtractor,
		urlExtractor,
	);
	const resolvedStyles = processComponentStylePseudoClasses(
		props.pageDefinition,
		{},
		stylePropertiesWithPseudoStates,
	);
	const [show, setShow] = React.useState(false);
	const [coords, setCoords] = React.useState<PortalCoordinates | undefined>();
	const [tipPosition, setTipPosition] = useState('');
	const [tipStyle, setTipStyle] = useState({});
	const [margin, setMargin] = useState({});
	const boxRef = React.useRef<HTMLDivElement>(null);
	const popoverRef = React.useRef<HTMLDivElement>(null);
	const containerRef = React.useRef<HTMLDivElement>(null);
	// Set only while neither side of the trigger has room for the whole panel : it scrolls then.
	const [maxHeight, setMaxHeight] = useState<number | undefined>();
	const cappedRef = React.useRef(false);
	const popChildren = Object.keys(children ?? {})
		.map(e => pageDefinition.componentDefinition[e])
		.sort((a: any, b: any) => {
			const v = (a?.displayOrder ?? 0) - (b?.displayOrder ?? 0);
			return v === 0 ? (a?.key ?? '').localeCompare(b?.key ?? '') : v;
		});

	const popController = popChildren[0];
	const popover = popChildren[1];

	const isOpen = (globalThis.designMode == 'PAGE' && showInDesign === true) || show;

	const place = React.useCallback(() => {
		if (!boxRef.current || !popoverRef.current) return;
		const boxRect = boxRef.current.getBoundingClientRect();
		let popoverRect = popoverRef.current.getBoundingClientRect();
		const container = containerRef.current;
		if (cappedRef.current && container) {
			// Place by the height the panel wants, not by the one it was cut down to.
			popoverRect = {
				width: popoverRect.width,
				height: popoverRect.height + container.scrollHeight - container.clientHeight,
			} as DOMRect;
		}

		let positions = getPositions(position, boxRect, popoverRect)!;
		const room = 'maxHeight' in positions ? positions.maxHeight : undefined;
		cappedRef.current = room !== undefined;
		// The tip's margin is part of the panel's height but not of the container's.
		setMaxHeight(room === undefined ? undefined : room - (showTip ? 14 : 0));
		setCoords(positions.coords);
		setTipPosition(positions.tipPosition);
		setMargin(positions.marginContainer);
		setTipStyle(positions.tipStyle!);
	}, [position, showTip]);

	// Layout effect and not an effect : the popover is portalled to the end of the body, so an
	// unpositioned absolute box would be painted at the bottom of the document for a frame,
	// growing the scroll height and flashing a scrollbar before the coordinates land.
	React.useLayoutEffect(() => {
		if (!isOpen) {
			setCoords(undefined);
			setMaxHeight(undefined);
			cappedRef.current = false;
			return;
		}
		place();
	}, [isOpen, place]);

	// The panel is placed as it opens, often before its data is in, and a list that arrived later
	// grew past the edge of the window. Placed again only once it no longer fits (or is cut
	// down), so a panel that merely changes size does not jump about under the pointer.
	React.useEffect(() => {
		const panel = popoverRef.current;
		if (!isOpen || !panel || typeof ResizeObserver === 'undefined') return;
		const observer = new ResizeObserver(() => {
			const r = panel.getBoundingClientRect();
			const { clientWidth, clientHeight } = document.documentElement;
			if (
				cappedRef.current ||
				r.top < 0 ||
				r.left < 0 ||
				r.bottom > clientHeight ||
				r.right > clientWidth
			)
				place();
		});
		observer.observe(panel);
		return () => observer.disconnect();
	}, [isOpen, place]);

	// The panel is fixed to the viewport, so it used to stay where it opened while the page
	// scrolled under it (a row menu floating over other rows). It follows its trigger now, as
	// Dropdown does, and closes once a scroll takes the trigger out of sight.
	React.useEffect(() => {
		if (!isOpen) return;
		const onScroll = (e: Event) => {
			const box = boxRef.current;
			if (!box) return;
			const scroller = e.target;
			// A scroll inside the panel itself moves nothing.
			if (scroller instanceof Node && popoverRef.current?.contains(scroller)) return;
			if (show && scroller instanceof Node && scroller.contains(box)) {
				const b = box.getBoundingClientRect();
				const s =
					scroller instanceof Element && scroller !== document.documentElement
						? scroller.getBoundingClientRect()
						: {
								top: 0,
								left: 0,
								bottom: document.documentElement.clientHeight,
								right: document.documentElement.clientWidth,
							};
				// Out of the scrolled area, or under something pinned over it (a sticky header).
				const hit = document.elementFromPoint?.(
					(b.left + b.right) / 2,
					(b.top + b.bottom) / 2,
				);
				if (
					b.bottom <= s.top ||
					b.top >= s.bottom ||
					b.right <= s.left ||
					b.left >= s.right ||
					(hit && !box.contains(hit) && !popoverRef.current?.contains(hit))
				) {
					setShow(false);
					return;
				}
			}
			place();
		};
		window.addEventListener('scroll', onScroll, true);
		window.addEventListener('resize', place);
		return () => {
			window.removeEventListener('scroll', onScroll, true);
			window.removeEventListener('resize', place);
		};
	}, [isOpen, show, place]);

	const showPopover = (e: React.MouseEvent<HTMLElement>) => {
		setShow(!show);
	};

	// Optional open state in the store. The page can close the panel by writing false there,
	// for example after a date is picked in a calendar inside it; a calendar is not an action
	// control, so a click on it leaves the panel open.
	const bindingPathPath = bindingPath
		? getPathFromLocation(bindingPath, locationHistory, pageExtractor)
		: undefined;
	const storedOpenRef = React.useRef<boolean | undefined>(undefined);
	const shownRef = React.useRef(show);

	React.useEffect(() => {
		if (!bindingPathPath) return;
		return addListenerAndCallImmediately(
			pageExtractor.getPageName(),
			(_, value) => {
				storedOpenRef.current = value === true;
				setShow(value === true);
			},
			bindingPathPath,
		);
	}, [bindingPathPath]);

	// Only a change of `show` is written back, never the mount: a true already in the store
	// is still on its way into `show` at that point.
	React.useEffect(() => {
		if (shownRef.current === show) return;
		shownRef.current = show;
		if (!bindingPathPath || storedOpenRef.current === show) return;
		storedOpenRef.current = show;
		setData(bindingPathPath, show, context.pageName);
	}, [show, bindingPathPath]);

	// `closeOnLeave` used to close on the spot, and only the TRIGGER carries the leave
	// handler while the panel is portalled to the end of the body. So the pointer had to
	// travel from the trigger to a panel it could not touch without crossing a gap that
	// dismissed the thing it was heading for. The same aim-hostility Dropdown had, and
	// the same fix (Dropdown.tsx, MOUSE_LEAVE_CLOSE_DELAY): leaving only ARMS a close a
	// second out, and entering either the trigger or the panel disarms it, so a brief
	// wander off the edge costs nothing.
	const leaveClosesIt =
		!(globalThis.designMode == 'PAGE' && showInDesign === true) && !!closeOnLeave;

	const closeTimerRef = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const mouseIsInsideRef = React.useRef(false);

	const cancelPendingClose = React.useCallback(() => {
		mouseIsInsideRef.current = true;
		if (closeTimerRef.current === undefined) return;
		clearTimeout(closeTimerRef.current);
		closeTimerRef.current = undefined;
	}, []);

	const schedulePendingClose = React.useCallback(() => {
		mouseIsInsideRef.current = false;
		if (closeTimerRef.current !== undefined) clearTimeout(closeTimerRef.current);
		closeTimerRef.current = setTimeout(() => {
			closeTimerRef.current = undefined;
			// The pointer may have come back after the timer was armed but before it
			// fired; the ref is the live answer, state would be a frame stale.
			if (!mouseIsInsideRef.current) setShow(false);
		}, MOUSE_LEAVE_CLOSE_DELAY);
	}, []);

	// An unmount mid-countdown would otherwise leave the timer holding a setState.
	React.useEffect(
		() => () => {
			if (closeTimerRef.current !== undefined) clearTimeout(closeTimerRef.current);
		},
		[],
	);

	// One floating panel at a time: opening this closes the others, except one this
	// popover was opened from (it lives inside that panel).
	React.useEffect(() => {
		if (!show) return;
		return openFloating({
			close: () => setShow(false),
			contains: el => !!(boxRef.current?.contains(el) || popoverRef.current?.contains(el)),
			anchor: () => boxRef.current,
		});
	}, [show]);

	React.useEffect(() => {
		if (globalThis.designMode == 'PAGE' && showInDesign === true) return;
		const closePopover = () => setShow(false);
		if (show && closeOnOutsideClick) {
			document.body.addEventListener('click', closePopover);
		}
		return () => document.body.removeEventListener('click', closePopover);
	}, [show, closeOnOutsideClick, isDesignMode, showInDesign]);
	// Opt-in (closeOnEscape): Escape closes the open panel and hands the focus back to the
	// trigger, so a keyboard user lands where they started. A handler further in (a field or
	// a Dropdown in the panel) that already took the key wins.
	React.useEffect(() => {
		if (!show || !closeOnEscape) return;
		if (globalThis.designMode == 'PAGE' && showInDesign === true) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== 'Escape' || e.defaultPrevented) return;
			setShow(false);
			const focusable = boxRef.current?.querySelector<HTMLElement>(
				'button, a[href], input, [tabindex]:not([tabindex="-1"])',
			);
			focusable?.focus?.();
		};
		document.addEventListener('keydown', onKey);
		return () => document.removeEventListener('keydown', onKey);
	}, [show, closeOnEscape, showInDesign]);
	// Opt-in (focusOnOpen): the panel is portalled to the end of the body, so Tab from the
	// trigger never reaches it. Opening moves the focus to the panel's first control.
	React.useEffect(() => {
		if (!show || !focusOnOpen) return;
		if (globalThis.designMode == 'PAGE' && showInDesign === true) return;
		const t = setTimeout(() => {
			popoverRef.current
				?.querySelector<HTMLElement>(
					'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
				)
				?.focus?.();
		}, 0);
		return () => clearTimeout(t);
	}, [show, focusOnOpen, showInDesign]);

	return (
		<div
			className="comp compPopover"
			style={resolvedStyles.comp ?? {}}
			onClick={e => e.stopPropagation()}
		>
			<HelperComponent context={props.context} definition={definition} />
			{popChildren.length ? (
				<div
					style={{
						display: 'inline-flex',
						position: 'relative',
						...(resolvedStyles.popoverParentContainer ?? {}),
					}}
					ref={boxRef}
					onClick={showPopover}
					onMouseEnter={e => {
						if (leaveClosesIt) cancelPendingClose();
						// Hover opens; it used to toggle, so re-entering the trigger shut it.
						if (showOnHover) setShow(true);
					}}
					onMouseLeave={leaveClosesIt ? schedulePendingClose : undefined}
				>
					<SubHelperComponent
						definition={props.definition}
						subComponentName="popoverParentContainer"
					/>
					<Children
						key={`${key}_${popController}_chld`}
						pageDefinition={pageDefinition}
						renderableChildren={{ [popController.key]: true }}
						context={{ ...context, isReadonly }}
						locationHistory={locationHistory}
					/>
					{isOpen ? (
						<Portal>
							<div
								ref={popoverRef}
								onClick={e => e.stopPropagation()}
								// Capture, not bubble: a Menu or Link that navigates stops the
								// click before it would bubble up to here.
								onClickCapture={e => {
									if (!closeOnInsideClick || globalThis.designMode == 'PAGE')
										return;
									if (isPanelActionClick(e.target, popoverRef.current))
										closeAfterClick(() => setShow(false));
								}}
								// Without these the panel is unreachable when closeOnLeave
								// is set: the countdown armed on leaving the trigger would
								// run out while the pointer sits on the panel, because the
								// panel is portalled and shares no DOM boundary with it.
								onMouseEnter={leaveClosesIt ? cancelPendingClose : undefined}
								onMouseLeave={leaveClosesIt ? schedulePendingClose : undefined}
								style={{
									position: 'fixed',
									...(coords ?? {
										top: 0,
										left: 0,
										visibility: 'hidden',
									}),
								}}
								className="comp compPopover popover"
							>
								{showTip ? (
									<div
										className={`popoverTip ${tipPosition}`}
										style={tipStyle}
									></div>
								) : null}
								<div
									ref={containerRef}
									className={`popoverContainer`}
									style={{
										...(showTip ? margin : null),
										...(resolvedStyles?.popoverContainer ?? {}),
										...(maxHeight === undefined
											? null
											: {
													maxHeight,
													overflowY: 'auto',
													boxSizing: 'border-box',
												}),
									}}
								>
									<SubHelperComponent
										definition={props.definition}
										subComponentName="popoverContainer"
									/>
									{popover ? (
										<Children
											key={`${key}_${popover.key}_chld`}
											pageDefinition={pageDefinition}
											renderableChildren={{ [popover.key]: true }}
											context={{ ...context, isReadonly }}
											locationHistory={locationHistory}
										/>
									) : undefined}
								</div>
							</div>
						</Portal>
					) : null}
				</div>
			) : null}
		</div>
	);
}

const component: Component = {
	order: 24,
	name: 'Popover',
	displayName: 'Popover',
	description: 'Popover component',
	component: Popover,
	styleComponent: PopoverStyle,
	styleDefaults: styleDefaults,
	propertyValidation: (props: ComponentPropertyDefinition): Array<string> => [],
	properties: propertiesDefinition,
	styleProperties: stylePropertiesDefinition,
	bindingPaths: {
		bindingPath: { name: 'Open state' },
	},
	stylePseudoStates: [],
	allowedChildrenType: new Map<string, number>([['', -1]]),
	defaultTemplate: {
		key: '',
		type: 'Popover',
		name: 'Popover',
		properties: {},
	},
	needShowInDesginMode: true,
	stylePropertiesForTheme: styleProperties,
};

export default component;
