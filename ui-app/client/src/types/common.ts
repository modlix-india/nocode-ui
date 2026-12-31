import { Schema } from '@fincity/kirun-js';
import { Validation } from './validation';
import { PageStoreExtractor } from '../context/StoreContext';

export interface ComponentProperty<T> {
	value?: T;
	location?: DataLocation;
	overrideValue?: T;
	backupExpression?: string;
}

export interface ComponentMultiProperty<T> {
	[key: string]: {
		key: string;
		order?: number;
		property: ComponentProperty<T>;
	};
}

export interface DataLocation {
	type: 'EXPRESSION' | 'VALUE';
	value?: string;
	expression?: string;
}

export interface Translations {
	[key: string]: {
		[key: string]: string;
	};
}

export interface RenderContext {
	pageName: string;
	isReadonly?: boolean;
	formKey?: Array<string>;
	showValidationMessages?: boolean;
	table?: any;
	disableSelection?: boolean;
	level: number;
	menuLevel?: number;
	shellPageName: string;
}

export enum ComponentPropertyDataPathType {
	ARRAY_OF_PRIMITIVES,
	ARRAY_OF_OBJECTS,
	ARRAY_OF_ARRAYS,
	OBJECT_OF_PRMITIVES,
	OBJECT_OF_OBJECTS,
	OBJECT_OF_ARRAYS,
}

export enum ComponentPropertyEditor {
	DATA_LOCATION,
	TRANSLATABLE_PROP,
	ICON,
	VALIDATION,
	ENUM,
	PAGE_SELECTOR,
	COMPONENT_SELECTOR,
	EVENT_SELECTOR,
	LAYOUT,
	BACKGROUND,
	STYLE_SELECTOR,
	THEME_SELECTOR,
	IMAGE,
	SCHEMA,
	LARGE_TEXT,
	ANIMATION,
	ANIMATIONOBSERVER,
	COLOR_PICKER,
	SECTION_PROPERTIES_EDITOR,
	TEXT_EDITOR,
	SVG,
	SHORTCUT_KEY,
	/**
	 * A bounded numeric property: slider plus number box, driven by the min,
	 * max and step on the property definition.
	 *
	 * APPEND ONLY, like every member above it. This enum is numeric and
	 * unannotated, so its members are stored as ordinals; inserting one in the
	 * middle renumbers everything after it and silently repoints the editor for
	 * every page definition already saved in Mongo.
	 */
	NUMBER_SLIDER,
	/**
	 * A visual picker for a scene preset: one card per option, each showing a
	 * still rendered from the preset itself. Append only, as above.
	 */
	SCENE_PRESET,
	/**
	 * A whole three.js SceneDocument, edited in the Scene Editor modal.
	 * Append only, as above.
	 */
	THREE_SCENE,
}

export enum ComponentPropertyGroup {
	BASIC = 'BASIC',
	DATA = 'DATA',
	EVENTS = 'EVENTS',
	ADVANCED = 'ADVANCED',
	COMMON = 'COMMON',
	VALIDATION = 'VALIDATION',
	SEO = 'SEO',
}

export interface ComponentENUM {
	name: string;
	displayName: string;
	description?: string;
}

export interface ComponentPropertyDefinition {
	name: string;
	displayName: string;
	description?: string;
	schema: Schema;
	editor?: ComponentPropertyEditor;
	translatable?: boolean;
	group?: ComponentPropertyGroup;
	multiValued?: boolean;
	enumValues?: Array<ComponentENUM>;
	notImplemented?: boolean;
	defaultValue?: any;
	displayOrder?: number;
	hide?: boolean;
	/**
	 * Bounds for a numeric property. Read by the NUMBER_SLIDER editor, and
	 * worth setting even without it: they are the only place the legal range
	 * of a number is written down for whoever fills the property in.
	 */
	min?: number;
	max?: number;
	step?: number;
	validationList?: Array<{
		name: string;
		displayName?: string;
		fields?: Array<ComponentPropertyDefinition>;
	}>;
}

export interface ComponentStylePropertyGroupDefinition {
	name: string;
	type: string;
	displayName: string;
	description: string;
	target: Array<string>;
	prefix?: string;
	displayOrder?: number;
	advanced?: Array<string>;
}

export interface ComponentStylePropertyDefinition {
	[key: string]: Array<string>;
}

export interface ComponentStyleSubComponentDefinition {
	name: string;
	displayName: string;
	description?: string;
	icon?: string | React.ReactNode;
	mainComponent?: boolean;
}

export interface Section {
	name: string;
	pageName: string;
}

export interface Tutorial {
	demoVideo?: string;
	description?: string;
	youtubeLink?: string;
}

export interface Component {
	name: string;
	order?: number;
	displayName: string;
	description: string;
	component: React.ElementType;
	styleComponent?: React.ElementType;
	propertyValidation: (props: any) => Array<string>;
	properties: Array<ComponentPropertyDefinition>;
	styleProperties?: ComponentStylePropertyDefinition;
	stylePseudoStates?: Array<string>;
	styleDefaults: Map<string, string>;
	allowedChildrenType?: Map<string, number>;
	parentType?: string;
	isHidden?: boolean;
	defaultTemplate?: ComponentDefinition;
	bindingPaths?: {
		bindingPath?: { name: string };
		bindingPath2?: { name: string };
		bindingPath3?: { name: string };
		bindingPath4?: { name: string };
		bindingPath5?: { name: string };
		bindingPath6?: { name: string };
		bindingPath7?: { name: string };
		bindingPath8?: { name: string };
		bindingPath9?: { name: string };
		bindingPath10?: { name: string };
	};
	sections?: Array<Section>;
	needShowInDesginMode?: boolean;
	validations?: {
		[name: string]: (
			validation: any,
			value: any,
			def: ComponentDefinition,
			locationHistory: Array<LocationHistory>,
			pageExtractor: PageStoreExtractor,
		) => Array<string>;
	};
	propertiesForTheme?: Array<ComponentPropertyDefinition>;
	stylePropertiesForTheme: Array<StylePropertyDefinition>;
	externalStylePropsForThemeJson?: boolean;
	tutorial?: Tutorial;
}

export enum StyleResolution {
	ALL = 'ALL',
	WIDE_SCREEN = 'WIDE_SCREEN',
	DESKTOP_SCREEN = 'DESKTOP_SCREEN',
	TABLET_LANDSCAPE_SCREEN = 'TABLET_LANDSCAPE_SCREEN',
	TABLET_POTRAIT_SCREEN = 'TABLET_POTRAIT_SCREEN',
	MOBILE_LANDSCAPE_SCREEN = 'MOBILE_LANDSCAPE_SCREEN',
	MOBILE_POTRAIT_SCREEN = 'MOBILE_POTRAIT_SCREEN',
	DESKTOP_SCREEN_ONLY = 'DESKTOP_SCREEN_ONLY',
	TABLET_LANDSCAPE_SCREEN_ONLY = 'TABLET_LANDSCAPE_SCREEN_ONLY',
	TABLET_POTRAIT_SCREEN_ONLY = 'TABLET_POTRAIT_SCREEN_ONLY',
	MOBILE_LANDSCAPE_SCREEN_ONLY = 'MOBILE_LANDSCAPE_SCREEN_ONLY',
	MOBILE_POTRAIT_SCREEN_ONLY = 'MOBILE_POTRAIT_SCREEN_ONLY',
	DESKTOP_SCREEN_SMALL = 'DESKTOP_SCREEN_SMALL',
	TABLET_LANDSCAPE_SCREEN_SMALL = 'TABLET_LANDSCAPE_SCREEN_SMALL',
	TABLET_POTRAIT_SCREEN_SMALL = 'TABLET_POTRAIT_SCREEN_SMALL',
	MOBILE_LANDSCAPE_SCREEN_SMALL = 'MOBILE_LANDSCAPE_SCREEN_SMALL',
}

export interface StylePropertyDefinition {
	// Name
	n: string;
	// Display Name
	dn: string;
	// Group Name
	gn?: string;
	// Description
	de?: string;
	// Default Value is used when there is not value per select prop is given.
	dv?: string;
	// CSS Class Property Name
	cp?: string;
	// Selector
	sel?: string;
	// No Prefix
	np?: boolean;
	// Enum Values used to make this property only used in computation not while defining.
	evu?: Array<string>;
	// Property Values and combinations and variable names
	spv?: {
		[key: string]: string;
	};
}
export interface StyleGroupDefinition {
	name: string;
	displayName: string;
	description: string;
}

export interface StyleResolutionProperties {
	minWidth?: number;
	maxWidth?: number;
	name: string;
	displayName: string;
	description: string;
	order: number;
}

export interface EachComponentResolutionStyle {
	[key: string]: ComponentProperty<string>;
}

export interface ComponentResoltuions {
	[StyleResolution.ALL]?: EachComponentResolutionStyle;
	[StyleResolution.WIDE_SCREEN]?: EachComponentResolutionStyle;
	[StyleResolution.DESKTOP_SCREEN]?: EachComponentResolutionStyle;
	[StyleResolution.TABLET_LANDSCAPE_SCREEN]?: EachComponentResolutionStyle;
	[StyleResolution.TABLET_POTRAIT_SCREEN]?: EachComponentResolutionStyle;
	[StyleResolution.MOBILE_LANDSCAPE_SCREEN]?: EachComponentResolutionStyle;
	[StyleResolution.MOBILE_POTRAIT_SCREEN]?: EachComponentResolutionStyle;
	[StyleResolution.DESKTOP_SCREEN_ONLY]?: EachComponentResolutionStyle;
	[StyleResolution.TABLET_LANDSCAPE_SCREEN_ONLY]?: EachComponentResolutionStyle;
	[StyleResolution.TABLET_POTRAIT_SCREEN_ONLY]?: EachComponentResolutionStyle;
	[StyleResolution.MOBILE_LANDSCAPE_SCREEN_ONLY]?: EachComponentResolutionStyle;
	[StyleResolution.MOBILE_POTRAIT_SCREEN_ONLY]?: EachComponentResolutionStyle;
	[StyleResolution.DESKTOP_SCREEN_SMALL]?: EachComponentResolutionStyle;
	[StyleResolution.TABLET_LANDSCAPE_SCREEN_SMALL]?: EachComponentResolutionStyle;
	[StyleResolution.TABLET_POTRAIT_SCREEN_SMALL]?: EachComponentResolutionStyle;
	[StyleResolution.MOBILE_LANDSCAPE_SCREEN_SMALL]?: EachComponentResolutionStyle;
}

export interface EachComponentStyle {
	condition?: ComponentProperty<boolean>;
	conditionName?: string;
	pseudoState?: string;
	resolutions?: ComponentResoltuions;
}

export interface ComponentStyle {
	[key: string]: EachComponentStyle;
}

export interface ComponentDefinition {
	key: string;
	name: string;
	bindingPath?: DataLocation;
	bindingPath2?: DataLocation;
	bindingPath3?: DataLocation;
	bindingPath4?: DataLocation;
	bindingPath5?: DataLocation;
	bindingPath6?: DataLocation;
	bindingPath7?: DataLocation;
	bindingPath8?: DataLocation;
	bindingPath9?: DataLocation;
	bindingPath10?: DataLocation;
	type: string;
	properties?: {
		[key: string]:
			| ComponentProperty<any>
			| ComponentMultiProperty<any>
			| { [key: string]: ComponentProperty<any> }
			| { [key: string]: Validation };
	};
	styleProperties?: ComponentStyle;
	validations?: Array<Validation>;
	displayOrder?: number;
	children?: { [key: string]: boolean };
}

export interface ComponentDefinitionValues {
	key: string;
	properties?: any;
	stylePropertiesWithPseudoStates?: any;
	/** Where each declared bindingPath currently resolves to. Compared so a
	 * component re-renders when its binding MOVES, not only when a value under
	 * it changes. Never read for display. */
	bindingPaths?: string;
	/** Every validation rule's fields, resolved. Compared so a rule whose
	 * condition reads the store is re-evaluated when that store value changes.
	 * Never read for display. */
	validationState?: string;
}

export interface StyleClassDefinition {
	selector?: string;
	comments?: string;
	mediaQuery?: string;
	style?: string;
	key: string;
	priority?: number;
}
export interface PageDefinition {
	name: string;
	appCode: string;
	clientCode: string;
	baseClientCode: string | undefined;
	permission: string | undefined;
	version: number;
	isFromUndoRedoStack: boolean;
	eventFunctions: {
		[key: string]: any;
	};
	rootComponent: string;
	componentDefinition: {
		[key: string]: ComponentDefinition;
	};
	translations: { [key: string]: { [key: string]: string } };
	properties: {
		title?: {
			name?: ComponentProperty<string>;
			append?: ComponentProperty<string>;
		};
		/** The picture in the browser tab while this page is open; unset, the application's own. */
		icon?: ComponentProperty<string>;
		onLoadEvent?: string;
		/**
		 * Opt-in: an event function run when the page is left, either for another page or for
		 * another address of this page (the store is cleared only after it finishes then).
		 */
		onLeaveEvent?: string;
		/**
		 * Opt-in: a store path (e.g. `Page.unsaved`). While its value is truthy the browser asks
		 * before the tab is reloaded or closed.
		 */
		leaveWarningPath?: string;
		loadStrategy?: string;
		wrapShell?: boolean;
		/**
		 * Per-page metadata.
		 *
		 * The og, twitter and article keys are emitted by the SSR renderer under
		 * their real tag names, and og/article are addressed by `property`
		 * rather than `name`. Anything added here has to be added to
		 * `SEO_TAG_NAMES` in RenderEngineContainer as well, or hydration writes
		 * a second tag beside the server's rather than finding it.
		 *
		 * Only `.value` is ever server-rendered: SSR has no store and no
		 * expression evaluation, so an expression-bound field is filled in after
		 * hydration, long after any crawler has read the document.
		 */
		seo?: {
			description?: ComponentProperty<string>;
			keywords?: ComponentProperty<string>;
			robots?: ComponentProperty<string>;
			charset?: ComponentProperty<string>;
			author?: ComponentProperty<string>;
			applicationName?: ComponentProperty<string>;
			generator?: ComponentProperty<string>;

			ogTitle?: ComponentProperty<string>;
			ogDescription?: ComponentProperty<string>;
			ogImage?: ComponentProperty<string>;
			ogImageAlt?: ComponentProperty<string>;
			ogImageWidth?: ComponentProperty<string>;
			ogImageHeight?: ComponentProperty<string>;
			ogImageType?: ComponentProperty<string>;
			ogType?: ComponentProperty<string>;
			ogUrl?: ComponentProperty<string>;
			ogLocale?: ComponentProperty<string>;
			ogDeterminer?: ComponentProperty<string>;
			ogSiteName?: ComponentProperty<string>;

			twitterCard?: ComponentProperty<string>;
			twitterSite?: ComponentProperty<string>;
			twitterCreator?: ComponentProperty<string>;

			articlePublishedTime?: ComponentProperty<string>;
			articleModifiedTime?: ComponentProperty<string>;
			articleAuthor?: ComponentProperty<string>;
			articleSection?: ComponentProperty<string>;
			articleTag?: ComponentProperty<string>;

			[key: string]: ComponentProperty<string> | undefined;
		};
		/**
		 * The page's social preview (PLAT-1776), apart from `seo`: the card a shared link to
		 * this page shows. Plain values, not ComponentProperty: only the SSR renderer reads it
		 * (ssr/src/render/preview.ts), for crawlers, which run no script.
		 *
		 * Fields left out come from the app's `properties.og`. No `type`: a page with a
		 * preview is always `og:type` website.
		 *
		 * `data` names where the record behind a URL comes from (a server function called
		 * without a sign-in as the URL's client; `params` from URL tokens such as
		 * `{{pathParts.1}}`; `fields` maps its answer). `card` draws that record's fields as
		 * text on a background at fixed positions; it needs `data`. When the record is not
		 * found, `onMissing` "app" (the default) shows the app's card.
		 */
		preview?: PagePreview;
		classes?: { [key: string]: StyleClassDefinition };
		[key: string]: any;
	};
	processedClasses?: {
		[key: string]: { [key: string]: string };
	};
	id?: string;
}

export interface ComponentProps {
	definition: ComponentDefinition;
	pageDefinition: PageDefinition;
	locationHistory: Array<LocationHistory>;
	context: RenderContext;
}

export interface LocationHistory {
	location: DataLocation | string;
	index: number | string;
	pageName: string;
	componentKey: string;
}

/** A page's social preview card (PLAT-1776). See `PageDefinition.properties.preview`. */
export interface PagePreview {
	title?: string;
	description?: string;
	siteName?: string;
	locale?: string;
	image?: { url?: string; alt?: string; width?: number; height?: number };
	twitter?: { card?: 'summary_large_image' | 'summary'; site?: string; creator?: string };
	data?: {
		/** `site` (default): one client per site, read as the URL's client. `share`: phase 2. */
		context?: 'site' | 'share';
		/** `Namespace.Name` of a server function. */
		function?: string;
		/** Function inputs: literal values or `{{path}}`, `{{pathParts.N}}`, `{{query.x}}`, `{{appCode}}`, `{{clientCode}}`. */
		params?: Record<string, unknown> | Array<{ name: string; value: unknown }>;
		/** Preview field name to a dotted path in the function's answer, e.g. `title: "post.title"`, or the list form `[{ name, path }]` the AppBuilder screen writes. */
		fields?: Record<string, string> | Array<{ name: string; path: string }>;
		onMissing?: 'app' | 'page';
	};
	card?: {
		background?: string;
		width?: number;
		height?: number;
		texts?: Array<{
			/** `{{field}}` from `data.fields`, with literal text around it if wanted. */
			value: string;
			x: number;
			y: number;
			width: number;
			height: number;
			size?: number;
			minSize?: number;
			maxLines?: number;
			font?: string;
			weight?: number;
			color?: string;
			align?: 'left' | 'center' | 'right';
			valign?: 'top' | 'middle' | 'bottom';
			lineHeight?: number;
		}>;
	};
}
