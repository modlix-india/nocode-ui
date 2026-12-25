import { Better, ReportCatalog, ReportSpec } from './reportTypes';

/**
 * ADZ-2815: which way of a KPI's measure is good, so its change is coloured for the better or the
 * worse rather than by the arrow alone (a lower cost per lead is good news, more spend is neither).
 *
 * A hint wins: `better` on the spec's derived measure, else on the catalog field (or a function
 * source's column). Without one the shape of the measure decides, never its name:
 * - a ratio of a money measure to a measure that is not money is a cost per unit (cost per lead,
 *   CPC, CPM, cost per conversation): less is better;
 * - a percent (click-through rate) or a count (leads, impressions): more is better;
 * - a money measure on its own (spend, budget): neither.
 */
export function measureBetter(
	spec: ReportSpec | undefined,
	catalog: ReportCatalog | undefined,
	key: string | undefined,
): Better {
	if (!spec || !key) return 'UP';
	const source = catalog?.sources?.[spec.source];
	const fieldOf = (k: string | undefined) => (k ? source?.fields?.[k] : undefined);
	const measureOf = (as: string) => spec.measures?.find(m => m.as === as);
	const isMoney = (as: string) => {
		const m = measureOf(as);
		if (!m || m.fn === 'COUNT') return false;
		return fieldOf(m.field)?.format === 'MONEY';
	};
	const d = spec.derived?.find(x => x.as === key);
	if (d) {
		if (d.better) return d.better;
		if (d.ratio) {
			const [a, b] = d.ratio;
			return isMoney(a) && !isMoney(b) ? 'DOWN' : 'UP';
		}
		return d.difference ? 'NONE' : 'UP';
	}
	const m = measureOf(key);
	if (m) {
		const f = m.fn === 'COUNT' ? undefined : fieldOf(m.field);
		if (f?.better) return f.better;
		return f?.format === 'MONEY' ? 'NONE' : 'UP';
	}
	// A function source names its result columns.
	const col = source?.columns?.[key];
	if (col?.better === 'UP' || col?.better === 'DOWN' || col?.better === 'NONE') return col.better;
	return col?.format === 'MONEY' ? 'NONE' : 'UP';
}

/** good / bad / neutral for a change in direction `dir` of a measure whose good way is `better`. */
export function deltaTone(dir: 'up' | 'down' | 'flat', better: Better): 'good' | 'bad' | 'neutral' {
	if (dir === 'flat' || better === 'NONE') return 'neutral';
	return (dir === 'up') === (better === 'UP') ? 'good' : 'bad';
}
