import React, { useEffect, useId, useRef, useState } from 'react';
import { PickOption } from './automationTypes';
import { FloatLayer } from './FloatLayer';

/** From this many options on, a picker gets a search box instead of a plain select. */
export const SEARCH_FROM = 8;

/** True when every word typed appears in the label, in any order, ignoring case. */
export function matchesQuery(label: string, query: string): boolean {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	if (!words.length) return true;
	const l = String(label ?? '').toLowerCase();
	return words.every(w => l.includes(w));
}

/**
 * A select you can type into (LZT-2758): the box shows the chosen option; on
 * focus it clears to a search and lists the options that match what is typed.
 * Arrow keys move, Enter picks, Escape leaves the choice as it was. An option
 * whose value is empty is a note from the options function (for example "Not
 * listed: ..."): it stays at the end of the list and cannot be picked.
 */
export function OptionSearch({
	id,
	opts,
	value,
	onChange,
	placeholder,
}: {
	id?: string;
	opts: PickOption[];
	value: any;
	onChange: (v: any) => void;
	placeholder?: string;
}) {
	const listId = useId();
	const listRef = useRef<HTMLUListElement>(null);
	const boxRef = useRef<HTMLSpanElement>(null);
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState('');
	const [active, setActive] = useState(0);

	const isNote = (o: PickOption) => o.value === '' || o.value === undefined || o.value === null;
	const picks = opts.filter(o => !isNote(o));
	const notes = opts.filter(isNote);
	const shown = picks.filter(o => matchesQuery(o.label, query));
	const has = value !== undefined && value !== null && value !== '';
	const chosen = picks.find(o => String(o.value) === String(value));
	const chosenLabel = chosen ? chosen.label : has ? String(value) : '';

	useEffect(() => {
		if (!open) return;
		const el = listRef.current?.children[active] as HTMLElement | undefined;
		el?.scrollIntoView?.({ block: 'nearest' });
	}, [active, open]);

	const openList = () => {
		if (open) return;
		const at = chosen ? picks.indexOf(chosen) : 0;
		setQuery('');
		setActive(at < 0 ? 0 : at);
		setOpen(true);
	};
	const close = () => {
		setOpen(false);
		setQuery('');
	};
	const pick = (o: PickOption) => {
		close();
		onChange(o.value);
	};

	return (
		<span className="_afCombo" ref={boxRef}>
			<input
				id={id}
				className="_afInput _afComboInput"
				role="combobox"
				aria-expanded={open}
				aria-controls={listId}
				aria-autocomplete="list"
				aria-activedescendant={open && shown[active] ? `${listId}-${active}` : undefined}
				autoComplete="off"
				value={open ? query : chosenLabel}
				placeholder={open ? chosenLabel || 'Search…' : (placeholder ?? 'Choose…')}
				onFocus={openList}
				onClick={openList}
				onBlur={close}
				onChange={e => {
					if (!open) setOpen(true);
					setQuery(e.target.value);
					setActive(0);
				}}
				onKeyDown={e => {
					if (e.key === 'ArrowDown') {
						e.preventDefault();
						if (!open) return openList();
						setActive(a => Math.min(a + 1, Math.max(shown.length - 1, 0)));
					} else if (e.key === 'ArrowUp') {
						e.preventDefault();
						setActive(a => Math.max(a - 1, 0));
					} else if (e.key === 'Enter') {
						if (!open) return;
						e.preventDefault();
						if (shown[active]) pick(shown[active]);
					} else if (e.key === 'Escape') {
						if (!open) return;
						e.preventDefault();
						e.stopPropagation();
						close();
					}
				}}
			/>
			<i className="fa fa-solid fa-chevron-down _afComboIcon" aria-hidden="true" />
			{open && (
				// LZT-2938: drawn over the page, so the side panel's own scroll never cuts it off.
				<FloatLayer anchor={boxRef.current} matchWidth>
					<ul id={listId} ref={listRef} className="_afComboList" role="listbox">
						{shown.map((o, i) => (
							<li
								key={String(o.value)}
								id={`${listId}-${i}`}
								role="option"
								aria-selected={chosen === o}
								className={`_afComboOption${i === active ? ' _active' : ''}${chosen === o ? ' _chosen' : ''}`}
								onMouseDown={e => e.preventDefault()}
								onMouseEnter={() => setActive(i)}
								onClick={() => pick(o)}
							>
								{o.label}
							</li>
						))}
						{!shown.length && (
							<li className="_afComboNote" aria-disabled="true">
								No match for "{query.trim()}"
							</li>
						)}
						{notes.map((o, i) => (
							<li key={`note${i}`} className="_afComboNote" aria-disabled="true">
								{o.label}
							</li>
						))}
					</ul>
				</FloatLayer>
			)}
		</span>
	);
}
