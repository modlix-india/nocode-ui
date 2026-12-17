import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
	addListenerAndCallImmediatelyWithChildrenActivity,
	getDataFromPath,
	getPathFromLocation,
	PageStoreExtractor,
	setData,
	UrlDetailsExtractor,
} from '../../../context/StoreContext';
import { ComponentProps } from '../../../types/common';
import { processComponentStylePseudoClasses } from '../../../util/styleProcessor';
import { HelperComponent } from '../../HelperComponents/HelperComponent';
import useDefinition from '../../util/useDefinition';
import { datasetFunctions } from '../datasetApi';
import { usePageEvents } from '../pageEvents';
import { defaultCatalogFunction, defaultRunFunction } from '../reportApi';
import { DatasetListDialog, dayOrderFor } from '../ui/Datasets';
import { GroupedDashboardView } from '../ui/GroupedDashboardView';
import type { WidgetAction } from '../ui/ReportWidgetView';
import { useCatalog, useTransport } from '../ui/hooks';
import { propertiesDefinition, stylePropertiesDefinition } from './dashboardProperties';

function isObject(v: unknown): v is Record<string, any> {
	return !!v && typeof v === 'object' && !Array.isArray(v);
}

export default function LazyDashboard(props: Readonly<ComponentProps>) {
	const { definition, locationHistory, context, pageDefinition } = props;
	const pageExtractor = PageStoreExtractor.getForContext(context.pageName);
	const urlExtractor = UrlDetailsExtractor.getForContext(context.pageName);
	const { properties = {}, stylePropertiesWithPseudoStates } = useDefinition(
		definition,
		propertiesDefinition,
		stylePropertiesDefinition,
		locationHistory,
		pageExtractor,
		urlExtractor,
	);
	const resolvedStyles = processComponentStylePseudoClasses(
		pageDefinition,
		{},
		stylePropertiesWithPseudoStates,
	);
	const ns = properties.appNamespace as string | undefined;
	const transport = useTransport(properties.useFixtures);
	// ADZ-2649: the binding path (when set) is told how many widgets are on the dashboard.
	const countPath = definition.bindingPath
		? getPathFromLocation(definition.bindingPath, locationHistory, pageExtractor)
		: undefined;
	const event = usePageEvents(props);
	const countEvent = properties.onCount as string | undefined;
	const onCount = useCallback(
		(n: number) => {
			if (countPath) setData(countPath, n, context.pageName);
			event(countEvent)?.();
		},
		[countPath, countEvent, event, context.pageName],
	);
	// ADZ-2716: a widget over a page fed source hands its button presses to the page: the press is written to
	// `actionPath` ({n, widget, action, row, href}, n counts the presses) and the page's onAction event runs.
	// The rows come from the page's store object (changes under it included, not only a new object).
	const hostDataPath = (properties.hostDataPath as string) || undefined;
	const [hostData, setHostData] = useState<any>(undefined);
	useEffect(() => {
		if (!hostDataPath) return;
		const read = () => {
			const v = getDataFromPath(hostDataPath, [], pageExtractor);
			// A new object each time, so the widgets draw again when something under the path changed.
			setHostData(isObject(v) ? { ...v } : v);
		};
		return addListenerAndCallImmediatelyWithChildrenActivity(
			context.pageName,
			read,
			hostDataPath,
		);
	}, [hostDataPath, context.pageName, pageExtractor]);
	const actionPath = (properties.actionPath as string) || undefined;
	const actionEvent = properties.onAction as string | undefined;
	const pressCount = useRef(0);
	const onAction = useCallback(
		(a: WidgetAction) => {
			pressCount.current += 1;
			if (actionPath) setData(actionPath, { ...a, n: pressCount.current }, context.pageName);
			event(actionEvent)?.();
		},
		[actionPath, actionEvent, event, context.pageName],
	);
	// ADZ-2656: Data > Your data (CSV files), as the ReportLibrary has it (off by default).
	const runFunction = (properties.runFunction as string) || defaultRunFunction(ns);
	const catalogFunction = (properties.catalogFunction as string) || defaultCatalogFunction(ns);
	const dataFns = properties.allowDataImport ? datasetFunctions(ns, runFunction) : undefined;
	const [showData, setShowData] = useState(false);
	const { catalog } = useCatalog(dataFns ? transport : undefined, catalogFunction);
	// `group` (CONTRACT 9); `name` is the P1a name of the same thing.
	const group = String(properties.group || properties.name || '').trim() || 'dashboard';
	return (
		<div className="comp compDashboard" style={resolvedStyles.comp ?? {}}>
			<HelperComponent context={context} definition={definition} />
			{dataFns && transport && showData ? (
				<DatasetListDialog
					transport={transport}
					fns={dataFns}
					dayOrder={dayOrderFor(catalog?.locale)}
					onClose={() => setShowData(false)}
				/>
			) : null}
			<GroupedDashboardView
				key={`${group}|${properties.mode ?? ''}`}
				transport={transport}
				catalogFunction={catalogFunction}
				runFunction={runFunction}
				appNamespace={ns}
				group={group}
				groups={properties.groups}
				showGroupManager={!!properties.showGroupManager}
				groupPagePath={(properties.groupPagePath as string) || undefined}
				editable={!!properties.editable}
				mode={properties.mode === 'library' ? 'library' : 'dashboard'}
				showFilters={properties.showFilters !== false}
				showExports={properties.showExports !== false}
				title={properties.title}
				sharedFilters={
					isObject(properties.sharedFilters) ? properties.sharedFilters : undefined
				}
				hideBar={!!properties.hideBar}
				command={isObject(properties.command) ? properties.command : undefined}
				onCount={countPath || countEvent ? onCount : undefined}
				hostData={hostDataPath ? hostData : undefined}
				onAction={actionPath || actionEvent ? onAction : undefined}
				compactLibrary={!!properties.compactLibrary}
				datasets={dataFns}
				onYourData={dataFns ? () => setShowData(true) : undefined}
			/>
		</div>
	);
}
