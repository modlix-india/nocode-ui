import React, { CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usedComponents } from '../../App/usedComponents';
import {
	AutomationDoc,
	AutomationRun,
	Catalog,
	CheckReport,
	TRIGGER_KEY,
	Variable,
} from './automationTypes';
import {
	canEndAt,
	canMove,
	insertAt,
	InsertKind,
	moveNode,
	removeNode,
	updateNode,
} from './editOps';
import { BranchItem, FlowItem, Gap, Lane, layoutAutomation, Seq } from './layout';
import { CardRun, cardRun, issuesByNode, runView, RunView, runWords } from './runState';
import {
	allVariables,
	ASK_TITLE,
	askActionOf,
	CardText,
	cardPlainText,
	nodeCard,
	nodeTitle,
	OptionLabeller,
	replyOf,
	triggerCard,
} from './sentences';
import { useOptionLabels } from './useOptions';
import { FloatLayer } from './FloatLayer';

/**
 * The automation drawn as sentence cards on a rail.
 *
 * Pure presentation over the layout and sentence modules: it holds no store
 * binding, so the page component and the chat's `flow` craft block draw the
 * same cards from the same code. Edits come back through `onDocChange` as a
 * whole new document.
 */

export type FlowMode = 'view' | 'edit' | 'run';

export interface FlowViewProps {
	doc?: AutomationDoc;
	catalog?: Catalog;
	run?: AutomationRun;
	check?: CheckReport;
	mode?: FlowMode;
	/** Smaller type and spacing, for the chat. */
	compact?: boolean;
	selectedKey?: string;
	/** Node keys to badge as changed (the chat marks what the agent just edited). */
	changed?: string[];
	appCode?: string;
	/** A card was clicked (edit mode, or any mode when given). `title` is its plain sentence. */
	onCardClick?: (key: string, title: string) => void;
	/** Edit mode: the new document after an insert, move or remove; `select` is a new node to select. */
	onDocChange?: (doc: AutomationDoc, select?: string) => void;
	/** Resolved style slots from the host component. */
	styles?: Record<string, CSSProperties | undefined>;
	/** Renders the host's design-mode helper for a slot. */
	slot?: (name: string) => React.ReactNode;
	className?: string;
	/** Placed beside the flow (the edit panel). */
	aside?: React.ReactNode;
	/** Closes the aside: its backdrop and Escape do it when it is shown as a sheet on a narrow screen. */
	onAsideClose?: () => void;
	emptyMessage?: string;
}

/**
 * Below this width of the component, the edit panel cannot sit beside the flow
 * (a 340px panel and a card column of about 380px): it opens over the page
 * instead, as a drawer from the right, or a sheet from the bottom on a phone
 * (LZT-2938). It never drops below the whole flow.
 */
export const SHEET_BELOW = 740;

/** The component's width as it changes (0 until measured, and where nothing can measure it). */
function useWidth(ref: React.RefObject<HTMLElement | null>): number {
	const [width, setWidth] = useState(0);
	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		setWidth(el.getBoundingClientRect().width);
		if (typeof ResizeObserver === 'undefined') return;
		const ro = new ResizeObserver(entries => {
			const w = entries[0]?.contentRect?.width;
			if (typeof w === 'number') setWidth(w);
		});
		ro.observe(el);
		return () => ro.disconnect();
	}, [ref]);
	return width;
}

/** The nearest ancestor that scrolls vertically (the page), or undefined. */
function scrollerOf(el: HTMLElement | null): HTMLElement | undefined {
	for (let e = el?.parentElement; e; e = e.parentElement) {
		const oy = getComputedStyle(e).overflowY;
		if (oy === 'auto' || oy === 'scroll') return e;
	}
	return undefined;
}

/** True when the element does not scroll with the page: outside it, or fixed or sticky inside it. */
function staysPut(e: Element, scroller: HTMLElement): boolean {
	if (!scroller.contains(e)) return true;
	for (let x: Element | null = e; x && x !== scroller; x = x.parentElement) {
		const pos = getComputedStyle(x).position;
		if (pos === 'fixed' || pos === 'sticky') return true;
	}
	return false;
}

/**
 * How far below the top of the page's scrolling area the side panel must stick
 * so that nothing laid over that area (an app's top bar) covers its title
 * (LZT-2938). Reads what is drawn at the panel's column just under the top of
 * the scrolling area: anything there that is not the page itself is an overlay.
 */
export function panelTopOffset(root: HTMLElement, panel: HTMLElement, min = 8): number {
	const scroller = scrollerOf(root);
	if (!scroller || typeof document.elementsFromPoint !== 'function') return min;
	const top = scroller.getBoundingClientRect().top;
	const p = panel.getBoundingClientRect();
	const x = p.left + p.width / 2;
	// Looks down the panel's column over the first SCAN px of the page for anything laid over it.
	let clear = top;
	for (let y = top + 2; y < top + SCAN; y += 6) {
		const over = document
			.elementsFromPoint(x, y)
			.find(e => !e.contains(root) && !root.contains(e) && staysPut(e, scroller));
		if (!over) continue;
		const bottom = over.getBoundingClientRect().bottom;
		if (bottom > clear) clear = bottom;
		if (bottom > y) y = bottom;
	}
	return clear > top ? Math.round(clear - top + min) : min;
}

/** The fitted flow is never shorter than this, however little room the window leaves. */
export const FIT_MIN = 360;

/**
 * The height that lets the editor end at the bottom of the page's scrolling
 * area when the page is scrolled to the top (LZT-2938), or undefined where
 * there is no scrolling area to fit.
 */
export function fittedHeight(root: HTMLElement, bottomRoom = 24): number | undefined {
	const scroller = scrollerOf(root);
	if (!scroller || !scroller.clientHeight) return undefined;
	const top =
		root.getBoundingClientRect().top -
		scroller.getBoundingClientRect().top +
		scroller.scrollTop;
	return Math.max(FIT_MIN, Math.round(scroller.clientHeight - top - bottomRoom));
}

/** How far down from the top of the page an overlay (a top bar) is looked for. */
const SCAN = 160;

/** The edit panel as a drawer or bottom sheet over the page, with a backdrop; Escape closes it. */
function AsideSheet({ children, onClose }: { children: React.ReactNode; onClose?: () => void }) {
	useEffect(() => {
		if (!onClose) return;
		const esc = (e: KeyboardEvent) => {
			if (e.key === 'Escape' && !e.defaultPrevented) onClose();
		};
		document.addEventListener('keydown', esc);
		return () => document.removeEventListener('keydown', esc);
	}, [onClose]);
	if (typeof document === 'undefined') return null;
	return createPortal(
		<div className="comp compAutomationFlow _afSheetLayer">
			<div className="_afScrim" aria-hidden="true" onClick={onClose} />
			{children}
		</div>,
		document.body,
	);
}

const INSERT_CHOICES: Array<{ kind: InsertKind; label: string }> = [
	{ kind: 'ACTION', label: 'Do something' },
	{ kind: 'WAIT', label: 'Wait' },
	{ kind: 'WAIT_UNTIL', label: 'Wait until a date and time' },
	{ kind: 'ASK', label: ASK_TITLE },
	{ kind: 'CHECK', label: 'Check' },
	{ kind: 'SPLIT', label: 'Do at the same time' },
	{ kind: 'END', label: 'End' },
];

/**
 * Inserts a step at `gap`. An ASK (LZT-3075) runs the catalog's asking action, and keeps what answers
 * it (the action's `ask` block) on the node.
 */
export function insertStep(
	doc: AutomationDoc,
	catalog: Catalog | undefined,
	gap: Gap,
	kind: InsertKind,
): { doc: AutomationDoc; key: string } {
	const r = insertAt(doc, gap, kind);
	if (kind !== 'ASK') return r;
	const act = askActionOf(catalog);
	return {
		key: r.key,
		doc: updateNode(r.doc, r.key, { action: act?.key, reply: replyOf(act) }),
	};
}

const VERB_CLASS: Record<string, string> = {
	WHEN: '_when',
	DO: '_do',
	WAIT: '_wait',
	IF: '_if',
	ASK: '_ask',
	'AT THE SAME TIME': '_split',
	END: '_end',
};

function gapId(g: Gap): string {
	return `${g.start ? 's' : ''}${g.indices.join(',')}|${g.from ?? ''}|${g.branch ?? ''}|${g.to ?? ''}|${g.laneEnd ? 'e' : ''}`;
}

interface Ctx {
	doc: AutomationDoc;
	catalog?: Catalog;
	mode: FlowMode;
	vars: Variable[];
	labeller: OptionLabeller;
	run?: RunView;
	errors: Record<string, string[]>;
	warnings: Record<string, string[]>;
	changed: Set<string>;
	selectedKey?: string;
	openGap: string;
	setOpenGap: (id: string) => void;
	onCardClick?: (key: string, title: string) => void;
	onDocChange?: (doc: AutomationDoc, select?: string) => void;
	styles: Record<string, CSSProperties | undefined>;
	slot?: (name: string) => React.ReactNode;
}

function Sentence({ card }: { card: CardText }) {
	return (
		<span className="_afSentence">
			{card.segments.map((s, i) =>
				s.chip ? (
					<span key={i} className={`_afChip${s.empty ? ' _empty' : ''}`}>
						{s.text}
					</span>
				) : (
					<React.Fragment key={i}>{s.text}</React.Fragment>
				),
			)}
		</span>
	);
}

function RunBadge({ r, ask }: { r?: CardRun; ask?: boolean }) {
	if (!r) return null;
	return <span className={`_afRunBadge _${r.state}`}>{runWords(r, ask)}</span>;
}

function Card({
	ctx,
	nodeKey,
	card,
	removable,
}: {
	ctx: Ctx;
	nodeKey: string;
	card: CardText;
	removable?: boolean;
}) {
	const isTrigger = nodeKey === TRIGGER_KEY;
	const plain = cardPlainText(card);
	const errors = ctx.errors[nodeKey] ?? (isTrigger ? ctx.errors[''] : undefined);
	const warnings = ctx.warnings[nodeKey];
	const r =
		ctx.mode === 'run'
			? isTrigger
				? triggerRun(ctx.run)
				: cardRun(ctx.run, nodeKey)
			: undefined;
	const clickable =
		!!ctx.onCardClick && (ctx.mode === 'edit' || ctx.mode === 'view' || ctx.mode === 'run');
	const selected = ctx.selectedKey === nodeKey;
	// LZT-3075: in a run, a question step shows what it asked.
	const question = ctx.mode === 'run' ? ctx.run?.questions?.[nodeKey] : undefined;
	const classes = [
		'_afCard',
		VERB_CLASS[card.verb] ?? '',
		selected ? '_selected' : '',
		errors?.length ? '_hasError' : '',
		r ? `_run_${r.state}` : '',
		ctx.changed.has(nodeKey) ? '_changed' : '',
	]
		.filter(Boolean)
		.join(' ');

	const body = (
		<>
			<span className="_afVerb">{card.verb}</span>
			<span className="_afBody">
				{card.title && <span className="_afTitle">{card.title}</span>}
				<Sentence card={card} />
				{card.detail && <span className="_afDetail">{card.detail}</span>}
				{question && <span className="_afDetail _afQuestion">Asked: {question}</span>}
				{(r || errors?.length || warnings?.length || ctx.changed.has(nodeKey)) && (
					<span className="_afBadges">
						<RunBadge r={r} ask={ctx.doc.nodes?.[nodeKey]?.type === 'ASK'} />
						{ctx.changed.has(nodeKey) && (
							<span className="_afChangedBadge">changed</span>
						)}
						{errors?.map((e, i) => (
							<span key={`e${i}`} className="_afIssue _error">
								{e}
							</span>
						))}
						{warnings?.map((w, i) => (
							<span key={`w${i}`} className="_afIssue _warning">
								{w}
							</span>
						))}
					</span>
				)}
			</span>
		</>
	);

	const doc = ctx.doc;
	const edit = ctx.mode === 'edit' && !isTrigger && ctx.onDocChange;
	return (
		<div className={classes} style={ctx.styles.card} data-node={nodeKey}>
			{ctx.slot?.('card')}
			{clickable ? (
				<button
					type="button"
					className="_afCardMain"
					aria-pressed={ctx.mode === 'edit' ? selected : undefined}
					aria-label={card.title ? `${card.title}: ${plain}` : plain}
					onClick={() => ctx.onCardClick?.(nodeKey, plain)}
				>
					{body}
				</button>
			) : (
				<div className="_afCardMain">{body}</div>
			)}
			{edit && (
				<span className="_afCardTools">
					<button
						type="button"
						className="_afTool"
						title="Move up"
						aria-label={`Move up: ${plain}`}
						disabled={!canMove(doc, nodeKey, -1)}
						onClick={() => ctx.onDocChange!(moveNode(doc, nodeKey, -1))}
					>
						<i className="fa fa-solid fa-arrow-up" aria-hidden="true" />
					</button>
					<button
						type="button"
						className="_afTool"
						title="Move down"
						aria-label={`Move down: ${plain}`}
						disabled={!canMove(doc, nodeKey, 1)}
						onClick={() => ctx.onDocChange!(moveNode(doc, nodeKey, 1))}
					>
						<i className="fa fa-solid fa-arrow-down" aria-hidden="true" />
					</button>
					{removable !== false && (
						<button
							type="button"
							className="_afTool _remove"
							title="Remove"
							aria-label={`Remove: ${plain}`}
							onClick={() => ctx.onDocChange!(removeNode(doc, nodeKey))}
						>
							<i className="fa fa-solid fa-xmark" aria-hidden="true" />
						</button>
					)}
				</span>
			)}
		</div>
	);
}

function triggerRun(view: RunView | undefined): CardRun | undefined {
	if (!view) return undefined;
	// LZT-3080: a held run has not started; LZT-3078, LZT-3081: how a chat ended.
	if (view.held) return { state: 'waiting', note: view.held };
	if (view.ended) return { state: 'done', at: view.endedAt, note: view.ended };
	return { state: 'done', at: view.startedAt };
}

function RailGap({ ctx, gap }: { ctx: Ctx; gap?: Gap }) {
	const ref = useRef<HTMLDivElement>(null);
	const menuRef = useRef<HTMLDivElement | null>(null);
	const [addButton, setAddButton] = useState<HTMLButtonElement | null>(null);
	const id = gap ? gapId(gap) : '';
	const open = !!gap && ctx.openGap === id;
	const setOpenGap = ctx.setOpenGap;
	useEffect(() => {
		if (!open) return;
		const close = (e: MouseEvent) => {
			const t = e.target as Node;
			if (!ref.current?.contains(t) && !menuRef.current?.contains(t)) setOpenGap('');
		};
		document.addEventListener('mousedown', close);
		return () => document.removeEventListener('mousedown', close);
	}, [open, setOpenGap]);

	if (ctx.mode !== 'edit' || !gap || !ctx.onDocChange)
		return <div className="_afGap" aria-hidden="true" />;
	const choices = INSERT_CHOICES.filter(
		c =>
			(c.kind !== 'END' || canEndAt(gap)) && (c.kind !== 'ASK' || !!askActionOf(ctx.catalog)),
	);
	return (
		<div className={`_afGap _editable${open ? ' _open' : ''}`} ref={ref}>
			<button
				ref={setAddButton}
				type="button"
				className="_afAdd"
				aria-label="Add a step here"
				aria-haspopup="menu"
				aria-expanded={open}
				onClick={() => ctx.setOpenGap(open ? '' : id)}
			>
				+
			</button>
			{open && (
				<FloatLayer anchor={addButton} offsetX={26} gap={-10} layerRef={menuRef}>
					<div className="_afAddMenu" role="menu" style={ctx.styles.addMenu}>
						{choices.map(c => (
							<button
								key={c.kind}
								type="button"
								role="menuitem"
								className="_afAddChoice"
								onClick={() => {
									ctx.setOpenGap('');
									const r = insertStep(ctx.doc, ctx.catalog, gap, c.kind);
									ctx.onDocChange!(r.doc, r.key);
								}}
								onKeyDown={e => {
									if (e.key === 'Escape') ctx.setOpenGap('');
								}}
							>
								{c.kind === 'ASK'
									? (askActionOf(ctx.catalog)?.title ?? c.label)
									: c.label}
							</button>
						))}
					</div>
				</FloatLayer>
			)}
		</div>
	);
}

function GotoCard({ ctx, target }: { ctx: Ctx; target: string }) {
	return (
		<div className="_afCard _goto" style={ctx.styles.card}>
			<div className="_afCardMain">
				<span className="_afVerb">GO BACK</span>
				<span className="_afBody">
					<span className="_afSentence">
						Go back to{' '}
						<span className="_afChip">{nodeTitle(ctx.doc, ctx.catalog, target)}</span>
					</span>
				</span>
			</div>
		</div>
	);
}

function laneEndsInItself(lane: Lane): boolean {
	const last = lane.seq.items[lane.seq.items.length - 1];
	if (!last) return false;
	return last.kind === 'goto' || (last.kind === 'card' && last.node.type === 'END');
}

function BranchBlock({ ctx, item }: { ctx: Ctx; item: BranchItem }) {
	const card = nodeCard(ctx.doc, ctx.catalog, item.key, ctx.vars, ctx.labeller);
	const taken = ctx.mode === 'run' ? ctx.run?.branches[item.key] : undefined;
	const reached = ctx.mode === 'run' && !!ctx.run?.byNode[item.key];
	const plain = cardPlainText(card);
	return (
		<div className={`_afBranch${item.mergeKey ? ' _merged' : ''}`}>
			<Card ctx={ctx} nodeKey={item.key} card={card} />
			<div
				className="_afLanes"
				role="group"
				aria-label={`Paths after: ${plain}`}
				style={ctx.styles.lanes}
			>
				{ctx.slot?.('lanes')}
				{item.lanes.map((lane, i) => {
					// A skipping wait (LZT-3031) names its branch only when it left by "missed";
					// once it is done without one, it went on by the normal way.
					const waitLeft =
						item.type === 'WAIT' &&
						reached &&
						(!!taken || ctx.run?.byNode[item.key]?.state === 'done');
					const isTaken =
						item.type === 'SPLIT'
							? reached
							: item.type === 'WAIT'
								? waitLeft &&
									String(taken ?? '').toLowerCase() === String(lane.branch ?? '')
								: !!taken &&
									String(taken).toLowerCase() ===
										String(lane.branch).toLowerCase();
					const notTaken =
						ctx.mode === 'run' &&
						reached &&
						!isTaken &&
						(item.type !== 'WAIT' || waitLeft);
					return (
						<div
							key={`${lane.label}-${i}`}
							className={`_afLane${lane.closes ? ' _closes' : ''}${isTaken ? ' _taken' : ''}${notTaken ? ' _notTaken' : ''}`}
							role="group"
							aria-label={`${lane.label} path${isTaken ? ', taken' : ''}`}
						>
							<div className="_afLaneLabel" style={ctx.styles.laneLabel}>
								{lane.label}
							</div>
							<SeqView ctx={ctx} seq={lane.seq} />
							{!lane.closes && !laneEndsInItself(lane) && (
								<div className="_afLaneStop">Stops here</div>
							)}
						</div>
					);
				})}
			</div>
		</div>
	);
}

function ItemView({ ctx, item }: { ctx: Ctx; item: FlowItem }) {
	if (item.kind === 'goto') return <GotoCard ctx={ctx} target={item.target} />;
	if (item.kind === 'branch') return <BranchBlock ctx={ctx} item={item} />;
	const card = nodeCard(ctx.doc, ctx.catalog, item.key, ctx.vars, ctx.labeller);
	return <Card ctx={ctx} nodeKey={item.key} card={card} />;
}

function SeqView({ ctx, seq }: { ctx: Ctx; seq: Seq }) {
	return (
		<div className="_afSeq">
			{seq.items.map((item, i) => (
				<React.Fragment key={item.kind === 'goto' ? `goto-${item.target}-${i}` : item.key}>
					<RailGap ctx={ctx} gap={item.before} />
					<ItemView ctx={ctx} item={item} />
				</React.Fragment>
			))}
			{seq.tail && <RailGap ctx={ctx} gap={seq.tail} />}
		</div>
	);
}

export function FlowView(props: Readonly<FlowViewProps>) {
	const {
		doc: rawDoc,
		catalog,
		run,
		check,
		mode = 'view',
		compact,
		selectedKey,
		changed,
		appCode,
		onCardClick,
		onDocChange,
		styles = {},
		slot,
		className,
		aside,
		onAsideClose,
		emptyMessage = 'Nothing to show yet.',
	} = props;
	const rootRef = useRef<HTMLDivElement>(null);
	const width = useWidth(rootRef);
	const asSheet = !!aside && width > 0 && width < SHEET_BELOW;

	// Beside the flow, the panel sticks just under anything laid over the top of the page.
	const [panelTop, setPanelTop] = useState<number | undefined>();
	useEffect(() => {
		if (!aside || asSheet) return;
		const root = rootRef.current;
		const panel = root?.querySelector('._afPanel') as HTMLElement | null;
		if (!root || !panel) return;
		setPanelTop(panelTopOffset(root, panel));
	}, [!!aside, asSheet, width]);

	// The editor fits the window (LZT-2938): the flow scrolls inside its own column, so the
	// page itself does not scroll away from the Save, Test and Publish buttons above it.
	const fit = mode === 'edit' && !compact && width >= SHEET_BELOW;
	const [fitHeight, setFitHeight] = useState<number | undefined>();
	useEffect(() => {
		if (!fit) return;
		const h = rootRef.current ? fittedHeight(rootRef.current) : undefined;
		if (
			h !== fitHeight &&
			(h === undefined || fitHeight === undefined || Math.abs(h - fitHeight) > 1)
		)
			setFitHeight(h);
	});
	useEffect(() => {
		if (!fit) return;
		const again = () =>
			setFitHeight(rootRef.current ? fittedHeight(rootRef.current) : undefined);
		window.addEventListener('resize', again);
		return () => window.removeEventListener('resize', again);
	}, [fit]);

	// The card being edited is brought into view, beside the panel or above the sheet.
	useEffect(() => {
		if (!selectedKey || mode !== 'edit') return;
		const card = Array.from(rootRef.current?.querySelectorAll('[data-node]') ?? []).find(
			e => e.getAttribute('data-node') === selectedKey,
		);
		(card as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
	}, [selectedKey, mode]);

	// The style block is emitted once something reports the component as used.
	// The chat draws this view without the page component, so it reports here.
	useEffect(() => usedComponents.using('AutomationFlow'), []);

	const doc = rawDoc ?? {};
	const layout = useMemo(() => layoutAutomation(doc), [doc]);
	const vars = useMemo(() => allVariables(doc, catalog), [doc, catalog]);
	const labeller = useOptionLabels(doc, catalog, appCode ?? doc.appCode);
	const rv = useMemo(() => runView(run), [run]);
	const issues = useMemo(() => issuesByNode(check), [check]);
	const changedSet = useMemo(() => new Set(changed ?? []), [changed]);
	const [openGap, setOpenGap] = useState('');

	const ctx: Ctx = {
		doc,
		catalog,
		mode,
		vars,
		labeller,
		run: rv,
		errors: issues.errors,
		warnings: issues.warnings,
		changed: changedSet,
		selectedKey,
		openGap,
		setOpenGap,
		onCardClick,
		onDocChange,
		styles,
		slot,
	};

	// Edit mode always draws the WHEN card and the first "+", so a new automation starts from nothing.
	const hasAnything =
		mode === 'edit' || (!!rawDoc && (!!doc.trigger || !!Object.keys(doc.nodes ?? {}).length));

	return (
		<div
			ref={rootRef}
			style={
				{
					...(panelTop !== undefined && aside && !asSheet
						? { '--_afPanelTop': `${panelTop}px` }
						: {}),
					...(fit && fitHeight !== undefined ? { '--_afFitH': `${fitHeight}px` } : {}),
				} as CSSProperties
			}
			className={`_afRoot _${mode}${compact ? ' _compact' : ''}${aside && !asSheet ? ' _withAside' : ''}${fit && fitHeight !== undefined ? ' _fit' : ''}${className ? ` ${className}` : ''}`}
		>
			<div className="_afFlow" style={styles.flow} role="group" aria-label="Automation steps">
				{slot?.('flow')}
				{!hasAnything ? (
					<div className="_afEmpty">{emptyMessage}</div>
				) : (
					<div className="_afSeq _afMain">
						<Card
							ctx={ctx}
							nodeKey={TRIGGER_KEY}
							card={triggerCard(doc, catalog, vars, labeller)}
							removable={false}
						/>
						<SeqView ctx={ctx} seq={layout.seq} />
					</div>
				)}
				{layout.orphans.length > 0 && (
					<div className="_afOrphans" role="group" aria-label="Steps not connected">
						<div className="_afLaneLabel">Not connected to the flow</div>
						<div className="_afSeq _afLoose">
							{layout.orphans.map(k => (
								<Card
									key={k}
									ctx={ctx}
									nodeKey={k}
									card={nodeCard(doc, catalog, k, vars, labeller)}
								/>
							))}
						</div>
					</div>
				)}
			</div>
			{asSheet ? <AsideSheet onClose={onAsideClose}>{aside}</AsideSheet> : aside}
		</div>
	);
}
