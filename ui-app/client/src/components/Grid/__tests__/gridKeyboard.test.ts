import { gridKeyboardProps } from '../gridKeyboard';

describe('gridKeyboardProps', () => {
	const key = (k: string, own = true) => {
		const target = {};
		return {
			key: k,
			target,
			currentTarget: own ? target : {},
			preventDefault: jest.fn(),
		} as any;
	};

	it('adds nothing by default', () => {
		expect(gridKeyboardProps(false, () => {}, undefined, undefined)).toEqual({});
		expect(gridKeyboardProps(undefined, () => {}, undefined, true)).toEqual({});
	});

	it('names the grid without making it a button', () => {
		expect(gridKeyboardProps(false, undefined, 'Meta lead form', undefined)).toEqual({
			'aria-label': 'Meta lead form',
		});
	});

	it('does nothing to a grid without a click handler', () => {
		expect(gridKeyboardProps(true, undefined, undefined, undefined)).toEqual({});
	});

	it('makes a clickable grid a focusable button that Enter and Space press', () => {
		const click = jest.fn();
		const p = gridKeyboardProps(true, click, 'Setup', false);
		expect(p.role).toBe('button');
		expect(p.tabIndex).toBe(0);
		expect(p['aria-label']).toBe('Setup');
		expect(p['aria-pressed']).toBe(false);
		const enter = key('Enter');
		p.onKeyDown(enter);
		p.onKeyDown(key(' '));
		p.onKeyDown(key('a'));
		expect(click).toHaveBeenCalledTimes(2);
		expect(enter.preventDefault).toHaveBeenCalled();
	});

	it('leaves key presses from a field inside the grid alone', () => {
		const click = jest.fn();
		gridKeyboardProps(true, click, undefined, undefined).onKeyDown(key('Enter', false));
		expect(click).not.toHaveBeenCalled();
	});

	it('announces a container grid as a list or a tablist (ADZ-2015, ADZ-2004)', () => {
		expect(gridKeyboardProps(false, undefined, 'Topics', undefined, 'TABLIST')).toEqual({
			'aria-label': 'Topics',
			role: 'tablist',
		});
		expect(gridKeyboardProps(false, undefined, undefined, undefined, 'LIST')).toEqual({
			role: 'list',
		});
		expect(gridKeyboardProps(false, undefined, undefined, undefined, 'NONE')).toEqual({});
	});

	it('makes a TAB grid a tab: aria-selected, only the selected tab is a Tab stop', () => {
		const on = gridKeyboardProps(true, () => {}, undefined, true, 'TAB');
		expect(on.role).toBe('tab');
		expect(on['aria-selected']).toBe(true);
		expect(on.tabIndex).toBe(0);
		expect(on['aria-pressed']).toBeUndefined();
		const off = gridKeyboardProps(true, () => {}, undefined, false, 'TAB');
		expect(off['aria-selected']).toBe(false);
		expect(off.tabIndex).toBe(-1);
		// not known which one is selected: every tab stays reachable
		expect(gridKeyboardProps(true, () => {}, undefined, undefined, 'TAB').tabIndex).toBe(0);
	});

	it('moves between the tabs of the tablist with the arrow keys, Home and End', () => {
		document.body.innerHTML =
			'<div role="tablist"><div role="tab" tabindex="0" id="a"></div><div><div role="tab" tabindex="-1" id="b"></div></div><div role="tab" tabindex="-1" id="c"></div></div>';
		const [a, b, c] = ['a', 'b', 'c'].map(id => document.getElementById(id)!);
		const clicks: string[] = [];
		[a, b, c].forEach(el => el.addEventListener('click', () => clicks.push(el.id)));
		const press = (el: HTMLElement, k: string) => {
			const ev = { key: k, target: el, currentTarget: el, preventDefault: jest.fn() } as any;
			gridKeyboardProps(true, () => clicks.push('own'), undefined, false, 'TAB').onKeyDown(
				ev,
			);
			return ev;
		};
		const right = press(a, 'ArrowRight');
		expect(right.preventDefault).toHaveBeenCalled();
		expect(document.activeElement).toBe(b);
		press(c, 'ArrowRight');
		press(a, 'ArrowLeft');
		press(b, 'Home');
		press(b, 'End');
		press(b, 'Enter');
		const other = press(b, 'a');
		expect(other.preventDefault).not.toHaveBeenCalled();
		expect(clicks).toEqual(['b', 'a', 'c', 'a', 'c', 'own']);
		document.body.innerHTML = '';
	});

	it('a button grid ignores the arrow keys', () => {
		const click = jest.fn();
		const ev = { key: 'ArrowRight', target: {}, preventDefault: jest.fn() } as any;
		ev.currentTarget = ev.target;
		gridKeyboardProps(true, click, undefined, undefined).onKeyDown(ev);
		expect(click).not.toHaveBeenCalled();
		expect(ev.preventDefault).not.toHaveBeenCalled();
	});
});
