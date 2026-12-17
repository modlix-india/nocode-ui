import { readFileSync } from 'fs';
import { join } from 'path';
import { propertiesDefinition, textAreaResizeClass } from '../textAreaProperties';

// textAssistProperties pulls in the whole component index (and TextArea itself) through
// TextAssist; that cycle is not what these tests are about.
jest.mock('../../util/textAssistProperties', () => ({ TEXT_ASSIST_PROPERTIES: [] }));

const prop = (name: string) => propertiesDefinition.find(p => p.name === name);

describe('TextArea resize prop', () => {
	it('is an opt-in enum of none and vertical, default none', () => {
		const resize = prop('resize');
		expect(resize).toBeDefined();
		expect(resize?.defaultValue).toBe('none');
		expect((resize?.enumValues ?? []).map(e => e.name)).toEqual(['none', 'vertical']);
	});

	it('adds the resize class only for vertical', () => {
		expect(textAreaResizeClass('vertical')).toBe('_resizeVertical');
		expect(textAreaResizeClass('none')).toBe('');
		expect(textAreaResizeClass(undefined)).toBe('');
		expect(textAreaResizeClass('both')).toBe('');
	});

	it('keeps resize none as the default and turns the class into resize vertical', () => {
		const css = readFileSync(join(__dirname, '..', 'TextAreaStyle.tsx'), 'utf8');
		expect(css).toMatch(/\$\{PREFIX\} textarea \{[^}]*resize: none;/);
		expect(css).toMatch(/\$\{PREFIX\}\._resizeVertical textarea \{\s*resize: vertical;\s*\}/);
	});
});
