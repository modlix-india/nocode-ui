import React, { Suspense, use, useCallback, useEffect, useRef, useState } from 'react';
import {
	PageStoreExtractor,
	addListenerAndCallImmediatelyWithChildrenActivity,
	UrlDetailsExtractor,
} from '../../context/StoreContext';
import {
	Component,
	ComponentProperty,
	ComponentPropertyDefinition,
	ComponentProps,
} from '../../types/common';
import { dateLibrary, loadDateLibrary } from '../../util/dateLibrary';
import { formatString } from '../../util/stringFormat';
import { processComponentStylePseudoClasses } from '../../util/styleProcessor';
import { HelperComponent } from '../HelperComponents/HelperComponent';
import { SubHelperComponent } from '../HelperComponents/SubHelperComponent';
import { IconHelper } from '../util/IconHelper';
import { getTranslations } from '../util/getTranslations';
import useDefinition from '../util/useDefinition';
import TextStyle from './TextStyle';
import { styleProperties, styleDefaults, stylePropertiesForTheme } from './TextStyleProperties';
import { propertiesDefinition, stylePropertiesDefinition } from './textProperties';
import { MarkdownParser } from '../../commonComponents/Markdown/MarkdownParser';
import { ArrivingText, arrivalUnit } from './textArrival';
import { whatsAppToMarkdown } from './whatsAppFormat';
import { findPropertyDefinitions } from '../util/lazyStylePropertyUtil';

function Text(props: Readonly<ComponentProps>) {
	const {
		pageDefinition: { translations },
		definition,
		locationHistory,
		context,
	} = props;
	const pageExtractor = PageStoreExtractor.getForContext(context.pageName);
	const urlExtractor = UrlDetailsExtractor.getForContext(context.pageName);
	const {
		properties: {
			text: originalTextObj,
			textContainer,
			textType,
			processNewLine,
			stringFormat,
			textLength,
			minFractionDigits,
			maxFractionDigits,
			textColor,
			designType,
			removeToolTip,
			tooltip,
			textSuffix,
			textPrefix,
			luxonFormat,
			announce,
			imageLightbox,
			...arrival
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
	const [hover, setHover] = useState(false);
	const styleProperties = processComponentStylePseudoClasses(
		props.pageDefinition,
		{ hover },
		stylePropertiesWithPseudoStates,
	);

	const hoverTrue = useCallback(() => setHover(true), [stylePropertiesWithPseudoStates]);
	const hoverFalse = useCallback(() => setHover(false), [stylePropertiesWithPseudoStates]);

	const textProp = definition.properties?.text as ComponentProperty<any>;

	// The echo of the text as a hover tooltip lives on the element only while the mouse
	// is over it (see hoverTitle below). These keep it current if the text changes
	// during that hover, e.g. a running timer.
	const compRef = useRef<HTMLDivElement>(null);
	const hoverTitleRef = useRef<{ hovering: boolean; value: any; hasStatic: boolean }>({
		hovering: false,
		value: undefined,
		hasStatic: false,
	});
	useEffect(() => {
		const el = compRef.current;
		const { hovering, value, hasStatic } = hoverTitleRef.current;
		// A static title belongs to React; only the hover echo is managed here.
		if (!el || !hovering || hasStatic) return;
		setHoverTitle(el, value);
	});

	const [changed, setChanged] = useState<number>(Date.now());
	useEffect(() => {
		if (
			typeof originalTextObj !== 'object' ||
			(!textProp?.location?.value && !textProp?.location?.expression)
		)
			return;

		return addListenerAndCallImmediatelyWithChildrenActivity(
			pageExtractor.getPageName(),
			() => {
				setChanged(Date.now());
			},
			(textProp.location.value ?? textProp.location.expression)!,
		);
	}, [originalTextObj, textProp?.value, textProp?.location?.value]);

	const text =
		typeof originalTextObj === 'object'
			? JSON.stringify(originalTextObj, undefined, 2)
			: originalTextObj;

	let translatedText = getTranslations(text, translations);
	let originalText = translatedText;

	if (textType === 'MD' || textType === 'WA') {
		return (
			<div
				className={`comp compText _textMarkdown ${textType === 'WA' ? '_textWhatsApp' : ''} ${textColor}`}
				style={styleProperties.comp ?? {}}
			>
				<HelperComponent context={props.context} definition={definition} />
				<MarkdownParser
					componentKey={definition.key}
					text={
						textType === 'WA'
							? whatsAppToMarkdown(String(translatedText ?? ''))
							: (translatedText ?? '')
					}
					styles={styleProperties}
					imageLightbox={!!imageLightbox}
				/>
			</div>
		);
	}

	let numberFormattingOptions: any = {};

	if (typeof minFractionDigits === 'number' || typeof maxFractionDigits === 'number') {
		let min = minFractionDigits ?? maxFractionDigits!;
		let max = maxFractionDigits ?? minFractionDigits!;
		if (min > max) min = max;
		numberFormattingOptions = {
			minimumFractionDigits: min,
			maximumFractionDigits: max,
		};
	}

	if (luxonFormat) numberFormattingOptions.luxonFormat = luxonFormat;

	// luxon is fetched for the texts that use it, and the render waits here until it is in. The
	// boundary in TextComponent, below, keeps that wait to this one text.
	if (stringFormat === 'LUXON_FORMAT' && translatedText && !dateLibrary()) use(loadDateLibrary());

	if (stringFormat !== 'STRING' && translatedText) {
		translatedText = formatString(translatedText, stringFormat, numberFormattingOptions);
	}

	let truncated = false;
	if (textLength && translatedText) {
		let finTextLength = textLength - 3;
		if (finTextLength < 3) finTextLength = 3;
		const ellipsis = finTextLength === 3 ? '' : '...';
		truncated = translatedText.length > finTextLength;
		translatedText = truncated
			? translatedText.substring(0, finTextLength) + ellipsis
			: translatedText;
	}

	let comps: React.ReactNode[] = [];
	const subcomp = <SubHelperComponent definition={props.definition} subComponentName="text" />;
	if (translatedText !== undefined) {
		if (processNewLine) {
			comps = translatedText
				?.split('\n')
				.flatMap((e, i, a) =>
					i + 1 === a.length ? [e] : [e, <br key={e + '_' + i}></br>],
				);
			if (textPrefix) comps.unshift(textPrefix);
			if (textSuffix) comps.push(textSuffix);
		} else {
			if (textPrefix) translatedText = textPrefix + translatedText;
			if (textSuffix) translatedText = translatedText + textSuffix;
			comps = [subcomp, translatedText];
		}
	}

	const onMouseEnter = stylePropertiesWithPseudoStates?.hover ? hoverTrue : undefined;
	const onMouseLeave = stylePropertiesWithPseudoStates?.hover ? hoverFalse : undefined;

	const tagProps = {
		onMouseEnter,
		onMouseLeave,
		style: styleProperties.text ?? {},
		className: '_textContainer',
	};
	const plainText = comps.filter(e => typeof e === 'string' || typeof e === 'number');
	const arrivingText = processNewLine
		? plainText.join('\n')
		: plainText.join('').replace(/\s+/g, ' ');
	let comp = arrivalUnit(arrival.arrivalBy, arrivingText) ? (
		<ArrivingText
			tag={textContainer.toLowerCase()}
			tagProps={tagProps}
			text={arrivingText}
			arrival={arrival}
		>
			{comps}
		</ArrivingText>
	) : (
		React.createElement(textContainer.toLowerCase(), tagProps, ...comps)
	);
	// The title shows the full text on hover, so text cut short by Text Length or by an
	// ellipsis style can still be read. A title that only repeats the text inside is
	// also read out by screen readers, so every line was announced twice. So:
	// - an authored tooltip, or text cut by Text Length, stays a real title: it says
	//   something the visible text does not;
	// - the plain echo of the text is put on the element only while the mouse is over
	//   it, so sighted users get the same tooltip and the accessibility tree never
	//   carries the duplicate.
	let staticTitle: any = undefined;
	let hoverTitle: any = undefined;
	if (tooltip) staticTitle = getTranslations(tooltip, translations);
	else if (!removeToolTip) {
		if (truncated) staticTitle = originalText;
		else hoverTitle = originalText;
	}
	hoverTitleRef.current.value = hoverTitle;
	hoverTitleRef.current.hasStatic = !isEmptyTitle(staticTitle);

	return (
		<div
			ref={compRef}
			className={`comp compText ${textContainer} ${textColor}`}
			style={styleProperties.comp ?? {}}
			title={staticTitle}
			{...announceProps(announce)}
			onMouseEnter={e => {
				hoverTitleRef.current.hovering = true;
				if (!hoverTitleRef.current.hasStatic)
					setHoverTitle(e.currentTarget, hoverTitleRef.current.value);
			}}
			onMouseLeave={e => {
				hoverTitleRef.current.hovering = false;
				if (!hoverTitleRef.current.hasStatic) e.currentTarget.removeAttribute('title');
			}}
		>
			{comp}
			<HelperComponent context={props.context} definition={definition} />
		</div>
	);
}

/**
 * A text in a luxon format gets a Suspense boundary of its own, so that waiting for luxon holds
 * back this text and not whichever boundary is above it. The choice is made from the definition
 * alone, so the server render and the browser build the same tree.
 */
function TextComponent(props: Readonly<ComponentProps>) {
	if (props.definition?.properties?.stringFormat?.value !== 'LUXON_FORMAT')
		return <Text {...props} />;
	return (
		<Suspense fallback={null}>
			<Text {...props} />
		</Suspense>
	);
}

// Opt-in live region: POLITE is a status message, ASSERTIVE an error. Anything else adds nothing.
export function announceProps(announce: string | undefined): Record<string, string> {
	if (announce === 'POLITE') return { role: 'status', 'aria-live': 'polite' };
	if (announce === 'ASSERTIVE') return { role: 'alert', 'aria-live': 'assertive' };
	return {};
}

function isEmptyTitle(value: any): boolean {
	return value === undefined || value === null || value === '';
}

function setHoverTitle(el: HTMLElement, value: any) {
	if (isEmptyTitle(value)) el.removeAttribute('title');
	else el.setAttribute('title', String(value));
}

const { textContainer, textColor } = findPropertyDefinitions(
	propertiesDefinition,
	'textContainer',
	'textColor',
);

const component: Component = {
	order: 2,
	name: 'Text',
	displayName: 'Text',
	description: 'Text component',
	component: TextComponent,
	propertyValidation: (props: ComponentPropertyDefinition): Array<string> => [],
	properties: propertiesDefinition,
	styleComponent: TextStyle,
	styleDefaults: styleDefaults,
	styleProperties: stylePropertiesDefinition,
	stylePseudoStates: ['hover'],
	defaultTemplate: {
		key: '',
		type: 'Text',
		name: 'Text',
		properties: { text: { value: 'Text' } },
	},
	sections: [
		{ name: 'Main', pageName: 'text' },
		{ name: 'Decorative', pageName: 'textDecorative' },
		{ name: 'Paragraph', pageName: 'textParagraph' },
	],
	tutorial: {
		demoVideo: 'api/files/static/file/SYSTEM/WhatsApp Media/just try/vid1.mp4',
		// demoVideo: 'https://www.youtube.com/watch?v=YSv3KNSUwWQ&ab_channel=FincityIndia',
		description:
			'The Text Component is used to display textual content within the webpage, like an html paragraph or heading tag. It supports formatting, color schemes, prefixes, suffixes, and SEO-friendly container types. ',
		youtubeLink: 'https://www.youtube.com/watch?v=YSv3KNSUwWQ&ab_channel=FincityIndia',
	},

	stylePropertiesForTheme: stylePropertiesForTheme,
	propertiesForTheme: [textContainer, textColor],
};

export default component;
