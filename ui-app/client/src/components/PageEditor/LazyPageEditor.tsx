import { deepEqual, duplicate } from '@fincity/kirun-js';
import axios from 'axios';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ComponentDefinitions from '..';
import { usedComponents } from '../../App/usedComponents';
import {
	LOCAL_STORE_PREFIX,
	PAGE_STORE_PREFIX,
	STORE_PATH_THEME_PATH,
	STORE_PREFIX,
} from '../../constants';
import { isDarkTheme } from '../../util/themeSelection';
import {
	addListenerAndCallImmediately,
	addListenerAndCallImmediatelyWithChildrenActivity,
	getDataFromPath,
	getPathFromLocation,
	PageStoreExtractor,
	setData,
	UrlDetailsExtractor,
} from '../../context/StoreContext';
import { ComponentProps, LocationHistory, PageDefinition } from '../../types/common';
import { allPaths } from '../../util/allPaths';
import { shortUUID } from '../../util/shortUUID';
import { processComponentStylePseudoClasses } from '../../util/styleProcessor';
import { HelperComponent } from '../HelperComponents/HelperComponent';
import { runEvent } from '../util/runEvent';
import useDefinition from '../util/useDefinition';
import CodeEditor from './components/CodeEditor';
import { ContextMenu, ContextMenuDetails } from './components/ContextMenu';
import PageEditorDebugWindow from './components/PageEditorDebugWindow';
import IssuePopup, { Issue } from './components/IssuePopup';
import DnDEditor from './editors/DnDEditor/DnDEditor';
import { toDraftMode } from '../Prompt/draftMode';
import { isSiteAgent, sidekickEndpointFor, useAppType } from './sidekickAgent';
import { rebaseLocalEdits, snapshotBaseline } from '../Prompt/openDrafts';
import { MASTER_FUNCTIONS } from './functions/masterFunctions';
import {
	PageOperations,
	removeUnreferenecedComponentDefinitions,
} from './functions/PageOperations';
import { propertiesDefinition, stylePropertiesDefinition } from './pageEditorProperties';
import { performanceMonitor } from './util/performanceMonitor';
import { updateMultipleComponentsInPageDefinition } from './util/targetedPageUpdate';
import { messageThrottler } from './util/messageThrottler';
import { DraftGrant, extendDraftToken, heartbeatDelay, mintDraftToken } from '../util/draftToken';

function savePersonalizationCurry(
	personalizationPath: string,
	pageName: string,
	onChangePersonalization: any,
	locationHistory: Array<LocationHistory>,
	pageDefinition: PageDefinition,
) {
	if (!onChangePersonalization) return (key: string, value: any) => {};
	let handle: any = -1;

	return (key: string, value: any) => {
		if (handle !== -1) clearTimeout(handle);

		setData(`${personalizationPath}.${key}`, value, pageName);
		handle = setTimeout(() => {
			(async () =>
				await runEvent(
					onChangePersonalization,
					'pageEditorSave',
					pageName,
					locationHistory,
					pageDefinition,
				))();
		}, 2000);
	};
}

export default function LazyPageEditor(props: Readonly<ComponentProps>) {
	// Performance monitoring: Start render measurement
	const renderStartTime = performanceMonitor.startRenderMeasure();

	const {
		definition,
		definition: { bindingPath, bindingPath2, bindingPath3, bindingPath4 },
		pageDefinition,
		locationHistory,
		context,
	} = props;
	const pageExtractor = PageStoreExtractor.getForContext(context.pageName);
	const urlExtractor = UrlDetailsExtractor.getForContext(context.pageName);
	const {
		key,
		stylePropertiesWithPseudoStates,
		properties: {
			logo,
			theme,
			onSave,
			onPublish,
			hasDraft,
			onVersions,
			onSavedVersions,
			onChangePersonalization,
			onDeletePersonalization,
			pagesData,
			currentPageId,
			dashboardPageName,
			dashboardPageMenuName,
			pagesPageMenuName,
			pagesPageUrl,
			formStorageUrl,
			settingsPageName,
			settingsPageMenuName,
			addnewPageName,
			editorType,
			sectionsListConnectionName,
			sectionsCategoryList,
			helpURL,
			defaultZoomPercentage,
			sidekickEnabled,
			sidekickAgentEndpoint,
			sidekickOpenFullPageName,
			sidekickDraftMode,
		} = {},
	} = useDefinition(
		definition,
		propertiesDefinition,
		stylePropertiesDefinition,
		locationHistory,
		pageExtractor,
		urlExtractor,
	);
	// binding path for the page definition to load
	const defPath = bindingPath
		? getPathFromLocation(bindingPath, locationHistory, pageExtractor)
		: undefined;

	// binding path for the editor's personalization.
	const personalizationPath = bindingPath2
		? getPathFromLocation(bindingPath2, locationHistory, pageExtractor)
		: undefined;

	// binding path for the application definition.
	const appPath = bindingPath3
		? getPathFromLocation(bindingPath3, locationHistory, pageExtractor)
		: undefined;

	// binding path for the theme definition.
	const themePath = bindingPath4
		? getPathFromLocation(bindingPath4, locationHistory, pageExtractor)
		: undefined;

	const resolvedStyles = processComponentStylePseudoClasses(
		props.pageDefinition,
		{},
		stylePropertiesWithPseudoStates,
	);

	const personalization = personalizationPath
		? (getDataFromPath(personalizationPath, locationHistory, pageExtractor) ?? {})
		: {};

	/**
	 * The editor's own chrome follows the APP's theme.
	 *
	 * It used to have its own light/dark toggle, persisted under
	 * `personalization.theme`. Now that the app has a theme switcher in its header
	 * that is one decision with two controls, and the editor's copy was the one
	 * that stuck: pick a dark app theme and the editor stayed light until you also
	 * found the toggle in here, and a stale `_dark` left the editor dark inside a
	 * light app forever. The toggle is gone from DnDTopBar and this reads the
	 * theme's own ground instead, so there is nothing left to get out of step.
	 *
	 * `theme` (the component property) is still the fallback for a page with no
	 * theme loaded at all, which is what it always was.
	 */
	const [localTheme, setLocalTheme] = useState(() =>
		isDarkTheme(getDataFromPath(STORE_PATH_THEME_PATH, [])) ? '_dark' : theme,
	);

	useEffect(
		() =>
			addListenerAndCallImmediately(
				undefined,
				(_, v) => setLocalTheme(isDarkTheme(v) ? '_dark' : '_light'),
				STORE_PATH_THEME_PATH,
			),
		[],
	);

	useEffect(() => {
		setData('Store.pageData._global.collapseMenu', true);
		usedComponents.using('KIRun Editor');
	}, []);

	// Utility function to recursively extract URLs matching the pattern
	const extractAiGenUrls = useCallback((obj: any, urls: Set<string>): void => {
		if (obj === null || obj === undefined) return;

		if (typeof obj === 'string') {
			// Match pattern: /api/files/static/file/SYSTEM/aiGen/<clientCode>/<fileName>
			const pattern = /\/api\/files\/static\/file\/SYSTEM\/aiGen\/[^/]+\/[^/]+/g;
			const matches = obj.match(pattern);
			if (matches) {
				matches.forEach(url => urls.add(url));
			}
			return;
		}

		if (Array.isArray(obj)) {
			obj.forEach(item => extractAiGenUrls(item, urls));
			return;
		}

		if (typeof obj === 'object') {
			Object.values(obj).forEach(value => extractAiGenUrls(value, urls));
		}
	}, []);

	// Function to replace URLs in the page definition
	const replaceUrls = useCallback((obj: any, urlMap: Map<string, string>): any => {
		if (obj === null || obj === undefined) return obj;

		if (typeof obj === 'string') {
			if (urlMap.has(obj)) {
				return urlMap.get(obj);
			}
			// Handle URLs that might be part of a larger string
			let result = obj;
			urlMap.forEach((newUrl, oldUrl) => {
				result = result.replace(oldUrl, newUrl);
			});
			return result;
		}

		if (Array.isArray(obj)) {
			return obj.map(item => replaceUrls(item, urlMap));
		}

		if (typeof obj === 'object') {
			const result: any = {};
			Object.keys(obj).forEach(key => {
				result[key] = replaceUrls(obj[key], urlMap);
			});
			return result;
		}

		return obj;
	}, []);

	// Function to save the page
	const saveFunction = useCallback(async () => {
		if (!onSave || !pageDefinition.eventFunctions?.[onSave]) return;

		let def = getDataFromPath(defPath, locationHistory, pageExtractor) as PageDefinition;
		if (!def) return;

		def = removeUnreferenecedComponentDefinitions(def);

		// Extract AI-generated image URLs
		const aiGenUrls = new Set<string>();
		extractAiGenUrls(def, aiGenUrls);

		// If there are AI-generated images, copy them to the client's page folder
		if (aiGenUrls.size > 0) {
			try {
				const currentPageDef = !defPath
					? undefined
					: (getDataFromPath(
							`${defPath}`,
							locationHistory,
							pageExtractor,
						) as PageDefinition);
				const pageName = currentPageDef?.name || context.pageName;
				const response = await axios.post<Array<{ url: string; name: string }>>(
					'/api/files/static/copyToClientPage',
					Array.from(aiGenUrls),
					{
						params: {
							pageName: pageName,
						},
						headers: {
							'Content-Type': 'application/json',
							Authorization: getDataFromPath(`${LOCAL_STORE_PREFIX}.AuthToken`, []),
						},
					},
				);

				// Create a map of old URLs to new URLs
				const urlMap = new Map<string, string>();
				aiGenUrls.forEach(oldUrl => {
					// Extract fileName from old URL
					const fileName = oldUrl.substring(oldUrl.lastIndexOf('/') + 1);
					// Find the corresponding new file detail
					const newFile = response.data.find(f => f.name === fileName);
					if (newFile && newFile.url) {
						urlMap.set(oldUrl, newFile.url);
					}
				});

				// Replace URLs in the page definition
				if (urlMap.size > 0) {
					def = replaceUrls(def, urlMap) as PageDefinition;
				}
			} catch (error) {
				console.error('Error copying AI-generated files:', error);
				// Continue with save even if copy fails
			}
		}

		setData(defPath!, def, pageExtractor.getPageName());
		if (def.id) syncedPageRef.current = { id: String(def.id), doc: snapshotBaseline(def) };

		(async () =>
			await runEvent(
				pageDefinition.eventFunctions[onSave],
				'pageEditorSave',
				context.pageName,
				locationHistory,
				pageDefinition,
			))();
	}, [
		onSave,
		extractAiGenUrls,
		replaceUrls,
		context.pageName,
		defPath,
		locationHistory,
		pageExtractor,
		pageDefinition,
	]);

	// Function to publish the page
	const publishFunction = useCallback(() => {
		if (!onPublish || !pageDefinition.eventFunctions?.[onPublish]) return;

		(async () =>
			await runEvent(
				pageDefinition.eventFunctions[onPublish],
				'pageEditorPublish',
				context.pageName,
				locationHistory,
				pageDefinition,
			))();
	}, [onPublish]);

	// Function to get the versions
	const versionsFunction = useCallback(() => {
		if (!onVersions || !pageDefinition.eventFunctions?.[onVersions]) return;

		(async () =>
			await runEvent(
				pageDefinition.eventFunctions[onVersions],
				'pageEditorVersions',
				context.pageName,
				locationHistory,
				pageDefinition,
			))();
	}, [onVersions]);

	// Function to get the versions
	const savedVersionsFunction = useCallback(() => {
		if (!onSavedVersions || !pageDefinition.eventFunctions?.[onSavedVersions]) return;

		(async () =>
			await runEvent(
				pageDefinition.eventFunctions[onSavedVersions],
				'pageEditorVersions',
				context.pageName,
				locationHistory,
				pageDefinition,
			))();
	}, [onSavedVersions]);

	// Clear the personalization
	const deletePersonalization = useCallback(() => {
		if (!onDeletePersonalization || !pageDefinition.eventFunctions?.[onDeletePersonalization])
			return;

		(async () =>
			await runEvent(
				pageDefinition.eventFunctions[onDeletePersonalization],
				onDeletePersonalization,
				context.pageName,
				locationHistory,
				pageDefinition,
			))();
	}, [onDeletePersonalization]);

	// Function to save the personalization
	const savePersonalization = useMemo(() => {
		if (!personalizationPath) return (key: string, value: any) => {};

		return savePersonalizationCurry(
			personalizationPath,
			context.pageName,
			pageDefinition.eventFunctions?.[onChangePersonalization],
			locationHistory,
			pageDefinition,
		);
	}, [
		personalizationPath,
		context.pageName,
		onChangePersonalization,
		locationHistory,
		pageDefinition,
	]);

	// Managing url and client code of the URL.
	const [url, setUrl] = useState<string>('');
	const [clientCode, setClientCode] = useState<string>('');

	const editPageDefinition = !defPath
		? undefined
		: (getDataFromPath(`${defPath}`, locationHistory, pageExtractor) as PageDefinition);

	// The page as the server last held it, as far as this editor knows: taken when a
	// page opens, on Save, and on every refetch after a sidekick write. Whatever the
	// canvas has beyond it is the user's unsaved work, which a refetch must keep.
	const syncedPageRef = useRef<{ id?: string; doc?: PageDefinition }>({});
	const editPageId = editPageDefinition?.id ? String(editPageDefinition.id) : undefined;
	useEffect(() => {
		if (editPageId && syncedPageRef.current.id !== editPageId)
			syncedPageRef.current = { id: editPageId, doc: snapshotBaseline(editPageDefinition) };
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [editPageId]);

	const appDefinition = getDataFromPath(appPath, locationHistory, pageExtractor);

	// The sidekick's agent: a website (security app type SITE) goes to the site
	// agent, everything else to the configured one (AppBuilder by default).
	const sidekickAppCode: string | undefined =
		appDefinition?.appCode ?? editPageDefinition?.appCode;
	const sidekickAppType = useAppType(sidekickAppCode, sidekickEnabled === true);
	const sidekickEndpoint = sidekickEndpointFor(
		sidekickAgentEndpoint ?? '/api/ai/appbuilder/chat',
		sidekickAppType,
	);
	// "Open in full page" carries the session to a page whose own chat is
	// configured on that page. A site agent session only opens on the site
	// agent's page, so outside SiteZump it is not offered rather than opening
	// a page that cannot find the chat.
	const sidekickFullPage =
		isSiteAgent(sidekickEndpoint) &&
		sidekickEndpoint !== (sidekickAgentEndpoint ?? '') &&
		pageDefinition?.appCode !== 'sitezump'
			? ''
			: (sidekickOpenFullPageName ?? '');

	// The origin the three canvases load from.
	//
	// undefined  still minting; the frames must not load yet, because one that
	//            boots before the grant exists renders the live app and, since the
	//            src never changes afterwards, stays live for the whole session.
	// ''         no grant: the mint was refused or failed. Falls back to the
	//            same-origin relative path, i.e. the live surface, which is what
	//            the editor did before any of this.
	// a host     the draft surface, for this app and whichever client is previewed.
	const [previewOrigin, setPreviewOrigin] = useState<string | undefined>(undefined);
	const previewAppCode = editPageDefinition?.appCode;

	useEffect(() => {
		if (!previewAppCode) return;

		let cancelled = false;
		let timer: any = null;
		let grant: DraftGrant | undefined;

		// Extend, never rotate. A new token value is a new hostname, which would
		// change the canvases' origin and reload all three, losing scroll position
		// and everything the previewed page holds in its own store. The grant dying
		// shortly after the last editor holding it closes is the property that
		// actually matters, and pushing the expiry forward gives that without
		// touching the URL.
		//
		// The grant is shared: the server hands every window of this user on this app
		// the same one, so several editors can be beating on one token. Harmless --
		// each beat writes the same absolute expiry, and the grant simply lives as
		// long as the last window open on it.
		//
		// The session token is read inside each call rather than captured here: this
		// loop outlives the access token, which is rotated (and the old value
		// revoked) every half hour or so.
		const beat = () => {
			timer = setTimeout(async () => {
				if (cancelled || !grant) return;
				const extended = await extendDraftToken(grant.token);
				if (cancelled) return;
				// A refused extension is not fatal on its own: the current grant is
				// still live until its own expiry, so keep beating against it and let
				// the next attempt succeed rather than dropping the canvas to live.
				if (extended) grant = extended;
				beat();
			}, heartbeatDelay(grant?.expiresAt));
		};

		(async () => {
			grant = await mintDraftToken(previewAppCode);
			if (cancelled) return;
			setPreviewOrigin(grant ? `https://${grant.host}` : '');
			if (grant) beat();
		})();

		return () => {
			cancelled = true;
			if (timer) clearTimeout(timer);
		};
	}, [previewAppCode]);

	/**
	 * A page with no root is given one.
	 *
	 * Every editing surface here attaches to `rootComponent`: the tree draws from it, a drop
	 * resolves against it, and `DnDNavigationBar` returns early without it. A page missing it
	 * therefore opens looking like a working editor in which nothing can be added, with no
	 * error and nothing to click.
	 *
	 * Pages are supposed to arrive with one — the New view seeds it — but a page created
	 * before that seed existed, or through any other caller that posts a bare document, has
	 * none, and `/api/ui/pages` accepts such a document happily. This is the same repair the
	 * editor already performs when somebody deletes the root component
	 * (`PageOperations.deleteComponent`), applied to the case where there never was one.
	 *
	 * It only writes to the store. The page is not saved from here: the user has opened an
	 * empty page and is about to put something on it, and saving on their behalf would put a
	 * version in the history that they did not ask for.
	 */
	useEffect(() => {
		if (!defPath || !editPageDefinition) return;

		const root = editPageDefinition.rootComponent;
		if (root && editPageDefinition.componentDefinition?.[root]) return;

		const key = shortUUID();
		setData(
			defPath,
			{
				...editPageDefinition,
				rootComponent: key,
				componentDefinition: {
					// Anything else the definition carried is kept. A page can have a
					// componentDefinition and still name no root — a definition that lost its
					// root to a bad merge is not a reason to throw away the rest of the tree.
					...(editPageDefinition.componentDefinition ?? {}),
					[key]: { key, name: 'Page Grid', type: 'Grid' },
				},
				eventFunctions: editPageDefinition.eventFunctions ?? {},
			},
			pageExtractor.getPageName(),
		);
	}, [defPath, editPageDefinition, pageExtractor]);

	useEffect(() => {
		if (!editPageDefinition || !personalization) {
			setUrl('');
			setClientCode('');
			return;
		}

		// Remembered only if there is actually a url remembered. The record can
		// exist carrying just a clientCode -- `urlChange` writes the two keys
		// separately -- and taking the branch on the record's mere presence then set
		// the url to undefined AND returned before building the default, leaving the
		// URL bar permanently blank for that page.
		const left = personalization?.pageLeftAt?.[editPageDefinition.name];
		if (left?.url) {
			setUrl(left.url);
			setClientCode(left.clientCode);
			return;
		}

		setClientCode(appDefinition?.clientCode ?? editPageDefinition.clientCode);
		setUrl(
			`/${editPageDefinition.appCode}/${
				clientCode === ''
					? (editPageDefinition?.clientCode ?? appDefinition?.clientCode)
					: clientCode
			}/page/${editPageDefinition.name}`,
		);
		setClientCode(appDefinition?.clientCode ?? editPageDefinition.clientCode);
	}, [personalization, editPageDefinition, appDefinition]);

	// Function to remember url for a client.
	const urlChange = useCallback(
		(v: string) => {
			setUrl(v ?? '');
			if (!personalizationPath || !editPageDefinition!.name) return;
			savePersonalization(`pageLeftAt.${editPageDefinition!.name}.url`, v);
			savePersonalization(
				`pageLeftAt.${editPageDefinition!.name}.clientCode`,
				clientCode === ''
					? (appDefinition?.clientCode ?? editPageDefinition!.clientCode)
					: clientCode,
			);
		},
		[setUrl, savePersonalization, editPageDefinition?.name, appDefinition?.clientCode],
	);

	const desktopRef = useRef<HTMLIFrameElement>(null);
	const tabletRef = useRef<HTMLIFrameElement>(null);
	const mobileRef = useRef<HTMLIFrameElement>(null);

	// To load iframe for the templates
	const [templateIFrame, setTemplateIFrame] = useState<HTMLIFrameElement | undefined>(undefined);
	const [selectedComponent, setSelectedComponentOriginal] = useState<string>('');
	const [selectedSubComponent, setSelectedSubComponentOriginal] = useState<string>('');
	const [issue, setIssue] = useState<Issue>();
	const [contextMenu, setContextMenu] = useState<ContextMenuDetails>();
	const [showCodeEditor, setShowCodeEditor] = useState<string | undefined>(undefined);
	const [generateFormOnComponentKey, setGenerateFormOnComponentKey] = useState<string>('');
	const [selectedComponentsList, setSelectedComponentsListOriginal] = useState<string[]>([]);

	// Debug viewer state
	const [debugMessages, setDebugMessages] = useState<Map<string, any[]>>(
		new Map([
			['desktop', []],
			['tablet', []],
			['mobile', []],
		]),
	);
	const [showDebugMenu, setShowDebugMenu] = useState<boolean>(false);

	// Set when a preview refuses a definition push because it has navigated to a
	// different page. The refusal is correct, but silence about it makes the
	// editor look broken: edits land in the store and then visibly do nothing.
	const [previewElsewhere, setPreviewElsewhere] = useState<string | null>(null);

	const setSelectedComponent = useCallback(
		(v: string) => {
			setSelectedComponentsListOriginal([v]);
			setSelectedComponentOriginal(v ?? '');
			setSelectedSubComponentOriginal('');
			if (!defPath) return;

			let pageDef = getDataFromPath(
				defPath,
				locationHistory,
				pageExtractor,
			) as PageDefinition;
			if (!pageDef?.componentDefinition?.[v]) return;

			const def = ComponentDefinitions.get(pageDef.componentDefinition[v].type);
			if (!def?.needShowInDesginMode) return;

			// Find components that need updates (those with showInDesign or the selected one)
			const componentsToUpdate: Array<{
				componentKey: string;
				updater: (componentDef: any) => void;
			}> = [];

			// Find all components that currently have showInDesign
			Object.values(pageDef.componentDefinition).forEach(e => {
				if (e.key === v) {
					// Add selected component to set showInDesign
					componentsToUpdate.push({
						componentKey: e.key,
						updater: componentDef => {
							if (!componentDef.properties) componentDef.properties = {};
							componentDef.properties.showInDesign = { value: true };
						},
					});
				} else if (e.properties?.showInDesign) {
					// Add components that need showInDesign removed
					componentsToUpdate.push({
						componentKey: e.key,
						updater: componentDef => {
							if (componentDef.properties?.showInDesign) {
								delete componentDef.properties.showInDesign;
							}
						},
					});
				}
			});

			// Use targeted update instead of full clone for better performance
			if (componentsToUpdate.length > 0) {
				pageDef = updateMultipleComponentsInPageDefinition(pageDef, componentsToUpdate);
				setData(defPath, pageDef, pageExtractor.getPageName());
			}
		},
		[
			setSelectedComponentOriginal,
			setSelectedSubComponentOriginal,
			defPath,
			locationHistory,
			pageExtractor,
		],
	);

	const setSelectedComponentList = useCallback(
		(v: string) => {
			setSelectedComponentOriginal(prev => {
				if (prev === '') return v;
				return prev;
			});
			setSelectedComponentsListOriginal(prevList => {
				const updatedList =
					prevList.indexOf(v) !== -1 ? prevList.filter(e => e !== v) : [...prevList, v];
				return updatedList;
			});
		},
		[setSelectedComponentsListOriginal],
	);

	// it will get called when we select sub component inside a component like 'text' inside 'Text' component
	const setSelectedSubComponent = useCallback(
		(key: string) => {
			if (key === '') {
				setSelectedComponent('');
				setSelectedSubComponentOriginal('');
				return;
			}

			const [componentKey] = key.split(':');

			setSelectedComponent(componentKey);
			setSelectedSubComponentOriginal(key);
		},
		[selectedComponent],
	);

	// Debug viewer handlers
	// Debug viewer - simply toggle the window
	const handleDebugButtonClick = useCallback(() => {
		setShowDebugMenu(prev => !prev);
	}, []);

	const handleClearAllDebug = useCallback(() => {
		setDebugMessages(
			new Map([
				['desktop', []],
				['tablet', []],
				['mobile', []],
			]),
		);
	}, []);

	const [styleSelectorPref, setStyleSelectorPref] = useState<any>({});

	// Create PageOperations once and update it via methods to avoid recreation
	const operationsRef = useRef<PageOperations | null>(null);
	const operations = useMemo(() => {
		if (!operationsRef.current) {
			operationsRef.current = new PageOperations(
				defPath,
				locationHistory,
				pageExtractor,
				setIssue,
				selectedComponent,
				selectedSubComponent,
				key => setSelectedComponent(key),
				styleSelectorPref,
				editorType,
			);
		}
		return operationsRef.current;
	}, [defPath, locationHistory, pageExtractor, setIssue, editorType]); // Only recreate if these change

	// Update PageOperations when frequently changing values change
	useEffect(() => {
		if (operationsRef.current) {
			operationsRef.current.updateSelectedComponent(selectedComponent);
		}
	}, [selectedComponent]);

	useEffect(() => {
		if (operationsRef.current) {
			operationsRef.current.updateSelectedSubComponent(selectedSubComponent);
		}
	}, [selectedSubComponent]);

	useEffect(() => {
		if (operationsRef.current) {
			operationsRef.current.updateStyleSelectorPref(styleSelectorPref);
		}
	}, [styleSelectorPref]);

	useEffect(() => {
		if (!defPath) return;
		return addListenerAndCallImmediatelyWithChildrenActivity(
			pageExtractor.getPageName(),
			(_, payload) => {
				performanceMonitor.trackStoreUpdate();
				// Measure postMessage payload size
				performanceMonitor.measurePostMessage('EDITOR_DEFINITION', payload, 'desktop');
				performanceMonitor.measurePostMessage('EDITOR_DEFINITION', payload, 'tablet');
				performanceMonitor.measurePostMessage('EDITOR_DEFINITION', payload, 'mobile');
				// Use throttled message sending instead of direct postMessage
				messageThrottler.scheduleMessage(
					'EDITOR_DEFINITION',
					'EDITOR_DEFINITION',
					payload,
					['desktop', 'tablet', 'mobile'],
					() => ({
						desktop: desktopRef.current,
						tablet: tabletRef.current,
						mobile: mobileRef.current,
					}),
				);
			},
			defPath,
		);
	}, [defPath]);

	// On changing the personalization, this effect sends to the iframe/slave.
	useEffect(() => {
		if (!personalizationPath) return;
		return addListenerAndCallImmediatelyWithChildrenActivity(
			pageExtractor.getPageName(),
			(_, payload) => {
				performanceMonitor.trackStoreUpdate();
				// Measure postMessage payload size
				performanceMonitor.measurePostMessage('EDITOR_PERSONALIZATION', payload, 'desktop');
				performanceMonitor.measurePostMessage('EDITOR_PERSONALIZATION', payload, 'tablet');
				performanceMonitor.measurePostMessage('EDITOR_PERSONALIZATION', payload, 'mobile');
				// Use throttled message sending instead of direct postMessage
				messageThrottler.scheduleMessage(
					'EDITOR_PERSONALIZATION',
					'EDITOR_PERSONALIZATION',
					payload,
					['desktop', 'tablet', 'mobile'],
					() => ({
						desktop: desktopRef.current,
						tablet: tabletRef.current,
						mobile: mobileRef.current,
					}),
				);
			},
			personalizationPath,
		);
	}, [personalizationPath]);

	// Push the theme to the canvas iframes, not only to the template one.
	//
	// The slave has always known how to apply a pushed theme (EDITOR_APP_THEME
	// sets Store.theme), which is how the ThemeEditor's preview works, but the
	// page editor only ever sent it to the component-template iframe. That was
	// survivable while nothing could change a theme from in here. It is not
	// survivable now: the sidekick can, that change saves immediately because a
	// theme is not something this screen can offer for review, and without this
	// the user asks for a colour, is told it is done, and watches nothing happen.
	useEffect(() => {
		if (!themePath) return;
		return addListenerAndCallImmediatelyWithChildrenActivity(
			pageExtractor.getPageName(),
			(_, payload) => {
				messageThrottler.scheduleMessage(
					'EDITOR_APP_THEME_PAGES',
					'EDITOR_APP_THEME',
					payload,
					['desktop', 'tablet', 'mobile'],
					() => ({
						desktop: desktopRef.current,
						tablet: tabletRef.current,
						mobile: mobileRef.current,
					}),
				);
			},
			themePath,
		);
	}, [themePath, pageExtractor]);

	// On app def change message to component template iframe.
	useEffect(() => {
		if (!appPath) return;
		const unListen = addListenerAndCallImmediatelyWithChildrenActivity(
			pageExtractor.getPageName(),
			(_, payload) => {
				if (!templateIFrame) return;

				// Use throttled message sending for template iframe
				messageThrottler.scheduleMessage(
					'EDITOR_APP_DEFINITION',
					'EDITOR_APP_DEFINITION',
					payload,
					['template'],
					() => ({
						template: templateIFrame,
					}),
				);
			},
			appPath,
		);

		const unlisten2 = themePath
			? addListenerAndCallImmediatelyWithChildrenActivity(
					pageExtractor.getPageName(),
					(_, payload) => {
						if (!templateIFrame) return;

						// Use throttled message sending for template iframe
						messageThrottler.scheduleMessage(
							'EDITOR_APP_THEME',
							'EDITOR_APP_THEME',
							payload,
							['template'],
							() => ({
								template: templateIFrame,
							}),
						);
					},
					themePath,
				)
			: undefined;

		function onMessageFromSlave(e: any) {
			const {
				data: { type },
			} = e;

			if (!type?.startsWith('SLAVE_') || !templateIFrame) return;

			// Only the template frame itself. Comparing the source window rather than
			// an origin string needs no allowlist and cannot be spoofed, and it
			// matters now that the canvases are on a different origin: without it,
			// any of them saying SLAVE_STARTED would push this app's definition into
			// the template frame, which renders a different app entirely.
			if (e.source !== templateIFrame.contentWindow) return;

			if (type === 'SLAVE_STARTED') {
				templateIFrame.contentWindow?.postMessage({
					type: 'EDITOR_TYPE',
					payload: { type: 'THEME_EDITOR' },
				});
				const msg = {
					type: 'EDITOR_APP_DEFINITION',
					payload: getDataFromPath(appPath, locationHistory, pageExtractor),
				};
				templateIFrame.contentWindow?.postMessage(msg);

				if (themePath) {
					const msg = {
						type: 'EDITOR_APP_THEME',
						payload: getDataFromPath(themePath, locationHistory, pageExtractor),
					};
					templateIFrame.contentWindow?.postMessage(msg);
				}
			}
		}

		if (templateIFrame) {
			window.addEventListener('message', onMessageFromSlave);
		}

		return () => {
			unListen();
			unlisten2?.();
			window.removeEventListener('message', onMessageFromSlave);
		};
	}, [appPath, themePath, templateIFrame]);

	// On changing the selection, this effect sends to the iframe/slave.
	useEffect(() => {
		if (!defPath) return;

		// Selection changes are small payloads, but still throttle for rapid updates
		messageThrottler.scheduleMessage(
			'EDITOR_SELECTION',
			'EDITOR_SELECTION',
			selectedComponentsList,
			['desktop', 'tablet', 'mobile'],
			() => ({
				desktop: desktopRef.current,
				tablet: tabletRef.current,
				mobile: mobileRef.current,
			}),
		);
	}, [selectedComponentsList]);

	// On changing the sub selection, this effect sends to the iframe/slave.
	useEffect(() => {
		if (!defPath) return;

		// Sub-selection changes are small payloads, but still throttle for rapid updates
		messageThrottler.scheduleMessage(
			'EDITOR_SUB_SELECTION',
			'EDITOR_SUB_SELECTION',
			selectedSubComponent,
			['desktop', 'tablet', 'mobile'],
			() => ({
				desktop: desktopRef.current,
				tablet: tabletRef.current,
				mobile: mobileRef.current,
			}),
		);
	}, [selectedSubComponent]);

	// The type of the editor should be sent to iframe/slave.
	// Use a single effect that runs when iframes are ready (refs don't need to be dependencies)
	useEffect(() => {
		// Small delay to ensure iframes are loaded
		const timer = setTimeout(() => {
			// '*' required: the no-target-origin overload defaults to '/', which
			// silently drops the message for a cross-origin frame. See the same
			// note in masterFunctions' SLAVE_STARTED handler.
			desktopRef.current?.contentWindow?.postMessage(
				{ type: 'EDITOR_TYPE', payload: { type: 'PAGE', screenType: 'desktop' } },
				'*',
			);
			tabletRef.current?.contentWindow?.postMessage(
				{ type: 'EDITOR_TYPE', payload: { type: 'PAGE', screenType: 'tablet' } },
				'*',
			);
			mobileRef.current?.contentWindow?.postMessage(
				{ type: 'EDITOR_TYPE', payload: { type: 'PAGE', screenType: 'mobile' } },
				'*',
			);
		}, 100);

		return () => clearTimeout(timer);
	}, []); // Empty deps - only run once on mount

	// This will be used to store slave store.
	const [slaveStore, setSlaveStore] = useState<{ desktop: any; tablet: any; mobile: any }>({
		desktop: {},
		tablet: {},
		mobile: {},
	});

	// Effect to listen to all the messages from the iframe/slave of the page iframes.
	// Use refs to avoid recreating listener on every render
	const editPageDefinitionRef = useRef(editPageDefinition);
	const defPathRef = useRef(defPath);
	const personalizationRef = useRef(personalization);
	const personalizationPathRef = useRef(personalizationPath);
	const selectedComponentRef = useRef(selectedComponent);
	const styleSelectorPrefRef = useRef(styleSelectorPref);

	// Update refs when values change
	useEffect(() => {
		editPageDefinitionRef.current = editPageDefinition;
		defPathRef.current = defPath;
		personalizationRef.current = personalization;
		personalizationPathRef.current = personalizationPath;
		selectedComponentRef.current = selectedComponent;
		styleSelectorPrefRef.current = styleSelectorPref;
	}, [
		editPageDefinition,
		defPath,
		personalization,
		personalizationPath,
		selectedComponent,
		styleSelectorPref,
	]);

	useEffect(() => {
		function onMessageFromSlave(e: any) {
			const {
				data: { type, payload, editorType, screenType },
			} = e;

			if (!type?.startsWith('SLAVE_')) return;

			// Only our own three canvases. This was implicit while they were
			// same-origin; they run on their own draft-edit hostname now, so any page
			// that can get a handle on this window could otherwise drive the editor.
			// Comparing the source WINDOW needs no origin allowlist and cannot be
			// spoofed.
			//
			// It also guards the throw below, which would let a stranger break the
			// editor by posting an unrecognised SLAVE_ type.
			if (
				e.source !== desktopRef.current?.contentWindow &&
				e.source !== tabletRef.current?.contentWindow &&
				e.source !== mobileRef.current?.contentWindow
			)
				return;

			if (!MASTER_FUNCTIONS.has(type)) throw Error('Unknown message from Slave : ' + type);

			if (editorType && editorType !== 'PAGE') return;

			// Use refs to get current values without recreating listener
			MASTER_FUNCTIONS.get(type)?.(
				{
					screenType,
					desktopIframe: desktopRef.current,
					tabletIframe: tabletRef.current,
					mobileIframe: mobileRef.current,
					editPageDefinition: editPageDefinitionRef.current,
					defPath: defPathRef.current,
					personalization: personalizationRef.current,
					personalizationPath: personalizationPathRef.current,
					selectedComponent: selectedComponentRef.current,
					styleSelectorPref: styleSelectorPrefRef.current,
					setStyleSelectorPref: setStyleSelectorPref,
					onSelectedComponentChange: (key, multi) =>
						multi ? setSelectedComponentList(key) : setSelectedComponent(key),
					onSelectedSubComponentChange: key => setSelectedSubComponent(key),
					operations: operationsRef.current!,
					onContextMenu: (m: ContextMenuDetails) => setContextMenu(m),
					onSlaveStore: (screenType: string, store: any) => {
						setSlaveStore(obj => ({
							...obj,
							[screenType]: {
								store,
								localStore: Object.entries(window.localStorage)
									.filter((e: [string, string]) => e[0].startsWith('designMode_'))
									.reduce((a, c: [string, string]) => {
										let key = c[0].substring('designMode_'.length);
										if (c[1].length && (c[1][0] === '[' || c[1][0] === '{')) {
											try {
												a[key] = JSON.parse(c[1]);
											} catch (e) {
												a[key] = c[1];
											}
										} else {
											a[key] = c[1];
										}
										return a;
									}, {} as any),
							},
						}));
					},
					onDefinitionIgnored: detail =>
						setPreviewElsewhere(detail?.showing ?? 'another page'),
					onDebugExecution: (msg: any) => {
						// Flatten executionLog to top level for easier access
						const flattenedMsg = {
							...msg.executionLog,
							executionLog: msg.executionLog, // Keep nested for DebugExecutionModal
							executionId: msg.executionId,
							screenType: msg.screenType,
							locationHistory: msg.locationHistory || [],
						};

						setDebugMessages(prev => {
							const updated = new Map(prev);
							const deviceMessages = updated.get(flattenedMsg.screenType) || [];

							// Check if execution with same ID already exists
							const existingIndex = deviceMessages.findIndex(
								m => m.executionId === flattenedMsg.executionId,
							);

							let newMessages;
							if (existingIndex !== -1) {
								// Update existing execution (replace with latest data which should have more complete logs)
								newMessages = [...deviceMessages];
								newMessages[existingIndex] = flattenedMsg;
							} else {
								// Add new execution at the beginning; cap retention so we don't hold many logs.
								newMessages = [flattenedMsg, ...deviceMessages].slice(0, 15);
							}

							updated.set(flattenedMsg.screenType, newMessages);
							return updated;
						});
					},
				},
				payload,
			);
		}

		window.addEventListener('message', onMessageFromSlave);
		return () => window.removeEventListener('message', onMessageFromSlave);
	}, []); // Empty deps - listener uses refs for current values

	// The sidekick reports every write that really did save. Only the page it has
	// open is held back for review; a theme or style is not something this screen
	// can show for approval, so those save outright and the canvas has to catch
	// up. A theme we can refetch into its bound path, which feeds the push above.
	// A style has no bound path here, so the honest option is to reload the
	// preview rather than leave it silently wrong.
	// A page write lands on whichever surface the agent named, and the canvas has
	// to follow it or the user is looking at a definition that no longer exists
	// anywhere. Refetching is the whole fix: the editor already reads the draft on
	// load, so it only ever had to be told to read it again.
	//
	// Coalesced, because one turn can write the page a dozen times and each fetch
	// pulls a definition that reaches 1.4MB and wakes every listener in the editor.
	const pageReloadTimer = useRef<any>(null);
	const reloadPageDefinition = useCallback(
		(pageId: string, draft: boolean) => {
			if (pageReloadTimer.current) clearTimeout(pageReloadTimer.current);
			pageReloadTimer.current = setTimeout(async () => {
				pageReloadTimer.current = null;
				try {
					const response = await axios.get(`/api/ui/pages/${pageId}`, {
						params: draft ? { draft: true } : undefined,
						headers: {
							Authorization: getDataFromPath(`${LOCAL_STORE_PREFIX}.AuthToken`, []),
						},
					});
					// The store write is what drives everything downstream: the canvas
					// iframes, the component tree and the undo stack all listen on
					// defPath, so the previous state stays reachable with Ctrl+Z.
					const remote = response.data;
					if (!remote || !defPath) return;
					// The server copy has the agent's change but not what the user did on
					// the canvas meanwhile; putting it up as-is threw that away (QA-0264).
					const local = getDataFromPath(defPath, locationHistory, pageExtractor);
					const synced = syncedPageRef.current;
					const base = synced.id === String(remote.id) ? synced.doc : undefined;
					const next = base ? rebaseLocalEdits(remote, local, base) : remote;
					syncedPageRef.current = { id: String(remote.id), doc: snapshotBaseline(remote) };
					setData(defPath, next, pageExtractor.getPageName());
				} catch (error) {
					console.error('Could not reload the page the sidekick changed:', error);
				}
			}, 250);
		},
		[defPath, locationHistory, pageExtractor],
	);

	useEffect(
		() => () => {
			if (pageReloadTimer.current) clearTimeout(pageReloadTimer.current);
		},
		[],
	);

	// The canvases used to be driven straight off the element --
	// `contentWindow.location.reload()`, `contentWindow.history.back()`. They run on
	// their own draft-edit hostname now, so that is cross-origin property access and
	// throws. Each frame does it to itself instead.
	const commandFrames = useCallback((type: string) => {
		for (const frame of [desktopRef.current, tabletRef.current, mobileRef.current])
			frame?.contentWindow?.postMessage({ type, payload: undefined }, '*');
	}, []);

	const handleObjectSaved = useCallback(
		(data: any) => {
			if (data?.kind === 'page') {
				// Only the page this editor has open. The agent is free to touch
				// others, and pulling one of those over the canvas would replace
				// what the user is working on with an unrelated document.
				const current: any = defPath
					? getDataFromPath(defPath, locationHistory, pageExtractor)
					: undefined;
				const pageId = String(data.id ?? '');
				if (!pageId || !current?.id || String(current.id) !== pageId) return;
				reloadPageDefinition(pageId, data.draft === true);
				return;
			}
			if (data?.kind === 'style') {
				commandFrames('EDITOR_RELOAD');
				return;
			}
			if (data?.kind !== 'theme' || !themePath) return;

			const current: any = getDataFromPath(themePath, locationHistory, pageExtractor);
			const themeId = data.id || current?.id;
			if (!themeId) return;

			// Same surface the write landed on, for the same reason the page refetch
			// above follows it: reading live after a drafted theme change pulls the
			// OLD theme onto the canvas, so the user watches their change undo itself.
			const themeDraft = data.draft === true;

			(async () => {
				try {
					const response = await axios.get(`/api/ui/themes/${themeId}`, {
						params: themeDraft ? { draft: true } : undefined,
						headers: {
							Authorization: getDataFromPath(`${LOCAL_STORE_PREFIX}.AuthToken`, []),
						},
					});
					if (response.data)
						setData(themePath, response.data, pageExtractor.getPageName());
				} catch (error) {
					console.error('Could not reload the theme the sidekick changed:', error);
				}
			})();
		},
		[themePath, defPath, locationHistory, pageExtractor, reloadPageDefinition],
	);

	const undoStackRef = useRef<Array<PageDefinition>>([]);
	const redoStackRef = useRef<Array<PageDefinition>>([]);
	const firstTimeRef = useRef<Array<PageDefinition>>([]);
	const latestVersion = useRef<number>(0);

	// Monitor undo/redo stack sizes periodically
	useEffect(() => {
		const interval = setInterval(() => {
			performanceMonitor.measureUndoStack(undoStackRef.current, 'undo');
			performanceMonitor.measureUndoStack(redoStackRef.current, 'redo');
		}, 5000); // Check every 5 seconds

		return () => clearInterval(interval);
	}, []);

	// Cleanup: Flush all pending messages on unmount
	useEffect(() => {
		return () => {
			messageThrottler.flushAll(() => ({
				desktop: desktopRef.current,
				tablet: tabletRef.current,
				mobile: mobileRef.current,
				template: templateIFrame,
			}));
		};
	}, []);

	const storePaths = useMemo<Set<string>>(
		() =>
			allPaths(
				STORE_PREFIX,
				(slaveStore?.desktop ?? slaveStore?.tablet ?? slaveStore?.mobile)?.store,
				allPaths(
					LOCAL_STORE_PREFIX,
					(slaveStore?.desktop ?? slaveStore?.tablet ?? slaveStore?.mobile)?.localStore,
					allPaths(
						PAGE_STORE_PREFIX,
						(slaveStore?.desktop ?? slaveStore?.tablet ?? slaveStore?.mobile)?.store
							?.pageData?.[editPageDefinition?.name ?? ''],
					),
				),
			),
		[slaveStore],
	);

	useEffect(() => {
		if (!defPath) return;
		const removeListener = addListenerAndCallImmediately(
			pageExtractor.getPageName(),
			(_, v) => {
				if (!v?.id) return;

				try {
					removeListener();
				} catch (e) {}

				let i = 0,
					key = null;
				while ((key = window.localStorage.key(i++))) {
					if (key.indexOf(v.id) === -1) continue;
					break;
				}

				if (!key) return;

				const storagePage = JSON.parse(window.localStorage.getItem(key)!);
				if (deepEqual(v, storagePage)) return;

				setIssue({
					message: 'Editor was closed abruptly. Do you want to recover the page?',
					options: ['Yes', 'No'],
					defaultOption: 'Yes',
					callbackOnOption: {
						Yes: () => {
							setData(defPath, storagePage, pageExtractor.getPageName());
							window.localStorage.removeItem(key);
						},
					},
				});
			},
			defPath,
		);

		return removeListener;
	}, [defPath, setIssue]);

	if (personalizationPath && !personalization) {
		performanceMonitor.endRenderMeasure(renderStartTime, 'LazyPageEditor');
		return <></>;
	}

	// Performance monitoring: End render measurement
	performanceMonitor.endRenderMeasure(renderStartTime, 'LazyPageEditor');

	return (
		<div className={`comp compPageEditor ${localTheme}`} style={resolvedStyles.comp ?? {}}>
			<HelperComponent context={props.context} key={`${key}_hlp`} definition={definition} />
			{previewElsewhere && (
				<div className="_peStaleCanvasNotice">
					<i className="fa fa-triangle-exclamation" aria-hidden="true" />
					<span>
						The preview has navigated to <strong>{previewElsewhere}</strong>, so it is
						not showing your edits to this page. They are still here and still unsaved.
					</span>
					<button
						type="button"
						className="_peStaleCanvasAction"
						onClick={() => {
							setPreviewElsewhere(null);
							commandFrames('EDITOR_RELOAD');
						}}
					>
						Reload preview
					</button>
					<button
						type="button"
						className="_peStaleCanvasDismiss"
						title="Dismiss"
						onClick={() => setPreviewElsewhere(null)}
					>
						<i className="fa fa-xmark" aria-hidden="true" />
					</button>
				</div>
			)}
			<DnDEditor
				previewOrigin={previewOrigin}
				personalizationPath={personalizationPath}
				defPath={defPath}
				url={url}
				pageName={context.pageName}
				pageExtractor={pageExtractor}
				onSave={saveFunction}
				// Nothing to publish, no button. `hasDraft` is the host's answer,
				// and only an explicit false hides it, so a host that never sets
				// the property keeps the button it has always had.
				onPublish={onPublish && hasDraft !== false ? publishFunction : undefined}
				onChangePersonalization={savePersonalization}
				desktopIframe={desktopRef}
				tabletIframe={tabletRef}
				mobileIframe={mobileRef}
				templateIframeRef={(element: HTMLIFrameElement | undefined) =>
					setTemplateIFrame(element)
				}
				locationHistory={locationHistory}
				selectedComponent={selectedComponent}
				selectedComponentsList={selectedComponentsList}
				onSelectedComponentChanged={(key: string) => setSelectedComponent(key)}
				onSelectedComponentListChanged={(key: string) => setSelectedComponentList(key)}
				pageOperations={operations}
				onPageReload={() => {
					commandFrames('EDITOR_RELOAD');
					setSelectedComponent('');
					setSelectedSubComponent('');
				}}
				onPageBack={() => {
					commandFrames('EDITOR_HISTORY_BACK');
				}}
				onPageForward={() => {
					commandFrames('EDITOR_HISTORY_FORWARD');
				}}
				theme={localTheme}
				logo={logo}
				onUrlChange={urlChange}
				onDeletePersonalization={deletePersonalization}
				onContextMenu={(m: ContextMenuDetails) => setContextMenu(m)}
				onShowCodeEditor={evName => setShowCodeEditor(evName)}
				undoStackRef={undoStackRef}
				redoStackRef={redoStackRef}
				firstTimeRef={firstTimeRef}
				latestVersion={latestVersion}
				slaveStore={slaveStore}
				editPageName={editPageDefinition?.name}
				selectedSubComponent={selectedSubComponent}
				onSelectedSubComponentChanged={(key: string) => setSelectedSubComponent(key)}
				storePaths={storePaths}
				setStyleSelectorPref={setStyleSelectorPref}
				styleSelectorPref={styleSelectorPref}
				appPath={appPath}
				onVersions={onVersions ? versionsFunction : undefined}
				onSavedVersions={onSavedVersions ? savedVersionsFunction : undefined}
				pagesData={pagesData}
				currentPageId={currentPageId}
				settingsPageName={settingsPageName}
				settingsPageMenuName={settingsPageMenuName}
				dashboardPageName={dashboardPageName}
				dashboardPageMenuName={dashboardPageMenuName}
				pagesPageMenuName={pagesPageMenuName}
				pagesPageUrl={pagesPageUrl}
				addnewPageName={addnewPageName}
				editorType={editorType}
				sectionsListConnectionName={sectionsListConnectionName}
				sectionsCategoryList={sectionsCategoryList}
				helpURL={helpURL}
				defaultZoomPercentage={defaultZoomPercentage}
				onDebugButtonClick={handleDebugButtonClick}
				debugMessageCount={Math.max(
					debugMessages.get('desktop')?.length ?? 0,
					debugMessages.get('tablet')?.length ?? 0,
					debugMessages.get('mobile')?.length ?? 0,
				)}
				editorPageDefinition={pageDefinition}
				editorContext={context}
				appCode={appDefinition?.appCode ?? editPageDefinition?.appCode}
				// The page on the canvas, NOT `editorPageDefinition` above: that
				// one is the host page this editor is drawn on (appbuilder's
				// editPage), which is what the Prompt needs as ComponentProps and
				// is never what the user means by "this page".
				editedPageName={editPageDefinition?.name ?? ''}
				editedPageId={editPageDefinition?.id ?? ''}
				sidekickEnabled={sidekickEnabled === true}
				sidekickAgentEndpoint={sidekickEndpoint}
				sidekickOpenFullPageName={sidekickFullPage}
				sidekickDraftMode={toDraftMode(sidekickDraftMode)}
				onObjectSaved={handleObjectSaved}
			/>
			<CodeEditor
				showCodeEditor={showCodeEditor}
				onSetShowCodeEditor={funcName => setShowCodeEditor(funcName)}
				defPath={defPath}
				personalizationPath={personalizationPath}
				locationHistory={locationHistory}
				context={context}
				pageDefinition={pageDefinition}
				pageExtractor={pageExtractor}
				slaveStore={slaveStore}
				undoStackRef={undoStackRef}
				redoStackRef={redoStackRef}
				firstTimeRef={firstTimeRef}
				latestVersion={latestVersion}
				definition={definition}
				storePaths={storePaths}
				selectedSubComponent={selectedSubComponent}
				selectedComponent={selectedComponent}
				onSelectedSubComponentChanged={(key: string) => setSelectedSubComponent(key)}
				onSelectedComponentChanged={(key: string) => setSelectedComponent(key)}
			/>
			<IssuePopup
				issue={issue}
				personalizationPath={personalizationPath}
				pageExtractor={pageExtractor}
				onClearIssue={() => setIssue(undefined)}
			/>
			<ContextMenu
				menuDetails={contextMenu}
				personalizationPath={personalizationPath}
				pageExtractor={pageExtractor}
				onCloseContextmenu={() => {
					setContextMenu(undefined);
				}}
				pageOperations={operations}
				formStorageUrl={formStorageUrl}
				setClickedComponent={setGenerateFormOnComponentKey}
			/>
			{/* Debug Window */}
			{showDebugMenu && (
				<PageEditorDebugWindow
					executions={Array.from(debugMessages.values()).flat()}
					onClose={() => setShowDebugMenu(false)}
					onClearAll={handleClearAllDebug}
					slaveStore={slaveStore}
					editPageDefinition={editPageDefinition}
					savePersonalization={() => savePersonalization('test', 'test')}
					personalizationPath={personalizationPath}
				/>
			)}
		</div>
	);
}
