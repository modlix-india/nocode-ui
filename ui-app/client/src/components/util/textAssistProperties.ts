import {
	SCHEMA_BOOL_COMP_PROP,
	SCHEMA_NUM_COMP_PROP,
	SCHEMA_STRING_COMP_PROP,
} from '../../constants';
import {
	ComponentPropertyDefinition,
	ComponentPropertyEditor,
	ComponentPropertyGroup,
} from '../../types/common';
import {
	DEFAULT_IMPROVE_ICON,
	DEFAULT_IMPROVE_URL,
	DEFAULT_MIC_ACTIVE_ICON,
	DEFAULT_MIC_ICON,
	DEFAULT_VOICE_MAX_SECONDS,
	DEFAULT_VOICE_URL,
} from '../../commonComponents/TextAssist';

/**
 * Voice input and Improve text on a TextArea or TextBox (LZT-2990). Every one is off or empty by default, so a field
 * that sets none of them looks and works exactly as before; a page turns them on per field.
 */
export const TEXT_ASSIST_PROPERTIES: Array<ComponentPropertyDefinition> = [
	{
		name: 'voiceInput',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Voice Input',
		description:
			'Shows a microphone button: the person speaks, and the text is put in at the cursor (or at the end). Nothing is saved until the page saves.',
		defaultValue: false,
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'voiceInputUrl',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Voice Input URL',
		description: `Where the recording is sent to be turned into text. Empty means ${DEFAULT_VOICE_URL}.`,
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'voiceMaxSeconds',
		schema: SCHEMA_NUM_COMP_PROP,
		displayName: 'Voice Input Max Seconds',
		description: `Longest recording in seconds; recording stops on its own then. At most ${DEFAULT_VOICE_MAX_SECONDS}.`,
		defaultValue: DEFAULT_VOICE_MAX_SECONDS,
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'voiceLanguage',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Voice Input Language',
		description:
			'The language spoken: auto (detect), en, hi, kn, te, ta, ml, mr, bn, gu, pa and the other Indian languages.',
		defaultValue: 'auto',
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'improveText',
		schema: SCHEMA_BOOL_COMP_PROP,
		displayName: 'Improve Text',
		description:
			'Shows an Improve button: fixes spelling, grammar and punctuation, keeps the meaning and language, and shows the suggestion to accept or not. The original stays until accepted, with an Undo after.',
		defaultValue: false,
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'improveTextUrl',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Improve Text URL',
		description: `Where the text is sent to be improved. Empty means ${DEFAULT_IMPROVE_URL}.`,
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'improveTextKind',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Improve Text Kind',
		description: 'What the text is, for the wording of the fix: comment or bio.',
		editor: ComponentPropertyEditor.ENUM,
		defaultValue: 'comment',
		group: ComponentPropertyGroup.ADVANCED,
		enumValues: [
			{ name: 'comment', displayName: 'Comment or note', description: 'A comment or note' },
			{ name: 'bio', displayName: 'Bio', description: 'A profile Bio' },
		],
	},
	{
		name: 'microphoneIcon',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Microphone Icon',
		description: 'Icon of the voice input button.',
		editor: ComponentPropertyEditor.ICON,
		defaultValue: DEFAULT_MIC_ICON,
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'microphoneActiveIcon',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Microphone Recording Icon',
		description: 'Icon of the voice input button while recording (it stops the recording).',
		editor: ComponentPropertyEditor.ICON,
		defaultValue: DEFAULT_MIC_ACTIVE_ICON,
		group: ComponentPropertyGroup.ADVANCED,
	},
	{
		name: 'improveTextIcon',
		schema: SCHEMA_STRING_COMP_PROP,
		displayName: 'Improve Text Icon',
		description: 'Icon of the Improve text button.',
		editor: ComponentPropertyEditor.ICON,
		defaultValue: DEFAULT_IMPROVE_ICON,
		group: ComponentPropertyGroup.ADVANCED,
	},
];

/** The props of TEXT_ASSIST_PROPERTIES as the component reads them. */
export interface TextAssistPropValues {
	voiceInput?: boolean;
	voiceInputUrl?: string;
	voiceMaxSeconds?: number;
	voiceLanguage?: string;
	improveText?: boolean;
	improveTextUrl?: string;
	improveTextKind?: string;
	microphoneIcon?: string;
	microphoneActiveIcon?: string;
	improveTextIcon?: string;
}
