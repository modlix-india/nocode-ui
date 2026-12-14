import { buttonAriaProps } from '../buttonAria';
import { propertiesDefinition } from '../buttonProperties';

describe('buttonAriaProps', () => {
	it('adds nothing when expanded is not set', () => {
		expect(buttonAriaProps(undefined)).toEqual({});
		expect(buttonAriaProps(null)).toEqual({});
	});

	it('says whether what the button controls is open', () => {
		expect(buttonAriaProps(true)).toEqual({ 'aria-expanded': true });
		expect(buttonAriaProps(false)).toEqual({ 'aria-expanded': false });
	});

	it('declares expanded with no default', () => {
		const def = propertiesDefinition.find(e => e.name === 'expanded');
		expect(def).toBeDefined();
		expect(def?.defaultValue).toBeUndefined();
	});
});
