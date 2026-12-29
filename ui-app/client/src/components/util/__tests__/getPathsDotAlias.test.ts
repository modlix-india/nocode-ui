jest.mock('../../../components', () => ({ __esModule: true, default: new Map() }));
jest.mock('../../../App/usedComponents', () => ({ usedComponents: { lastAdded: () => 1 } }));

import { dotAlias, getPathsFrom } from '../getPaths';
import {
	addListener,
	getDataFromPath,
	innerSetData,
	PageStoreExtractor,
	setData,
} from '../../../context/StoreContext';
import { ParentExtractor } from '../../../context/ParentExtractor';

// The Competitors page's product tick (ADZ-2819): the icon reads a key computed from
// the repeater row, the click writes the same place in dot form.
const TICK =
	"'mso-' + ((((Page.drTog[Parent._id + 'k'] = true) ? (Page.drTogV[Parent._id + 'k'] = true) : " +
	"(Page.dirPP[Page.dr.head + '_' + Parent._id] = true))) ? 'check_box' : 'check_box_outline_blank')";

function tickPaths() {
	innerSetData('Store.pageData.adLib2819.prodList', [{ _id: '420' }, { _id: '421' }]);
	innerSetData('Store.pageData.adLib2819.dr', { head: '' });
	const pe = PageStoreExtractor.getForContext('adLib2819');
	const par = new ParentExtractor([
		{ location: 'Page.prodList[1]', index: 1, pageName: 'adLib2819' } as any,
	]);
	const maps = new Map<string, any>([
		[pe.getPrefix(), pe],
		[par.getPrefix(), par],
	]);
	return getPathsFrom({ location: { type: 'EXPRESSION', expression: TICK } } as any, maps);
}

describe('dotAlias', () => {
	it('turns quoted and numeric bracket keys into dot keys', () => {
		expect(dotAlias('Page.drTog["421k"]')).toBe('Page.drTog.421k');
		expect(dotAlias('Page.list[1].x')).toBe('Page.list.1.x');
		expect(dotAlias('Page.a["x"].b[2]["y"]')).toBe('Page.a.x.b.2.y');
	});

	it('leaves paths with no bracket, or a key holding a dot, alone', () => {
		expect(dotAlias('Page.drTog.421k')).toBeUndefined();
		expect(dotAlias('Page.m["a.b"]')).toBeUndefined();
	});

	it.each([
		'नाम',
		'Terms & Conditions v6 Accepted',
		'Site Visit',
		'a-b',
		'a/b',
		'50%',
		'and',
		'Not',
	])('leaves the key "%s" in brackets, its dot form is not a path', key => {
		expect(dotAlias(`Page.m["${key}"]`)).toBeUndefined();
		expect(dotAlias(`Page.list[1]["${key}"].x`)).toBe(`Page.list.1["${key}"].x`);
	});

	it.each([
		'Store.lzt3161.m["421k"]',
		'Store.lzt3161.m["6ac84a2013af"]',
		'Store.lzt3161.m["note"]',
		'Store.lzt3161.list[1]["a & b"].x',
		'Store.lzt3161.grid[1][2]',
	])('reads the same value through the alias of %s', path => {
		innerSetData('Store.lzt3161', {
			m: { '421k': 'A', '6ac84a2013af': 'C', note: 'D' },
			list: [{}, { 'a & b': { x: 'E' } }],
			grid: [[], [0, 0, 'F']],
		});
		const error = jest.spyOn(console, 'error').mockImplementation(() => {});
		const value = getDataFromPath(path, []);
		expect(value).toBeDefined();
		expect(getDataFromPath(dotAlias(path)!, [])).toBe(value);
		expect(error).not.toHaveBeenCalled();
		error.mockRestore();
	});
});

describe('getPathsFrom with a computed key', () => {
	it('watches the dot form beside the bracket form', () => {
		const paths = tickPaths();
		expect(paths.has('Page.drTog["421k"]')).toBe(true);
		expect(paths.has('Page.drTog.421k')).toBe(true);
		expect(paths.has('Page.drTogV.421k')).toBe(true);
		expect(paths.has('Page.dirPP._421')).toBe(true);
	});

	it('wakes the listener for a dot write and for a bracket write', () => {
		const fired: string[] = [];
		const off = addListener('adLib2819', p => fired.push(p), ...Array.from(tickPaths()));
		setData('Page.drTog.421k', true, 'adLib2819');
		expect(fired.length).toBeGreaterThan(0);
		fired.splice(0);
		setData('Page.drTogV["421k"]', true, 'adLib2819');
		expect(fired.length).toBeGreaterThan(0);
		off();
	});

	it('a key with spaces and "&" logs nothing and does not stop later listeners', () => {
		const error = jest.spyOn(console, 'error').mockImplementation(() => {});
		const log = jest.spyOn(console, 'log').mockImplementation(() => {});
		innerSetData('Store.pageData.cp3161.act', [
			{ activityName: 'Terms & Conditions v6 Accepted' },
		]);
		const pe = PageStoreExtractor.getForContext('cp3161');
		const par = new ParentExtractor([
			{ location: 'Page.act[0]', index: 0, pageName: 'cp3161' } as any,
		]);
		const paths = getPathsFrom(
			{
				location: {
					type: 'EXPRESSION',
					expression: "Page.imageForLogs[Parent.activityName] ?? 'edit.svg'",
				},
			} as any,
			new Map<string, any>([
				[pe.getPrefix(), pe],
				[par.getPrefix(), par],
			]),
		);
		expect(paths.has('Page.imageForLogs["Terms & Conditions v6 Accepted"]')).toBe(true);

		const icon = jest.fn();
		const later = jest.fn();
		const offIcon = addListener('cp3161', icon, ...Array.from(paths));
		const offLater = addListener('cp3161', later, 'Page.imageForLogs.other');
		jest.useFakeTimers();
		setData('Page.imageForLogs', { other: 'x.svg' }, 'cp3161');
		expect(() => jest.runAllTimers()).not.toThrow();
		jest.useRealTimers();
		expect(icon).toHaveBeenCalledTimes(1);
		expect(later).toHaveBeenCalledTimes(1);
		expect(error).not.toHaveBeenCalled();
		expect(log).not.toHaveBeenCalled();
		offIcon();
		offLater();
		error.mockRestore();
		log.mockRestore();
	});
});
