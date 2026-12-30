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
} from '../../types/common';
import { COMMON_COMPONENT_PROPERTIES, COMPONENT_STYLE_GROUP_PROPERTIES } from '../util/properties';

const propertiesDefinition: Array<ComponentPropertyDefinition> = [
	// BASIC
	COMMON_COMPONENT_PROPERTIES.analyticsLabel,
	{
		name: 'showArrowButtons',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Previous and Next Arrow Buttons',
		description: 'Previous and Next arrow buttons to control carousel',
		group: ComponentPropertyGroup.BASIC,
		defaultValue: true,
	},
	{
		name: 'showArrowButtonsOnHover',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Show Arrow Buttons on hover',
		description:
			'This property display arrow buttons, i.e; arrows buttons, when the carousel is hovered upon.',
		group: ComponentPropertyGroup.BASIC,
		defaultValue: false,
	},
	{
		name: 'showIndicators',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Show Indicators',
		description: 'Show indicator buttons for slides',
		group: ComponentPropertyGroup.BASIC,
		defaultValue: true,
	},
	{
		name: 'showIndicatorArrows',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Show Indicator Arrows',
		description: 'Show navigation arrows in the indicator bar',
		group: ComponentPropertyGroup.BASIC,
		defaultValue: true,
	},
	{
		name: 'indicatorPosition',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Indicator Position',
		description: 'Position of indicator buttons (bottom, top, left, right)',
		editor: ComponentPropertyEditor.ENUM,
		group: ComponentPropertyGroup.BASIC,
		defaultValue: 'bottom',
		enumValues: [
			{ name: 'bottom', displayName: 'Bottom', description: 'Indicators at the bottom' },
			{ name: 'top', displayName: 'Top', description: 'Indicators at the top' },
			{ name: 'left', displayName: 'Left', description: 'Indicators on the left' },
			{ name: 'right', displayName: 'Right', description: 'Indicators on the right' },
		],
	},
	{
		name: 'indicatorVisibleCount',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Visible Indicators Count',
		description: 'Number of indicators to show at once (windowed view)',
		group: ComponentPropertyGroup.BASIC,
		defaultValue: -1,
	},
	{
		name: 'indicatorShape',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Indicator Shape',
		description: 'Shape of the indicator (circle, square, dash, none)',
		editor: ComponentPropertyEditor.ENUM,
		group: ComponentPropertyGroup.BASIC,
		defaultValue: 'circle',
		enumValues: [
			{ name: 'circle', displayName: 'Circle', description: 'Circle shape' },
			{ name: 'square', displayName: 'Square', description: 'Square shape' },
			{ name: 'dash', displayName: 'Dash', description: 'Dash shape' },
			{ name: 'none', displayName: 'None', description: 'No shape (numbers only)' },
		],
	},
	{
		name: 'indicatorFill',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Indicator Fill',
		description: 'Fill style of the indicator (outline, solid)',
		editor: ComponentPropertyEditor.ENUM,
		group: ComponentPropertyGroup.BASIC,
		defaultValue: 'outline',
		enumValues: [
			{ name: 'outline', displayName: 'Outline', description: 'Outline style' },
			{ name: 'solid', displayName: 'Solid', description: 'Solid style' },
		],
	},
	{
		name: 'indicatorShowNumbers',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Show Numbers in Indicators',
		description: 'Show slide numbers inside indicators',
		group: ComponentPropertyGroup.BASIC,
		defaultValue: false,
	},
	{
		name: 'slideSpeed',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Carousel slide speed',
		description: `Adjust the slide speed by giving the time in milliseconds.`,
		group: ComponentPropertyGroup.BASIC,
		defaultValue: 2000,
	},
	{
		name: 'autoPlay',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Auto Play',
		description: 'Play automatically without interaction',
		group: ComponentPropertyGroup.BASIC,
		defaultValue: true,
	},
	{
		name: 'autoPlayDirection',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Auto Play Direction',
		editor: ComponentPropertyEditor.ENUM,
		group: ComponentPropertyGroup.BASIC,
		defaultValue: 'forward',
		enumValues: [
			{ name: 'forward', displayName: 'Forward', description: 'Forward' },
			{ name: 'backward', displayName: 'Backward', description: 'Backward' },
		],
	},
	{
		name: 'slidesToScroll',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Number of slides to scroll',
		description: 'Add the number of slides you want to scroll at once',
		group: ComponentPropertyGroup.BASIC,
		defaultValue: 1,
	},
	{
		name: 'pauseOnHover',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Pause on hover over the slide',
		description: 'You can enable pause on hover on current slide',
		group: ComponentPropertyGroup.BASIC,
		defaultValue: false,
	},
	{
		name: 'noOfChilds',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Number of slides to show',
		description: 'This is the number of slides to show when fixed child is selected',
		group: ComponentPropertyGroup.BASIC,
		defaultValue: -1,
	},

	// ADVANCED
	{
		name: 'slidesVisible',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Slides Shown On Desktop',
		description:
			'How many slides share the width of the carousel, for example 3 or 3.5. When set, the slides stretch to fit every screen.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'slidesVisibleTablet',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Slides Shown On Tablet',
		description:
			'How many slides share the width on a tablet. Uses the desktop number when empty.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'slidesVisibleMobile',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Slides Shown On Mobile',
		description:
			'How many slides share the width on a phone. Uses the tablet number when empty.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'slidesGap',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Gap Between Slides',
		description: 'Space between two slides in pixels. Works with Slides Shown On Desktop.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'slidesGapTablet',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Gap Between Slides On Tablet',
		description:
			'Space between two slides in pixels on a tablet. Uses the desktop gap when empty.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'slidesGapMobile',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Gap Between Slides On Mobile',
		description:
			'Space between two slides in pixels on a phone. Uses the tablet gap when empty.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'continuousMove',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Move Without Stopping',
		description:
			'The slides glide along all the time; Slide Speed is the time one slide takes. Works with Slides Shown On Desktop.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'slideEffect',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Slide Effect',
		description:
			'Slide: the slides move along. Up: they move up, the carousel needs a height. Fade: one slide at a time, each fading into the next. Works with Slides Shown On Desktop.',
		editor: ComponentPropertyEditor.ENUM,
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 'slide',
		enumValues: [
			{ name: 'slide', displayName: 'Slide', description: 'The slides move along' },
			{ name: 'up', displayName: 'Up', description: 'The slides move up' },
			{ name: 'fade', displayName: 'Fade', description: 'Each slide fades into the next' },
		],
	},
	{
		name: 'repeatSlides',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Repeat Slides To Fill The Row',
		description:
			'With fewer slides than fit on the screen, they are shown again and the row keeps moving. Works with Slides Shown On Desktop.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'heightOfSlide',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'As High As The Current Slide',
		description:
			'The height changes with the slide that shows. Off: as high as the highest slide. Works with Slides Shown On Desktop.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'slidesOwnSize',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Slides Keep Their Own Width',
		description:
			'Slides of different widths stand beside each other as they are. Works with Slides Shown On Desktop.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'slidesOwnSizeTablet',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Slides Keep Their Own Width On Tablet',
		description: 'Not set: as on the wider screen. Works with Slides Shown On Desktop.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'slidesOwnSizeMobile',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Slides Keep Their Own Width On Mobile',
		description: 'Not set: as on the wider screen. Works with Slides Shown On Desktop.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'centerSlide',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Current Slide In The Middle',
		description:
			'Parts of the slides before and after it show at both sides. Works with Slides Shown On Desktop.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'centerSlideTablet',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Current Slide In The Middle On Tablet',
		description: 'Not set: as on the wider screen. Works with Slides Shown On Desktop.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'centerSlideMobile',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Current Slide In The Middle On Mobile',
		description: 'Not set: as on the wider screen. Works with Slides Shown On Desktop.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'slidesWrap',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'All Slides In Rows On Desktop',
		description:
			'No sliding: every slide is shown, as many in a row as Slides Shown. Works with Slides Shown On Desktop.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'slidesWrapTablet',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'All Slides In Rows On Tablet',
		description: 'Not set: as on the wider screen. Works with Slides Shown On Desktop.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'slidesWrapMobile',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'All Slides In Rows On Mobile',
		description: 'Not set: as on the wider screen. Works with Slides Shown On Desktop.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'slidesRowGap',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Space Between The Rows',
		description:
			'In pixels, when all slides are shown in rows. Works with Slides Shown On Desktop.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'sideSlidesScale',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Size Of The Other Slides',
		description:
			'1 is as large as the current slide, 0.8 a fifth smaller. Works with Slides Shown On Desktop.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 1,
	},
	{
		name: 'sideSlidesOpacity',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Opacity Of The Other Slides',
		description:
			'1 is as clear as the current slide, 0.5 half as clear. Works with Slides Shown On Desktop.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 1,
	},
	{
		name: 'loopSlides',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Start Again After The Last Slide',
		description: 'Off: the row ends at the last slide. Works with Slides Shown On Desktop.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: true,
	},
	{
		name: 'animationDuration',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Animation Duration',
		description: 'How long the animation should last.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 2000,
	},
	{
		name: 'easing',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Easing',
		description: 'Easing',
		editor: ComponentPropertyEditor.ENUM,
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 'ease',
		enumValues: [
			{ name: 'linear', displayName: 'Linear', description: 'Linear' },
			{ name: 'ease', displayName: 'Ease', description: 'Ease' },
			{ name: 'ease-in', displayName: 'Ease In', description: 'Ease In' },
			{ name: 'ease-out', displayName: 'Ease Out', description: 'Ease Out' },
			{ name: 'ease-in-out', displayName: 'Ease In Out', description: 'Ease In Out' },
		],
	},
	{
		name: 'slideNavButtonPlacement',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Slide Nav Button Placement',
		description: 'Slide navigation buttons placement',
		editor: ComponentPropertyEditor.ENUM,
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: '_insideNavButton',
		enumValues: [
			{
				name: '_insideNavButton',
				displayName: 'Inside',
				description: 'Slide navigations button inside placement',
			},
			{
				name: '_outsideNavButton',
				displayName: 'Outside',
				description: 'Slide navigations button outside placement',
			},
		],
	},
	{
		name: 'slideNavButtonVerticalAlignment',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Slide Nav Button Vertical Alignment',
		description: 'Slide navigation buttons vertical alignment',
		editor: ComponentPropertyEditor.ENUM,
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: '_bottomNavButton',
		enumValues: [
			{
				name: '_topNavButton',
				displayName: 'Top',
				description: 'slide navigations button positioned on top',
			},
			{
				name: '_bottomNavButton',
				displayName: 'Bottom',
				description: 'slide navigations button positioned on bottom',
			},
		],
	},
	{
		name: 'slideNavButtonHorizontalAlignment',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Slide Nav Button Horizontal Alignment',
		description: 'Slide navigation buttons horizontal alignment',
		editor: ComponentPropertyEditor.ENUM,
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: '_middleNavigation',
		enumValues: [
			{
				name: '_rightNavigation',
				displayName: 'Right',
				description: 'slide navigations button positioned right',
			},
			{
				name: '_middleNavigation',
				displayName: 'Middle',
				description: 'slide navigations button positioned Middle',
			},
			{
				name: '_leftNavigation',
				displayName: 'Left',
				description: 'slide navigations button positioned Left',
			},
		],
	},
	{
		name: 'arrowButtonsPlacement',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Arrow Buttons Placement',
		description: 'Arrow buttons Placement outside or inside',
		editor: ComponentPropertyEditor.ENUM,
		defaultValue: '_insideArrow',
		group: ComponentPropertyGroup.ADVANCED,
		enumValues: [
			{
				name: '_insideArrow',
				displayName: 'Inside',
				description: 'Arrow navigations button positioned inside',
			},
			{
				name: '_outsideArrow',
				displayName: 'Outside',
				description: 'Arrow navigations button positioned outside',
			},
		],
	},
	{
		name: 'arrowButtonsVerticalPlacement',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Arrow Buttons Vertical Placement',
		editor: ComponentPropertyEditor.ENUM,
		defaultValue: '_centerArrow',
		group: ComponentPropertyGroup.ADVANCED,
		enumValues: [
			{
				name: '_topArrow',
				displayName: 'Top',
				description:
					'Arrows are placed on the top in the vertical slider and in horizontal slider they are moved to the top based on the horizontal placement',
			},
			{
				name: '_centerArrow',
				displayName: 'Center',
				description:
					'Arrows are placed on the either side of the vertical slider and in horizontal slider they are moved to the center based on the horizontal placement',
			},
			{
				name: '_bottomArrow',
				displayName: 'Bottom',
				description:
					'Arrows are placed on the bottom in the vertical slider and in horizontal slider they are moved to the bottom based on the horizontal placement',
			},
		],
	},
	{
		name: 'arrowButtonsHorizontalPlacement',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Arrow Buttons Horizontal Placement',
		editor: ComponentPropertyEditor.ENUM,
		defaultValue: '_middleArrow',
		group: ComponentPropertyGroup.ADVANCED,
		enumValues: [
			{
				name: '_leftArrow',
				displayName: 'Left',
				description:
					'Arrows are placed on the left in the horizontal slider and in vertical slider they are moved to the left based on the vertical placement',
			},
			{
				name: '_middleArrow',
				displayName: 'Middle',
				description:
					'Arrows are placed on the either side of the horizontal slider and in vertical slider they are moved to the middle based on the vertical placement',
			},
			{
				name: '_rightArrow',
				displayName: 'Right',
				description:
					'Arrows are placed on the right in the horizontal slider and in vertical slider they are moved to the right based on the vertical placement',
			},
		],
	},
	{
		name: 'showNavigationControlsOnHover',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Show navigation controls on hover',
		description:
			'This property display navigation controls, i.e; navigation and buttons, when the carousel is hovered upon.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'prevImage',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Previous Arrow Image',
		editor: ComponentPropertyEditor.IMAGE,
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'nextImage',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Next Arrow Image',
		editor: ComponentPropertyEditor.IMAGE,
		group: ComponentPropertyGroup.ADVANCED,
	},

	// DATA
	{
		name: 'data',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Data',
		description: 'Data For Repeater',
		group: ComponentPropertyGroup.DATA,
	},
	{
		...COMMON_COMPONENT_PROPERTIES.datatype,
		enumValues: [
			{
				name: 'LIST_OF_STRINGS',
				displayName: 'List of strings',
				description: 'data has an array of strings',
			},
			{
				name: 'LIST_OF_OBJECTS',
				displayName: 'List of objects',
				description: 'data has an array of objects',
			},
		],
	},
	{
		name: 'selectionKey',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Selection Key',
		description: 'Selection Key',
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'uniqueKey',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Unique Key',
		description: 'Unique Key',
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'selectionType',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Selection Type',
		description: 'Selection Type',
		group: ComponentPropertyGroup.DATA,
	},
	{
		name: 'uniqueKeyType',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Unique Key Type',
		description: 'Unique Key Type',
		group: ComponentPropertyGroup.DATA,
	},

	// COMMON
	COMMON_COMPONENT_PROPERTIES.visibility,
	COMMON_COMPONENT_PROPERTIES.readOnly,

	// DESIGN & COLOR
	{
		...COMMON_COMPONENT_PROPERTIES.designType,
	},
	COMMON_COMPONENT_PROPERTIES.colorScheme,
];

const stylePropertiesDefinition = {
	'': [
		COMPONENT_STYLE_GROUP_PROPERTIES.layout.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.position.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	prevButton: [
		COMPONENT_STYLE_GROUP_PROPERTIES.position.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
	],
	nextButton: [
		COMPONENT_STYLE_GROUP_PROPERTIES.position.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
	],
	slideButtonsContainer: [
		COMPONENT_STYLE_GROUP_PROPERTIES.layout.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.position.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
	],
	dotButtons: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
	],
	slidesContainer: [
		COMPONENT_STYLE_GROUP_PROPERTIES.layout.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
	],
	slideItem: [
		COMPONENT_STYLE_GROUP_PROPERTIES.layout.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
	],
	indicatorContainer: [
		COMPONENT_STYLE_GROUP_PROPERTIES.layout.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.position.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	indicatorButton: [
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	indicatorButtonActive: [
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	indicatorNavBtn: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
	],
	indicatorNavBtnActive: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
	],
};

export { propertiesDefinition, stylePropertiesDefinition };
