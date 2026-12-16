/**
 * ADZ-2656: the compact widget catalog (Dashboard `compactLibrary`): four columns of small cards, a
 * type badge on each preview, and the count line in the top bar. Every rule hangs on `_rpC4` or
 * `_rpLibTop`, classes only the compact catalog uses, so the library everywhere else is unchanged.
 * Kept out of reportStyle.ts so that file stays as it was.
 */
export function libraryCss(P: string): string {
	return `
	${P} ._rpLibTop { align-items: center; }
	${P} ._rpLibTop ._rpLibCount { flex: 1; min-width: 0; font: var(--rp-small-font); color: var(--rp-muted); }
	${P} ._rpC4 { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
	${P} ._rpC4 ._rpCard { position: relative; }
	${P} ._rpC4 ._rpCardMini { height: 112px; margin: 8px 8px 0; padding: 10px 12px 0; border-radius: 8px; background: var(--rp-soft); }
	${P} ._rpC4 ._rpCardMini:has(._rpKpi) { height: 96px; }
	${P} ._rpC4 ._rpTypeBadge { position: absolute; top: 14px; right: 16px; z-index: 1; padding: 1px 8px; border-radius: 10px; font: var(--rp-small-font); color: var(--rp-muted); background: var(--rp-surface); border: 1px solid var(--rp-border); pointer-events: none; }
	${P} ._rpC4 ._rpCardBody { padding: 8px 12px 10px; }
	@media (max-width: 1100px) {
		${P} ._rpC4 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
	}
	@media (max-width: 900px) {
		${P} ._rpC4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	}
	@media (max-width: 640px) {
		${P} ._rpC4 { grid-template-columns: minmax(0, 1fr); gap: 12px; }
	}
	`;
}
