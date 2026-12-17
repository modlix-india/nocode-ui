/**
 * ADZ-2716: the action queue widget (ui/ActionQueue.tsx) and the row button of a table widget. Every rule hangs on
 * `_rpQ*` classes (or `_rpRowBtn`), which only those parts use, so no other report looks different. Kept out of
 * reportStyle.ts. The severity colours are theme variables with a neutral fallback (reportStyle.ts REPORT_VARS).
 */
export function queueCss(P: string): string {
	return `
	${P} ._rpQ { display: flex; flex-direction: column; gap: 10px; height: 100%; min-height: 0; overflow: hidden; }
	${P} ._rpQBar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; }
	${P} ._rpQPills { display: inline-flex; gap: 2px; padding: 3px; border-radius: 8px; background: var(--rp-soft); max-width: 100%; overflow-x: auto; scrollbar-width: none; }
	${P} ._rpQPill { flex: none; font: var(--rp-small-font); color: var(--rp-muted); background: transparent; border: none; border-radius: 6px; padding: 5px 12px; cursor: pointer; white-space: nowrap; }
	${P} ._rpQPill:hover { color: var(--rp-text); }
	${P} ._rpQPill._on { color: var(--rp-text); background: var(--rp-surface); font-weight: 600; box-shadow: 0 0 0 1px var(--rp-border); }
	${P} ._rpQAll { flex: none; }
	${P} ._rpQRows { display: flex; flex-direction: column; gap: 8px; flex: 1; min-height: 0; overflow-y: auto; }
	${P} ._rpQRow { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 12px; border: 1px solid var(--rp-border); border-radius: 8px; background: var(--rp-soft); box-sizing: border-box; flex: none; }
	${P} ._rpQText { display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1; }
	${P} ._rpQHead { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; min-width: 0; }
	${P} ._rpQSev, ${P} ._rpQType { display: inline-flex; align-items: center; flex: none; padding: 2px 10px; border-radius: 999px; font: var(--rp-small-font); font-weight: 600; white-space: nowrap; border: 1px solid transparent; }
	${P} ._rpQType { background: var(--rp-surface); border-color: var(--rp-border); font-weight: 500; }
	${P} ._rpQSev._critical { color: var(--rp-sev-critical); background: var(--rp-sev-critical-wash); border-color: var(--rp-sev-critical); }
	${P} ._rpQSev._high { color: var(--rp-sev-high); background: var(--rp-sev-high-wash); border-color: var(--rp-sev-high); }
	${P} ._rpQSev._opportunity { color: var(--rp-sev-opportunity); background: var(--rp-sev-opportunity-wash); border-color: var(--rp-sev-opportunity); }
	${P} ._rpQSev._housekeeping { color: var(--rp-sev-housekeeping); background: var(--rp-sev-housekeeping-wash); border-color: var(--rp-sev-housekeeping); }
	${P} ._rpQTitle { font-weight: 600; min-width: 0; overflow-wrap: anywhere; }
	${P} ._rpQCtx { color: var(--rp-muted); font: var(--rp-small-font); overflow-wrap: anywhere; }
	${P} ._rpQBtn, ${P} ._rpRowBtn { box-sizing: border-box; flex: none; }
	${P} ._rpQBtn { width: 116px; min-width: 116px; max-width: 116px; }
	${P} ._rpTable td._rpRowAct, ${P} ._rpTable th._rpRowAct { text-align: right; width: 1%; white-space: nowrap; }
	@media (max-width: 640px) {
		${P} ._rpQRow { flex-wrap: wrap; }
		${P} ._rpQBtn { width: 100%; max-width: none; }
	}
	`;
}
