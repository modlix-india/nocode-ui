import type { Chart as ChartJS, Plugin } from 'chart.js';

/**
 * Opt-in synced hover and pinning across charts (ADZ-2654). Charts that carry the same
 * `syncGroup` share one hovered x position: pointing at a bar or dot of one chart snaps the
 * hover (the crosshair, the highlighted bar or dot and the tooltip) onto the same position of
 * every chart in the group. With `syncPinOnClick`, a click pins that position on all of them
 * (the pointer can then leave or move, nothing follows it); a click on the pinned position
 * lets go, a click on another position moves the pin.
 *
 * Positions are matched by index, so the charts of a group are expected to carry the same
 * number of x positions (the 11 Trend cards do). A group's pin is dropped when a chart's x
 * labels change (a new range or filter) or no longer reach the pinned position.
 *
 * Off unless `plugins.syncHover` is in a chart's options (the `syncGroup` property is set):
 * the plugin, registered once with the others, returns at once for every other chart.
 */

export interface SyncHoverOptions {
	enabled?: boolean;
	group?: string;
	pin?: boolean;
}

interface SyncGroup {
	charts: Set<any>;
	/** The index the pointer is over (on any chart of the group), or null. */
	hover: number | null;
	/** The pinned index, or null. */
	pinned: number | null;
	/** The x labels the pin was set on. */
	sig: string;
}

const groups = new Map<string, SyncGroup>();

/** Tests: forget every group. */
export function resetSyncGroups(): void {
	groups.clear();
}

/** The state of a group, for tests and for callers that want to show it. */
export function syncState(
	group: string,
): { hover: number | null; pinned: number | null; charts: number } | undefined {
	const g = groups.get(group);
	return g ? { hover: g.hover, pinned: g.pinned, charts: g.charts.size } : undefined;
}

export function syncOptionsOf(chart: any): (SyncHoverOptions & { group: string }) | undefined {
	const o = chart?.options?.plugins?.syncHover;
	return o && typeof o === 'object' && o.enabled && typeof o.group === 'string' && o.group !== ''
		? (o as SyncHoverOptions & { group: string })
		: undefined;
}

function labelSig(chart: any): string {
	const l = chart?.data?.labels;
	return Array.isArray(l) ? l.map(String).join('|') : '';
}

function labelCount(chart: any): number {
	const l = chart?.data?.labels;
	return Array.isArray(l) ? l.length : 0;
}

function leave(chart: any): void {
	const name: string | undefined = chart.$syncGroupName;
	if (name === undefined) return;
	const g = groups.get(name);
	if (g) {
		g.charts.delete(chart);
		if (g.charts.size === 0) groups.delete(name);
	}
	delete chart.$syncGroupName;
}

function join(chart: any, name: string): SyncGroup {
	if (chart.$syncGroupName !== undefined && chart.$syncGroupName !== name) leave(chart);
	let g = groups.get(name);
	if (!g) {
		g = { charts: new Set(), hover: null, pinned: null, sig: '' };
		groups.set(name, g);
	}
	g.charts.add(chart);
	chart.$syncGroupName = name;
	return g;
}

function inArea(chart: any, event: any): boolean {
	const a = chart?.chartArea;
	if (!a || !event || !Number.isFinite(event.x) || !Number.isFinite(event.y)) return false;
	return event.x >= a.left && event.x <= a.right && event.y >= a.top && event.y <= a.bottom;
}

/** The x index under the pointer, or null when it is outside the plot area. */
export function indexAt(chart: any, event: any): number | null {
	if (!inArea(chart, event)) return null;
	try {
		const items = chart.getElementsAtEventForMode(
			event,
			'index',
			{ intersect: false, axis: chart.options?.indexAxis === 'y' ? 'y' : 'x' },
			true,
		);
		const i = items?.[0]?.index;
		return typeof i === 'number' ? i : null;
	} catch {
		return null;
	}
}

/** The elements of every shown data set at an index (a skipped or missing point is left out). */
export function activeAt(
	chart: any,
	index: number,
): Array<{ datasetIndex: number; index: number }> {
	const out: Array<{ datasetIndex: number; index: number }> = [];
	const n = chart?.data?.datasets?.length ?? 0;
	for (let d = 0; d < n; d++) {
		if (chart.isDatasetVisible && !chart.isDatasetVisible(d)) continue;
		const el = chart.getDatasetMeta?.(d)?.data?.[index];
		if (!el || el.skip === true) continue;
		out.push({ datasetIndex: d, index });
	}
	return out;
}

/** Puts a chart's hover (and tooltip) on an index, or clears it for null. */
export function showIndex(chart: any, index: number | null, draw: boolean): void {
	const list = index === null ? [] : activeAt(chart, index);
	let pos = { x: 0, y: 0 };
	if (list.length) {
		const el = chart.getDatasetMeta(list[0].datasetIndex).data[index as number];
		const p = el?.getProps ? el.getProps(['x', 'y'], true) : el;
		if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) pos = { x: p.x, y: p.y };
	}
	chart.setActiveElements?.(list);
	chart.tooltip?.setActiveElements?.(list, pos);
	if (draw) chart.draw?.();
}

function syncAll(g: SyncGroup, except: any, draw: boolean): void {
	const index = g.pinned !== null ? g.pinned : g.hover;
	g.charts.forEach(c => {
		if (c === except) return;
		showIndex(c, index !== null && index < labelCount(c) ? index : null, draw);
	});
}

export const syncHoverPlugin: Plugin = {
	id: 'syncHover',
	afterUpdate(chart: ChartJS) {
		const o = syncOptionsOf(chart);
		if (!o) {
			leave(chart);
			return;
		}
		const g = join(chart, o.group);
		if (g.pinned === null) return;
		if (labelSig(chart) !== g.sig || g.pinned >= labelCount(chart)) {
			// The range or the filter changed: the pin no longer points at the same thing.
			g.pinned = null;
			g.hover = null;
			syncAll(g, chart, true);
			showIndex(chart, null, false);
			return;
		}
		showIndex(chart, g.pinned, false);
	},
	beforeEvent(chart: ChartJS, args: any) {
		const o = syncOptionsOf(chart);
		if (!o) return undefined;
		const g = groups.get(o.group);
		if (!g || g.pinned === null) return undefined;
		const type = args?.event?.type;
		// Pinned: the pointer moving or leaving changes nothing, on any chart of the group.
		if (type === 'mousemove' || type === 'mouseout') return false;
		return undefined;
	},
	afterEvent(chart: ChartJS, args: any) {
		const o = syncOptionsOf(chart);
		if (!o) return;
		const g = join(chart, o.group);
		const event = args?.event;
		const type = event?.type;
		if (type === 'mousemove') {
			const at = indexAt(chart, event);
			if (at === g.hover) return;
			g.hover = at;
			syncAll(g, chart, true);
		} else if (type === 'mouseout') {
			if (g.hover === null) return;
			g.hover = null;
			syncAll(g, chart, true);
		} else if (type === 'click' && o.pin === true) {
			const at = indexAt(chart, event);
			if (at === null) return;
			g.hover = at;
			g.pinned = g.pinned === at ? null : at;
			g.sig = labelSig(chart);
			// The click also moved this chart's own hover to the clicked point: every chart
			// (this one too) is put on the pin, or on the hover when the pin was let go.
			syncAll(g, null, true);
			args.changed = true;
		}
	},
	afterDestroy(chart: ChartJS) {
		leave(chart);
	},
};
