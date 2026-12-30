/**
 * The shapes the report components exchange with an app's `reportCatalog` and `reportRun`
 * server functions (CXZ-1780 CONTRACT.md sections 1 to 3). The runner (CoreServices.Report.Run)
 * owns validation; these types only describe what the UI reads and writes.
 */

/** View types (P1a, plus P1b HEATMAP / TREEMAP / WATERFALL), in "Show me" picker order (CONTRACT 1, 8.1). */
export const VIEW_TYPES = [
	'KPI',
	'GAUGE',
	'BULLET',
	'TABLE',
	'LIST',
	'CROSSTAB',
	'BAR',
	'HBAR',
	'GROUPED_BAR',
	'STACKED_BAR',
	'STACKED_BAR_100',
	'LOLLIPOP',
	'FUNNEL',
	'LINE',
	'SMOOTH_LINE',
	'STEP_LINE',
	'AREA',
	'STACKED_AREA',
	'COMBO',
	'SCATTER',
	'PIE',
	'DOUGHNUT',
	'HEATMAP',
	'TREEMAP',
	'WATERFALL',
] as const;
export type ViewType = (typeof VIEW_TYPES)[number];

export const VIEW_LABELS: Record<ViewType, string> = {
	KPI: 'Number',
	GAUGE: 'Gauge',
	BULLET: 'Bullet',
	TABLE: 'Table',
	LIST: 'List',
	CROSSTAB: 'Crosstab',
	BAR: 'Column',
	HBAR: 'Bar',
	GROUPED_BAR: 'Grouped columns',
	STACKED_BAR: 'Stacked columns',
	STACKED_BAR_100: '100% stacked',
	LOLLIPOP: 'Lollipop',
	FUNNEL: 'Funnel',
	LINE: 'Line',
	SMOOTH_LINE: 'Smooth line',
	STEP_LINE: 'Step line',
	AREA: 'Area',
	STACKED_AREA: 'Stacked area',
	COMBO: 'Column and line',
	SCATTER: 'Scatter',
	PIE: 'Pie',
	DOUGHNUT: 'Donut',
	HEATMAP: 'Heatmap',
	TREEMAP: 'Treemap',
	WATERFALL: 'Waterfall',
};

/** Views drawn on a canvas by chart.js (PNG download, click menu, legend). */
export const CANVAS_VIEWS = new Set<ViewType>([
	'GAUGE',
	'BAR',
	'HBAR',
	'GROUPED_BAR',
	'STACKED_BAR',
	'STACKED_BAR_100',
	'LOLLIPOP',
	'FUNNEL',
	'LINE',
	'SMOOTH_LINE',
	'STEP_LINE',
	'AREA',
	'STACKED_AREA',
	'COMBO',
	'SCATTER',
	'PIE',
	'DOUGHNUT',
	'HEATMAP',
	'TREEMAP',
	'WATERFALL',
]);

/** Views over time that zoom and pan (chartjs-plugin-zoom), when their X is a date. */
export const ZOOM_VIEWS = new Set<ViewType>([
	'BAR',
	'GROUPED_BAR',
	'STACKED_BAR',
	'STACKED_BAR_100',
	'LINE',
	'SMOOTH_LINE',
	'STEP_LINE',
	'AREA',
	'STACKED_AREA',
	'COMBO',
	'WATERFALL',
]);

export const RADIAL_VIEWS = new Set<ViewType>(['PIE', 'DOUGHNUT', 'GAUGE']);

export type MeasureFn = 'COUNT' | 'COUNT_DISTINCT' | 'SUM' | 'AVG' | 'MIN' | 'MAX';
export const MEASURE_FNS: MeasureFn[] = ['COUNT', 'COUNT_DISTINCT', 'SUM', 'AVG', 'MIN', 'MAX'];
export const MEASURE_FN_LABELS: Record<MeasureFn, string> = {
	COUNT: 'Count',
	COUNT_DISTINCT: 'Count distinct',
	SUM: 'Sum',
	AVG: 'Average',
	MIN: 'Minimum',
	MAX: 'Maximum',
};
/** Functions whose values add up across groups ("Other", running totals, % of total). */
export const ADDITIVE_FNS = new Set<MeasureFn>(['COUNT', 'SUM']);

export type Bucket = 'DAY' | 'WEEK' | 'MONTH' | 'QUARTER' | 'YEAR';
/** Coarse to fine: the date drill order (CONTRACT section 1, `view.drill`). */
export const DRILL_LEVELS: Bucket[] = ['YEAR', 'QUARTER', 'MONTH', 'WEEK', 'DAY'];
export const BUCKET_LABELS: Record<Bucket, string> = {
	DAY: 'Day',
	WEEK: 'Week',
	MONTH: 'Month',
	QUARTER: 'Quarter',
	YEAR: 'Year',
};

export const PERIODS = [
	'TODAY',
	'YESTERDAY',
	'THIS_WEEK',
	'THIS_MONTH',
	'LAST_MONTH',
	'LAST_7_DAYS',
	'LAST_30_DAYS',
	'LAST_90_DAYS',
	'THIS_QUARTER',
	'LAST_QUARTER',
	'THIS_FY',
	'LAST_FY',
	'LAST_12_MONTHS',
	'ALL_TIME',
	'CUSTOM',
] as const;
export type Period = (typeof PERIODS)[number];
export const PERIOD_LABELS: Record<Period, string> = {
	TODAY: 'Today',
	YESTERDAY: 'Yesterday',
	THIS_WEEK: 'This week',
	THIS_MONTH: 'This month',
	LAST_MONTH: 'Last month',
	LAST_7_DAYS: 'Last 7 days',
	LAST_30_DAYS: 'Last 30 days',
	LAST_90_DAYS: 'Last 90 days',
	THIS_QUARTER: 'This quarter',
	LAST_QUARTER: 'Last quarter',
	THIS_FY: 'This financial year',
	LAST_FY: 'Last financial year',
	LAST_12_MONTHS: 'Last 12 months',
	ALL_TIME: 'All time',
	CUSTOM: 'Custom dates',
};

export const FILTER_OPS = [
	'EQ',
	'NE',
	'IN',
	'NOT_IN',
	'GT',
	'GTE',
	'LT',
	'LTE',
	'BETWEEN',
	'IS_NULL',
	'NOT_NULL',
] as const;
export type FilterOp = (typeof FILTER_OPS)[number];
export const FILTER_OP_LABELS: Record<FilterOp, string> = {
	EQ: 'is',
	NE: 'is not',
	IN: 'is one of',
	NOT_IN: 'is none of',
	GT: 'more than',
	GTE: 'at least',
	LT: 'less than',
	LTE: 'at most',
	BETWEEN: 'between',
	IS_NULL: 'is empty',
	NOT_NULL: 'is not empty',
};

/** Spec caps the runner enforces; the editor enforces them too so a user never meets TOO_MANY. */
export const SPEC_CAPS = { measures: 3, groupBy: 2, filters: 8 };

/**
 * The most measures any view takes (a TABLE, CONTRACT 8.7). The shelves model holds up to this
 * many so nothing is dropped; each view's own cap comes from the runner (`measureCap`).
 */
export const MAX_MEASURES_ANY = 6;

export interface ReportMeasure {
	fn: MeasureFn;
	field?: string;
	as: string;
	/** A conditional measure: only the records of this segment (e.g. converted EOIs). */
	segment?: string;
}

export interface ReportDerived {
	as: string;
	/** Shown for the column (CONTRACT 8.7), e.g. "CPM". */
	label?: string;
	ratio?: [string, string];
	/** Ratio only (R5): a x scale / b, e.g. 1000 for cost per thousand. */
	scale?: number;
	difference?: [string, string];
	percent?: [string, string];
	/** ADZ-2815: which way is good for this measure (a KPI change is coloured by it); see `Better`. */
	better?: Better;
}

/**
 * ADZ-2815: which way of a measure is good. UP: more is better (leads), DOWN: less is better
 * (a cost per lead), NONE: neither (spend). A KPI change is coloured by it (reportTone.ts).
 */
export type Better = 'UP' | 'DOWN' | 'NONE';

export interface ReportGroupBy {
	field: string;
	as: string;
	bucket?: Bucket;
	fy?: boolean;
}

export interface ReportFilter {
	field: string;
	op?: FilterOp;
	values?: any[];
	period?: Period;
	from?: string;
	to?: string;
}

export interface NumberFormatStyle {
	style?: 'compact' | 'full' | 'percent';
	decimals?: number;
}

export interface ReferenceLine {
	value: number;
	label?: string;
	measure?: string;
}

/** `view.style` (CONTRACT section 1): theme first, named choices only, never CSS. */
export interface ReportStyle {
	palette?: string;
	seriesColors?: Record<string, number>;
	dataLabels?: 'off' | 'inside' | 'outside' | 'end';
	legend?: 'top' | 'bottom' | 'left' | 'right' | 'none';
	xTitle?: string;
	yTitle?: string;
	beginAtZero?: boolean;
	logScale?: boolean;
	gridlines?: 'both' | 'x' | 'y' | 'none';
	numberFormat?: NumberFormatStyle;
	topN?: number;
	pctOfTotal?: boolean;
	runningTotal?: boolean;
	referenceLines?: ReferenceLine[];
	trendLine?: boolean;
	fill?: boolean;
	swapAxes?: boolean;
	density?: 'comfortable' | 'compact';
	/**
	 * LINE with several measures (ADZ-2651): the measures named here are drawn as columns on the left
	 * axis, the others as lines on the right axis (a column and line chart with 3 or more measures,
	 * which the runner's COMBO does not take).
	 */
	barSeries?: string[];
	target?: number | string;
	/**
	 * LIST: a long row wraps onto more lines instead of ending in an ellipsis (ADZ-2412, the
	 * Needs attention reasons). Off by default, so every other list keeps one line per row.
	 */
	wrapRows?: boolean;
	/**
	 * FUNNEL: `tapered` (the default) draws each step as wide as its value; `stepped` draws a
	 * classic funnel with an even taper, a colour, icon, count and % pill per level and a legend
	 * beside it (LZT-2976, the Deal Communication Funnel).
	 */
	funnelStyle?: 'tapered' | 'stepped';
	/**
	 * LIST over a source the page feeds (`source.host`): draws the rows as an action queue (ADZ-2716): a
	 * filled severity chip, a type chip, the title and one line, and one uniform right aligned button
	 * on each row, under the tabs Blockers and AI Actions the top `maxRows` (default 5) of that kind by severity
	 * (ADZ-2652: no All tab, no counts).
	 */
	queue?: boolean;
	maxRows?: number;
}

export interface ReportDrill {
	field: string;
	level: Bucket;
}

export interface ReportView {
	type: ViewType;
	x?: string;
	y?: string[];
	title?: string;
	style?: ReportStyle;
	drill?: ReportDrill;
}

/** Compare with an earlier period (CONTRACT 8.1): the runner adds `<m>_cmp` and `<m>_delta_pct`. */
export type CompareTo = 'PREVIOUS_PERIOD' | 'SAME_PERIOD_LAST_YEAR';
export const COMPARE_LABELS: Record<CompareTo, string> = {
	PREVIOUS_PERIOD: 'Previous period',
	SAME_PERIOD_LAST_YEAR: 'Same period last year',
};

/** A records page request (CONTRACT 8.1): a page read instead of an aggregate. */
export interface RecordsRequest {
	page: number;
	size: number;
	/** CSV export: up to 5000 rows in one page. */
	export?: boolean;
}

export interface ReportSpec {
	v: 1;
	source: string;
	segment?: string;
	measures?: ReportMeasure[];
	derived?: ReportDerived[];
	groupBy?: ReportGroupBy[];
	filters?: ReportFilter[];
	sort?: Array<{ by: string; dir: 'ASC' | 'DESC' }>;
	limit?: number;
	params?: Record<string, any>;
	compare?: { to: CompareTo };
	records?: RecordsRequest;
	view: ReportView;
}

export type ColumnFormat = 'NUMBER' | 'MONEY' | 'PERCENT' | 'DATE' | 'TEXT' | string;

export interface ReportColumn {
	key: string;
	label?: string;
	kind?: 'DIMENSION' | 'DATE' | 'MEASURE' | string;
	format?: ColumnFormat;
	currency?: string;
	hidden?: boolean;
	/** ADZ-2838: a count that is shown whole (set by the UI from the catalog's `whole`, markWhole). */
	whole?: boolean;
	/** Set by the UI on `<m>_cmp` / `<m>_delta_pct` columns: shown in tables, never drawn as a measure. */
	role?: 'compare';
	/** The runner's tags on compare columns: the measure compared / changed. */
	compareOf?: string;
	deltaOf?: string;
}

export interface ReportPeriod {
	from?: string;
	to?: string;
	label?: string;
}

export interface ReportSuccess {
	ok: true;
	columns: ReportColumn[];
	rows: Array<Record<string, any>>;
	truncated?: boolean;
	period?: ReportPeriod;
	refreshedAt?: string;
	cached?: boolean;
	/**
	 * The runner's "Show me" verdict per view type for this result (CoreServices.Report.Run,
	 * shape.rs). Preferred over the UI's own table when present.
	 */
	fits?: Record<string, { ok: boolean; reason?: string }>;
	/** With `spec.compare`: the period compared with. */
	comparePeriod?: ReportPeriod;
	/** A function source that pages: its row count, when the function gives one. */
	paging?: { total?: number; page?: number; size?: number; param?: string };
	/** A records page (CONTRACT 8.1). */
	total?: number;
	page?: number;
	size?: number;
}

export interface ReportErrorBody {
	code: string;
	message?: string;
	path?: string;
}

export interface ReportError {
	ok: false;
	error: ReportErrorBody;
}

export type ReportOutput = ReportSuccess | ReportError;

export interface CatalogField {
	kind: 'DIMENSION' | 'DATE' | 'MEASURE';
	label?: string;
	fns?: MeasureFn[];
	format?: ColumnFormat;
	currencyField?: string;
	/** A fixed currency for a money field (instead of `currencyField`). */
	currency?: string;
	pii?: boolean;
	authority?: string;
	stringDate?: boolean;
	lookup?: { source?: string; key?: string; label?: string; type?: string };
	/** Inline value labels (CONTRACT 8.7 R6); the runner answers them as `<as>_label`. */
	labels?: Record<string, string>;
	/** A local day with no time (R3). */
	dateOnly?: boolean;
	/** ADZ-2815: which way is good for this measure (a KPI change is coloured by it). */
	better?: Better;
	/**
	 * ADZ-2838: a count of things, shown as a whole number even when the platform counts parts of one
	 * (Google's 0.33 of a conversion). The value itself is not changed: ratios and sums keep the exact number.
	 */
	whole?: boolean;
}

/**
 * An app relative link template (CONTRACT 8.0). Placeholders: row keys (`{caseId}`),
 * `{filter.<field>}` (the single selected value of that field, else empty), `{period.from}`,
 * `{period.to}` (the run's resolved period, YYYY-MM-DD). Unknown placeholder: empty.
 */
export interface CatalogLink {
	path: string;
	label?: string;
}

/** View records for a source (CONTRACT 8.1). */
export interface CatalogRecords {
	fields: string[];
	sort?: Array<{ by?: string; field?: string; dir?: 'ASC' | 'DESC' }>;
	link?: CatalogLink;
	authorityAny?: string[];
}

export interface CatalogSegment {
	label?: string;
	condition?: any;
	dateField?: string;
	/** KPI tiles counting this segment open this (CONTRACT 8.0). */
	countLink?: CatalogLink;
}

export interface CatalogHierarchy {
	label?: string;
	/** Coarse to fine field keys, e.g. project > tower > unit. */
	levels: string[];
}

export interface CatalogSource {
	kind: 'STORAGE' | 'FUNCTION';
	label?: string;
	storage?: string;
	function?: string;
	scope?: string;
	authority?: string;
	fields?: Record<string, CatalogField>;
	segments?: Record<string, CatalogSegment>;
	/** FUNCTION sources: result columns; a column's `link` makes its table cells links. */
	columns?: Record<string, any>;
	resultPath?: string;
	/** FUNCTION sources: default params, and the ones a spec (or a dashboard filter) may set. */
	params?: Record<string, any>;
	allowedParams?: string[];
	/** Only there to resolve labels for other sources: never offered as report data. */
	lookupOnly?: boolean;
	/** Row link (CONTRACT 8.0), e.g. {"path":"/caseView/{caseId}"}. */
	link?: CatalogLink;
	/** "View all" under the widget. */
	moreLink?: CatalogLink;
	/**
	 * FUNCTION sources (CONTRACT 8.7 R2): the period goes in through these params, and the
	 * source takes one filter, a period filter on `field` (default "period").
	 */
	periodParams?: {
		from?: string;
		to?: string;
		format?: string;
		tzOffsetParam?: string;
		field?: string;
		default?: string;
	};
	/** FUNCTION sources that page: the param that carries the page number, and the page size. */
	paging?: { param: string; size: number };
	records?: CatalogRecords;
	/**
	 * ADZ-2716: FUNCTION sources: the order the columns are shown in (the runner lists dimensions first, then
	 * measures, in no fixed order within each); keys not named keep their place after the named ones.
	 */
	columnOrder?: string[];
	/** ADZ-2716: a TABLE shows the muted value of another column under a column's value: `{name: 'sub'}`. */
	stack?: Record<string, string>;
	/**
	 * ADZ-2744: a text column whose first row is the line under the widget's title, in place of the
	 * default's fixed subtitle (which stays while there are no rows). The source then says itself which days
	 * it covers, so the footer and the exports leave out the period's own label.
	 */
	noteColumn?: string;
	/** ADZ-2744: a chart over this source leaves out a series with no value in any row (0 is a value). */
	dropEmptySeries?: boolean;
	/**
	 * ADZ-2716: the PAGE holds this source's rows (the Dashboard component's `hostData`, rows at
	 * `hostData.items`), loaded by the page's own events, so the widget never calls the runner. The
	 * page owns what its buttons open (the Dashboard component's `onAction`). Never offered as report data.
	 */
	host?: string;
	/**
	 * ADZ-2716: a TABLE over this source ends each row with a button of this label; a press hands the row to
	 * the page (the Dashboard component's `onAction`, action `row`).
	 */
	rowAction?: { label: string };
}

export interface CatalogDefault {
	id: string;
	name: string;
	spec: ReportSpec;
	authorityAny?: string[];
	authorityAll?: string[];
	layout?: { w?: number; h?: number };
	refreshMin?: number;
	/** The KPI tile opens this (CONTRACT 8.0); wins over the segment's. */
	countLink?: CatalogLink;
	/**
	 * A chart mark (a slice, a bar) opens this from its menu; its row keys are the clicked mark's
	 * columns. Wins over the source's row link, which is for records and tables.
	 */
	markLink?: CatalogLink;
	/** The app group this default seeds (CONTRACT 9); missing = "dashboard". */
	group?: string;
	/**
	 * How the widget's numbers are worked out, shown behind the info button on the widget.
	 * Plain text; a blank line starts a new paragraph, a line break starts a new line.
	 */
	help?: string;
	/**
	 * ADZ-2651: false keeps the default in the library only: a first visit does not put it on the
	 * dashboard (and a default shipped later is not added at the top). Missing = on the dashboard.
	 */
	onDashboard?: boolean;
	/**
	 * ADZ-2811: raised when the app changes where this default belongs (`onDashboard`). A stored
	 * dashboard that has not seen this number yet applies `onDashboard` once to the unedited
	 * widget that follows the default: false takes its tile off the dashboard and keeps it in the
	 * library, so a user can add it back (that choice then stays).
	 */
	placementRev?: number;
	/**
	 * ADZ-2651: a widget over time. While the dashboard period is one day (Today, Yesterday) it
	 * shows the last 30 days instead, since one day has no shape; every other period applies.
	 */
	overTime?: boolean;
	/** ADZ-2716: the period an `overTime` widget shows while the dashboard period is one day (default LAST_30_DAYS). */
	widenTo?: Period;
	/** ADZ-2651: one plain line under the widget title (what the chart compares). */
	subtitle?: string;
	/**
	 * ADZ-2651: pills in the widget header that switch what the widget shows in place (a chart and
	 * its data), for an unedited default. The first mode is the default's own `spec`; a pick lasts
	 * for the session. `subtitle` replaces the default's line while the mode is on.
	 */
	modes?: CatalogMode[];
	/**
	 * ADZ-2653: a button at the right end of the modes row (the widget's second header line), for
	 * example "View full Analytics". A press goes to the page (the Dashboard's `onAction`, action
	 * `all`, with `path` as `href`); without a page handler it opens `path`. While it is there the
	 * source's own "View all" link under the rows is not shown.
	 */
	modesAction?: { label: string; path?: string };
}

export interface CatalogMode {
	id: string;
	label: string;
	spec: ReportSpec;
	subtitle?: string;
}

/** An app report group (CONTRACT 9). */
export interface CatalogGroup {
	label?: string;
	order?: number;
	authorityAny?: string[];
	/** This group's quick filters, in place of the catalog's `quickFilters` (absent: the catalog's). */
	quickFilters?: string[];
}

export interface ReportCatalog {
	v?: number;
	app?: string;
	timeZone?: string;
	locale?: string;
	/** Default currency for money values the runner did not name one for. */
	currency?: string;
	fyStartMonth?: number;
	ai?: boolean;
	/** An example prompt for the Ask AI box ("bookings by RM this quarter"); none when not set. */
	aiExample?: string;
	quickFilters?: string[];
	/**
	 * Quick filters whose choices depend on other quick filters: `{ adAccountId: ['platform'] }`
	 * lists only the ad accounts that exist for the picked platforms. Absent: no cascade.
	 */
	quickFilterDepends?: Record<string, string[]>;
	/**
	 * Quick filters whose dropdown lists ALL connected assets, not only the values that have rows
	 * (ADZ-2164): `{ adAccountId: 'AdZumpV2.reportQuickOptions' }`. The function takes
	 * `{ field, spec, picks }` (the values spec, the current quick picks) and answers
	 * `{ ok, rows, connected }`: `rows` is the runner's answer to the spec (the values that have
	 * data), `connected` the assets `[{ _id, name, externalId? }]`. A connected asset without a row is
	 * shown as "no data yet". Absent: the dropdown lists the values that have rows, as before.
	 */
	quickFilterOptions?: Record<string, string>;
	/**
	 * Names for quick filters no source field names (a function parameter such as `hourBand`):
	 * `{ hourBand: 'Time of day' }`. A source field's own label still wins.
	 */
	quickFilterLabels?: Record<string, string>;
	hierarchies?: Record<string, CatalogHierarchy>;
	sources: Record<string, CatalogSource>;
	defaults?: CatalogDefault[];
	/** App report groups (CONTRACT 9), already trimmed to the caller. */
	groups?: Record<string, CatalogGroup>;
}

/** One saved widget in the personalization document (CONTRACT section 5). */
export interface SavedWidget {
	name: string;
	/** For an unedited default this is a snapshot only: the catalog's current spec is used. */
	spec: ReportSpec;
	refreshMin?: number;
	/** The catalog default this widget follows (by reference until edited). */
	defaultId?: string;
	/** Set once the user changed a default's spec or name: it is their own widget from then on. */
	edited?: boolean;
	/** Imported from a file but refused by this catalog's dry run: why (CONTRACT 8.2). */
	importError?: string;
}

export interface LayoutItem {
	id: string;
	x: number;
	y: number;
	w: number;
	h: number;
	/** A default shipped after this dashboard was set up: "New" badge with Keep / Remove. */
	isNew?: boolean;
}

/** `reports_<name>` personalization document (CONTRACT section 5). */
export interface DashboardDoc {
	widgets: Record<string, SavedWidget>;
	layout: LayoutItem[];
	seenDefaults: string[];
}

/** Caps on the personalization document (CONTRACT section 5). */
export const DASHBOARD_CAPS = { onDashboard: 24, saved: 100 };

/** Auto refresh choices in minutes; 0 is off (the default). */
export const REFRESH_CHOICES = [0, 5, 15, 30, 60];

/** A filter the dashboard or an explore click adds for this session only (never saved). */
export interface SessionFilter extends ReportFilter {
	/** Plain words for the chip: "Project is Tower A". */
	label?: string;
}

/** The dashboard filter bar's state, applied to every widget for the session. */
export interface DashboardFilters {
	period?: Period;
	from?: string;
	to?: string;
	quick?: Record<string, any[]>;
}
