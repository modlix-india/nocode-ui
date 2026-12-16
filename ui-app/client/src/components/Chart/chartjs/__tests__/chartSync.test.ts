/**
 * @jest-environment jsdom
 */
import {
	activeAt,
	indexAt,
	resetSyncGroups,
	syncHoverPlugin,
	syncOptionsOf,
	syncState,
} from '../chartSync';
import { anySeries, applySeriesToOptions, seriesWanted } from '../seriesOptIn';
import { propertiesDefinition } from '../../chartProperties';

const theme = { lineColor: '#999999', textColor: '#151719' };
const P: any = syncHoverPlugin;

/** A chart with `n` x positions, 40 px apart from x = 20, and one or more data sets. */
function fakeChart(
	group: string | undefined,
	n = 5,
	opts: { pin?: boolean; sets?: number; labels?: string[] } = {},
) {
	const sets = opts.sets ?? 2;
	const labels = opts.labels ?? Array.from({ length: n }, (_, i) => 'x' + i);
	const calls: string[] = [];
	const chart: any = {
		options: {
			plugins:
				group === undefined
					? {}
					: { syncHover: { enabled: true, group, pin: opts.pin === true } },
		},
		chartArea: { left: 0, right: 40 * n, top: 0, bottom: 100 },
		data: { labels, datasets: Array.from({ length: sets }, () => ({})) },
		active: [] as any[],
		tipActive: [] as any[],
		draws: 0,
		isDatasetVisible: () => true,
		getDatasetMeta: (d: number) => ({
			data: labels.map((_, i) => ({
				x: 20 + i * 40,
				y: 50 - d * 10,
				skip: d === 1 && i === 3,
			})),
		}),
		getElementsAtEventForMode: (e: any) => {
			const i = Math.min(labels.length - 1, Math.max(0, Math.floor(e.x / 40)));
			return [{ datasetIndex: 0, index: i }];
		},
		setActiveElements(l: any[]) {
			chart.active = l;
			calls.push('active:' + l.map(a => a.datasetIndex + '.' + a.index).join(','));
		},
		tooltip: {
			setActiveElements(l: any[]) {
				chart.tipActive = l;
			},
		},
		draw() {
			chart.draws++;
		},
		calls,
	};
	return chart;
}

const move = (x: number, y = 50) => ({ event: { type: 'mousemove', x, y } });
const click = (x: number, y = 50) => ({ event: { type: 'click', x, y } });
const out = () => ({ event: { type: 'mouseout', x: -1, y: -1 } });

function mount(...charts: any[]) {
	charts.forEach(c => P.afterUpdate(c));
}

beforeEach(() => resetSyncGroups());

describe('synced hover and pin', () => {
	test('the properties are off by default and a chart without them is not wanted', () => {
		const byName = new Map(propertiesDefinition.map(p => [p.name, p]));
		expect(byName.has('syncGroup')).toBe(true);
		expect(byName.get('syncGroup')!.defaultValue).toBeUndefined();
		expect(byName.get('syncPinOnClick')!.defaultValue).toBe(false);
		for (const p of [
			undefined,
			{},
			{ syncGroup: '' },
			{ syncGroup: '  ' },
			{ syncPinOnClick: true },
		]) {
			expect(anySeries(seriesWanted(p as any))).toBe(false);
		}
		const options = { plugins: {} };
		expect(applySeriesToOptions(options, { syncGroup: '' } as any, theme)).toBe(options);
	});

	test('a group in the properties becomes plugin options and index hover', () => {
		const o = applySeriesToOptions(
			{ plugins: {} },
			{ syncGroup: ' trend ', syncPinOnClick: true } as any,
			theme,
		);
		expect(o.plugins.syncHover).toEqual({ enabled: true, group: 'trend', pin: true });
		expect(o.interaction.mode).toBe('index');
		expect(o.plugins.hoverCrosshair).toBeUndefined();
		const o2 = applySeriesToOptions({ plugins: {} }, { syncGroup: 't' } as any, theme);
		expect(o2.plugins.syncHover.pin).toBe(false);
	});

	test('a chart without the option is left alone', () => {
		const c = fakeChart(undefined);
		expect(syncOptionsOf(c)).toBeUndefined();
		P.afterUpdate(c);
		expect(P.beforeEvent(c, move(50))).toBeUndefined();
		P.afterEvent(c, move(50));
		P.afterEvent(c, click(50));
		expect(c.calls).toHaveLength(0);
		expect(syncState('trend')).toBeUndefined();
	});

	test('hover on one chart puts the others on the same position', () => {
		const a = fakeChart('t');
		const b = fakeChart('t');
		const c = fakeChart('t');
		const lone = fakeChart('other');
		mount(a, b, c, lone);
		expect(syncState('t')!.charts).toBe(3);
		P.afterEvent(a, move(90)); // x 90 -> index 2
		expect(syncState('t')!.hover).toBe(2);
		expect(b.active.map((e: any) => e.index)).toEqual([2, 2]);
		expect(c.tipActive.map((e: any) => e.datasetIndex)).toEqual([0, 1]);
		expect(b.draws).toBe(1);
		// the chart the pointer is on keeps its own hover
		expect(a.calls).toHaveLength(0);
		// another group is not touched
		expect(lone.calls).toHaveLength(0);
		// the same position again: nothing to redo
		P.afterEvent(a, move(95));
		expect(b.draws).toBe(1);
		P.afterEvent(a, move(130)); // index 3
		expect(b.active[0].index).toBe(3);
	});

	test('a skipped point is left out of the shared hover', () => {
		const b = fakeChart('t');
		expect(activeAt(b, 3).map(e => e.datasetIndex)).toEqual([0]);
		expect(activeAt(b, 2).map(e => e.datasetIndex)).toEqual([0, 1]);
	});

	test('leaving the chart clears the others', () => {
		const a = fakeChart('t');
		const b = fakeChart('t');
		mount(a, b);
		P.afterEvent(a, move(50));
		expect(b.active).toHaveLength(2);
		P.afterEvent(a, out());
		expect(syncState('t')!.hover).toBeNull();
		expect(b.active).toEqual([]);
	});

	test('outside the plot area is no position', () => {
		const a = fakeChart('t');
		expect(indexAt(a, { x: 50, y: 500 })).toBeNull();
		expect(indexAt(a, { x: 50, y: 50 })).toBe(1);
		mount(a);
		P.afterEvent(a, move(50, 500));
		expect(syncState('t')!.hover).toBeNull();
	});

	test('click pins on every chart, a click on the same position lets go', () => {
		const a = fakeChart('t', 5, { pin: true });
		const b = fakeChart('t', 5, { pin: true });
		mount(a, b);
		P.afterEvent(a, click(90));
		expect(syncState('t')!.pinned).toBe(2);
		expect(a.active[0].index).toBe(2);
		expect(b.active[0].index).toBe(2);
		// pinned: the pointer moving or leaving is ignored, on both charts
		expect(P.beforeEvent(a, move(170))).toBe(false);
		expect(P.beforeEvent(b, out())).toBe(false);
		expect(P.beforeEvent(b, click(170))).toBeUndefined();
		// a click on another position moves the pin
		P.afterEvent(b, click(170));
		expect(syncState('t')!.pinned).toBe(4);
		expect(a.active[0].index).toBe(4);
		// the same position again lets go; the hover is where the pointer is
		P.afterEvent(b, click(170));
		expect(syncState('t')!.pinned).toBeNull();
		expect(syncState('t')!.hover).toBe(4);
		expect(P.beforeEvent(a, move(10))).toBeUndefined();
		P.afterEvent(a, move(10));
		expect(b.active[0].index).toBe(0);
	});

	test('without syncPinOnClick a click pins nothing', () => {
		const a = fakeChart('t');
		const b = fakeChart('t');
		mount(a, b);
		P.afterEvent(a, click(90));
		expect(syncState('t')!.pinned).toBeNull();
	});

	test('a pin survives a redraw of the same x values and is dropped when they change', () => {
		const a = fakeChart('t', 5, { pin: true });
		const b = fakeChart('t', 5, { pin: true });
		mount(a, b);
		P.afterEvent(a, click(90));
		b.active = [];
		P.afterUpdate(b);
		expect(b.active[0].index).toBe(2);
		// new x values on a chart (a filter or period change)
		a.data.labels = ['p', 'q', 'r', 's', 't'];
		P.afterUpdate(a);
		expect(syncState('t')!.pinned).toBeNull();
		expect(b.active).toEqual([]);
	});

	test('a pin beyond a shorter chart shows nothing on it and a destroyed chart leaves the group', () => {
		const a = fakeChart('t', 5, { pin: true });
		const short = fakeChart('t', 2, { pin: true });
		mount(a, short);
		P.afterEvent(a, click(170)); // index 4
		expect(short.active).toEqual([]);
		P.afterDestroy(short);
		expect(syncState('t')!.charts).toBe(1);
		P.afterDestroy(a);
		expect(syncState('t')).toBeUndefined();
	});
});
