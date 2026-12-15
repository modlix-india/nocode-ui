import { repeaterItemProps, repeaterListProps } from '../repeaterItemProps';
import { propertiesDefinition } from '../arrayRepeaterProperties';

describe('repeaterItemProps', () => {
	it('keeps every item a Tab stop announced as a button by default', () => {
		for (const off of [undefined, false]) {
			const p = repeaterItemProps(off);
			expect(p.tabIndex).toBe(0);
			expect(p.role).toBe('button');
			expect(typeof p.onKeyDown).toBe('function');
		}
	});

	it('makes the items plain containers with plainItems', () => {
		expect(repeaterItemProps(true)).toEqual({});
		expect(repeaterItemProps(true, 'NONE')).toEqual({});
	});

	it('makes plain items list items of a LIST repeater', () => {
		expect(repeaterItemProps(true, 'LIST')).toEqual({ role: 'listitem' });
	});

	it('leaves button items as they are in a LIST repeater', () => {
		expect(repeaterItemProps(false, 'LIST').role).toBe('button');
	});

	it('declares plainItems off by default', () => {
		const def = propertiesDefinition.find(e => e.name === 'plainItems');
		expect(def).toBeDefined();
		expect(def?.defaultValue).toBe(false);
	});
});

describe('repeaterListProps', () => {
	it('keeps the repeater unannounced by default', () => {
		expect(repeaterListProps(undefined, undefined)).toEqual({ role: 'none' });
		expect(repeaterListProps('NONE', undefined)).toEqual({ role: 'none' });
	});

	it('makes a named list with LIST', () => {
		expect(repeaterListProps('LIST', 'Products')).toEqual({
			role: 'list',
			'aria-label': 'Products',
		});
	});

	it('declares ariaRole NONE by default and an accessible name', () => {
		const role = propertiesDefinition.find(e => e.name === 'ariaRole');
		expect(role?.defaultValue).toBe('NONE');
		expect(role?.enumValues?.map(e => e.name)).toEqual(['NONE', 'LIST']);
		expect(propertiesDefinition.find(e => e.name === 'accessibleName')).toBeDefined();
	});
});
