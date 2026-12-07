import React, { useRef } from 'react';
import {
	addListenerAndCallImmediately,
	getPathFromLocation,
	PageStoreExtractor,
	setData,
	UrlDetailsExtractor,
} from '../../context/StoreContext';
import { ComponentProps, ComponentPropertyDefinition } from '../../types/common';
import { Component } from '../../types/common';
import useDefinition from '../util/useDefinition';
import PopupStyles from './PopupStyles';
import { propertiesDefinition, stylePropertiesDefinition } from './popupProperties';
import Portal from '../Portal';
import { HelperComponent } from '../HelperComponents/HelperComponent';
import { runEvent } from '../util/runEvent';
import { processComponentStylePseudoClasses } from '../../util/styleProcessor';
import Children from '../Children';
import { SubHelperComponent } from '../HelperComponents/SubHelperComponent';
import { getTranslations } from '../util/getTranslations';
import { styleProperties, styleDefaults } from './popupStyleProperties';
import { IconHelper } from '../util/IconHelper';
import { currentLayer, popLayer, pushLayer } from '../../shortcuts/layerStack';

// The slide-out runs 200ms (PopupStyles); this only frees a drawer whose animationend is lost.
const DRAWER_CLOSE_FALLBACK_MS = 400;

function Popup(props: Readonly<ComponentProps>) {
	const [isActive, setIsActive] = React.useState(false);
	const {
		definition: { bindingPath },
		context,
	} = props;
	const pageExtractor = PageStoreExtractor.getForContext(context.pageName);
	const urlExtractor = UrlDetailsExtractor.getForContext(context.pageName);
	const bindingPathPath =
		bindingPath && getPathFromLocation(bindingPath, props.locationHistory, pageExtractor);
	React.useEffect(() => {
		if (!bindingPathPath) return;
		return addListenerAndCallImmediately(
			pageExtractor.getPageName(),
			(_, value) => {
				setIsActive(!!value);
			},
			bindingPathPath,
		);
	}, []);

	const {
		key,
		properties: {
			showClose,
			closeOnEscape,
			closeOnOutsideClick,
			eventOnOpen,
			eventOnClose,
			closeButtonPosition,
			modelTitle,
			designType: popupDesign,
			showInDesign,
			modalPosition,
			background,
			restoreFocus,
			drawer,
			nonModal,
		} = {},
		stylePropertiesWithPseudoStates,
	} = useDefinition(
		props.definition,
		propertiesDefinition,
		stylePropertiesDefinition,
		props.locationHistory,
		pageExtractor,
		urlExtractor,
	);
	const resolvedStyles = processComponentStylePseudoClasses(
		props.pageDefinition,
		{},
		stylePropertiesWithPseudoStates,
	);
	const openEvent = eventOnOpen ? props.pageDefinition.eventFunctions?.[eventOnOpen] : undefined;
	const closeEvent = eventOnClose
		? props.pageDefinition.eventFunctions?.[eventOnClose]
		: undefined;

	const refObj = useRef({ first: true });

	React.useEffect(() => {
		if (openEvent && isActive) {
			(async () =>
				await runEvent(
					openEvent,
					key,
					props.context.pageName,
					props.locationHistory,
					props.pageDefinition,
				))();
		}
		if (!isActive && closeEvent && !refObj.current.first) {
			(async () =>
				await runEvent(
					closeEvent,
					key,
					props.context.pageName,
					props.locationHistory,
					props.pageDefinition,
				))();
		}
		refObj.current.first = false;
	}, [isActive]);

	const handleClose = React.useCallback(() => {
		if (!bindingPathPath) return;

		setData(bindingPathPath, false, props.context?.pageName);
	}, []);

	// A non modal popup has no outside: the page behind is meant to be worked while it is open.
	const handleCloseOnOutsideClick = closeOnOutsideClick && !nonModal ? handleClose : undefined;

	// Non modal only: the shortcut layer that was current when it opened. A modal opened on top
	// of it pushes a layer, and Escape then belongs to that modal, not to this popup as well.
	const baseLayer = useRef(0);
	React.useEffect(() => {
		if (isActive && nonModal) baseLayer.current = currentLayer();
	}, [isActive, nonModal]);

	const handleBubbling = (e: any) => {
		e.stopPropagation();
	};

	React.useEffect(() => {
		const escapeHandler = (event: any) => {
			if (event.key === 'Escape') {
				if (nonModal && currentLayer() !== baseLayer.current) return;
				// Used here, so a framed page does not forward it to the popup around it.
				event.preventDefault();
				handleClose();
			}
		};
		if (isActive && closeOnEscape) {
			document.body.addEventListener('keyup', escapeHandler);
		}
		return () => {
			document.body.removeEventListener('keyup', escapeHandler);
		};
	}, [isActive, closeOnEscape, handleClose, nonModal]);

	// restoreFocus (opt-in): remember what had focus when the popup opened (usually the
	// button that opened it) and give focus back to it when the popup closes, as a dialog
	// should. Without the property nothing changes.
	const openerRef = useRef<HTMLElement | null>(null);
	React.useEffect(() => {
		if (!restoreFocus) return;
		if (isActive) {
			const active = document.activeElement;
			openerRef.current =
				active instanceof HTMLElement && active !== document.body ? active : null;
			return;
		}
		const opener = openerRef.current;
		openerRef.current = null;
		if (opener?.isConnected) opener.focus();
	}, [isActive, restoreFocus]);

	// While this popup is open, shortcuts registered inside it sit on their own layer
	// and shortcuts on the page behind stop firing. An open dialog owns Ctrl+S outright
	// rather than competing with the page for it. A non modal popup pushes no layer: the page
	// stays in use, so its shortcuts keep firing and the popup's own register beside them.
	React.useEffect(() => {
		if (!isActive || nonModal) return;
		const layer = pushLayer();
		return () => popLayer(layer);
	}, [isActive, nonModal]);

	// Drawer only: on close, keep the drawer on screen while it slides back out, then let it
	// go. The close event, focus and shortcuts above still follow isActive at once. A non
	// drawer popup, or a viewer who asks for reduced motion, closes instantly as before.
	const [closing, setClosing] = React.useState(false);
	const wasActive = useRef(false);
	React.useEffect(() => {
		if (isActive) {
			wasActive.current = true;
			setClosing(false);
			return;
		}
		if (!wasActive.current) return;
		wasActive.current = false;
		if (!drawer || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
		setClosing(true);
		// Fallback for when animationend never comes (a hidden tab, a style that stops it).
		const timer = setTimeout(() => setClosing(false), DRAWER_CLOSE_FALLBACK_MS);
		return () => clearTimeout(timer);
	}, [isActive, drawer]);

	const closeIcon = (
		<i
			style={resolvedStyles.closeButton ?? {}}
			className="mi material-icons-outlined demoicons mio-demoicon-close"
			onClick={handleClose}
		>
			<SubHelperComponent definition={props.definition} subComponentName="closeButton" />
		</i>
	);

	const showClosing = closing && !isActive;
	if (isActive || showClosing || (globalThis.designMode == 'PAGE' && showInDesign === true)) {
		return (
			<Portal>
				<div className="comp compPopup" style={resolvedStyles.root ?? {}}>
					<SubHelperComponent definition={props.definition} subComponentName="root" />
					<div
						className={`backdrop ${modalPosition}${drawer ? ' _drawer' : ''}${nonModal ? ' _nonModal' : ''}${showClosing ? ' _closing' : ''}`}
						onClick={showClosing ? undefined : handleCloseOnOutsideClick}
						style={resolvedStyles.comp ?? {}}
					>
						<HelperComponent context={props.context} definition={props.definition} />
						<div
							className={`modal ${popupDesign} ${background}`}
							style={resolvedStyles?.modal || {}}
							onClick={handleBubbling}
							onAnimationEnd={
								showClosing
									? (e: React.AnimationEvent) => {
											if (e.target === e.currentTarget) setClosing(false);
										}
									: undefined
							}
						>
							<SubHelperComponent
								definition={props.definition}
								subComponentName="modal"
							/>
							{popupDesign === '_design1' ? (
								<div
									className="TitleIconGrid"
									style={resolvedStyles?.titleGrid || {}}
								>
									<SubHelperComponent
										definition={props.definition}
										subComponentName="titleGrid"
									/>
									{showClose && closeButtonPosition === 'LEFT' && (
										<div
											className="closeButtonPosition"
											style={resolvedStyles.closeButtonContainer ?? {}}
										>
											<SubHelperComponent
												definition={props.definition}
												subComponentName="closeButtonContainer"
											/>
											{closeIcon}
										</div>
									)}
									<div
										className="modelTitleStyle"
										style={resolvedStyles.modalTitle ?? {}}
									>
										<SubHelperComponent
											definition={props.definition}
											subComponentName="modalTitle"
										/>
										{modelTitle
											? getTranslations(
													modelTitle,
													props.pageDefinition.translations,
												)
											: ''}
									</div>
									{showClose && closeButtonPosition === 'RIGHT' && (
										<div
											className="closeButtonPosition"
											style={resolvedStyles.closeButtonContainer ?? {}}
										>
											<SubHelperComponent
												definition={props.definition}
												subComponentName="closeButtonContainer"
											/>
											{closeIcon}
										</div>
									)}
								</div>
							) : (
								<div
									className="design2CloseButton"
									style={resolvedStyles.closeButtonContainer ?? {}}
								>
									<SubHelperComponent
										definition={props.definition}
										subComponentName="closeButtonContainer"
									/>
									{showClose ? closeIcon : ''}
								</div>
							)}
							<Children
								pageDefinition={props.pageDefinition}
								renderableChildren={props.definition.children}
								context={props.context}
								locationHistory={props.locationHistory}
							/>
						</div>
					</div>
				</div>
			</Portal>
		);
	}
	return <></>;
}

const component: Component = {
	order: 20,
	name: 'Popup',
	displayName: 'Popup',
	description: 'Popup component',
	component: Popup,
	propertyValidation: (props: ComponentPropertyDefinition): Array<string> => [],
	properties: propertiesDefinition,
	styleComponent: PopupStyles,
	styleDefaults: styleDefaults,
	styleProperties: stylePropertiesDefinition,
	allowedChildrenType: new Map<string, number>([['', -1]]),
	bindingPaths: {
		bindingPath: { name: 'Toggle Binding' },
	},
	defaultTemplate: {
		key: '',
		type: 'Popup',
		name: 'Popup',
	},
	needShowInDesginMode: true,
	sections: [{ name: 'Popup', pageName: 'popup' }],
	stylePropertiesForTheme: styleProperties,
};

export default component;
