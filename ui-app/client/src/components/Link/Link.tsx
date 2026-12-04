import { useLocation } from 'react-router-dom';
import { PageStoreExtractor, UrlDetailsExtractor } from '../../context/StoreContext';
import { Component, ComponentPropertyDefinition, ComponentProps } from '../../types/common';
import {
	processComponentStylePseudoClasses,
	processStyleObjectToCSS,
} from '../../util/styleProcessor';
import { HelperComponent } from '../HelperComponents/HelperComponent';
import { SubHelperComponent } from '../HelperComponents/SubHelperComponent';
import { getHref } from '../util/getHref';
import { getTranslations } from '../util/getTranslations';
import { IconHelper } from '../util/IconHelper';
import { isBrowserHandledLinkClick } from '../util/isBrowserHandledLinkClick';
import { openWindow } from '../util/openWindow';
import { navigateInApp } from '../util/navigateInApp';
import { findPropertyDefinitions } from '../util/lazyStylePropertyUtil';
import { runEvent } from '../util/runEvent';
import useDefinition from '../util/useDefinition';
import { propertiesDefinition, stylePropertiesDefinition } from './linkProperties';
import LinkStyle from './LinkStyle';
import { styleDefaults, stylePropertiesForTheme } from './linkStyleProperties';

function Link(props: Readonly<ComponentProps>) {
	const location = useLocation();
	const {
		pageDefinition: { translations },
		definition,
		locationHistory,
		context,
	} = props;
	const pageExtractor = PageStoreExtractor.getForContext(context.pageName);
	const urlExtractor = UrlDetailsExtractor.getForContext(context.pageName);
	const {
		key,
		properties: {
			linkPath,
			label,
			target,
			features,
			showButton,
			externalButtonTarget = '_blank',
			externalButtonFeatures,
			onClick,
			designType,
			colorScheme,
			showLines,
			analyticsLabel,
			tooltip,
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
	const clickEvent = onClick ? props.pageDefinition.eventFunctions?.[onClick] : undefined;
	const resolvedLink = getHref(linkPath, location);
	const hoverStyle = processComponentStylePseudoClasses(
		props.pageDefinition,
		{ hover: true },
		stylePropertiesWithPseudoStates,
	);
	const handleClick = clickEvent
		? () => {
				(async () =>
					await runEvent(
						clickEvent,
						key,
						props.context.pageName,
						props.locationHistory,
						props.pageDefinition,
					))();
			}
		: undefined;

	const visitedStyle = processComponentStylePseudoClasses(
		props.pageDefinition,
		{ visited: true },
		stylePropertiesWithPseudoStates,
	);

	const regularStyle = processComponentStylePseudoClasses(
		props.pageDefinition,
		{ visited: false, hover: false },
		stylePropertiesWithPseudoStates,
	);

	const externalButton = showButton ? (
		<i
			className="_externalButton fa fa-solid fa-up-right-from-square"
			onClick={e => {
				e.stopPropagation();
				e.preventDefault();
				if (resolvedLink?.startsWith('tel') || resolvedLink?.startsWith('mailto')) {
					window.open(resolvedLink, target);
				} else if (externalButtonTarget === '_self') {
					navigateInApp(resolvedLink);
				} else {
					openWindow(
						resolvedLink,
						externalButtonTarget,
						externalButtonFeatures ?? features,
					);
				}
			}}
		>
			<SubHelperComponent definition={definition} subComponentName="externalIcon" />
		</i>
	) : (
		<></>
	);

	const styleKey = `${key}_${
		locationHistory?.length ? locationHistory.map(e => e.index).join('_') : ''
	}`;

	const styleComp = (
		<style key={`${styleKey}_style`}>
			{/* One string: React's server renderer emits nothing for a <style> with several
			    children, which breaks hydration (ui-app/ssr/HYDRATION_PLAN.md). */}
			{[
				processStyleObjectToCSS(regularStyle?.comp, `.comp.compLink#_${styleKey}link_css`),
				processStyleObjectToCSS(
					visitedStyle?.comp,
					`.comp.compLink._${styleKey}link_css:visited`,
				),
				processStyleObjectToCSS(
					hoverStyle?.comp,
					`.comp.compLink#_${styleKey}link_css:hover`,
				),
				processStyleObjectToCSS(
					regularStyle?.externalIcon,
					`.comp.compLink#_${styleKey}link_css > ._externalButton`,
				),
				processStyleObjectToCSS(
					visitedStyle?.externalIcon,
					`.comp.compLink#_${styleKey}link_css:visited > ._externalButton`,
				),
				processStyleObjectToCSS(
					hoverStyle?.externalIcon,
					`.comp.compLink#_${styleKey}link_css:hover > ._externalButton`,
				),
			].join('')}
		</style>
	);

	return (
		<>
			{styleComp}
			<a
				id={`_${styleKey}link_css`}
				className={`comp compLink ${designType} ${colorScheme} ${
					showLines ? '_showLines' : ''
				}`}
				href={resolvedLink}
				target={target}
				data-analytics-label={analyticsLabel || undefined}
				title={tooltip ? getTranslations(tooltip, translations) : undefined}
				onClick={e => {
					// Cmd/Ctrl, Shift or Alt click on a real link is the browser's gesture to open
					// it in a new tab or window. Every branch below hijacks the anchor with a
					// preventDefault, so hand the event back untouched and leave this page alone:
					// the click was never meant to act here.
					if (linkPath && isBrowserHandledLinkClick(e)) return;

					if (resolvedLink?.startsWith('tel') || resolvedLink?.startsWith('mailto')) {
						window.open(resolvedLink, target);
					} else if (!target || target === '_self') {
						e.stopPropagation();
						e.preventDefault();
						navigateInApp(resolvedLink);
					} else if (features) {
						e.stopPropagation();
						e.preventDefault();
						window.open(resolvedLink, target, features);
					}
					handleClick?.();
				}}
			>
				<HelperComponent context={props.context} definition={definition} />
				{getTranslations(label, translations)}
				{externalButton}
			</a>
		</>
	);
}

const { designType, colorScheme } = findPropertyDefinitions(
	propertiesDefinition,
	'designType',
	'colorScheme',
);

const component: Component = {
	order: 14,
	name: 'Link',
	displayName: 'Link',
	description: 'Link component',
	component: Link,
	propertyValidation: (props: ComponentPropertyDefinition): Array<string> => [],
	properties: propertiesDefinition,
	styleProperties: stylePropertiesDefinition,
	styleComponent: LinkStyle,
	styleDefaults: styleDefaults,
	stylePseudoStates: ['hover', 'visited'],
	defaultTemplate: {
		key: '',
		type: 'Link',
		name: 'Link',
		properties: {
			label: { value: 'Link' },
		},
	},
	sections: [{ name: 'Links', pageName: 'link' }],
	stylePropertiesForTheme: stylePropertiesForTheme,
	propertiesForTheme: [designType, colorScheme],
};

export default component;
