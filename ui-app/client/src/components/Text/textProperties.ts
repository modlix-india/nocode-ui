import {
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
		name: 'text',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Text',
		description: 'Text to display',
		group: ComponentPropertyGroup.BASIC,
		editor: ComponentPropertyEditor.TEXT_EDITOR,
		translatable: true,
	},

	{
		name: 'textType',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Text Type',
		description: 'Text type',
		editor: ComponentPropertyEditor.ENUM,
		group: ComponentPropertyGroup.BASIC,
		defaultValue: 'TEXT',
		enumValues: [
			{
				name: 'TEXT',
				displayName: 'Plain Text',
				description: 'Plain Text',
			},
			{
				name: 'MD',
				displayName: 'Markdown',
				description: 'Markdown Format',
			},
			{
				name: 'WA',
				displayName: 'WhatsApp',
				description:
					'WhatsApp formatting: *bold*, _italic_, ~strikethrough~ and ```monospace``` are shown formatted',
			},
		],
	},

	{
		...COMMON_COMPONENT_PROPERTIES.designType,
		enumValues: [...COMMON_COMPONENT_PROPERTIES.designType.enumValues!],
	},

	{
		name: 'stringFormat',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'String Format',
		description: 'String format with dates, numbers and strings',
		editor: ComponentPropertyEditor.ENUM,
		group: ComponentPropertyGroup.BASIC,
		defaultValue: 'STRING',
		enumValues: [
			{
				name: 'STRING',
				displayName: 'Plain String',
				description: 'Plain String',
			},
			{
				name: 'LUXON_FORMAT',
				displayName: 'Luxon Format',
				description:
					'Format epoch seconds using a Luxon format string (set in Luxon Format property)',
			},
			{
				name: 'UTC_TO_MM/DD/YYYY',
				displayName: 'UTC to MM/DD/YYYY',
				description: 'UTC to MM/DD/YYYY',
			},
			{
				name: 'UTC_TO_MM/DD/YYYY_HH:MM',
				displayName: 'UTC to MM/DD/YYYY HH:MM',
				description: 'UTC to MM/DD/YYYY HH:MM',
			},
			{
				name: 'UTC_TO_MM/DD/YYYY_HH:MM_12H',
				displayName: 'UTC to MM/DD/YYYY HH:MM (12H)',
				description: 'UTC to MM/DD/YYYY HH:MM (12H)',
			},
			{
				name: 'UTC_TO_MM/DD/YYYY_HH:MM:SS_12H',
				displayName: 'UTC to MM/DD/YYYY HH:MM:SS (12H)',
				description: 'UTC to MM/DD/YYYY HH:MM:SS (12H)',
			},
			{
				name: 'UTC_TO_MM/DD/YYYY_HH:MM:SS.SSS_12H',
				displayName: 'UTC to MM/DD/YYYY HH:MM:SS.SSS (12H)',
				description: 'UTC to MM/DD/YYYY HH:MM:SS.SSS (12H)',
			},
			{
				name: 'UTC_TO_MM/DD/YYYY_HH:MM:SS',
				displayName: 'UTC to MM/DD/YYYY HH:MM:SS',
				description: 'UTC to MM/DD/YYYY HH:MM:SS',
			},
			{
				name: 'UTC_TO_MM/DD/YYYY_HH:MM:SS.SSS',
				displayName: 'UTC to MM/DD/YYYY HH:MM:SS.SSS',
				description: 'UTC to MM/DD/YYYY HH:MM:SS.SSS',
			},
			{
				name: 'UTC_TO_YYYY-MM-DD',
				displayName: 'UTC to YYYY-MM-DD',
				description: 'UTC to YYYY-MM-DD',
			},
			{
				name: 'UTC_TO_YYYY-MM-DD_HH:MM',
				displayName: 'UTC to YYYY-MM-DD HH:MM',
				description: 'UTC to YYYY-MM-DD HH:MM',
			},
			{
				name: 'UTC_TO_YYYY-MM-DD_HH:MM_12H',
				displayName: 'UTC to YYYY-MM-DD HH:MM (12H)',
				description: 'UTC to YYYY-MM-DD HH:MM (12H)',
			},
			{
				name: 'UTC_TO_YYYY-MM-DD_HH:MM:SS_12H',
				displayName: 'UTC to YYYY-MM-DD HH:MM:SS (12H)',
				description: 'UTC to YYYY-MM-DD HH:MM:SS (12H)',
			},
			{
				name: 'UTC_TO_YYYY-MM-DD_HH:MM:SS.SSS_12H',
				displayName: 'UTC to YYYY-MM-DD HH:MM:SS.SSS (12H)',
				description: 'UTC to YYYY-MM-DD HH:MM:SS.SSS (12H)',
			},
			{
				name: 'UTC_TO_YYYY-MM-DD_HH:MM:SS',
				displayName: 'UTC to YYYY-MM-DD HH:MM:SS',
				description: 'UTC to YYYY-MM-DD HH:MM:SS',
			},
			{
				name: 'UTC_TO_YYYY-MM-DD_HH:MM:SS.SSS',
				displayName: 'UTC to YYYY-MM-DD HH:MM:SS.SSS',
				description: 'UTC to YYYY-MM-DD HH:MM:SS.SSS',
			},
			{
				name: 'UTC_TO_MONTH_DD,YYYY',
				displayName: 'UTC to Month DD, YYYY',
				description: 'UTC to Month DD, YYYY',
			},
			{
				name: 'UTC_TO_MONTH_DD,YYYY_HH:MM',
				displayName: 'UTC to Month DD, YYYY HH:MM',
				description: 'UTC to Month DD, YYYY HH:MM',
			},
			{
				name: 'UTC_TO_MONTH_DD,YYYY_HH:MM_12H',
				displayName: 'UTC to Month DD, YYYY HH:MM (12H)',
				description: 'UTC to Month DD, YYYY HH:MM (12H)',
			},
			{
				name: 'UTC_TO_MONTH_DD,YYYY_HH:MM:SS_12H',
				displayName: 'UTC to Month DD, YYYY HH:MM:SS (12H)',
				description: 'UTC to Month DD, YYYY HH:MM:SS (12H)',
			},
			{
				name: 'UTC_TO_MONTH_DD,YYYY_HH:MM:SS.SSS_12H',
				displayName: 'UTC to Month DD, YYYY HH:MM:SS.SSS (12H)',
				description: 'UTC to Month DD, YYYY HH:MM:SS.SSS (12H)',
			},
			{
				name: 'UTC_TO_MONTH_DD,YYYY_HH:MM:SS',
				displayName: 'UTC to Month DD, YYYY HH:MM:SS',
				description: 'UTC to Month DD, YYYY HH:MM:SS',
			},
			{
				name: 'UTC_TO_MONTH_DD,YYYY_HH:MM:SS.SSS',
				displayName: 'UTC to Month DD, YYYY HH:MM:SS.SSS',
				description: 'UTC to Month DD, YYYY HH:MM:SS.SSS',
			},
			{
				name: 'SYSTEM_NUMBER_FORMAT',
				displayName: 'System Number Format',
				description: 'Formats number based on system locale.',
			},
			{
				name: 'IN_NUMBER_FORMAT',
				displayName: 'Indian Number Format',
				description: 'Formats number in Indian format.',
			},
			{
				name: 'US_NUMBER_FORMAT',
				displayName: 'US Number Format',
				description: 'Formats number in US format.',
			},
			{
				name: 'EU_NUMBER_FORMAT',
				displayName: 'EU Number Format',
				description: 'Formats number in EU format.',
			},
			{
				name: 'FR_NUMBER_FORMAT',
				displayName: 'France Number Format',
				description: 'Formats number in France format.',
			},
			{
				name: 'LI_NUMBER_FORMAT',
				displayName: 'German Liechtenstein Number Format',
				description: 'Formats number in German Liechtenstein format.',
			},
			{
				name: 'FILE_SIZE',
				displayName: 'File Size',
				description: 'Formats file size.',
			},
		],
	},

	{
		name: 'luxonFormat',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Luxon Format',
		description:
			'Luxon format string to format epoch seconds (e.g. "yyyy-MM-dd HH:mm:ss"). Used only when String Format is set to Luxon Format.',
		group: ComponentPropertyGroup.ADVANCED,
	},

	{
		name: 'processNewLine',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Text with line breaks',
		group: ComponentPropertyGroup.ADVANCED,
		description: 'Process text to show new line characters',
		defaultValue: false,
	},
	{
		name: 'imageLightbox',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Open pictures large',
		group: ComponentPropertyGroup.ADVANCED,
		description:
			'Markdown only. A click on a picture in the text opens it large over the page (arrows page through the pictures of this text, Escape closes it).',
		defaultValue: false,
	},
	{
		name: 'textPrefix',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Text Prefix',
		description: 'Text Prefix only used in non Markdown format',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'textSuffix',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Text Suffix',
		description: 'Text Suffix only used in non Markdown format',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'removeToolTip',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Remove Tooltip',
		group: ComponentPropertyGroup.ADVANCED,
		description: 'Process text to remove tooltip.',
		defaultValue: false,
	},
	{
		// What a word on screen means, shown on hover: "Done when" explains itself
		// to someone who has never used a tracker. Wins over Remove Tooltip, which
		// only drops the echo of the text itself.
		name: 'tooltip',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Tooltip',
		group: ComponentPropertyGroup.ADVANCED,
		description: 'Text shown on hover instead of the text itself, e.g. what a word means.',
		translatable: true,
	},
	{
		name: 'textColor',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Text Color Scheme',
		description: 'Text Color Scheme',
		editor: ComponentPropertyEditor.ENUM,
		group: ComponentPropertyGroup.BASIC,
		defaultValue: '_primaryText',
		enumValues: [
			{
				name: '_primaryText',
				displayName: 'Primary Text Color',
				description: 'Primary Text Color.',
			},
			{ name: '_subText', displayName: 'SubText Color', description: 'SubText Color.' },
			{
				name: '_labelText',
				displayName: 'Label Text Color',
				description: 'Label Text color.',
			},
			{
				name: '_paragraphText',
				displayName: 'Paragraph Text Color',
				description: 'Paragraph Text Color.',
			},
			{
				name: '_lightPrimaryText',
				displayName: 'Light Primary Text Color',
				description: 'Light Primary Text Color',
			},
			{
				name: '_lightSubText',
				displayName: 'Light SubText Color',
				description: 'Light SubText Color',
			},
			{
				name: '_lightLabelText',
				displayName: 'Light Label Text Color',
				description: 'Light Label Text Color',
			},
			{
				name: '_lightParagraphText',
				displayName: 'Light Paragraph Text Color',
				description: 'Light Paragraph Text Color',
			},
			{
				name: '_coloredText1',
				displayName: 'Coloured Text Color 1',
				description: 'Coloured Text Color 1',
			},
			{
				name: '_coloredText2',
				displayName: 'Coloured Text Color 2',
				description: 'Coloured Text Color 2',
			},
			{
				name: '_coloredText3',
				displayName: 'Coloured Text Color 3',
				description: 'Coloured Text Color 3',
			},
			{
				name: '_coloredText4',
				displayName: 'Coloured Text Color 4',
				description: 'Coloured Text Color 4',
			},
			{
				name: '_coloredText5',
				displayName: 'Coloured Text Color 5',
				description: 'Coloured Text Color 5',
			},
			{
				name: '_overlineText',
				displayName: 'Overline Text',
				description: 'Small caps-style label text (table heads, section labels).',
			},
			{
				name: '_smallText',
				displayName: 'Small Text',
				description: 'Text one step below body (secondary details, meta lines).',
			},
		],
	},
	{
		name: 'textContainer',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Text Container Type (SEO)',
		description: 'Text container type for seo optimization',
		editor: ComponentPropertyEditor.ENUM,
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 'SPAN',
		enumValues: [
			{
				name: 'SPAN',
				displayName: 'SPAN',
				description: 'Span tag',
			},
			{
				name: 'H1',
				displayName: 'H1',
				description: 'H1 tag',
			},
			{
				name: 'H2',
				displayName: 'H2',
				description: 'H2 tag',
			},
			{
				name: 'H3',
				displayName: 'H3',
				description: 'H3 tag',
			},
			{
				name: 'H4',
				displayName: 'H4',
				description: 'H4 tag',
			},
			{
				name: 'H5',
				displayName: 'H5',
				description: 'H5 tag',
			},
			{
				name: 'H6',
				displayName: 'H6',
				description: 'H6 tag',
			},
			{
				name: 'I',
				displayName: 'I',
				description: 'I tag',
			},
			{
				name: 'P',
				displayName: 'P',
				description: 'P tag',
			},
			{
				name: 'B',
				displayName: 'B',
				description: 'B tag',
			},
			{
				name: 'PRE',
				displayName: 'PRE',
				description: 'Pre tag',
			},
		],
	},

	{
		name: 'textLength',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Max Text Length',
		description: 'Max text length',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'minFractionDigits',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Minimum Fraction Digits',
		description: 'Minimum number of digits to display after the decimal point.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'maxFractionDigits',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Maximum Fraction Digits',
		description: 'Maximum number of digits to display after the decimal point.',
		group: ComponentPropertyGroup.ADVANCED,
	},

	{
		name: 'arrivalBy',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Arrives',
		description:
			'Plain text only. How the text comes in the first time a visitor gets to it: all at once, or line by line, word by word or letter by letter. It plays once, and not for visitors who asked for less motion.',
		editor: ComponentPropertyEditor.ENUM,
		group: ComponentPropertyGroup.ADVANCED,
		enumValues: [
			{ name: 'NONE', displayName: 'Is simply there', description: 'No movement' },
			{ name: 'WHOLE', displayName: 'As a whole', description: 'The whole text at once' },
			{ name: 'LINES', displayName: 'Line by line', description: 'One line after another' },
			{ name: 'WORDS', displayName: 'Word by word', description: 'One word after another' },
			{
				name: 'LETTERS',
				displayName: 'Letter by letter',
				description: 'One letter after another',
			},
		],
	},
	{
		name: 'arrivalOpacity',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Arrival: starts at opacity',
		description: '0 (the default) fades in from nothing, 1 does not fade.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'arrivalX',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Arrival: starts sideways by',
		description:
			'A distance such as -40px or 100% of the piece itself. Several with commas between them take turns.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'arrivalY',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Arrival: starts lower by',
		description:
			'A distance such as 26px or 110% of the piece itself, negative for higher. Several with commas between them take turns.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'arrivalScale',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Arrival: starts at size',
		description: '1 is its own size, 0.5 half of it.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'arrivalMask',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Arrival: rises out of an edge',
		description:
			'Lines, words and letters are cut off at the edge of their line, as if they rise from behind it.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'arrivalDuration',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Arrival: duration',
		description: 'How long each piece takes, in milliseconds. 750 when empty.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'arrivalStagger',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Arrival: time between pieces',
		description: 'How long after one piece the next one starts, in milliseconds.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'arrivalDelay',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Arrival: delay',
		description: 'How long it waits before the first piece starts, in milliseconds.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'arrivalOrder',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Arrival: order',
		description: 'Which piece starts first.',
		editor: ComponentPropertyEditor.ENUM,
		group: ComponentPropertyGroup.ADVANCED,
		enumValues: [
			{ name: 'START', displayName: 'From the start', description: 'First to last' },
			{ name: 'END', displayName: 'From the end', description: 'Last to first' },
			{ name: 'CENTER', displayName: 'From the middle', description: 'Middle to the ends' },
			{ name: 'RANDOM', displayName: 'Shuffled', description: 'In no order' },
		],
	},
	{
		name: 'arrivalEasing',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Arrival: easing',
		description: 'A CSS timing function such as ease-out or cubic-bezier(0.22, 1, 0.36, 1).',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'arrivalAt',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Arrival: begins at',
		description:
			'How far down the screen the top of the text is when it begins, in percent. 88 when empty.',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		// A message that appears after an action (a sync result, a save error) has to be
		// read out by screen readers, not only shown. Off by default: plain text stays plain.
		name: 'announce',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Announce to screen readers',
		description:
			'Read the text out when it appears or changes. Polite: a status message, read when the reader is idle. Assertive: an error, read at once.',
		editor: ComponentPropertyEditor.ENUM,
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: 'NONE',
		enumValues: [
			{ name: 'NONE', displayName: 'No', description: 'Not announced.' },
			{ name: 'POLITE', displayName: 'Polite (status)', description: 'role="status".' },
			{ name: 'ASSERTIVE', displayName: 'Assertive (error)', description: 'role="alert".' },
		],
	},
	COMMON_COMPONENT_PROPERTIES.visibility,
];

const stylePropertiesDefinition: ComponentStylePropertyDefinition = {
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
	text: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	markdownContainer: [
		COMPONENT_STYLE_GROUP_PROPERTIES.layout.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.position.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	h1: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	h2: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	h3: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	h4: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	h5: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	h6: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	em: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	b: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	p: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	mark: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	s: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	sup: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	sub: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	br: [COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type],
	ol: [
		COMPONENT_STYLE_GROUP_PROPERTIES.layout.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.position.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	oli: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	ul: [
		COMPONENT_STYLE_GROUP_PROPERTIES.layout.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.position.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	ulli: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	tlli: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	tlcheckbox: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	links: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	linksHover: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	images: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	icBlock: [
		COMPONENT_STYLE_GROUP_PROPERTIES.layout.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.position.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	codeBlock: [
		COMPONENT_STYLE_GROUP_PROPERTIES.layout.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.position.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	codeBlockKeywords: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	codeBlockVariables: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	table: [
		COMPONENT_STYLE_GROUP_PROPERTIES.layout.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.position.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	th: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	tr: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	td: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	blockQuotes: [
		COMPONENT_STYLE_GROUP_PROPERTIES.layout.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.position.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	hr: [
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
	],
	video: [
		COMPONENT_STYLE_GROUP_PROPERTIES.layout.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.position.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	footNoteLink: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
	footNote: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
	],
};

export { propertiesDefinition, stylePropertiesDefinition };
