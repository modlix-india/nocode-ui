import { deepEqual, duplicate, isNullValue } from '@fincity/kirun-js';
import React, { useEffect, useState } from 'react';
import { STORE_PREFIX } from '../../constants';
import {
	addListenerAndCallImmediately,
	addListenerWithChildrenActivity,
	getData,
	getDataFromPath,
	PageStoreExtractor,
	setData,
	UrlDetailsExtractor,
} from '../../context/StoreContext';
import {
	Component,
	ComponentPropertyDefinition,
	ComponentProps,
	LocationHistory,
	PageDefinition,
} from '../../types/common';
import { processComponentStylePseudoClasses } from '../../util/styleProcessor';
import Children from '../Children';
import { HelperComponent } from '../HelperComponents/HelperComponent';
import { rewriteCssUrls } from '../util/getSrcUrl';
import { IconHelper } from '../util/IconHelper';
import { runEvent } from '../util/runEvent';
import useDefinition from '../util/useDefinition';
import PageStyle from './PageStyle';
import pageHistory from './pageHistory';
import { pageLeaveWarning, pageLoadEnded, runPageLeaveEvent } from './pageLeave';
import { propertiesDefinition, stylePropertiesDefinition } from './pageProperties';
import { styleProperties, styleDefaults } from './pageStyleProperties';

function PageComponent(props: Readonly<ComponentProps>) {
	const {
		context,
		pageDefinition,
		definition = { key: 'PageWithNoDef', name: 'page', type: 'Page' },
		locationHistory,
	} = props;
	const { pageName } = context;

	const pageExtractor = PageStoreExtractor.getForContext(context.pageName);
	const urlExtractor = UrlDetailsExtractor.getForContext(context.pageName);
	const { stylePropertiesWithPseudoStates } = useDefinition(
		definition,
		propertiesDefinition,
		stylePropertiesDefinition,
		locationHistory,
		pageExtractor,
		urlExtractor,
	);

	const [, setLastChanged] = useState<number>(Date.now());

	useEffect(
		() =>
			addListenerWithChildrenActivity(
				pageExtractor.getPageName(),
				() => setLastChanged(Date.now()),
				`Store.validationTriggers.${pageName}`,
			),
		[],
	);

	useEffect(() => {
		// the first call is the arrival; later calls are another address of this same page
		let arrived = false;
		let leaving = 0;
		return addListenerAndCallImmediately(
			pageExtractor.getPageName(),
			(_, value) => {
				const wasHere = arrived;
				arrived = true;
				const v = duplicate(value);
				if (isNullValue(v?.pageName)) {
					v.pageName = getDataFromPath(
						`${STORE_PREFIX}.application.properties.defaultPage`,
						[],
					);
				}

				if (v.pageName !== pageName) return;

				let firstTime = true;
				let sameAsExisting = false;
				if (pageHistory[pageName]) {
					firstTime = false;
					if (deepEqual(v, pageHistory[pageName])) {
						sameAsExisting = true;
					}
				}

				let makeCall = true;
				let clearStore = false;

				const {
					name,
					eventFunctions = {},
					properties: {
						onLoadEvent = undefined,
						onLeaveEvent = undefined,
						loadStrategy = 'default',
					} = {},
				} = pageDefinition;

				pageHistory[name] = v;

				const runningPath = `Store.functionExecutions.${pageName}.pageOnLoad.isRunning`;
				const isRunning = !!getDataFromPath(runningPath, []);

				if (!firstTime) {
					makeCall = false;
					// The same url firing again while its onLoad is still running is the same
					// visit (a re-mount, as in the editor preview), not a reload. Clearing the
					// store here would drop what the running onLoad already set, and the guard
					// below would not run it again.
					if (
						(loadStrategy !== 'default' && !(sameAsExisting && isRunning)) ||
						!sameAsExisting
					) {
						clearStore = true;
						makeCall = true;
					}
				}

				const load = () => {
					if (clearStore) setData(`${STORE_PREFIX}.pageData.${pageName}`, {});
					if (
						makeCall &&
						!isNullValue(onLoadEvent) &&
						!isNullValue(eventFunctions[onLoadEvent!])
					) {
						// read again: a load that was running may have been waited for
						if (!getDataFromPath(runningPath, [])) {
							(async () =>
								await runEvent(
									eventFunctions[onLoadEvent!],
									'pageOnLoad',
									pageName,
									locationHistory,
									pageDefinition,
								))();
						}
					}
				};

				// Opt-in onLeaveEvent: another address of this page leaves the one shown, so the
				// leave event runs on the old store before it is cleared for the new address.
				// While the shown address is still loading, that On Load ends first: clearing under it
				// leaves the page without its first values, and the leave event would see (and may
				// save) a half loaded record.
				if (clearStore && wasHere && !isNullValue(onLeaveEvent)) {
					(async () => {
						const mine = ++leaving;
						await pageLoadEnded(pageName);
						if (mine !== leaving) return; // gone on to yet another address
						await runPageLeaveEvent(pageName, pageDefinition, locationHistory);
						if (mine === leaving) load();
					})();
					return;
				}
				load();
			},
			`${STORE_PREFIX}.urlDetails`,
		);
	}, [
		pageDefinition === undefined,
		pageExtractor.getPageName(),
		pageName,
		locationHistory.length,
	]);

	// Opt-in onLeaveEvent: leaving for another page runs it (the page store stays until a next visit).
	const leaveRef = React.useRef<
		Record<string, { pageDefinition: PageDefinition; locationHistory: Array<LocationHistory> }>
	>({});
	if (pageDefinition?.name && pageDefinition.name === pageName)
		leaveRef.current[pageName] = { pageDefinition, locationHistory };
	useEffect(() => {
		const name = pageName;
		return () => {
			const left = leaveRef.current[name];
			if (left?.pageDefinition?.properties?.onLeaveEvent)
				runPageLeaveEvent(name, left.pageDefinition, left.locationHistory);
		};
	}, [pageName]);

	// Opt-in leaveWarningPath: the browser asks before a reload or close while the value is truthy.
	const leaveWarningPath = pageDefinition?.properties?.leaveWarningPath;
	useEffect(() => {
		if (!leaveWarningPath || typeof window === 'undefined') return;
		const onBeforeUnload = pageLeaveWarning(pageName, leaveWarningPath);
		window.addEventListener('beforeunload', onBeforeUnload);
		return () => window.removeEventListener('beforeunload', onBeforeUnload);
	}, [pageName, leaveWarningPath]);

	const styleText = React.useMemo(() => {
		if (!pageDefinition?.properties?.classes) return '';

		const fullStyle = Object.values(pageDefinition?.properties?.classes)
			.filter(e => e.selector?.indexOf('@') !== -1)
			.map(e => {
				const txt = `${e.selector} { ${e.style} }`;
				if (!e.mediaQuery) return txt;
				return `${e.mediaQuery} { ${txt} }`;
			})
			.join('\n');

		return rewriteCssUrls(fullStyle);
	}, [pageDefinition?.properties?.classes]);

	const resolvedStyles = processComponentStylePseudoClasses(
		props.pageDefinition,
		{},
		stylePropertiesWithPseudoStates,
	);

	if (context.level >= 2 || (context.level > 0 && pageName === context.shellPageName)) {
		return (
			<div className="comp compPage _blockPageRendering" style={resolvedStyles?.comp ?? {}}>
				<HelperComponent context={props.context} definition={definition} />
				<style>{styleText}</style>
				Design Mode
			</div>
		);
	}

	return (
		<div className="comp compPage" style={resolvedStyles?.comp ?? {}}>
			<HelperComponent context={props.context} definition={definition} />
			<style>{styleText}</style>
			<Children
				pageDefinition={pageDefinition}
				renderableChildren={{
					[pageDefinition.rootComponent]: true,
				}}
				context={context}
				locationHistory={locationHistory}
			/>
		</div>
	);
}

const component: Component = {
	name: 'Page',
	displayName: 'Page',
	description: 'Page component',
	isHidden: false,
	component: PageComponent,
	styleProperties: stylePropertiesDefinition,
	propertyValidation: (props: ComponentPropertyDefinition): Array<string> => [],
	properties: propertiesDefinition,
	styleComponent: PageStyle,
	styleDefaults: styleDefaults,
	stylePropertiesForTheme: styleProperties,
};

export default component;
