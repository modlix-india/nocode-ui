jest.mock('../../../components', () => ({ __esModule: true, default: new Map() }));
jest.mock('../../../App/usedComponents', () => ({ usedComponents: { lastAdded: () => 1 } }));

import { dotAlias, getPathsFrom } from '../getPaths';
import { addListener, innerSetData, PageStoreExtractor, setData } from '../../../context/StoreContext';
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
});
