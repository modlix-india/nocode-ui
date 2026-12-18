import React, { CSSProperties, useEffect, useId, useRef, useState } from 'react';
import {
	ANY_ROW_LABEL,
	DEFAULT_REMIND_AFTER,
	OTHER_ROW_LABEL,
	AskRow,
	AutomationDoc,
	AutomationNode,
	Catalog,
	CatalogAction,
	CatalogParam,
	ConditionGroup,
	ConditionLeaf,
	OptionsRef,
	TRIGGER_KEY,
	Variable,
} from './automationTypes';
import {
	cloneDoc,
	newStageId,
	renameStage,
	rowEnd,
	rowsFromOptions,
	setAskRows,
	setIfPassed,
	setRowEnd,
	stagesOf,
	updateNode,
} from './editOps';
import {
	DEFAULT_QUIET,
	fromPeriod,
	parseClock,
	parseOffset,
	PERIOD_TOO_SHORT,
	periodAmount,
	periodAsWritten,
	PeriodUnit,
	toPeriod,
} from './period';
import {
	conditionToWords,
	findAction,
	findTrigger,
	isGroup,
	isTimeVariable,
	askMessageParam,
	nodeTitle,
	OPERATORS,
	operatorNeedsValue,
	pickLabel,
	retitleWait,
	variablesFor,
} from './sentences';
import { stableArgs } from './automationApi';
import {
	carryValue,
	conditionProblem,
	inputToTime,
	isReference,
	isTimeKind,
	listOf,
	numberTyping,
	operatorKind,
	patternProblem,
	timeOperatorWords,
	timeToInput,
	valueKindOf,
} from './conditionValues';
import { useOptionsState } from './useOptions';
import { OptionSearch, SEARCH_FROM } from './OptionSearch';

/**
 * The side panel for the selected card: one form per card type, each writing
 * the whole document back through `onChange`. Plain inputs on purpose, styled
 * by the component's own sheet, so the panel works the same on a page and in
 * the chat.
 */

interface PanelProps {
	doc: AutomationDoc;
	catalog?: Catalog;
	nodeKey: string;
	appCode?: string;
	onChange: (doc: AutomationDoc) => void;
	onClose: () => void;
	style?: CSSProperties;
	slot?: React.ReactNode;
}

const UNITS: Array<{ value: PeriodUnit; label: string }> = [
	{ value: 'days', label: 'days' },
	{ value: 'hours', label: 'hours' },
	{ value: 'minutes', label: 'minutes' },
];

const asPath = (v: string) => `{{${v}}}`;
const pathOf = (v: any): string => {
	const m = /^\{\{\s*([^}]+?)\s*\}\}$/.exec(String(v ?? ''));
	return m ? m[1] : '';
};

function Field({
	label,
	children,
	hint,
}: {
	label: string;
	children: React.ReactNode;
	hint?: string;
}) {
	const id = useId();
	return (
		<div className="_afField">
			<label className="_afFieldLabel" htmlFor={id}>
				{label}
			</label>
			{React.Children.map(children, (c, i) =>
				i === 0 && React.isValidElement(c)
					? React.cloneElement(c as React.ReactElement<any>, { id })
					: c,
			)}
			{hint && <span className="_afHint">{hint}</span>}
		</div>
	);
}

/** A select of the options a function answers, falling back to free text while none have arrived. */
function OptionsInput({
	options: ref,
	appCode,
	value,
	onChange,
	id,
	placeholder,
	args,
	clearWhenGone,
}: {
	options: OptionsRef;
	appCode?: string;
	value: any;
	onChange: (v: any) => void;
	id?: string;
	placeholder?: string;
	/** The request body for a dependent field (its sibling's value); the list is re-fetched when it changes. */
	args?: Record<string, any>;
	/** Clear the chosen value when `args` changed and the new list no longer holds it. */
	clearWhenGone?: boolean;
}) {
	// The chosen value stays named even when the list lacks it (inactive, or added since): LZT-2961.
	// A dependent field is not: a value its new list lacks is cleared instead (clearWhenGone).
	const { opts, loaded, base } = useOptionsState(
		ref,
		appCode,
		args,
		clearWhenGone ? undefined : value,
	);
	const argKey = stableArgs(args);
	const lastArgs = useRef(argKey);
	const pending = useRef(false);
	if (clearWhenGone && lastArgs.current !== argKey) {
		lastArgs.current = argKey;
		pending.current = true;
	}
	useEffect(() => {
		if (!clearWhenGone || !loaded || !pending.current) return;
		pending.current = false;
		const has = value !== undefined && value !== null && value !== '';
		if (has && base.length && !base.some(o => String(o.value) === String(value))) onChange('');
	}, [loaded, base, argKey]);
	if (!opts.length)
		return (
			<input
				id={id}
				className="_afInput"
				value={value ?? ''}
				placeholder={placeholder}
				onChange={e => onChange(e.target.value)}
			/>
		);
	if (opts.length >= SEARCH_FROM)
		return (
			<OptionSearch
				id={id}
				opts={opts}
				value={value}
				onChange={onChange}
				placeholder={placeholder}
			/>
		);
	const known = opts.some(o => String(o.value) === String(value));
	return (
		<select
			id={id}
			className="_afSelect"
			value={known ? String(value) : ''}
			onChange={e => {
				const o = opts.find(x => String(x.value) === e.target.value);
				onChange(o ? o.value : e.target.value);
			}}
		>
			<option value="">{value && !known ? String(value) : 'Choose…'}</option>
			{opts.map(o => (
				<option key={String(o.value)} value={String(o.value)}>
					{o.label}
				</option>
			))}
		</select>
	);
}

/** Several values for "is one of": chosen from the field's list, or typed one by one for a free field. */
function MultiValueInput({
	options: ref,
	appCode,
	value,
	onChange,
	label,
	args,
}: {
	options?: OptionsRef;
	appCode?: string;
	value: any;
	onChange: (v: any[]) => void;
	label: string;
	args?: Record<string, any>;
}) {
	const { opts } = useOptionsState(ref, appCode, args, value);
	const [draft, setDraft] = useState('');
	const list = listOf(value);
	const labelOf = (x: any) => opts.find(o => String(o.value) === String(x))?.label ?? String(x);
	const has = (x: any) => list.some(m => String(m) === String(x));
	const add = (x: any) => {
		if (x === '' || x === undefined || x === null || has(x)) return;
		onChange([...list, x]);
	};
	// Commas in the box add several at once; every new value goes in one change, so none is lost.
	const addDraft = () => {
		const parts = draft
			.split(',')
			.map(x => x.trim())
			.filter(Boolean);
		setDraft('');
		const fresh = parts.filter((x, i) => !has(x) && parts.indexOf(x) === i);
		if (fresh.length) onChange([...list, ...fresh]);
	};
	return (
		<div className="_afMulti" role="group" aria-label={label}>
			{list.map(x => (
				<span key={String(x)} className="_afChip">
					{labelOf(x)}
					<button
						type="button"
						className="_afChipX"
						aria-label={`Remove ${labelOf(x)}`}
						onClick={() => onChange(list.filter(m => String(m) !== String(x)))}
					>
						<i className="fa fa-solid fa-xmark" aria-hidden="true" />
					</button>
				</span>
			))}
			{opts.length ? (
				<select
					className="_afSelect"
					aria-label={`${label}: add`}
					value=""
					onChange={e => {
						const o = opts.find(x => String(x.value) === e.target.value);
						if (o) add(o.value);
					}}
				>
					<option value="">{list.length ? 'Add another…' : 'Choose…'}</option>
					{opts
						.filter(o => !has(o.value))
						.map(o => (
							<option key={String(o.value)} value={String(o.value)}>
								{o.label}
							</option>
						))}
				</select>
			) : (
				<input
					className="_afInput"
					aria-label={`${label}: add`}
					value={draft}
					placeholder={list.length ? 'Add another…' : 'Type a value, press Enter'}
					onChange={e => setDraft(e.target.value)}
					onKeyDown={e => {
						if (e.key === 'Enter' || e.key === ',') {
							e.preventDefault();
							addDraft();
						}
					}}
					onBlur={addDraft}
				/>
			)}
		</div>
	);
}

/** A text input with an "Insert" picker that drops a `{{path}}` in at the cursor. */
function VariableInput({
	value,
	onChange,
	vars,
	id,
	label,
}: {
	value: any;
	onChange: (v: string) => void;
	vars: Variable[];
	id?: string;
	label: string;
}) {
	const ref = useRef<HTMLInputElement>(null);
	const text = value === undefined || value === null ? '' : String(value);
	return (
		<span className="_afVarInput">
			<input
				id={id}
				ref={ref}
				className="_afInput"
				value={text}
				onChange={e => onChange(e.target.value)}
			/>
			{vars.length > 0 && (
				<select
					className="_afSelect _afInsert"
					aria-label={`Insert a value into ${label}`}
					value=""
					onChange={e => {
						if (!e.target.value) return;
						const el = ref.current;
						const at = el?.selectionStart ?? text.length;
						const end = el?.selectionEnd ?? at;
						onChange(text.slice(0, at) + asPath(e.target.value) + text.slice(end));
					}}
				>
					<option value="">Insert…</option>
					{vars.map(v => (
						<option key={v.path} value={v.path}>
							{pickLabel(v)}
						</option>
					))}
				</select>
			)}
		</span>
	);
}

/**
 * An OBJECT value ("Values for the template") as JSON text. A valid object is written as the
 * object it is (never "[object Object]"); a `{{path}}` to a whole object is kept as text; text
 * that does not parse yet stays in the box and leaves the saved value alone.
 */
function JsonInput({
	value,
	onChange,
	label,
}: {
	value: any;
	onChange: (v: any) => void;
	label: string;
}) {
	const shown =
		value === undefined || value === null
			? ''
			: typeof value === 'string'
				? value
				: JSON.stringify(value);
	const [text, setText] = useState(shown);
	const saved = useRef(shown);
	if (shown !== saved.current) {
		saved.current = shown;
		setText(shown);
	}
	let invalid = false;
	if (text.trim() !== '' && !text.trim().startsWith('{{'))
		try {
			JSON.parse(text);
		} catch {
			invalid = true;
		}
	return (
		<span className="_afVarInput">
			<input
				className="_afInput"
				aria-label={label}
				aria-invalid={invalid || undefined}
				value={text}
				onChange={e => {
					const t = e.target.value;
					setText(t);
					let next: any;
					if (t.trim() === '') next = undefined;
					else if (t.trim().startsWith('{{')) next = t;
					else
						try {
							next = JSON.parse(t);
						} catch {
							return;
						}
					saved.current =
						next === undefined
							? ''
							: typeof next === 'string'
								? next
								: JSON.stringify(next);
					onChange(next);
				}}
			/>
		</span>
	);
}

function PeriodInput({
	value,
	onChange,
	label,
	read = fromPeriod,
}: {
	value?: string;
	onChange: (p: string) => void;
	label: string;
	/** How the stored period becomes the box's number and unit. */
	read?: typeof fromPeriod;
}) {
	// The box keeps what is typed, so an emptied or 0 box shows the problem
	// instead of saving a zero wait; only a real wait goes back to the document.
	const [text, setText] = useState(() => String(read(value).amount));
	const [unit, setUnit] = useState<PeriodUnit>(() => read(value).unit);
	const sent = useRef(value);
	useEffect(() => {
		if (value === sent.current) return;
		sent.current = value;
		const p = read(value);
		setText(String(p.amount));
		setUnit(p.unit);
	}, [value]);
	const amount = periodAmount(text);
	const send = (n: number | undefined, u: PeriodUnit) => {
		if (n === undefined) return;
		const p = toPeriod(n, u);
		sent.current = p;
		onChange(p);
	};
	const problemId = useId();
	return (
		<>
			<span className="_afPeriod">
				<input
					className="_afInput _afNumber"
					type="number"
					min={1}
					step={1}
					aria-label={`${label}: amount`}
					aria-invalid={amount === undefined}
					aria-describedby={amount === undefined ? problemId : undefined}
					value={text}
					onChange={e => {
						setText(e.target.value);
						send(periodAmount(e.target.value), unit);
					}}
				/>
				<select
					className="_afSelect"
					aria-label={`${label}: unit`}
					value={unit}
					onChange={e => {
						const u = e.target.value as PeriodUnit;
						setUnit(u);
						send(amount, u);
					}}
				>
					{UNITS.map(u => (
						<option key={u.value} value={u.value}>
							{u.label}
						</option>
					))}
				</select>
			</span>
			{amount === undefined && (
				<span id={problemId} className="_afFieldProblem" role="alert">
					{PERIOD_TOO_SHORT}
				</span>
			)}
		</>
	);
}

// ───────────────────────────── conditions ─────────────────────────────

function ConditionRow({
	leaf,
	leaves,
	vars,
	appCode,
	onChange,
	onRemove,
	index,
}: {
	leaf: ConditionLeaf;
	/** The other leaves of the group: a dependent field reads its sibling's value from them. */
	leaves?: ConditionLeaf[];
	vars: Variable[];
	appCode?: string;
	onChange: (l: ConditionLeaf) => void;
	onRemove: () => void;
	index: number;
}) {
	const v = vars.find(x => x.path === leaf.field);
	const op = OPERATORS.find(o => o.value === leaf.operator);
	const n = index + 1;
	const dep = v?.dependsOn;
	const depLeaf = dep
		? (leaves ?? []).find(
				l =>
					l !== leaf &&
					l.field === dep &&
					(l.operator ?? 'EQUALS') === 'EQUALS' &&
					l.value !== undefined &&
					l.value !== null &&
					l.value !== '',
			)
		: undefined;
	const args = dep
		? depLeaf
			? {
					[dep.replace(/^(trigger|event)\./, '').replace(/^steps\.[^.]+\./, '')]:
						depLeaf.value,
				}
			: {}
		: undefined;
	const kind = operatorKind(leaf.operator);
	const vkind = valueKindOf(v?.type);
	const problem =
		kind === 'text'
			? patternProblem(leaf.value)
			: conditionProblem(leaf.operator, leaf.value, leaf.toValue, vkind);
	const bad = !!problem;
	// A box that reads what the field holds: a number for the number comparisons, a date, a date and time, or text.
	// LZT-3048: a time field shows a date (and time) picker for every comparison of one value or a range, and
	// keeps epoch seconds, as its runs hand the time over; a reference (`{{...}}`) stays a text box.
	const timed =
		isTimeKind(vkind) && (kind === 'numeric' || kind === 'single' || kind === 'range');
	const plainInput = (val: any, set: (x: any) => void, which: string) => {
		const picker = timed && !isReference(val);
		const numeric = !timed && (kind === 'numeric' || (kind === 'range' && vkind === 'number'));
		const type = picker ? (vkind === 'date' ? 'date' : 'datetime-local') : 'text';
		// "is between": each box says which end it is ("From", "Up to").
		const end = kind === 'range' ? which.charAt(0).toUpperCase() + which.slice(1) : '';
		const box = (
			<input
				className="_afInput"
				type={type}
				inputMode={numeric ? 'decimal' : undefined}
				aria-label={`Condition ${n}: ${which}`}
				aria-invalid={bad || undefined}
				placeholder={
					end ||
					(numeric ? 'A number' : kind === 'text' ? 'Text, % for any text' : undefined)
				}
				value={picker ? timeToInput(val, vkind) : (val ?? '')}
				onChange={e =>
					set(
						picker
							? inputToTime(e.target.value, vkind)
							: numeric
								? numberTyping(e.target.value)
								: e.target.value,
					)
				}
			/>
		);
		// Date boxes show no placeholder, so their end is written beside them.
		if (!end || type === 'text') return box;
		return (
			<label className="_afRangeEnd">
				<span className="_afRangeLabel">{end}</span>
				{box}
			</label>
		);
	};
	const valueInput = (val: any, set: (x: any) => void, which: string) =>
		v?.options && kind !== 'numeric' && kind !== 'text' ? (
			<OptionsInput
				args={args}
				clearWhenGone={!!dep}
				options={v.options}
				appCode={appCode}
				value={val}
				onChange={set}
				placeholder={
					kind === 'range' ? which.charAt(0).toUpperCase() + which.slice(1) : which
				}
			/>
		) : (
			plainInput(val, set, which)
		);
	return (
		<div className="_afCondRow" role="group" aria-label={`Condition ${n}`}>
			<select
				className="_afSelect"
				aria-label={`Condition ${n}: field`}
				value={leaf.field ?? ''}
				onChange={e => onChange({ ...leaf, field: e.target.value })}
			>
				<option value="">Choose a field…</option>
				{vars.map(x => (
					<option key={x.path} value={x.path}>
						{pickLabel(x)}
					</option>
				))}
				{leaf.field && !v && <option value={leaf.field}>{leaf.field}</option>}
			</select>
			<select
				className="_afSelect"
				aria-label={`Condition ${n}: comparison`}
				value={leaf.operator ?? 'EQUALS'}
				onChange={e => {
					const next: ConditionLeaf = { ...leaf, operator: e.target.value };
					if (!operatorNeedsValue(e.target.value)) {
						delete next.value;
						delete next.toValue;
					} else {
						// The value follows the new comparison: a list for "is one of", one value back from it.
						next.value = carryValue(leaf.operator, e.target.value, leaf.value, vkind);
					}
					if (e.target.value !== 'BETWEEN') delete next.toValue;
					onChange(next);
				}}
			>
				{OPERATORS.map(o => (
					<option key={o.value} value={o.value}>
						{timeOperatorWords(o.value, vkind) ?? o.label}
					</option>
				))}
			</select>
			{kind === 'multi' ? (
				<MultiValueInput
					label={`Condition ${n}: values`}
					options={v?.options}
					appCode={appCode}
					args={args}
					value={leaf.value}
					onChange={x => onChange({ ...leaf, value: x })}
				/>
			) : (
				(op?.needsValue ?? true) &&
				valueInput(
					leaf.value,
					x => onChange({ ...leaf, value: x }),
					kind === 'range' ? 'from' : 'value',
				)
			)}
			{op?.needsTo &&
				valueInput(leaf.toValue, x => onChange({ ...leaf, toValue: x }), 'up to')}
			{problem && (
				<span className="_afCondProblem" role="alert">
					{problem}
				</span>
			)}
			<button
				type="button"
				className="_afTool _remove"
				aria-label={`Remove condition ${n}`}
				title="Remove"
				onClick={onRemove}
			>
				<i className="fa fa-solid fa-xmark" aria-hidden="true" />
			</button>
		</div>
	);
}

export function ConditionBuilder({
	value,
	vars,
	appCode,
	onChange,
	label,
}: {
	value?: ConditionGroup;
	vars: Variable[];
	appCode?: string;
	onChange: (c: ConditionGroup | undefined) => void;
	label: string;
}) {
	const group: ConditionGroup =
		value && isGroup(value) ? value : { operator: 'AND', conditions: [] };
	const set = (conditions: ConditionGroup['conditions'], operator = group.operator) =>
		onChange(conditions.length ? { ...group, operator, conditions } : undefined);
	return (
		<div className="_afCond" role="group" aria-label={label}>
			{group.conditions.length > 1 && (
				<select
					className="_afSelect _afJoiner"
					aria-label={`${label}: match`}
					value={group.operator}
					onChange={e => set(group.conditions, e.target.value as 'AND' | 'OR')}
				>
					<option value="AND">All of these</option>
					<option value="OR">Any of these</option>
				</select>
			)}
			{group.conditions.map((c, i) =>
				isGroup(c) ? (
					<div key={i} className="_afCondRow _group">
						<span className="_afHint">{conditionToWords(c, vars)}</span>
						<button
							type="button"
							className="_afTool _remove"
							aria-label={`Remove condition ${i + 1}`}
							onClick={() => set(group.conditions.filter((_, j) => j !== i))}
						>
							<i className="fa fa-solid fa-xmark" aria-hidden="true" />
						</button>
					</div>
				) : (
					<ConditionRow
						key={i}
						index={i}
						leaf={c}
						leaves={group.conditions.filter((x): x is ConditionLeaf => !isGroup(x))}
						vars={vars}
						appCode={appCode}
						onChange={l => set(group.conditions.map((x, j) => (j === i ? l : x)))}
						onRemove={() => set(group.conditions.filter((_, j) => j !== i))}
					/>
				),
			)}
			<button
				type="button"
				className="_afLinkButton"
				onClick={() =>
					set([
						...group.conditions,
						{ field: vars[0]?.path ?? '', operator: 'EQUALS', value: '' },
					])
				}
			>
				+ Add a condition
			</button>
		</div>
	);
}

// ───────────────────────────── panels ─────────────────────────────

/**
 * The settings a trigger keeps for another trigger: the values of the settings both declare
 * (LZT-3074), as an action keeps its params when another action is picked.
 */
export function keptTriggerParams(
	params: Record<string, any> | undefined,
	next: CatalogParam[] | undefined,
): Record<string, any> | undefined {
	const keep: Record<string, any> = {};
	for (const p of next ?? [])
		if (params?.[p.name] !== undefined && params[p.name] !== '') keep[p.name] = params[p.name];
	return Object.keys(keep).length ? keep : undefined;
}

/**
 * A trigger setting that picks one of the automation's own question stages (LZT-3082): only the
 * counting ones for `stages: 'counting'`. A picked stage no longer there stays shown, so the
 * check's error has something to point at.
 */
export function StageParam({
	doc,
	param,
	onChange,
}: {
	doc: AutomationDoc;
	param: CatalogParam;
	onChange: (v: string | undefined) => void;
}) {
	const value = doc.trigger?.params?.[param.name] ?? '';
	const stages = stagesOf(doc).filter(s => param.stages !== 'counting' || s.counts);
	const gone = !!value && !stages.some(s => s.id === value);
	return (
		<Field
			label={`${param.label}${param.required ? ' *' : ''}`}
			hint={
				!stages.length
					? 'Add a question with a stage that counts as a qualification stage first.'
					: undefined
			}
		>
			<select
				className="_afSelect"
				value={value}
				onChange={e => onChange(e.target.value || undefined)}
			>
				<option value="">Choose…</option>
				{stages.map(s => (
					<option key={s.id} value={s.id}>
						{s.name}
					</option>
				))}
				{gone && <option value={value}>(stage removed)</option>}
			</select>
		</Field>
	);
}

function TriggerPanel({ doc, catalog, appCode, onChange }: PanelProps) {
	const trig = findTrigger(catalog, doc.trigger?.key);
	const vars = variablesFor(doc, catalog);
	return (
		<>
			<Field label="What starts this" hint={trig?.description}>
				<select
					className="_afSelect"
					value={doc.trigger?.key ?? ''}
					onChange={e => {
						const d = cloneDoc(doc);
						const same = d.trigger?.key === e.target.value;
						const params = same
							? d.trigger?.params
							: keptTriggerParams(
									d.trigger?.params,
									findTrigger(catalog, e.target.value)?.params,
								);
						d.trigger = {
							key: e.target.value,
							...(same && d.trigger?.filter ? { filter: d.trigger.filter } : {}),
							...(params && Object.keys(params).length ? { params } : {}),
						};
						onChange(d);
					}}
				>
					<option value="">Choose…</option>
					{(catalog?.triggers ?? []).map(t => (
						<option key={t.key} value={t.key}>
							{t.title}
						</option>
					))}
					{doc.trigger?.key && !trig && (
						<option value={doc.trigger.key}>{doc.trigger.key}</option>
					)}
				</select>
			</Field>
			{doc.trigger?.key &&
				(trig?.params ?? []).map(p =>
					p.stages ? (
						<StageParam
							key={p.name}
							doc={doc}
							param={p}
							onChange={v => {
								const d = cloneDoc(doc);
								const params = { ...(d.trigger?.params ?? {}) };
								if (!v) delete params[p.name];
								else params[p.name] = v;
								const t = { ...(d.trigger ?? { key: '' }) };
								if (Object.keys(params).length) t.params = params;
								else delete t.params;
								d.trigger = t;
								onChange(d);
							}}
						/>
					) : (
						<ParamInput
							key={p.name}
							param={{ ...p, variables: false }}
							value={doc.trigger?.params?.[p.name]}
							vars={[]}
							appCode={appCode}
							onChange={v => {
								const d = cloneDoc(doc);
								const params = { ...(d.trigger?.params ?? {}) };
								if (v === undefined || v === '') delete params[p.name];
								else params[p.name] = v;
								const t = { ...(d.trigger ?? { key: '' }) };
								if (Object.keys(params).length) t.params = params;
								else delete t.params;
								d.trigger = t;
								onChange(d);
							}}
						/>
					),
				)}
			{doc.trigger?.key && (
				<div className="_afField">
					<span className="_afFieldLabel">Only when</span>
					<ConditionBuilder
						label="Only when"
						value={doc.trigger?.filter}
						vars={vars}
						appCode={appCode}
						onChange={filter => {
							const d = cloneDoc(doc);
							d.trigger = {
								key: d.trigger?.key ?? '',
								...(filter ? { filter } : {}),
								...(d.trigger?.params ? { params: d.trigger.params } : {}),
								...(d.trigger?.finishAfter
									? { finishAfter: d.trigger.finishAfter }
									: {}),
							};
							onChange(d);
						}}
					/>
				</div>
			)}
			{doc.trigger?.key && trig?.finishAfter && (
				<div className="_afField">
					<span className="_afFieldLabel">Finish after</span>
					<PeriodInput
						label="Finish after"
						value={doc.trigger?.finishAfter || trig.finishAfter}
						onChange={p => {
							const d = cloneDoc(doc);
							d.trigger = { ...(d.trigger ?? { key: '' }), finishAfter: p };
							onChange(d);
						}}
					/>
					<span className="_afHint">
						without an answer. Counted from the last question or the lead's last
						message, whichever is later; then the chat finishes as No answer.
					</span>
				</div>
			)}
			{doc.trigger?.key && (
				<StopWhen doc={doc} catalog={catalog} appCode={appCode} onChange={onChange} />
			)}
			<StagesList doc={doc} onChange={onChange} />
		</>
	);
}

/**
 * "Stop this automation when" (LZT-2908): the events that end a run early, each with its own
 * conditions (for example a WhatsApp reply that means "not interested"). An event about the
 * same kind of record as the run (a deal) stops only that record's run; the engine sees to it.
 */
function StopWhen({
	doc,
	catalog,
	appCode,
	onChange,
}: Pick<PanelProps, 'doc' | 'catalog' | 'appCode' | 'onChange'>) {
	const list = doc.exitWhen ?? [];
	const vars = variablesFor(doc, catalog);
	const setList = (next: AutomationDoc['exitWhen']) => {
		const d = cloneDoc(doc);
		if (next?.length) d.exitWhen = next;
		else delete d.exitWhen;
		onChange(d);
	};
	return (
		<div className="_afField" role="group" aria-label="Stop this automation when">
			<span className="_afFieldLabel">Stop this automation when</span>
			{list.map((x, i) => {
				const ev = findTrigger(catalog, x.key);
				const eventVars: Variable[] = [
					...(ev?.fields ?? []).map(f => ({
						path: `event.${f.name}`,
						label: f.label,
						type: f.type,
						options: f.options,
					})),
					...vars,
				];
				const n = i + 1;
				return (
					<div key={i} className="_afCond" role="group" aria-label={`Stop ${n}`}>
						<div className="_afCondRow">
							<select
								className="_afSelect"
								aria-label={`Stop ${n}: when`}
								value={x.key ?? ''}
								onChange={e =>
									setList(
										list.map((y, j) => (j === i ? { key: e.target.value } : y)),
									)
								}
							>
								<option value="">Choose…</option>
								{(catalog?.triggers ?? []).map(t => (
									<option key={t.key} value={t.key}>
										{t.sentence}
									</option>
								))}
								{x.key && !ev && <option value={x.key}>{x.key}</option>}
							</select>
							<button
								type="button"
								className="_afTool _remove"
								aria-label={`Remove stop ${n}`}
								title="Remove"
								onClick={() => setList(list.filter((_, j) => j !== i))}
							>
								<i className="fa fa-solid fa-xmark" aria-hidden="true" />
							</button>
						</div>
						{x.key && (
							<ConditionBuilder
								label={`Stop ${n}: only when`}
								value={x.filter}
								vars={eventVars}
								appCode={appCode}
								onChange={filter =>
									setList(
										list.map((y, j) =>
											j === i
												? { key: y.key, ...(filter ? { filter } : {}) }
												: y,
										),
									)
								}
							/>
						)}
					</div>
				);
			})}
			<button
				type="button"
				className="_afLinkButton"
				onClick={() => setList([...list, { key: '' }])}
			>
				+ Add what stops it
			</button>
		</div>
	);
}

/**
 * An OBJECT param whose keys come from an options function (LZT-3079): one box per key (a WhatsApp
 * template's variables), each offering the run's values, the answers among them.
 */
function KeysInput({
	param,
	value,
	vars,
	appCode,
	from,
	onChange,
}: {
	param: CatalogParam;
	value: any;
	vars: Variable[];
	appCode?: string;
	from: any;
	onChange: (v: any) => void;
}) {
	const has = from !== undefined && from !== null && from !== '';
	const { opts, loaded } = useOptionsState(
		has ? param.keys : undefined,
		appCode,
		has ? { [param.keysFrom!]: from } : undefined,
	);
	const obj: Record<string, any> =
		value && typeof value === 'object' && !Array.isArray(value) ? value : {};
	const label = `${param.label}${param.required ? ' *' : ''}`;
	return (
		<div className="_afField" role="group" aria-label={param.label}>
			<span className="_afFieldLabel">{label}</span>
			{!has && <span className="_afHint">Choose the message first.</span>}
			{has && loaded && !opts.length && (
				<span className="_afHint">This message has no values to fill in.</span>
			)}
			{opts.map(o => {
				const k = String(o.value);
				return (
					<Field key={k} label={o.label}>
						<VariableInput
							label={o.label}
							value={obj[k]}
							vars={param.variables === false ? [] : vars}
							onChange={v => {
								const next = { ...obj };
								if (v === '') delete next[k];
								else next[k] = v;
								onChange(Object.keys(next).length ? next : undefined);
							}}
						/>
					</Field>
				);
			})}
		</div>
	);
}

function ParamInput({
	param,
	value,
	vars,
	appCode,
	onChange,
	params,
}: {
	param: CatalogParam;
	value: any;
	vars: Variable[];
	appCode?: string;
	onChange: (v: any) => void;
	/** The step's other params, for a param whose keys come from one of them. */
	params?: Record<string, any>;
}) {
	const label = `${param.label}${param.required ? ' *' : ''}`;
	if (param.keys && param.keysFrom)
		return (
			<KeysInput
				param={param}
				value={value}
				vars={vars}
				appCode={appCode}
				from={params?.[param.keysFrom]}
				onChange={onChange}
			/>
		);
	if (param.options)
		return (
			<Field label={label}>
				<OptionsInput
					options={param.options}
					appCode={appCode}
					value={value}
					onChange={onChange}
				/>
			</Field>
		);
	if (param.choices?.length)
		return (
			<Field label={label}>
				<select
					className="_afSelect"
					value={value ?? ''}
					onChange={e => onChange(e.target.value === '' ? undefined : e.target.value)}
				>
					<option value="">Choose…</option>
					{value !== undefined &&
					value !== '' &&
					!param.choices.some(c => String(c.value) === String(value)) ? (
						<option value={value}>{String(value)}</option>
					) : null}
					{param.choices.map(c => (
						<option key={String(c.value)} value={c.value}>
							{c.label}
						</option>
					))}
				</select>
			</Field>
		);
	if (param.type?.toLowerCase() === 'boolean')
		return (
			<Field label={label}>
				<select
					className="_afSelect"
					value={value === true ? 'true' : value === false ? 'false' : ''}
					onChange={e =>
						onChange(e.target.value === '' ? undefined : e.target.value === 'true')
					}
				>
					<option value="">Choose…</option>
					<option value="true">Yes</option>
					<option value="false">No</option>
				</select>
			</Field>
		);
	if (param.type?.toLowerCase() === 'object')
		return (
			<Field label={label}>
				<JsonInput label={param.label} value={value} onChange={onChange} />
			</Field>
		);
	return (
		<Field label={label}>
			<VariableInput
				label={param.label}
				value={value}
				vars={param.variables === false ? [] : vars}
				onChange={onChange}
			/>
		</Field>
	);
}

/**
 * The step picker's groups: the built-in actions, the actions the app offers, then (in a
 * builder's catalog only) every other function of the app by namespace.
 */
export function actionGroups(
	actions: CatalogAction[],
): { label: string; actions: CatalogAction[] }[] {
	const built = actions.filter(a => a.builtIn);
	const offered = actions.filter(a => !a.builtIn && a.offered !== false);
	const byNs = new Map<string, CatalogAction[]>();
	for (const a of actions.filter(x => !x.builtIn && x.offered === false)) {
		const ns = a.key.includes('.') ? a.key.slice(0, a.key.lastIndexOf('.')) : a.key;
		byNs.set(ns, [...(byNs.get(ns) ?? []), a]);
	}
	const groups = [
		{ label: 'Available in every app', actions: built },
		{ label: 'This app', actions: offered },
		...Array.from(byNs.entries())
			.sort(([x], [y]) => x.localeCompare(y))
			.map(([ns, list]) => ({ label: `Functions: ${ns}`, actions: list })),
	];
	return groups.filter(g => g.actions.length);
}

function ActionPanel({ doc, catalog, nodeKey, appCode, onChange }: PanelProps) {
	const node = doc.nodes![nodeKey];
	const act = findAction(catalog, node.action);
	const vars = variablesFor(doc, catalog, nodeKey);
	const set = (patch: Partial<AutomationNode>) => onChange(updateNode(doc, nodeKey, patch));
	return (
		<>
			<Field label="What to do" hint={act?.builtIn ? 'Available in every app' : undefined}>
				<select
					className="_afSelect"
					value={node.action ?? ''}
					onChange={e => {
						const next = findAction(catalog, e.target.value);
						const keep: Record<string, any> = {};
						for (const p of next?.params ?? [])
							if (node.params?.[p.name] !== undefined)
								keep[p.name] = node.params[p.name];
						set({ action: e.target.value, params: keep });
					}}
				>
					<option value="">Choose…</option>
					{actionGroups(catalog?.actions ?? []).map(g => (
						<optgroup key={g.label} label={g.label}>
							{g.actions.map(a => (
								<option key={a.key} value={a.key}>
									{a.offered === false ? a.key : a.title}
								</option>
							))}
						</optgroup>
					))}
					{node.action && !act && <option value={node.action}>{node.action}</option>}
				</select>
			</Field>
			{(act?.params ?? []).map(p => (
				<ParamInput
					key={p.name}
					param={p}
					value={node.params?.[p.name]}
					params={node.params}
					vars={vars}
					appCode={appCode}
					onChange={v => {
						const params = { ...(node.params ?? {}) };
						if (v === undefined || v === '') delete params[p.name];
						else params[p.name] = v;
						set({ params });
					}}
				/>
			))}
			{node.action && (
				<Field label="If it fails">
					<select
						className="_afSelect"
						value={node.onFail ?? 'STOP'}
						onChange={e => set({ onFail: e.target.value as 'STOP' | 'CONTINUE' })}
					>
						<option value="STOP">Stop the automation</option>
						<option value="CONTINUE">Carry on with the next step</option>
					</select>
				</Field>
			)}
		</>
	);
}

/** Whether two row lists say the same (ids and words, in order). */
function sameRows(a: AskRow[] | undefined, b: AskRow[]): boolean {
	const x = a ?? [];
	return x.length === b.length && x.every((r, i) => r.id === b[i].id && r.text === b[i].text);
}

/**
 * "Ask a question" (LZT-3075, LZT-3079): the message it sends, the answers its buttons give (read only,
 * from the message), how each answer ends, and the stage the answer reaches.
 */
function AskPanel({ doc, catalog, nodeKey, appCode, onChange }: PanelProps) {
	const node = doc.nodes![nodeKey];
	const act = findAction(catalog, node.action);
	const vars = variablesFor(doc, catalog, nodeKey);
	const msgParam = askMessageParam(act);
	const message = node.params?.[msgParam];
	const hasMessage = message !== undefined && message !== null && message !== '';
	const { base, loaded } = useOptionsState(
		hasMessage ? act?.ask?.rows : undefined,
		appCode,
		hasMessage ? { [msgParam]: message } : undefined,
	);
	const fresh = loaded ? rowsFromOptions(base, !!act?.ask?.other) : undefined;
	// LZT-3078: "No answer after", when the question has a reminder.
	const remind = node.reply?.remind ?? act?.ask?.remind;
	const remindDefault = node.reply?.remindAfter ?? act?.ask?.remindAfter ?? DEFAULT_REMIND_AFTER;
	// Rows follow the message: at once when the question has none or the message was changed here;
	// otherwise (the message's buttons changed since) only when asked, so a failed read never drops lanes.
	const shownMessage = useRef(message);
	const changedHere = shownMessage.current !== message;
	const differs = !!fresh && !sameRows(node.rows, fresh);
	useEffect(() => {
		if (!fresh) return;
		if (!differs) {
			shownMessage.current = message;
			return;
		}
		if (!(node.rows ?? []).length || changedHere) {
			shownMessage.current = message;
			onChange(setAskRows(doc, nodeKey, fresh));
		}
	}, [differs, changedHere, loaded]);

	const setParam = (name: string, v: any) => {
		const params = { ...(node.params ?? {}) };
		if (v === undefined || v === '') delete params[name];
		else params[name] = v;
		onChange(updateNode(doc, nodeKey, { params }));
	};
	const stage = node.stage ?? { id: '', name: '', counts: true };
	const stages = stagesOf(doc);
	const own = stages.find(x => x.id === stage.id);
	const setStage = (next: AutomationNode['stage']) =>
		onChange(updateNode(doc, nodeKey, { stage: next }));
	const msg = act?.params?.find(p => p.name === msgParam);
	return (
		<>
			{!act && (
				<span className="_afHint">
					This app does not offer a step that asks a question.
				</span>
			)}
			{msg && (
				<ParamInput
					param={{ ...msg, variables: false }}
					value={message}
					vars={[]}
					appCode={appCode}
					onChange={v => setParam(msgParam, v)}
				/>
			)}
			<div className="_afField" role="group" aria-label="Answers">
				<span className="_afFieldLabel">Answers</span>
				{!hasMessage && <span className="_afHint">Choose the message first.</span>}
				{hasMessage && !(node.rows ?? []).length && (
					<span className="_afHint">Reading the message's buttons…</span>
				)}
				{(node.rows ?? []).map(r => {
					const label = r.any ? ANY_ROW_LABEL : r.other ? OTHER_ROW_LABEL : r.text;
					return (
						<div
							key={r.id}
							className="_afAskRow"
							role="group"
							aria-label={`Answer: ${label}`}
						>
							<span className="_afAskRowText">{label}</span>
							<select
								className="_afSelect"
								aria-label={`${label}: then`}
								value={rowEnd(doc, nodeKey, r.id)}
								onChange={e =>
									onChange(
										setRowEnd(
											doc,
											nodeKey,
											r.id,
											e.target.value as 'next' | 'finish',
										),
									)
								}
							>
								<option value="next">Go on to the next step</option>
								<option value="finish">Finish here</option>
							</select>
						</div>
					);
				})}
				{differs && !!(node.rows ?? []).length && !changedHere && (
					<button
						type="button"
						className="_afLinkButton"
						onClick={() => fresh && onChange(setAskRows(doc, nodeKey, fresh))}
					>
						The message's buttons changed: update the answers
					</button>
				)}
				{hasMessage && (
					<span className="_afHint">
						The answers come from the message's quick reply buttons. Steps added under
						an answer run when the lead gives it.
						{(node.rows ?? []).some(r => r.other) &&
							' Other answer takes a real answer that fits no button, as typed.'}
					</span>
				)}
			</div>
			{remind && (
				<div className="_afField">
					<span className="_afFieldLabel">No answer after</span>
					<PeriodInput
						label="No answer after"
						value={node.remindAfter || remindDefault}
						onChange={p => onChange(updateNode(doc, nodeKey, { remindAfter: p }))}
					/>
					<span className="_afHint">
						Counted from the question or the lead's last message, whichever is later.
						The deal owner then gets a task to call; the question stays open and the
						lead gets no message.
					</span>
				</div>
			)}
			<Field
				label="Stage *"
				hint={
					own && own.uses > 1
						? `Used by ${own.uses} questions; a new name renames it on all of them.`
						: undefined
				}
			>
				<select
					className="_afSelect"
					value={own ? stage.id : ''}
					onChange={e => {
						const picked = stages.find(x => x.id === e.target.value);
						if (picked)
							setStage({ id: picked.id, name: picked.name, counts: picked.counts });
						else setStage({ id: newStageId(doc), name: '', counts: true });
					}}
				>
					<option value="">A new stage</option>
					{stages.map(x => (
						<option key={x.id} value={x.id}>
							{x.name}
						</option>
					))}
				</select>
			</Field>
			<Field label="Stage name *">
				<input
					className="_afInput"
					value={stage.name ?? ''}
					placeholder="For example Budget"
					onChange={e => {
						const name = e.target.value;
						const id = stage.id || newStageId(doc);
						// A stage several questions use is renamed on all of them.
						if (own && own.uses > 1) onChange(renameStage(doc, id, name));
						else setStage({ ...stage, id, name });
					}}
				/>
			</Field>
			<div className="_afField">
				<label className="_afRadio">
					<input
						type="checkbox"
						checked={stage.counts !== false}
						onChange={e => {
							const counts = e.target.checked;
							const d = cloneDoc(doc);
							for (const [k, n] of Object.entries(d.nodes!))
								if (
									k === nodeKey ||
									(stage.id && n?.type === 'ASK' && n.stage?.id === stage.id)
								)
									d.nodes![k] = {
										...n,
										stage: { ...(n.stage ?? stage), counts },
									};
							onChange(d);
						}}
					/>
					Count as a qualification stage
				</label>
			</div>
			{(act?.params ?? [])
				.filter(p => p.name !== msgParam)
				.map(p => (
					<ParamInput
						key={p.name}
						param={p}
						value={node.params?.[p.name]}
						params={node.params}
						vars={vars}
						appCode={appCode}
						onChange={v => setParam(p.name, v)}
					/>
				))}
			{node.action && (
				<Field label="If it fails">
					<select
						className="_afSelect"
						value={node.onFail ?? 'STOP'}
						onChange={e =>
							onChange(
								updateNode(doc, nodeKey, {
									onFail: e.target.value as 'STOP' | 'CONTINUE',
								}),
							)
						}
					>
						<option value="STOP">Stop the automation</option>
						<option value="CONTINUE">Carry on with the next step</option>
					</select>
				</Field>
			)}
		</>
	);
}

/** The stages of the automation's questions (LZT-3079), each with how many ask it and Rename. */
function StagesList({ doc, onChange }: Pick<PanelProps, 'doc' | 'onChange'>) {
	const stages = stagesOf(doc);
	const [editing, setEditing] = useState<{ id: string; name: string } | undefined>();
	if (!stages.length) return null;
	return (
		<div className="_afField" role="group" aria-label="Stages">
			<span className="_afFieldLabel">Stages</span>
			{stages.map(x =>
				editing?.id === x.id ? (
					<div key={x.id} className="_afAskRow">
						<input
							className="_afInput"
							aria-label={`New name for ${x.name}`}
							value={editing.name}
							onChange={e => setEditing({ id: x.id, name: e.target.value })}
						/>
						<button
							type="button"
							className="_afLinkButton"
							disabled={!editing.name.trim()}
							onClick={() => {
								onChange(renameStage(doc, x.id, editing.name.trim()));
								setEditing(undefined);
							}}
						>
							Save
						</button>
						<button
							type="button"
							className="_afLinkButton"
							onClick={() => setEditing(undefined)}
						>
							Cancel
						</button>
					</div>
				) : (
					<div key={x.id} className="_afAskRow">
						<span className="_afAskRowText">
							{x.name}
							<span className="_afHint">
								{' '}
								{x.uses === 1 ? '1 question' : `${x.uses} questions`}
								{x.counts ? '' : ', not counted'}
							</span>
						</span>
						<button
							type="button"
							className="_afLinkButton"
							aria-label={`Rename ${x.name}`}
							onClick={() => setEditing({ id: x.id, name: x.name })}
						>
							Rename
						</button>
					</div>
				),
			)}
		</div>
	);
}

type WaitKind = 'for' | 'until' | 'event' | 'time';

function WaitPanel({ doc, catalog, nodeKey, appCode, onChange }: PanelProps) {
	const node = doc.nodes![nodeKey];
	const kind: WaitKind = node.untilTime
		? 'time'
		: node.untilEvent
			? 'event'
			: node.until !== undefined
				? 'until'
				: 'for';
	const vars = variablesFor(doc, catalog, nodeKey);
	const set = (patch: Partial<AutomationNode>) =>
		onChange(retitleWait(doc, updateNode(doc, nodeKey, patch), catalog, nodeKey, vars));
	// Leaving "until a date and time" takes its "If the time had passed" way out with it.
	const setOther = (patch: Partial<AutomationNode>) =>
		onChange(
			retitleWait(
				doc,
				updateNode(setIfPassed(doc, nodeKey, 'now'), nodeKey, {
					...patch,
					untilTime: undefined,
					ifPassed: undefined,
				}),
				catalog,
				nodeKey,
				vars,
			),
		);
	const pick = (k: WaitKind) => {
		if (k === kind) return;
		if (k === 'for')
			setOther({ for: 'P1D', until: undefined, untilEvent: undefined, timeout: undefined });
		if (k === 'until')
			setOther({
				until: vars[0] ? asPath(vars[0].path) : '',
				for: undefined,
				untilEvent: undefined,
				timeout: undefined,
			});
		if (k === 'event')
			setOther({ untilEvent: { key: '' }, timeout: 'P2D', for: undefined, until: undefined });
		if (k === 'time') {
			const first = vars.find(isTimeVariable);
			set({
				untilTime: { from: first ? asPath(first.path) : '' },
				ifPassed: 'now',
				for: undefined,
				until: undefined,
				untilEvent: undefined,
				timeout: undefined,
			});
		}
	};
	const name = useId();
	const ev = findTrigger(catalog, node.untilEvent?.key);
	const eventVars: Variable[] = [
		...(ev?.fields ?? []).map(f => ({
			path: `event.${f.name}`,
			label: f.label,
			type: f.type,
			options: f.options,
		})),
		...vars,
	];
	return (
		<>
			<div className="_afField" role="radiogroup" aria-label="Wait">
				{(
					[
						['for', 'For a while'],
						['until', 'Until a date in the record'],
						['time', 'Until a date and time, before or after'],
						['event', 'Until something happens'],
					] as Array<[WaitKind, string]>
				).map(([k, label]) => (
					<label key={k} className="_afRadio">
						<input
							type="radio"
							name={name}
							checked={kind === k}
							onChange={() => pick(k)}
						/>
						{label}
					</label>
				))}
			</div>
			{kind === 'for' && (
				<div className="_afField">
					<span className="_afFieldLabel">How long</span>
					<PeriodInput
						label="How long"
						value={node.for}
						onChange={p => set({ for: p })}
					/>
				</div>
			)}
			{kind === 'time' && (
				<UntilTimeForm
					doc={doc}
					catalog={catalog}
					nodeKey={nodeKey}
					vars={vars}
					onChange={onChange}
				/>
			)}
			{kind === 'until' && (
				<Field label="Until">
					<select
						className="_afSelect"
						value={pathOf(node.until)}
						onChange={e => set({ until: e.target.value ? asPath(e.target.value) : '' })}
					>
						<option value="">Choose…</option>
						{vars.map(v => (
							<option key={v.path} value={v.path}>
								{pickLabel(v)}
							</option>
						))}
					</select>
				</Field>
			)}
			{kind === 'event' && (
				<>
					<Field label="Until">
						<select
							className="_afSelect"
							value={node.untilEvent?.key ?? ''}
							onChange={e => set({ untilEvent: { key: e.target.value } })}
						>
							<option value="">Choose…</option>
							{(catalog?.triggers ?? []).map(t => (
								<option key={t.key} value={t.key}>
									{t.sentence}
								</option>
							))}
						</select>
					</Field>
					{node.untilEvent?.key && (
						<div className="_afField">
							<span className="_afFieldLabel">Only when</span>
							<ConditionBuilder
								label="Only when"
								value={node.untilEvent.filter}
								vars={eventVars}
								appCode={appCode}
								onChange={filter =>
									set({
										untilEvent: {
											key: node.untilEvent!.key,
											...(filter ? { filter } : {}),
										},
									})
								}
							/>
						</div>
					)}
					<div className="_afField">
						<label className="_afRadio">
							<input
								type="checkbox"
								checked={!!node.timeout}
								onChange={e =>
									set({ timeout: e.target.checked ? 'P2D' : undefined })
								}
							/>
							At most
						</label>
						{node.timeout && (
							<PeriodInput
								label="At most"
								value={node.timeout}
								onChange={p => set({ timeout: p })}
							/>
						)}
					</div>
				</>
			)}
		</>
	);
}

/** A clock time box ("18:00"); only a whole time goes back to the document. */
function ClockInput({
	value,
	onChange,
	label,
}: {
	value?: string;
	onChange: (v: string) => void;
	label: string;
}) {
	return (
		<input
			className="_afInput _afClock"
			type="time"
			aria-label={label}
			value={parseClock(value) ? String(value).padStart(5, '0') : ''}
			onChange={e => {
				if (parseClock(e.target.value)) onChange(e.target.value);
			}}
		/>
	);
}

type OffsetSide = 'none' | 'before' | 'after';

/**
 * "Wait until a date and time" (LZT-3031): a date and time of the run, an offset before or
 * after it, an optional clock time and quiet hours, and what to do when that time has already
 * passed. Saves the WAIT's `untilTime` and `ifPassed` exactly as engine-spec.md reads them.
 */
function UntilTimeForm({
	doc,
	catalog,
	nodeKey,
	vars,
	onChange,
}: Pick<PanelProps, 'doc' | 'catalog' | 'nodeKey' | 'onChange'> & { vars: Variable[] }) {
	const node = doc.nodes![nodeKey];
	const u = node.untilTime ?? {};
	const times = vars.filter(isTimeVariable);
	const chosen = pathOf(u.from);
	// The engine's run scope names the trigger's data `trigger`; `event.` reads the same field.
	const chosenAs = chosen.replace(/^event\./, 'trigger.');
	const known = times.some(v => v.path === chosenAs);
	const off = parseOffset(u.offset);
	const side: OffsetSide = off ? (off.before ? 'before' : 'after') : 'none';
	const name = useId();
	const setUntil = (patch: Partial<NonNullable<AutomationNode['untilTime']>>) => {
		const next: Record<string, any> = { ...u, ...patch };
		for (const [k, v] of Object.entries(patch)) if (v === undefined) delete next[k];
		onChange(
			retitleWait(doc, updateNode(doc, nodeKey, { untilTime: next }), catalog, nodeKey, vars),
		);
	};
	const setPassed = (p: 'skip' | 'now') =>
		onChange(retitleWait(doc, setIfPassed(doc, nodeKey, p), catalog, nodeKey, vars));
	const period = off ? toPeriod(off.amount, off.unit) : 'PT24H';
	return (
		<>
			<Field
				label="Date and time"
				hint={
					times.length
						? undefined
						: 'Nothing before this step holds a date and time yet. A trigger or a step that has one (such as an appointment) offers it here.'
				}
			>
				<select
					className="_afSelect"
					value={known ? chosenAs : chosen}
					onChange={e => setUntil({ from: e.target.value ? asPath(e.target.value) : '' })}
				>
					<option value="">Choose…</option>
					{times.map(v => (
						<option key={v.path} value={v.path}>
							{pickLabel(v)}
						</option>
					))}
					{chosen && !known && <option value={chosen}>{chosen}</option>}
				</select>
			</Field>
			<div className="_afField">
				<span className="_afFieldLabel">When</span>
				<select
					className="_afSelect"
					aria-label="When: before or after"
					value={side}
					onChange={e => {
						const s2 = e.target.value as OffsetSide;
						if (s2 === 'none') setUntil({ offset: undefined });
						else setUntil({ offset: `${s2 === 'before' ? '-' : ''}${period}` });
					}}
				>
					<option value="none">At that time</option>
					<option value="before">Before it</option>
					<option value="after">After it</option>
				</select>
				{off && (
					<PeriodInput
						label={side === 'before' ? 'How long before' : 'How long after'}
						read={periodAsWritten}
						value={period}
						onChange={p => setUntil({ offset: `${off.before ? '-' : ''}${p}` })}
					/>
				)}
			</div>
			<div className="_afField">
				<label className="_afRadio">
					<input
						type="checkbox"
						checked={!!u.at}
						onChange={e => setUntil({ at: e.target.checked ? '18:00' : undefined })}
					/>
					At a time of day
				</label>
				{u.at && (
					<ClockInput
						label="Time of day"
						value={u.at}
						onChange={at => setUntil({ at })}
					/>
				)}
			</div>
			<div className="_afField">
				<label className="_afRadio">
					<input
						type="checkbox"
						checked={!!u.quiet}
						onChange={e =>
							setUntil({ quiet: e.target.checked ? { ...DEFAULT_QUIET } : undefined })
						}
					/>
					Not in quiet hours
				</label>
				{u.quiet && (
					<>
						<span className="_afPeriod">
							<ClockInput
								label="Quiet hours from"
								value={u.quiet.from}
								onChange={from => setUntil({ quiet: { ...u.quiet, from } })}
							/>
							<span className="_afHint">to</span>
							<ClockInput
								label="Quiet hours to"
								value={u.quiet.to}
								onChange={to => setUntil({ quiet: { ...u.quiet, to } })}
							/>
						</span>
						<span className="_afHint">
							A time inside these hours moves to when they end.
						</span>
					</>
				)}
			</div>
			<div
				className="_afField"
				role="radiogroup"
				aria-label="If that time has already passed"
			>
				<span className="_afFieldLabel">If that time has already passed</span>
				{(
					[
						['now', 'Go on now'],
						['skip', 'Skip the steps after it'],
					] as Array<['now' | 'skip', string]>
				).map(([k, label]) => (
					<label key={k} className="_afRadio">
						<input
							type="radio"
							name={name}
							checked={(node.ifPassed ?? 'now') === k}
							onChange={() => setPassed(k)}
						/>
						{label}
					</label>
				))}
				{node.ifPassed === 'skip' && (
					<span className="_afHint">
						Steps added under &quot;If the time had passed&quot; run instead.
					</span>
				)}
			</div>
		</>
	);
}

function CheckPanel({ doc, catalog, nodeKey, appCode, onChange }: PanelProps) {
	const node = doc.nodes![nodeKey];
	return (
		<div className="_afField">
			<span className="_afFieldLabel">Check that</span>
			<ConditionBuilder
				label="Check that"
				value={node.condition}
				vars={variablesFor(doc, catalog, nodeKey)}
				appCode={appCode}
				onChange={condition =>
					onChange(
						updateNode(doc, nodeKey, {
							condition: condition ?? { operator: 'AND', conditions: [] },
						}),
					)
				}
			/>
		</div>
	);
}

export function FlowEditorPanel(props: Readonly<PanelProps>) {
	const { doc, catalog, nodeKey, onChange, onClose, style, slot } = props;
	const node = nodeKey === TRIGGER_KEY ? undefined : doc.nodes?.[nodeKey];
	if (nodeKey !== TRIGGER_KEY && !node) return null;
	const title = nodeTitle(doc, catalog, nodeKey);
	let body: React.ReactNode = null;
	if (nodeKey === TRIGGER_KEY) body = <TriggerPanel {...props} />;
	else if (node!.type === 'ACTION') body = <ActionPanel {...props} />;
	else if (node!.type === 'WAIT') body = <WaitPanel {...props} />;
	else if (node!.type === 'CHECK') body = <CheckPanel {...props} />;
	else if (node!.type === 'ASK') body = <AskPanel {...props} />;
	return (
		<aside className="_afPanel" style={style} aria-label={`Edit: ${title}`}>
			{slot}
			<div className="_afPanelHead">
				<span className="_afPanelTitle">{title}</span>
				<button
					type="button"
					className="_afTool"
					aria-label="Close the editor"
					title="Close"
					onClick={onClose}
				>
					<i className="fa fa-solid fa-xmark" aria-hidden="true" />
				</button>
			</div>
			{node && (
				<Field label="Name (optional)">
					<input
						className="_afInput"
						value={node.title ?? ''}
						onChange={e =>
							onChange(
								updateNode(doc, nodeKey, { title: e.target.value || undefined }),
							)
						}
					/>
				</Field>
			)}
			{body}
		</aside>
	);
}
