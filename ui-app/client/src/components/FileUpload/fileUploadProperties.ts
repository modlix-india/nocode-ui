import { Schema } from '@fincity/kirun-js';
import {
	SCHEMA_ANY_COMP_PROP,
	SCHEMA_BOOL_COMP_PROP,
	SCHEMA_NUM_COMP_PROP,
	SCHEMA_STRING_COMP_PROP,
	SCHEMA_VALIDATION,
} from '../../constants';
import {
	ComponentPropertyEditor,
	ComponentPropertyDefinition,
	ComponentStylePropertyDefinition,
	ComponentPropertyGroup,
} from '../../types/common';
import { COMMON_COMPONENT_PROPERTIES, COMPONENT_STYLE_GROUP_PROPERTIES } from '../util/properties';

const propertiesDefinition: Array<ComponentPropertyDefinition> = [
	COMMON_COMPONENT_PROPERTIES.analyticsLabel,
	{
		name: 'uploadViewType',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Upload Component Design',
		description: 'Upload component design type.',
		defaultValue: 'inline_design1',
		editor: ComponentPropertyEditor.ENUM,
		enumValues: [
			{
				name: '_inline_design1',
				displayName: 'Inline Upload Design 1',
				description: 'Inline Upload Design 1',
			},
			{
				name: '_inline_design2',
				displayName: 'Inline Upload Design 2',
				description: 'Inline Upload Design 2',
			},
			{
				name: '_inline_design3',
				displayName: 'Inline Upload Design 3',
				description: 'Inline Upload Design 3',
			},
			{
				name: '_inline_design4',
				displayName: 'Inline Upload Design 4',
				description: 'Inline Upload Design 4',
			},
			{
				name: '_inline_icon_design1',
				displayName: 'Inline Icon Design 1',
				description: 'Inline Icon Design 1',
			},
			{
				name: '_droparea_design1',
				displayName: 'Droparea Upload Design 1',
				description: 'Droparea Upload Design 1',
			},
			{
				name: '_droparea_design2',
				displayName: 'Droparea Upload Design 2',
				description: 'Droparea Upload Design 2',
			},
			{
				name: '_droparea_design3',
				displayName: 'Droparea Upload Design 3',
				description: 'Droparea Upload Design 3',
			},
			{
				name: '_only_icon_design1',
				displayName: 'Only icon design 1',
				description: 'Only icon design 1.',
			},
			{
				name: '_only_icon_design2',
				displayName: 'Only icon design 2',
				description: 'Only icon design 2.',
			},
		],
		group: ComponentPropertyGroup.BASIC,
	},
	COMMON_COMPONENT_PROPERTIES.colorScheme,
	{
		name: 'buttonLook',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Button look',
		description:
			"How the upload button looks: the theme's own upload button (default), or a small outlined button like a secondary Button.",
		defaultValue: '_themeButton',
		editor: ComponentPropertyEditor.ENUM,
		enumValues: [
			{
				name: '_themeButton',
				displayName: 'Theme upload button',
				description: "The theme's upload button (the look so far).",
			},
			{
				name: '_outlinedSmall',
				displayName: 'Small outlined button',
				description: 'A small outlined button with the icon before the text.',
			},
		],
		group: ComponentPropertyGroup.BASIC,
	},
	{
		name: 'uploadType',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Upload Value Type',
		group: ComponentPropertyGroup.ADVANCED,
		description: 'Value type of the upload component',
		editor: ComponentPropertyEditor.ENUM,
		defaultValue: 'FILE_OBJECT',
		enumValues: [
			{
				name: 'FILE_OBJECT',
				displayName: 'File Object',
				description: 'The value of the upload component is a file object',
			},
			{
				name: 'BINARY_TO_BASE_64',
				displayName: 'File Objects as base64 strings',
				description: 'The value of the upload component is a file objects as base64',
			},
			{
				name: 'BINARY_TO_BASE_64_WITH_MD',
				displayName: 'File Objects as base64 strings with metadata',
				description:
					'The value of the upload component is a file objects as base64 and file metadata',
			},
			{
				name: 'JSON_OBJECT',
				displayName: 'JSON Object',
				description: 'Reads the file and returns a JSON object from the file',
			},
			{
				name: 'JSON_LIST_CSV',
				displayName: 'JSON List of Lists from CSV',
				description: 'Reads the file and returns a JSON list of lists from the CSV file',
			},
			{
				name: 'JSON_LIST_TSV',
				displayName: 'JSON List of Lists from TSV',
				description: 'Reads the file and returns a JSON list of lists from the TSV file',
			},
			{
				name: 'JSON_LIST_CSV_OBJECTS',
				displayName: 'JSON List of Objects from CSV With Headers',
				description:
					'Reads the file and returns a JSON list of objects from the CSV file as the keys of the objects',
			},
			{
				name: 'JSON_LIST_TSV_OBJECTS',
				displayName: 'JSON List of Objects from TSV With Headers',
				description:
					'Reads the file and returns a JSON list of objects from the TSV file as the keys of the objects',
			},
			{
				name: 'STRING_TEXT',
				displayName: 'String Text',
				description: 'Reads the file and returns a string from the file',
			},
		],
	},
	{
		name: 'uploadIcon',
		schema: SCHEMA_ANY_COMP_PROP,
		displayName: 'Upload Icon',
		description: 'The icon that is shown in the upload box.',
		group: ComponentPropertyGroup.BASIC,
		editor: ComponentPropertyEditor.ICON,
	},
	{
		name: 'buttonText',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'button text for upload component',
		description: 'button text for upload component.',
		group: ComponentPropertyGroup.BASIC,
	},
	{
		name: 'mainText',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Main text for upload component',
		description: 'Main text for upload component.',
		group: ComponentPropertyGroup.BASIC,
	},
	{
		name: 'subText',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Sub text.',
		description:
			'This is the text below main text, usually used to help user with instructions on how to upload.',
		group: ComponentPropertyGroup.BASIC,
	},
	{
		name: 'isMultiple',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Upload multiple files at once.',
		description:
			'This values indicated whether the user can select multiple files or single file.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'maxFileSize',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Maximum file size (In bytes)',
		description: 'You can set a maximum size for a file that the user can upload.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: '1000000',
	},
	{
		name: 'maxFileSizeByType',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Maximum file size by type (In bytes)',
		group: ComponentPropertyGroup.ADVANCED,
		description:
			'Comma separated types with a maximum of their own, for example "image/*: 5242880, video/*: 16777216, .amr: 16777216". The first type that fits the file counts; any other file has the Maximum file size.',
	},
	{
		name: 'videoCodecs',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Allowed video codecs (MP4 and 3GP)',
		group: ComponentPropertyGroup.ADVANCED,
		description:
			'Comma separated codec names from the file, for example "avc1, avc3, mp4a" (H.264 video with AAC audio, what WhatsApp takes). When set, an MP4 or 3GP video using any other codec, or with no video in it, is refused when picked. Empty: no check.',
	},
	{
		name: 'options',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Upload File types',
		group: ComponentPropertyGroup.ADVANCED,
		description:
			'You can send a string of acceptable file types, this string must be according to the HTML standard for options attrubute of the input type file.',
	},
	{
		name: 'onSelectEvent',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Event to be run on selection of files.',
		group: ComponentPropertyGroup.EVENTS,
		editor: ComponentPropertyEditor.EVENT_SELECTOR,
		description:
			'This event is usually triggered after selection by user, used for upload immediately on selection instead of delegating the control to a button',
	},
	{
		name: 'hideSelectedFileName',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Hide selected file name.',
		description: 'Hide selected file name.',
		group: ComponentPropertyGroup.ADVANCED,
		defaultValue: false,
	},
	{
		name: 'showMandatoryAsterisk',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Mandatory',
		description: 'Indicates whether the user must select a file or not.',
		group: ComponentPropertyGroup.BASIC,
		defaultValue: false,
	},
	{
		name: 'label',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'File Upload Label text',
		description: "Label text that's shown on top of file upload component.",
		group: ComponentPropertyGroup.BASIC,
	},

	{
		name: 'noFloat',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Do not float Label',
		description: 'File upload without floating label.',
		defaultValue: false,
		group: ComponentPropertyGroup.BASIC,
	},
	{
		name: 'supportingText',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Supporting Text',
		description: 'Text to be shown to help with file upload.',
		translatable: true,
		group: ComponentPropertyGroup.BASIC,
	},
	COMMON_COMPONENT_PROPERTIES.validation,
	COMMON_COMPONENT_PROPERTIES.readOnly,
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
	uploadButton: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	selectedFiles: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
	],
	icon: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
	],
	closeIcon: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
	],
	validationMessagesContainer: [
		COMPONENT_STYLE_GROUP_PROPERTIES.layout.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.position.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	validationMessage: [
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	label: [
		COMPONENT_STYLE_GROUP_PROPERTIES.layout.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.position.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	supportText: [
		COMPONENT_STYLE_GROUP_PROPERTIES.layout.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.position.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
	subText: [
		COMPONENT_STYLE_GROUP_PROPERTIES.layout.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.position.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.spacing.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.typography.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.border.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.size.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.effects.type,
		COMPONENT_STYLE_GROUP_PROPERTIES.background.type,
	],
};

export { propertiesDefinition, stylePropertiesDefinition };
