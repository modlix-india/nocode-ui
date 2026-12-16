import {
	SCHEMA_ANY_COMP_PROP,
	SCHEMA_BOOL_COMP_PROP,
	SCHEMA_NUM_COMP_PROP,
	SCHEMA_STRING_COMP_PROP,
} from '../../constants';
import {
	ComponentPropertyDefinition,
	ComponentPropertyEditor,
	ComponentPropertyGroup,
	ComponentStylePropertyDefinition,
} from '../../types/common';
import { COMMON_COMPONENT_PROPERTIES, COMPONENT_STYLE_GROUP_PROPERTIES } from '../util/properties';

const propertiesDefinition: Array<ComponentPropertyDefinition> = [
	{
		name: 'hideGrid',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Hide Grid',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		...COMMON_COMPONENT_PROPERTIES.colorScheme,
		enumValues: [
			{
				name: '_primary',
				displayName: 'Primary Color Scheme',
				description: 'Primary Color Scheme',
			},
		],
	},
	{
		name: 'chartType',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Chart Type',
		group: ComponentPropertyGroup.BASIC,
		defaultValue: 'regular',
		enumValues: [
			{ name: 'regular', displayName: 'Regular (Line or Bar)' },
			{ name: 'radial', displayName: 'Radial (Pie or Doughnut or Polar Area)' },
			{ name: 'radar', displayName: 'Radar (Circular or Polygon)' },
			{ name: 'dot', displayName: 'Dot (Bubble or Scatter)' },
			{ name: 'waffle', displayName: 'Waffle' },
			{
				name: 'geo',
				displayName: 'World Map',
				description:
					'A shaded world map. The X axis expression supplies the country and the ' +
					'Y axis expression the value. Countries are matched by their English ' +
					'name or their ISO 3166-1 numeric code.',
			},
		],
	},
	{
		name: 'geoProjection',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Map Projection',
		description: 'Only used when Chart Type is World Map.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 'naturalEarth1',
		editor: ComponentPropertyEditor.ENUM,
		enumValues: [
			{ name: 'naturalEarth1', displayName: 'Natural Earth' },
			{ name: 'equalEarth', displayName: 'Equal Earth' },
			{ name: 'equirectangular', displayName: 'Equirectangular' },
			{ name: 'mercator', displayName: 'Mercator' },
		],
	},
	{
		name: 'geoResolution',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Map Detail',
		description:
			'Standard is 177 countries and loads quickly. Detailed is 241 and is the only ' +
			'one with a shape for Singapore, Hong Kong, Malta, Mauritius, Bahrain, the ' +
			'Maldives and Monaco \u2014 it costs about 190KB more, fetched only when a map ' +
			'is actually drawn.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 'coarse',
		editor: ComponentPropertyEditor.ENUM,
		enumValues: [
			{ name: 'coarse', displayName: 'Standard (177 countries)' },
			{ name: 'detailed', displayName: 'Detailed (241, includes small states)' },
		],
	},
	{
		name: 'geoLowColor',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Map Low Color',
		description:
			'The colour of the smallest value. Defaults to a pale tint of the theme’s ' +
			'first chart colour. A map shades one hue from light to dark because it shows ' +
			'how much, not which — do not give it two unrelated hues.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'geoHighColor',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Map High Color',
		description: 'The colour of the largest value. Defaults to the theme’s first chart colour.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'geoNoDataColor',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Map No Data Color',
		description:
			'Countries the data said nothing about. Deliberately not the low colour: ' +
			'"nobody visited" and "not measured" are different answers.',
		group: ComponentPropertyGroup.ADVANCED,
	},

	{
		name: 'data',
		schema: SCHEMA_ANY_COMP_PROP,
		displayName: 'Data',
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'dataSetColors',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Data Set Colors',
		multiValued: true,
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'dataSetStrokeColors',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Data Set Stroke Colors',
		multiValued: true,
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'dataColorsPath',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Data Colors Expr. in Object',
		description: 'Use "Data." prefix to access data object in expression',
		group: ComponentPropertyGroup.ADVANCED,
		multiValued: true,
	},
	{
		name: 'dataStrokeColorsPath',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Data Stroke Colors Expr. in Object',
		description: 'Use "Data." prefix to access data object in expression',
		group: ComponentPropertyGroup.ADVANCED,
		multiValued: true,
	},
	{
		name: 'dataSetFillOpacity',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Data Set Fill Opacity',
		multiValued: true,
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'dataFillOpacityPath',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Data Fill Opacity Expr. in Object',
		description: 'Use "Data." prefix to access data object in expression',
		group: ComponentPropertyGroup.ADVANCED,
		multiValued: true,
	},
	{
		name: 'dataSetStrokeOpacity',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Data Set Stroke Opacity',
		multiValued: true,
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'dataStrokeOpacityPath',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Data Stroke Opacity Expr. in Object',
		description: 'Use "Data." prefix to access data object in expression',
		group: ComponentPropertyGroup.ADVANCED,
		multiValued: true,
	},
	{
		name: 'xAxisType',
		schema: SCHEMA_STRING_COMP_PROP,
		defaultValue: 'ordinal',
		displayName: 'X Axis Type',
		group: ComponentPropertyGroup.DATA,
		enumValues: [
			{ name: 'ordinal', displayName: 'Ordinal' },
			{ name: 'value', displayName: 'Value' },
			{ name: 'time', displayName: 'Time' },
			{ name: 'log', displayName: 'Logarithmic' },
			{ name: 'symlog', displayName: 'Logarithmic (zero safe)' },
			{ name: 'derived', displayName: 'Derived' },
		],
	},
	{
		name: 'xAxisStartPosition',
		schema: SCHEMA_STRING_COMP_PROP,
		defaultValue: 'bottom',
		displayName: 'X Axis Start Position',
		group: ComponentPropertyGroup.ADVANCED,
		enumValues: [
			{ name: 'bottom', displayName: 'Bottom' },
			{ name: 'top', displayName: 'Top' },
			{ name: 'center', displayName: 'Center' },
			{ name: 'y0', displayName: 'Y = 0' },
			{ name: 'custom', displayName: 'Custom' },
		],
	},
	{
		name: 'xAxisStartCustomValue',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'X Axis Start Custom Value',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'xAxisLabels',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'X Axis Labels for Ordinal Axis',
		group: ComponentPropertyGroup.DATA,
		multiValued: true,
	},
	{
		name: 'xAxisLabelsSort',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Sort X Axis Labels',
		group: ComponentPropertyGroup.DATA,
		defaultValue: 'none',
		enumValues: [
			{ name: 'none', displayName: 'None' },
			{ name: 'ascending', displayName: 'Ascending' },
			{ name: 'descending', displayName: 'Descending' },
		],
	},
	{
		name: 'xAxisMin',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'X Axis Min',
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'xAxisSuggestedMin',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'X Axis Suggested Min',
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'xAxisMax',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'X Axis Max',
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'xAxisSuggestedMax',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'X Axis Suggested Max',
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'xAxisReverse',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'X Axis Reverse',
		defaultValue: false,
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'xAxisHideTicks',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Hide X Axis Ticks',
		group: ComponentPropertyGroup.DATA,
		defaultValue: false,
	},
	{
		name: 'xAxisHideLabels',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Hide X Axis Labels',
		group: ComponentPropertyGroup.DATA,
		defaultValue: false,
	},
	{
		name: 'xAxisDataSetPath',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'X Axis Data Expr. in Object',
		description: 'Use "Data." prefix to access data object in expression',
		group: ComponentPropertyGroup.DATA,
		multiValued: true,
	},
	{
		name: 'hideXAxis',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Hide X Axis',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'hideXAxisLine',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Hide X Axis Line',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'hideXLines',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Hide X Lines',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'xAxisTitle',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'X Axis Title',
		group: ComponentPropertyGroup.DATA,
	},

	{
		name: 'yAxisType',
		schema: SCHEMA_STRING_COMP_PROP,
		defaultValue: 'derived',
		displayName: 'Y Axis Type',
		group: ComponentPropertyGroup.DATA,
		enumValues: [
			{ name: 'ordinal', displayName: 'Ordinal' },
			{ name: 'value', displayName: 'Value' },
			{ name: 'log', displayName: 'Logarithmic' },
			{ name: 'symlog', displayName: 'Logarithmic (zero safe)' },
			{ name: 'derived', displayName: 'Derived' },
		],
	},
	{
		name: 'yAxisStartPosition',
		schema: SCHEMA_STRING_COMP_PROP,
		defaultValue: 'left',
		displayName: 'Y Axis Start Position',
		group: ComponentPropertyGroup.ADVANCED,
		enumValues: [
			{ name: 'left', displayName: 'Left' },
			{ name: 'right', displayName: 'Right' },
			{ name: 'center', displayName: 'Center' },
			{ name: 'x0', displayName: 'X = 0' },
			{ name: 'custom', displayName: 'Custom' },
		],
	},
	{
		name: 'yAxisStartCustomValue',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Y Axsis Start Custom Value',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'dataSetLabels',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Data Set Labels',
		multiValued: true,
	},
	{
		name: 'yAxisLabelsSort',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Sort Y Axis Labels for Ordinal Axis',
		group: ComponentPropertyGroup.DATA,
		defaultValue: 'none',
		enumValues: [
			{ name: 'none', displayName: 'None' },
			{ name: 'ascending', displayName: 'Ascending' },
			{ name: 'descending', displayName: 'Descending' },
		],
	},
	{
		name: 'yAxisMin',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Y Axis Min',
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'yAxisSuggestedMin',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Y Axis Suggested Min',
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'yAxisMax',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Y Axis Max',
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'yAxisSuggestedMax',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Y Axis Suggested Max',
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'yAxisReverse',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Y Axis Reverse',
		defaultValue: false,
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'yAxisHideTicks',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Hide Y Axis Ticks',
		group: ComponentPropertyGroup.DATA,
		defaultValue: false,
	},
	{
		name: 'yAxisHideLabels',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Hide Y Axis Labels',
		group: ComponentPropertyGroup.DATA,
		defaultValue: false,
	},
	{
		name: 'yAxisDataSetPath',
		schema: SCHEMA_STRING_COMP_PROP,
		multiValued: true,
		displayName: 'Y Axis Data Set Expr. in Object',
		description: 'Use "Data." prefix to access data object in expression',
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'yAxisRangeDataSetPath',
		schema: SCHEMA_STRING_COMP_PROP,
		multiValued: true,
		displayName: 'Y Axis Range Data Set Expr. in Object',
		description:
			'Use "Data." prefix to access data object in expression. Used for floating bars like range charts',
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'yAxisDataSetStyle',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Data Set Style',
		description: 'Style for the data set, make sure the style is supported by the chart type.',
		group: ComponentPropertyGroup.DATA,
		multiValued: true,
		enumValues: [
			{ name: 'line', displayName: 'Line - Regular' },
			{ name: 'smoothLine', displayName: 'Smooth Line - Regular' },
			{ name: 'steppedLineBefore', displayName: 'Stepped Line - Regular' },
			{ name: 'steppedLineAfter', displayName: 'Stepped Line After  - Regular' },
			{ name: 'steppedLineMiddle', displayName: 'Stepped Line Middle - Regular' },
			{ name: 'bar', displayName: 'Bar - Regular' },
			{ name: 'horizontalBar', displayName: 'Horizontal Bar - Regular' },
			{ name: 'lollipop', displayName: 'Lollipop - Regular' },
			{ name: 'dot', displayName: 'Bubble or Scatter - Regular' },

			{ name: 'pie', displayName: 'Pie - Radial' },
			{ name: 'doughnut', displayName: 'Doughnut - Radial' },
			{ name: 'polarArea', displayName: 'Polar Area - Radial' },
			{ name: 'radar', displayName: 'Radar - Radar' },

			{ name: 'waffle', displayName: 'Waffle - Waffle' },
		],
	},
	{
		name: 'hideYAxis',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Hide Y Axis',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'hideYAxisLine',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Hide Y Axis Line',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'hideYLines',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Hide Y Lines',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'yAxisTitle',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Y Axis Title',
		group: ComponentPropertyGroup.DATA,
	},

	{
		name: 'stackedAxis',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Stacked Axis',
		group: ComponentPropertyGroup.DATA,
		defaultValue: 'none',
		enumValues: [
			{ name: 'none', displayName: 'None' },
			{ name: 'x', displayName: 'X Axis' },
			{ name: 'y', displayName: 'Y Axis' },
			{ name: 'z', displayName: 'Z Axis' },
		],
	},

	{
		name: 'legendPosition',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Legend Position',
		group: ComponentPropertyGroup.BASIC,
		defaultValue: 'top',
		enumValues: [
			{ name: 'top', displayName: 'Top' },
			{ name: 'bottom', displayName: 'Bottom' },
			{ name: 'left', displayName: 'Left' },
			{ name: 'right', displayName: 'Right' },
			{ name: 'none', displayName: 'None' },
		],
	},

	{
		name: 'dataSetPointShowOnHover',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Show Data Set Points on Hover',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},

	{
		name: 'dataSetPointType',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Point Type',
		group: ComponentPropertyGroup.ADVANCED,
		multiValued: true,
		defaultValue: ['circle'],
		enumValues: [
			{ name: 'circle', displayName: 'Circle' },
			{ name: 'filledCircle', displayName: 'Filled Circle' },
			{ name: 'cross', displayName: 'Cross' },
			{ name: 'x', displayName: 'X' },
			{ name: 'dash', displayName: 'Dash' },
			{ name: 'line', displayName: 'Line' },
			{ name: 'verticalLine', displayName: 'Vertical Line' },
			{ name: 'square', displayName: 'Square' },
			{ name: 'filledSquare', displayName: 'Filled Square' },
			{ name: 'squareRounded', displayName: 'Square Rounded' },
			{ name: 'filledSquareRounded', displayName: 'Filled Square Rounded' },
			{ name: 'squareRot', displayName: 'Square Rotated' },
			{ name: 'filledSquareRot', displayName: 'Filled Square Rotated' },
			{ name: 'star', displayName: 'Star' },
			{ name: 'filledStar', displayName: 'Filled Star' },
			{ name: 'triangle', displayName: 'Triangle' },
			{ name: 'filledTriangle', displayName: 'Filled Triangle' },
			{ name: 'triangleRot', displayName: 'Triangle Rotated' },
			{ name: 'filledTriangleRot', displayName: 'Filled Triangle Rotated' },
			{ name: 'none', displayName: 'None' },
		],
	},
	{
		name: 'dataPointTypePath',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Point Type Data Expr. in Object',
		description: 'Use "Data." prefix to access data object in expression',
		group: ComponentPropertyGroup.ADVANCED,
		multiValued: true,
	},
	{
		name: 'dataSetPointSize',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Point Size',
		group: ComponentPropertyGroup.ADVANCED,
		multiValued: true,
	},

	{
		name: 'dataPointSizePath',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Point Size Data Expr. in Object',
		description: 'Use "Data." prefix to access data object in expression',
		group: ComponentPropertyGroup.ADVANCED,
		multiValued: true,
	},
	{
		name: 'invertAxis',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Invert Axis',
		defaultValue: false,
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'animationTime',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Animation Time (ms)',
		defaultValue: 1000,
		description:
			'Animation Time in Milliseconds with values less than or equal to 0 for no animation',
		group: ComponentPropertyGroup.ADVANCED,
	},

	{
		name: 'animationTimingFunction',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Animation Timing Function',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 'easeLinear',
		enumValues: [
			{ name: 'easeLinear', displayName: 'Linear' },
			{ name: 'easePoly', displayName: 'Poly' },
			{ name: 'easeQuad', displayName: 'Quad' },
			{ name: 'easeCubic', displayName: 'Cubic' },
			{ name: 'easeSin', displayName: 'Sin' },
			{ name: 'easeExp', displayName: 'Exp' },
			{ name: 'easeCircle', displayName: 'Circle' },
			{ name: 'easeElastic', displayName: 'Elastic' },
			{ name: 'easeBack', displayName: 'Back' },
			{ name: 'easeBounce', displayName: 'Bounce' },
		],
	},

	{
		name: 'preNormalization',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Pre-Normalized',
		defaultValue: 'none',
		enumValues: [
			{ name: 'none', displayName: 'No Pre Normalization' },
			{ name: '100', displayName: 'Pre Normalized from 0 - 100' },
			{ name: '1', displayName: 'Pre Normalized from 0 - 1' },
			{ name: '-100', displayName: 'Pre Normalized from -100 - +100' },
			{ name: '-1', displayName: 'Pre Normalized from -1 - +1' },
		],
		group: ComponentPropertyGroup.ADVANCED,
	},

	{
		name: 'tooltipPosition',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Tooltip Position',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 'top',
		enumValues: [
			{ name: 'top', displayName: 'Top' },
			{ name: 'bottom', displayName: 'Bottom' },
			{ name: 'left', displayName: 'Left' },
			{ name: 'right', displayName: 'Right' },
		],
	},

	{
		name: 'tooltipData',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Tooltip Data',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 'allDataSets',
		enumValues: [
			{ name: 'allDataSets', displayName: 'All Data Sets' },
			{ name: 'currentDataSet', displayName: 'Current Data Set' },
		],
	},

	{
		name: 'tooltipLabel',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Tooltip Label',
		group: ComponentPropertyGroup.ADVANCED,
		description: 'Use "Data." prefix to access data object in expression',
	},

	{
		name: 'tooltipTrigger',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Tooltip Trigger',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 'hoverOnAxis',
		enumValues: [
			{ name: 'hoverOnAxis', displayName: 'Hover on Axis' },
			{ name: 'hoverOnData', displayName: 'Hover on Data' },
			{ name: 'clickOnData', displayName: 'Click on Data' },
		],
	},

	{
		name: 'disableLegendInteraction',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Disable Legend Interaction',
		group: ComponentPropertyGroup.ADVANCED,
	},

	{
		name: 'radarType',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Radar Type',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 'polygon',
		enumValues: [
			{ name: 'polygon', displayName: 'Polygon' },
			{ name: 'circular', displayName: 'Circular' },
		],
	},

	{
		name: 'radialType',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Radial Type',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 'stack',
		enumValues: [
			{ name: 'stack', displayName: 'Stacked' },
			{ name: 'group', displayName: 'Grouped' },
		],
	},
	{
		name: 'padding',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Padding (px)',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 5,
	},
	{
		name: 'focusDataSetOnHover',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Focus Data Set on Hover',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'doughnutCutout',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Doughnut Hole Size',
		description:
			'How much of a doughnut is hole, as a percentage of its radius (e.g. 70%) or in ' +
			'pixels. Larger values draw a thinner ring. Empty keeps the default (50%).',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'numberLocale',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Number Format Locale',
		description:
			'Locale used to write the numbers on the axes and in the tooltips, e.g. en-IN for ' +
			'Indian grouping (1,20,000) or en-US (120,000). Empty keeps the browser default.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'secondaryAxisDataSets',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Data Sets On The Right Axis',
		description:
			'Data set positions (1 for the first, comma separated, e.g. 2 or 2,3) drawn against a ' +
			'second value axis on the right, so a small count can share a chart with large ' +
			'amounts. Empty keeps every data set on the one axis.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'lineAreaFill',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Fill Under Lines',
		description:
			'Fill the area under each line whose Data Set Fill Opacity is below 1, fading from ' +
			'that opacity at the top of the chart to transparent at the bottom. Lines with no ' +
			'fill opacity (or 1) stay unfilled.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},

	{
		name: 'gradientSpace',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Gradient Space',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 'objectBoundingBox',
		enumValues: [
			{ name: 'objectBoundingBox', displayName: 'Each Object' },
			{ name: 'userSpaceOnUse', displayName: 'Entire Chart' },
		],
	},

	{
		name: 'dataLabels',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Data Labels',
		description:
			'Write each value on its bar, point or slice. Off (the default) draws the chart as ' +
			'before and loads nothing extra.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 'off',
		enumValues: [
			{ name: 'off', displayName: 'Off' },
			{ name: 'inside', displayName: 'Inside' },
			{ name: 'outside', displayName: 'Outside' },
			{ name: 'end', displayName: 'At the end, inside' },
		],
	},
	{
		name: 'referenceLines',
		schema: SCHEMA_ANY_COMP_PROP,
		displayName: 'Reference Lines',
		description:
			'Dashed lines across the chart at fixed values, such as a target. A list of ' +
			'{"value": 100, "label": "Target", "axis": "y", "paletteIndex": 2}; axis is y ' +
			'(default) or x, paletteIndex picks a theme chart colour (1 to 12). Empty: none.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'chartLook',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Chart Look',
		description:
			'How bars and lines are drawn. Default draws the chart as before. Dot Grid draws each ' +
			'bar as a column of dots on a faint dot grid; Prisms draws each bar as a 3D block; ' +
			'Ridges draws each data set as its own smooth ridge, one row each, labelled with its ' +
			'name and total. Colours come from the theme chart colours. Dot Grid and Prisms need ' +
			'bars and Ridges needs bars or lines on a vertical chart; anything else keeps Default.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 'default',
		enumValues: [
			{ name: 'default', displayName: 'Default' },
			{ name: 'dotMatrix', displayName: 'Dot Grid' },
			{ name: 'isometric', displayName: 'Prisms (3D bars)' },
			{ name: 'wave', displayName: 'Ridges' },
		],
	},
	{
		name: 'projectedFrom',
		schema: SCHEMA_ANY_COMP_PROP,
		displayName: 'Projected From',
		description:
			'The x label (or position, 0 for the first) from which values are projected rather ' +
			'than real: hollow dots, hatched prisms or dotted ridges. Empty with a Now Marker set: ' +
			'everything after the marker. Only used by a Chart Look other than Default.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'projectedDataSets',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Projected Data Sets',
		description:
			'Data set positions (1 for the first, comma separated, e.g. 2 or 2,3) drawn as ' +
			'projected throughout, such as "scheduled". Only used by a Chart Look other than Default.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'nowMarker',
		schema: SCHEMA_ANY_COMP_PROP,
		displayName: 'Now Marker',
		description:
			'A dotted vertical line at one x with a small tag at the top, e.g. ' +
			'{"value": "11:00", "label": "NOW 11:02"}; value is an x label or a position ' +
			'(0 for the first). Empty: none.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'callouts',
		schema: SCHEMA_ANY_COMP_PROP,
		displayName: 'Callouts',
		description:
			'Small tags pointing at values, e.g. [{"x": "09:00", "label": "09:40 · 3.1× slower", ' +
			'"dataSet": 2, "paletteIndex": 3}]; x is a label or a position, dataSet (1 for the ' +
			'first) picks the value pointed at (empty: the top of the stack), paletteIndex the ' +
			'theme chart colour of its dot (empty: the data set colour). Empty: none.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'dashedDataSets',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Dashed Data Sets',
		description:
			'Data set positions (1 for the first, comma separated, e.g. 3 or 2,3) whose line is ' +
			'drawn dashed, such as a second measure of the same thing. Empty: every line solid.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'hoverCrosshair',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Hover Crosshair',
		description:
			'While the pointer is over the chart, a dashed vertical line follows the nearest x, ' +
			'every data set at that x is highlighted (the bar in its full colour, the line ' +
			'points shown) and the tooltip lists them all. Off: hover works as before.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'legendLook',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Legend Look',
		description:
			'Toggles: the legend sits at the start of its row, each series shows its own mark ' +
			'(a short line, dashed for a dashed line, or a square for bars), and a series hidden ' +
			'by a click is dimmed instead of struck through. Default keeps the legend as before.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 'default',
		enumValues: [
			{ name: 'default', displayName: 'Default' },
			{ name: 'toggles', displayName: 'Toggles' },
		],
	},
	{
		name: 'yAxisTickPrefix',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Value Axis Tick Prefix',
		description:
			'Text written before every number on the value axis (the left one), such as a ' +
			'currency sign. The right axis is not changed. Empty: none.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'yAxisTickCompact',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Compact Value Axis Numbers',
		description:
			'Write the value axis numbers short, such as 64K or 1.2M (1L in en-IN), using the ' +
			'Number Format Locale. Off: full numbers as before.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'tooltipValuePath',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Tooltip Value Expr. in Object',
		description:
			'One per data set, in order: an expression into the data row whose text is shown ' +
			"as that data set's value in the tooltip, e.g. Data.spendText or Data.qualText for " +
			'"28 (62%)". Leave an entry empty, or let it give nothing, for the plain value. ' +
			'Use "Data." prefix to access data object in expression.',
		group: ComponentPropertyGroup.ADVANCED,
		multiValued: true,
	},
	{
		name: 'tooltipExtraLines',
		schema: SCHEMA_ANY_COMP_PROP,
		displayName: 'Tooltip Extra Lines',
		description:
			'Lines added under the data sets in the tooltip, one per entry, from the hovered ' +
			'row: [{"label": "CPL", "path": "Data.cplText"}]. A row whose expression gives ' +
			'nothing skips that line. Empty: none.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'tooltipTitlePath',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Tooltip Title Expr. in Object',
		description:
			'An expression into the data row whose text is the tooltip title instead of the x ' +
			'label, e.g. Data.dayText for "Mon 1 Dec", so the axis can show short or sparse ' +
			'labels. A row whose expression gives nothing keeps the x label. Empty: the x label ' +
			'as before. Use "Data." prefix to access data object in expression.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'shadedRanges',
		schema: SCHEMA_ANY_COMP_PROP,
		displayName: 'Shaded Ranges',
		description:
			'X ranges drawn as a light band behind the data sets, e.g. [{"from": -3, "to": -1, ' +
			'"label": "Not final"}] for the last three points. from and to are an x label or a ' +
			'position (0 for the first, -1 for the last), both ends included; an empty from is ' +
			'the first x, an empty to the last. paletteIndex (1 to 12) takes a theme chart ' +
			'colour, color any colour, opacity (0 to 1) the strength; neither: a light wash of ' +
			'the chart text colour. label writes a small tag at the top of the band. Empty: none.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'syncGroup',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Sync Group',
		description:
			'Charts on a page with the same name here share one hovered x position: pointing at ' +
			'a bar or dot of one snaps the crosshair, the highlight and the tooltip onto the ' +
			'same position of all of them (matched by position, so use it for charts with the ' +
			'same number of x values). Empty: each chart hovers alone, as before.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'syncPinOnClick',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Pin Synced Position On Click',
		description:
			'With a Sync Group: a click on a bar or dot pins that position on every chart of the ' +
			'group (the pointer can leave, nothing follows it); a click on the pinned position ' +
			'lets go, a click on another moves the pin. A pin is dropped when the x values of a ' +
			'chart change. Off: no pinning.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'onDataClick',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'On Data Click',
		editor: ComponentPropertyEditor.EVENT_SELECTOR,
		description:
			'Event run when a bar, point or slice is clicked. Before it runs, the clicked point ' +
			'is written to the Selection Binding as {datasetIndex, index, label, x, y, row}.',
		group: ComponentPropertyGroup.EVENTS,
	},

	COMMON_COMPONENT_PROPERTIES.visibility,
];

const stylePropertiesDefinition: ComponentStylePropertyDefinition = {
	'': [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
	],
	xAxisLabel: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	yAxisLabel: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	legendLabel: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	legendRectangle: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	tooltip: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
	],
	horizontalLines: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	verticalLines: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	xAxisTitle: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	yAxisTitle: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	bar: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	xAxis: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	yAxis: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	xTicks: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	yTicks: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	line: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	point: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	area: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	pie: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	doughnut: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	radar: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
	polarArea: [
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.svg.type,
	],
};

export { propertiesDefinition, stylePropertiesDefinition };
