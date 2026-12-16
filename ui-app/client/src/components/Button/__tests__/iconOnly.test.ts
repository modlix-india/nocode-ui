import { isIconOnlyButton } from '../buttonIconOnly';
import { readFileSync } from 'fs';
import { join } from 'path';

const base = {
	label: '',
	hasLeftIconOrImage: true,
	hasRightIconOrImage: false,
	hasShortcut: false,
};

describe('isIconOnlyButton', () => {
	it('is true for a left icon with no label', () => {
		expect(isIconOnlyButton(base)).toBe(true);
		expect(isIconOnlyButton({ ...base, label: undefined })).toBe(true);
		expect(isIconOnlyButton({ ...base, label: '   ' })).toBe(true);
	});

	it('is false when a label is shown, so every labelled button keeps its icon gap', () => {
		expect(isIconOnlyButton({ ...base, label: 'Save' })).toBe(false);
		expect(isIconOnlyButton({ ...base, label: 0 })).toBe(false);
	});

	it('is false with no left icon, a right icon or a shortcut chip', () => {
		expect(isIconOnlyButton({ ...base, hasLeftIconOrImage: false })).toBe(false);
		expect(isIconOnlyButton({ ...base, hasRightIconOrImage: true })).toBe(false);
		expect(isIconOnlyButton({ ...base, hasShortcut: true })).toBe(false);
	});
});

describe('Button wiring', () => {
	const dir = join(__dirname, '..');
	it('marks the button _iconOnly and the style zeroes only the left icon margin', () => {
		const tsx = readFileSync(join(dir, 'Button.tsx'), 'utf8');
		expect(tsx).toContain("iconOnly ? '_iconOnly' : ''");
		const css = readFileSync(join(dir, 'ButtonStyle.tsx'), 'utf8');
		expect(css).toMatch(
			/_withLeftIcon\._iconOnly\[class\]\[class\] \._leftButtonIcon \{\s*margin: 0;/,
		);
	});
});
