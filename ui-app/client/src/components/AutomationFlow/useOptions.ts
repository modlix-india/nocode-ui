import { useEffect, useMemo, useRef, useState } from 'react';
import { loadOptions, resolveOptionValues, stableArgs } from './automationApi';
import { AutomationDoc, Catalog, OptionsRef, PickOption } from './automationTypes';
import { findAction, findTrigger, OptionLabeller } from './sentences';

const refKey = (r: OptionsRef) => `${r.namespace}.${r.name}`;

/** The chosen value(s) as strings: a list for "is one of", one value otherwise; blanks dropped. */
function keptValues(keep: any): string[] {
	const list = Array.isArray(keep) ? keep : keep === undefined || keep === null ? [] : [keep];
	return list.filter(v => v !== undefined && v !== null && v !== '').map(v => String(v));
}

/**
 * The options one picker offers and whether the list for the current args has
 * arrived. Re-fetches when the args change; until a list arrives for them the
 * answer is empty (a field without args behaves as it always did).
 *
 * `keep` is the value (or values) already chosen: when the list does not hold
 * one of them (an inactive product, or one added after the list was fetched),
 * its name is asked for and it is added to `opts` (LZT-2961), so the picker
 * shows the name and keeps the choice instead of showing the raw id. `base`
 * is the function's own list without those additions.
 */
export function useOptionsState(
	ref: OptionsRef | undefined,
	appCode?: string,
	args?: Record<string, any>,
	keep?: any,
): { opts: PickOption[]; loaded: boolean; base: PickOption[] } {
	const key = `${ref ? refKey(ref) : ''}|${stableArgs(args)}`;
	const [state, setState] = useState<{ key: string; opts: PickOption[] }>({ key, opts: [] });
	useEffect(() => {
		if (!ref) {
			setState({ key, opts: [] });
			return;
		}
		let live = true;
		loadOptions(ref, appCode, args).then(o => live && setState({ key, opts: o }));
		return () => {
			live = false;
		};
	}, [key, appCode]);
	const loaded = !!ref && state.key === key;
	const base = state.key === key ? state.opts : [];

	const kept = keptValues(keep);
	const missing = loaded ? kept.filter(v => !base.some(o => String(o.value) === v)) : [];
	const missingKey = missing.join('\u0001');
	const [extra, setExtra] = useState<{ key: string; opts: PickOption[] }>({ key: '', opts: [] });
	useEffect(() => {
		if (!ref || !missing.length) return;
		let live = true;
		resolveOptionValues(ref, appCode, missing).then(
			o => live && setExtra({ key: `${key}#${missingKey}`, opts: o }),
		);
		return () => {
			live = false;
		};
	}, [key, appCode, missingKey]);
	const added =
		extra.key === `${key}#${missingKey}`
			? extra.opts.filter(o => !base.some(b => String(b.value) === String(o.value)))
			: [];
	const opts = useMemo(() => (added.length ? [...base, ...added] : base), [base, added.length]);
	return { opts, loaded, base };
}

/** The options one picker offers; empty until (and unless) the function answers. */
export function useOptions(
	ref: OptionsRef | undefined,
	appCode?: string,
	args?: Record<string, any>,
): PickOption[] {
	return useOptionsState(ref, appCode, args).opts;
}

/**
 * Labels for option values on the cards ("t_123" -> "Welcome to Skyline").
 *
 * Collects every options function the document actually uses (the params of
 * its actions, the trigger's and wait events' filter fields), fetches each once
 * and answers a labeller. Until a list arrives a chip shows the raw value.
 */
export function useOptionLabels(
	doc: AutomationDoc | undefined,
	catalog: Catalog | undefined,
	appCode?: string,
): OptionLabeller {
	const wanted = useMemo(() => {
		const byName = new Map<string, OptionsRef>();
		const trig = findTrigger(catalog, doc?.trigger?.key);
		for (const f of trig?.fields ?? [])
			if (f.options) byName.set(`trigger.${f.name}`, f.options);
		// LZT-3074: a trigger setting's picked value (a product) is named on the trigger card.
		for (const p of trig?.params ?? [])
			if (p.options && doc?.trigger?.params?.[p.name] !== undefined)
				byName.set(p.name, p.options);
		for (const [key, node] of Object.entries(doc?.nodes ?? {})) {
			if (node?.type === 'ACTION' || node?.type === 'ASK') {
				const act = findAction(catalog, node.action);
				// A step's outputs with choices (LZT-3031 "Get latest deal": its stage) name their values in conditions.
				for (const o of act?.outputs ?? [])
					if (o.options) byName.set(`steps.${key}.${o.name}`, o.options);
				for (const p of act?.params ?? [])
					if (p.options && node.params?.[p.name] !== undefined && !byName.has(p.name))
						byName.set(p.name, p.options);
			}
			if (node?.type === 'WAIT' && node.untilEvent) {
				const ev = findTrigger(catalog, node.untilEvent.key);
				for (const f of ev?.fields ?? [])
					if (f.options) byName.set(`event.${f.name}`, f.options);
			}
		}
		return byName;
	}, [doc, catalog]);

	const [lists, setLists] = useState<Record<string, PickOption[]>>({});
	// Names asked for values a list does not hold (LZT-2961), per options function.
	const [named, setNamed] = useState<Record<string, PickOption[]>>({});
	const misses = useRef(new Map<string, { ref: OptionsRef; values: Set<string> }>());
	const asked = useRef(new Set<string>());
	const signature = Array.from(wanted.values()).map(refKey).sort().join('|');

	useEffect(() => {
		let live = true;
		const refs = new Map<string, OptionsRef>();
		for (const r of wanted.values()) refs.set(refKey(r), r);
		for (const [k, r] of refs) {
			if (lists[k]) continue;
			loadOptions(r, appCode).then(o => {
				if (live) setLists(prev => ({ ...prev, [k]: o }));
			});
		}
		return () => {
			live = false;
		};
	}, [signature, appCode]);

	// After each render: ask once for the names of values the cards showed raw.
	useEffect(() => {
		if (!misses.current.size) return;
		const todo = Array.from(misses.current.entries());
		misses.current.clear();
		for (const [k, { ref, values }] of todo) {
			const fresh = Array.from(values).filter(v => !asked.current.has(`${k}#${v}`));
			if (!fresh.length) continue;
			fresh.forEach(v => asked.current.add(`${k}#${v}`));
			resolveOptionValues(ref, appCode, fresh).then(o => {
				if (o.length) setNamed(prev => ({ ...prev, [k]: [...(prev[k] ?? []), ...o] }));
			});
		}
	});

	return useMemo<OptionLabeller>(
		() => (name, value) => {
			const r = wanted.get(name);
			if (!r) return undefined;
			const k = refKey(r);
			const v = String(value);
			const found =
				lists[k]?.find(o => String(o.value) === v) ??
				named[k]?.find(o => String(o.value) === v);
			if (found) return found.label;
			// Only once its list has arrived is a value known to be missing from it.
			if (lists[k] && value !== undefined && value !== null && value !== '') {
				const m = misses.current.get(k) ?? { ref: r, values: new Set<string>() };
				m.values.add(v);
				misses.current.set(k, m);
			}
			return undefined;
		},
		[wanted, lists, named],
	);
}
