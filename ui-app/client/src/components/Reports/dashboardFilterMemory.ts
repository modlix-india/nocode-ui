import { DashboardFilters, Period, PERIODS } from './reportTypes';

/**
 * LZT-2976: the filter bar of a dashboard (Period, custom dates, the quick filters) is kept for
 * the browser tab, per catalog and group, so coming Back from a drill down (a WhatsApp funnel
 * step opening the Deals page) finds the dashboard as it was left. Session storage only: a new
 * tab, or a closed one, starts from the defaults again. Reset to defaults clears it like any pick.
 */

const PREFIX = 'rpDashFilters:';

export function dashboardFiltersKey(catalogFunction: string | undefined, name: string | undefined) {
	return `${PREFIX}${catalogFunction ?? ''}|${name ?? ''}`;
}

function store(): Storage | undefined {
	try {
		return typeof window !== 'undefined' ? window.sessionStorage : undefined;
	} catch {
		return undefined;
	}
}

/** The kept filters, or none; anything that is not a plain filter object is ignored. */
export function readDashboardFilters(key: string): DashboardFilters {
	try {
		const raw = store()?.getItem(key);
		if (!raw) return {};
		const v = JSON.parse(raw);
		if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
		const out: DashboardFilters = {};
		if ((PERIODS as readonly string[]).includes(v.period)) out.period = v.period as Period;
		if (typeof v.from === 'string' && v.from) out.from = v.from;
		if (typeof v.to === 'string' && v.to) out.to = v.to;
		if (v.quick && typeof v.quick === 'object' && !Array.isArray(v.quick)) {
			const quick: Record<string, any[]> = {};
			for (const [f, vals] of Object.entries(v.quick))
				if (Array.isArray(vals) && vals.length) quick[f] = vals;
			if (Object.keys(quick).length) out.quick = quick;
		}
		return out;
	} catch {
		return {};
	}
}

/** Keeps the filters; an empty filter bar removes the entry. */
export function writeDashboardFilters(key: string, filters: DashboardFilters | undefined) {
	const s = store();
	if (!s) return;
	try {
		const quick = Object.fromEntries(
			Object.entries(filters?.quick ?? {}).filter(([, v]) => Array.isArray(v) && v.length),
		);
		const kept: DashboardFilters = {
			...(filters?.period ? { period: filters.period } : {}),
			...(filters?.from ? { from: filters.from } : {}),
			...(filters?.to ? { to: filters.to } : {}),
			...(Object.keys(quick).length ? { quick } : {}),
		};
		if (Object.keys(kept).length) s.setItem(key, JSON.stringify(kept));
		else s.removeItem(key);
	} catch {
		// storage full or blocked: the filters simply are not kept
	}
}
