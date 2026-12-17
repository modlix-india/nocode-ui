import {
	SCHEMA_ANY_COMP_PROP,
	SCHEMA_BOOL_COMP_PROP,
	SCHEMA_STRING_COMP_PROP,
} from '../../../constants';
import {
	ComponentPropertyDefinition,
	ComponentPropertyEditor,
	ComponentPropertyGroup,
	ComponentStylePropertyDefinition,
} from '../../../types/common';
import {
	COMMON_COMPONENT_PROPERTIES,
	COMPONENT_STYLE_GROUP_PROPERTIES,
} from '../../util/properties';

// Every definition is written out here (no shared helpers): scripts/generate-component-catalog.ts
// reads this file statically, and only literal objects reach the MCP component catalog.

const propertiesDefinition: Array<ComponentPropertyDefinition> = [
	{
		name: 'appNamespace',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'App Namespace',
		description:
			"The namespace of the app's report functions, e.g. CxZump: the component calls <namespace>.reportCatalog and <namespace>.reportRun.",
		group: ComponentPropertyGroup.BASIC,
	},
	{
		name: 'group',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Report Group',
		description:
			"The report group this dashboard opens on: an app group from the catalog (default dashboard) or one of the user's own groups (u_ ids). Each group keeps its own widgets in the personalization document reports_<group>. Empty: the Dashboard Name, else dashboard.",
		group: ComponentPropertyGroup.BASIC,
	},
	{
		name: 'name',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Dashboard Name',
		description:
			"Older name of Report Group (used when Report Group is empty): the user's saved dashboard, personalization document reports_<name>. Pages that show the same dashboard or its library use the same name.",
		group: ComponentPropertyGroup.BASIC,
		defaultValue: 'dashboard',
	},
	{
		name: 'groups',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Group Tabs',
		description:
			'Tabs to switch report groups in place: none (no tabs), all (the app groups, then the user groups), or group ids separated by commas.',
		group: ComponentPropertyGroup.BASIC,
		defaultValue: 'none',
	},
	{
		name: 'showGroupManager',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Show Group Manager',
		description:
			"New group, Rename and Delete (with a confirm) for the user's own report groups, at most 10 per app. Deleting a group deletes its widgets.",
		group: ComponentPropertyGroup.BASIC,
		defaultValue: false,
	},
	{
		name: 'groupPagePath',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Group Page Path',
		description:
			"The app's report group page, with {id} for the group id, e.g. /reportGroup/{id}. Set: New group opens the new group's page, and deleting the open group opens the user's first remaining group (else the dashboard group). Empty: the dashboard switches groups in place.",
		group: ComponentPropertyGroup.BASIC,
	},
	{
		name: 'editable',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Editable',
		description:
			'Let the user keep changes (chart type, style, layout, widgets). Off: changes last for the visit only.',
		group: ComponentPropertyGroup.BASIC,
		defaultValue: false,
	},
	{
		name: 'mode',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Show',
		description:
			'Dashboard: the tile grid. Library: every saved widget with edit, duplicate, delete and add to dashboard (the same saved document).',
		group: ComponentPropertyGroup.BASIC,
		defaultValue: 'dashboard',
		enumValues: [
			{ name: 'dashboard', displayName: 'Dashboard' },
			{ name: 'library', displayName: 'Widget library' },
		],
	},
	{
		name: 'title',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Title',
		description:
			'Shown above the dashboard. Empty: no title, except with Group Tabs or Show Group Manager on, where the group label is the title.',
		group: ComponentPropertyGroup.BASIC,
		translatable: true,
	},
	{
		name: 'showFilters',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Show Filter Bar',
		description:
			'Period and quick filters (from the catalog) applied to every widget for the visit.',
		group: ComponentPropertyGroup.BASIC,
		defaultValue: true,
	},
	{
		name: 'showExports',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Show Export Buttons',
		description:
			"Export PDF and Export file for the whole dashboard in the bar. Off hides them; each widget's own menu keeps its exports.",
		group: ComponentPropertyGroup.BASIC,
		defaultValue: true,
	},
	{
		name: 'sharedFilters',
		schema: SCHEMA_ANY_COMP_PROP,
		displayName: 'Shared Filters',
		description:
			'Filters a page sets above the dashboard, as {"period":"LAST_7_DAYS","from":"2026-12-01","to":"2026-12-07","quick":{"platform":["META"],"adAccountId":["id"],"productId":["id"]}} (period: TODAY, YESTERDAY, THIS_WEEK, THIS_MONTH, LAST_MONTH, LAST_7_DAYS, LAST_30_DAYS, LAST_90_DAYS, THIS_QUARTER, LAST_QUARTER, THIS_FY, LAST_FY, LAST_12_MONTHS, ALL_TIME or CUSTOM with from and to; quick keys are the catalog quick filters, each a list or one plain value, empty for none). Set: every widget reads these instead of the dashboard bar picks. Not set: the dashboard bar as before.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'hideBar',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Hide Dashboard Bar',
		description:
			"The page draws the dashboard's bar (Period and quick filters, Reset to defaults, More) itself, so the dashboard shows only its tiles. The widget library keeps its own bar.",
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'command',
		schema: SCHEMA_ANY_COMP_PROP,
		displayName: 'Page Command',
		description:
			'A command from the page\'s own buttons: {"n":"<any new value for each press>","action":"exportPdf" | "exportFile" | "importFile" | "addWidget"} (the actions of the bar\'s More menu). It runs once for each new n, when the dashboard has loaded.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'onCount',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'On Widget Count',
		editor: ComponentPropertyEditor.EVENT_SELECTOR,
		description:
			"A page event function run after the number of widgets on the dashboard is known or changes. The count is written to the component's binding path first.",
		group: ComponentPropertyGroup.EVENTS,
	},
	{
		name: 'hostDataPath',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Page Data Path For Widgets',
		description:
			'The store path of what the page holds for widgets over a page fed source (a catalog source with `host`), e.g. Page.queue: an object with `items` (the rows, most urgent first), `nai` (how many AI actions there are in all) and `busy` (the page is loading them). The dashboard follows changes under that path.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'actionPath',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Action Store Path',
		description:
			'Where a widget button press is written, e.g. Page.act, as {"n": <press count>, "widget": <widget id>, "action": "row" | "refresh" | "all", "row": <the row>}. The On Action event runs right after.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'onAction',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'On Widget Action',
		editor: ComponentPropertyEditor.EVENT_SELECTOR,
		description:
			'A page event function run after a widget button press (a row button of the action queue or of a table with a row action, or Refresh of a widget the page feeds). What was pressed is in the Action Store Path.',
		group: ComponentPropertyGroup.EVENTS,
	},
	{
		name: 'compactLibrary',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Compact Widget Catalog',
		description:
			'Widget library only (Show: Widget library). On: one top bar with the count (n of 100 saved, m of 24 on the dashboard), Data, Reset to defaults and New widget, the Describe the report you want bar under it, and the widgets as four columns of compact cards, each with a type badge, an On dashboard switch and a menu with Edit, Style, Duplicate and Delete. New widgets can be put on the dashboard as they are saved. Off: the library as it was.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'allowDataImport',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Allow Data Import',
		description:
			"Shows Your data (CSV files) in the library's Data menu and lets the widget builder use the user's own datasets: import CSV files, rename, replace and delete them (<namespace>.reportDatasetSave, reportDatasetList and reportDatasetDelete). Off by default.",
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'catalogFunction',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Catalog Function',
		description:
			'Server function that returns the report catalog. Empty: <namespace>.reportCatalog.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'runFunction',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Run Function',
		description: 'Server function that runs a report spec. Empty: <namespace>.reportRun.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'useFixtures',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Preview With Sample Data',
		description:
			"Use built in sample data instead of calling the app's functions (for designing a page). Nothing is read from or saved to the server.",
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	COMMON_COMPONENT_PROPERTIES.visibility,
];

const stylePropertiesDefinition: ComponentStylePropertyDefinition = {
	'': [
		COMPONENT_STYLE_GROUP_PROPERTIES.layout.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.position.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
	],
};

export { propertiesDefinition, stylePropertiesDefinition };
