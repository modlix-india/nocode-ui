import { cloneDoc } from './editOps';
import { findTrigger } from './sentences';
import { AutomationDoc, Catalog, Condition, ConditionGroup, TriggerRef } from './automationTypes';

/**
 * Conditions that name a field without its prefix (LZT-3031): `stage` where
 * the editor and the engine read `trigger.stage`. The engine looks the field
 * up under `trigger`, so such a filter never holds, and the editor cannot find
 * the field (no label, no choices, the raw id on the card). Each bare name
 * that is one of the trigger's fields becomes `trigger.<name>`; in a stop rule
 * or a wait for an event, a field of that event becomes `event.<name>` first.
 * Returns the same document when nothing needs it.
 */
export function withTriggerPaths(
	doc: AutomationDoc | undefined,
	catalog: Catalog | undefined,
): AutomationDoc | undefined {
	if (!doc || !catalog) return doc;
	const trigFields = new Set((findTrigger(catalog, doc.trigger?.key)?.fields ?? []).map(f => f.name));
	if (!trigFields.size) return doc;
	const eventFields = (key: string | undefined) =>
		new Set((findTrigger(catalog, key)?.fields ?? []).map(f => f.name));

	let changed = false;
	const fix = (c: Condition | undefined, events?: Set<string>): Condition | undefined => {
		if (!c) return c;
		if (Array.isArray((c as ConditionGroup).conditions)) {
			const g = c as ConditionGroup;
			return { ...g, conditions: g.conditions.map(x => fix(x, events) as Condition) };
		}
		const raw = String((c as any).field ?? '');
		const m = /^(\s*\{\{\s*)?([A-Za-z_]\w*)(\s*\}\}\s*)?$/.exec(raw);
		if (!m) return c;
		const name = m[2];
		const prefix = events?.has(name) ? 'event' : trigFields.has(name) ? 'trigger' : undefined;
		if (!prefix) return c;
		changed = true;
		return { ...c, field: `${m[1] ?? ''}${prefix}.${name}${m[3] ?? ''}` } as Condition;
	};
	const fixRef = (r: TriggerRef | undefined): TriggerRef | undefined =>
		r?.filter ? { ...r, filter: fix(r.filter, eventFields(r.key)) as ConditionGroup } : r;

	const next = cloneDoc(doc);
	if (next.trigger?.filter) next.trigger = { ...next.trigger, filter: fix(next.trigger.filter) as ConditionGroup };
	if (next.exitWhen) next.exitWhen = next.exitWhen.map(r => fixRef(r) as TriggerRef);
	for (const node of Object.values(next.nodes ?? {})) {
		if (!node) continue;
		if (node.condition) node.condition = fix(node.condition) as ConditionGroup;
		if (node.untilEvent) node.untilEvent = fixRef(node.untilEvent);
	}
	return changed ? next : doc;
}
