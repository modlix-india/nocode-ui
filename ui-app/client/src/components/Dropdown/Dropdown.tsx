import { deepEqual, ExpressionEvaluator, isNullValue } from '@fincity/kirun-js';
import React, {
	ChangeEvent,
	UIEvent,
	useCallback,
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import ReactDOM from 'react-dom';
import CommonCheckbox from '../../commonComponents/CommonCheckbox';
import CommonInputText from '../../commonComponents/CommonInputText';
import Children from '../Children';
import { getTranslations } from '../util/getTranslations';
import {
	addListenerAndCallImmediately,
	getDataFromPath,
	getPathFromLocation,
	PageStoreExtractor,
	setData,
	UrlDetailsExtractor,
} from '../../context/StoreContext';
import { makeTempPath } from '../../context/TempStore';
import { Component, ComponentProperty, ComponentProps, DataLocation } from '../../types/common';
import { processComponentStylePseudoClasses } from '../../util/styleProcessor';
import { validate } from '../../util/validationProcessor';
import { SubHelperComponent } from '../HelperComponents/SubHelperComponent';
import { IconHelper } from '../util/IconHelper';
import { getExtractionMap, getRenderData, toDataTypeShape } from '../util/getRenderData';
import { getSelectedKeys } from '../util/getSelectedKeys';
import { findPropertyDefinitions } from '../util/lazyStylePropertyUtil';
import { runEvent } from '../util/runEvent';
import useDefinition from '../util/useDefinition';
import { flattenUUID } from '../util/uuid';
import { updateLocationForChild } from '../util/updateLoactionForChild';
import DropdownStyle from './DropdownStyle';
import { propertiesDefinition, stylePropertiesDefinition } from './dropdownProperties';
import { styleDefaults, stylePropertiesForTheme } from './dropdownStyleProperties';
import { MOUSE_LEAVE_CLOSE_DELAY, openFloating } from '../util/floatingLayer';

type DropdownOption = { label: any; value: any; key: any; originalObjectKey?: any };

// Gap kept between an open list and the window edge, and the least height a capped list keeps.
const DROPDOWN_VIEWPORT_EDGE = 8;
const DROPDOWN_MIN_ROOM = 120;
// How long after its own scroll (openBelow) a mouse leave is taken as the scroll's doing.
const SELF_SCROLL_LEAVE_GRACE = 800;

// The nearest ancestor that scrolls vertically and has room to scroll, or the document's.
function findScrollParent(from: HTMLElement | null | undefined): HTMLElement | undefined {
	let el = from?.parentElement;
	while (el) {
		const overflowY = window.getComputedStyle(el).overflowY;
		if (/(auto|scroll|overlay)/.test(overflowY) && el.scrollHeight > el.clientHeight) return el;
		el = el.parentElement;
	}
	const doc = document.scrollingElement as HTMLElement | null;
	return doc && doc.scrollHeight > doc.clientHeight ? doc : undefined;
}

// How far the field's scroll parent can still scroll down, and how far it may scroll
// before the field's own top leaves it.
function scrollRoom(input: HTMLElement | null, fieldTop: number) {
	const scroller = findScrollParent(input);
	if (!scroller) return undefined;
	const scrollerTop =
		scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top;
	return {
		scroller,
		canScroll: Math.max(scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop, 0),
		fieldRoom: Math.max(fieldTop - scrollerTop - DROPDOWN_VIEWPORT_EDGE, 0),
	};
}

// Scroll the field's scroll parent up by `need` px (as far as it can, never past the
// field's own top). True when it scrolled.
function scrollForRoom(input: HTMLElement | null, fieldTop: number, need: number): boolean {
	const r = scrollRoom(input, fieldTop);
	if (!r) return false;
	const shift = Math.floor(Math.min(need, r.canScroll, r.fieldRoom));
	if (shift <= 0) return false;
	r.scroller.scrollTop += shift;
	return true;
}

// The parts of `text` the typed search matches, in order, for highlightSearchMatch. The
// search is the same case-insensitive regular expression the local filter uses; text it
// cannot compile to is shown plain.
export function splitSearchMatches(
	text: string,
	search: string,
): Array<{ text: string; match: boolean }> {
	if (!search) return [{ text, match: false }];
	let re: RegExp;
	try {
		re = new RegExp(search, 'gi');
	} catch {
		return [{ text, match: false }];
	}
	const parts: Array<{ text: string; match: boolean }> = [];
	let last = 0;
	let m: RegExpExecArray | null;
	while ((m = re.exec(text)) !== null) {
		if (m[0] === '') {
			re.lastIndex++;
			continue;
		}
		if (m.index > last) parts.push({ text: text.slice(last, m.index), match: false });
		parts.push({ text: m[0], match: true });
		last = m.index + m[0].length;
	}
	if (last < text.length) parts.push({ text: text.slice(last), match: false });
	return parts.length ? parts : [{ text, match: false }];
}

function findOptionByValue(value: any, ...lists: Array<Array<DropdownOption | undefined>>) {
	for (const list of lists) {
		const found = list.find(e => deepEqual(e?.value, value));
		if (found) return found;
	}
	return undefined;
}

function DropdownComponent(props: Readonly<ComponentProps>) {
	const [showDropdown, setShowDropdown] = useState(false);
	const [searchDropdownData, setSearchDropdownData] = useState<
		Array<
			| {
					label: any;
					value: any;
					key: any;
					originalObjectKey: any;
			  }
			| undefined
		>
	>();
	const [selected, setSelected] = useState<any>();
	const [searchText, setSearchText] = useState('');
	const currentSearchText = useRef<string>(searchText);
	const [focus, setFocus] = useState(false);
	const [validationMessages, setValidationMessages] = React.useState<Array<string>>([]);
	const inputRef = useRef<HTMLInputElement>(null);
	const pageExtractor = PageStoreExtractor.getForContext(props.context.pageName);
	const urlExtractor = UrlDetailsExtractor.getForContext(props.context.pageName);
	const [hoverKey, setHoverKey] = useState<string | undefined>();
	// Ties the input (role combobox) to its list (role listbox) for screen readers. The
	// list is portalled to the body, so it is found by id, not by nesting.
	const listboxId = `${useId()}_listbox`;
	const [isChanged, setIsChanged] = useState(false);
	const {
		definition: { bindingPath, bindingPath2 },
		locationHistory,
		context,
		definition,
		pageDefinition: { translations },
	} = props;
	const {
		key,
		properties: {
			labelKey,
			uniqueKey,
			selectionKey,
			labelKeyType,
			selectionType,
			uniqueKeyType,
			onClick,
			datatype,
			data,
			selectedData,
			placeholder,
			readOnly,
			label,
			closeOnMouseLeave,
			closeOnSelect,
			isMultiSelect,
			isSearchable,
			noFloat,
			validation,
			searchLabel,
			clearSearchTextOnClose,
			onSearch,
			runEventOnDropDownClose,
			onScrollReachedEnd,
			designType,
			colorScheme,
			leftIcon,
			clearOnSelectingSameValue,
			rightIcon,
			rightIconOpen,
			showMandatoryAsterisk,
			supportingText,
			showMultipleSelectedValues,
			removeKeyWhenEmpty,
			multiSelectNoSelectionValue,
			searchIcon,
			moveSelectedToTop,
			selectedOptionTickPlace,
			selectionOptionTickType,
			editRequestIcon,
			editConfirmIcon,
			editCancelIcon,
			analyticsLabel,
			accessibleName,
			focusSearchOnOpen,
			openBelow,
			listBottomGap,
			disabledOptionKey,
			disabledOptionValues,
			listWidth,
			listAlign,
			optionGroupKey,
			optionSecondaryKey,
			highlightSearchMatch,
			noMatchText,
		} = {},
		stylePropertiesWithPseudoStates,
	} = useDefinition(
		definition,
		propertiesDefinition,
		stylePropertiesDefinition,
		locationHistory,
		pageExtractor,
		urlExtractor,
	);
	const clickEvent = onClick ? props.pageDefinition.eventFunctions?.[onClick] : undefined;
	const searchEvent = onSearch ? props.pageDefinition.eventFunctions?.[onSearch] : undefined;
	let bindingPathPath = getPathFromLocation(bindingPath!, locationHistory, pageExtractor);
	const searchBindingPath = getPathFromLocation(bindingPath2!, locationHistory, pageExtractor);

	const editOn = designType === '_editOnReq';

	const callClickEvent = useCallback(
		(force: boolean = false) => {
			if (!clickEvent || (editOn && !force)) return;
			(async () => {
				await runEvent(
					clickEvent,
					key,
					context.pageName,
					props.locationHistory,
					props.pageDefinition,
				);
			})();
		},
		[clickEvent, editOn, key, context.pageName, props.locationHistory],
	);

	const originalBindingPathPath = bindingPathPath;

	if (editOn && bindingPathPath) {
		bindingPathPath = makeTempPath(bindingPathPath, context.pageName);
	}

	// Return the remover: a Dropdown in a repeater row moves to another index when the
	// array is re-sorted, and a listener left on the old path keeps mirroring that row.
	useEffect(() => {
		if (!originalBindingPathPath) return;
		return addListenerAndCallImmediately(
			props.context.pageName,
			(_, value) => {
				setSelected(value);
			},
			originalBindingPathPath,
		);
	}, [originalBindingPathPath]);

	useEffect(() => {
		if (!searchBindingPath) return;
		return addListenerAndCallImmediately(
			props.context.pageName,
			(_, value) => {
				setSearchText(value ?? '');
			},
			searchBindingPath,
		);
	}, [searchBindingPath]);

	const dropdownData = React.useMemo(
		() =>
			Array.from(
				getRenderData(
					data,
					datatype,
					uniqueKeyType,
					uniqueKey,
					selectionType,
					selectionKey,
					labelKeyType,
					labelKey,
				)
					.reduce((acc: Map<string, any>, each: any) => {
						if (isNullValue(each?.key)) return acc;

						acc.set(each.key, each);

						return acc;
					}, new Map())
					.values(),
			),
		[
			data,
			datatype,
			uniqueKeyType,
			uniqueKey,
			selectionType,
			selectionKey,
			labelKeyType,
			labelKey,
		],
	);

	// The one child, when there is one, is the template of a whole option row. Each row
	// renders it with the row's place in `data` as its Parent. Data bound to a plain store
	// path (a VALUE location) is pointed at directly, so the row stays live. Anything else is
	// mirrored to a default-data path first (as SmallCarousel does for literal data): a
	// Parent path is built by appending to the location's text, so an EXPRESSION location such
	// as `Page.a ? Page.a : Page.b` would turn into `Page.a ? Page.a : Page.b[0].name`.
	const childEntry = Object.entries(definition.children ?? {}).find(([, v]) => v);
	const firstChild = useMemo(
		() => (childEntry ? { [childEntry[0]]: true } : undefined),
		[childEntry?.[0]],
	);
	const dataProperty = (definition.properties as any)?.data as ComponentProperty<any> | undefined;
	const literalDataPath = `Store.defaultData.${context.pageName ?? '_global'}.${flattenUUID(key)}`;
	const dataFromStore =
		dataProperty?.location?.type === 'VALUE' &&
		!!dataProperty.location.value &&
		isNullValue(dataProperty?.value);
	const childDataLocation: DataLocation | undefined = !firstChild
		? undefined
		: dataFromStore
			? dataProperty!.location
			: { type: 'VALUE', value: literalDataPath };
	useEffect(() => {
		if (!firstChild || dataFromStore) return;
		setData(literalDataPath, data, context.pageName);
	}, [firstChild, dataFromStore, data, literalDataPath]);

	const selectedDataKey: Array<any> | string | undefined = React.useMemo(
		() => getSelectedKeys(dropdownData, selected, isMultiSelect),
		[selected, dropdownData, isMultiSelect],
	);

	// The options for the selection itself, supplied by the page, for a selection the
	// loaded data does not contain: an id bound before its row is in the first page, or
	// one a server search has filtered out. The shape of `data`, or one item of it, or
	// an array of items (see toDataTypeShape), since a fetch by id returns one item.
	const selectedDataOptions = React.useMemo(() => {
		const source = toDataTypeShape(selectedData, datatype);
		if (isNullValue(source)) return [];
		return getRenderData(
			source,
			datatype,
			uniqueKeyType,
			uniqueKey,
			selectionType,
			selectionKey,
			labelKeyType,
			labelKey,
		).filter(e => !isNullValue(e?.key));
	}, [
		selectedData,
		datatype,
		uniqueKeyType,
		uniqueKey,
		selectionType,
		selectionKey,
		labelKeyType,
		labelKey,
	]);

	// The label used to come from `data` alone, so the moment the list stopped holding
	// the selected row (a search, the next page, a reload of the first 20) the box went
	// blank although the bound value had not changed. The options last seen for the
	// selection are remembered and used when neither `data` nor `selectedData` has them.
	// Only the current selection is kept, so this never grows past it.
	const rememberedSelectedOptions = useRef<Array<DropdownOption>>([]);
	const selectedOptions: Array<DropdownOption> = React.useMemo(() => {
		if (isNullValue(selected)) return [];
		let values: Array<any> = [selected];
		if (isMultiSelect) values = Array.isArray(selected) ? selected : [];
		const found: Array<DropdownOption> = [];
		for (const value of values) {
			const option = findOptionByValue(
				value,
				dropdownData,
				selectedDataOptions,
				rememberedSelectedOptions.current,
			);
			if (option) found.push(option);
		}
		rememberedSelectedOptions.current = found;
		return found;
	}, [selected, dropdownData, selectedDataOptions, isMultiSelect]);

	const getIsSelected = (key: any) => {
		if (!isMultiSelect) return deepEqual(selectedDataKey, key);
		if (Array.isArray(selectedDataKey))
			return !!selectedDataKey.find((e: any) => deepEqual(e, key));
		return false;
	};

	// Options that cannot be picked: their row in `data` has a truthy disabledOptionKey,
	// or their selection value is in disabledOptionValues. Both are opt-in; without them
	// nothing is disabled. The key is read once per row of `data`.
	const disabledByKey = useMemo(() => new Map<any, boolean>(), [data, disabledOptionKey]);
	const disabledValues = useMemo(
		() =>
			isNullValue(disabledOptionValues)
				? []
				: Array.isArray(disabledOptionValues)
					? disabledOptionValues
					: [disabledOptionValues],
		[disabledOptionValues],
	);
	const isOptionDisabled = (option: DropdownOption | undefined): boolean => {
		if (!option) return false;
		if (disabledValues.length && disabledValues.some(v => deepEqual(v, option.value)))
			return true;
		if (!disabledOptionKey || isNullValue(option.originalObjectKey)) return false;
		const rowKey = option.originalObjectKey;
		const cached = disabledByKey.get(rowKey);
		if (cached !== undefined) return cached;
		const row = data?.[rowKey];
		let disabled = false;
		if (row !== null && typeof row === 'object') {
			try {
				disabled = !!new ExpressionEvaluator(`Data.${disabledOptionKey}`).evaluate(
					getExtractionMap(row),
				);
			} catch {
				disabled = false;
			}
		}
		disabledByKey.set(rowKey, disabled);
		return disabled;
	};

	// A field of the option's row in `data`, for optionGroupKey / optionSecondaryKey. Read
	// once per row and field while `data` stays the same.
	const rowFieldCache = useMemo(() => new Map<string, any>(), [data]);
	const readRowField = (option: DropdownOption | undefined, field: string | undefined) => {
		if (!option || !field || isNullValue(option.originalObjectKey)) return undefined;
		const cacheKey = `${field}\u0000${option.originalObjectKey}`;
		if (rowFieldCache.has(cacheKey)) return rowFieldCache.get(cacheKey);
		const row = data?.[option.originalObjectKey];
		let value: any = undefined;
		if (row !== null && typeof row === 'object') {
			try {
				value = new ExpressionEvaluator(`Data.${field}`).evaluate(getExtractionMap(row));
			} catch {
				value = undefined;
			}
		}
		rowFieldCache.set(cacheKey, value);
		return value;
	};
	const groupOf = (option: DropdownOption | undefined): string => {
		const g = readRowField(option, optionGroupKey);
		return isNullValue(g) ? '' : String(g);
	};

	const handleClick = async (each: DropdownOption | undefined) => {
		if (!each || !bindingPathPath || isOptionDisabled(each)) return;

		if (isMultiSelect) {
			let newSelectionIndex = (selected ?? []).findIndex((e: any) =>
				deepEqual(e, each.value),
			);
			setIsChanged(true);
			let aValue =
				newSelectionIndex === -1
					? [...(selected ?? []), each.value]
					: selected.filter((_: any, i: number) => i !== newSelectionIndex);
			if (!aValue?.length && multiSelectNoSelectionValue !== 'EMPTY_ARRAY') {
				if (multiSelectNoSelectionValue === 'UNDEFINED') aValue = undefined;
				else if (multiSelectNoSelectionValue === 'NULL') aValue = null;
			}
			setData(bindingPathPath, aValue, context.pageName, removeKeyWhenEmpty);
			if (editOn) setSelected(aValue);

			if (!runEventOnDropDownClose) {
				callClickEvent();
			}
		} else {
			setData(
				bindingPathPath,
				deepEqual(selected, each.value) && clearOnSelectingSameValue
					? undefined
					: each.value,
				context?.pageName,
				removeKeyWhenEmpty,
			);
			if (editOn) setSelected(each.value);
			callClickEvent();
			// closeOnSelect false (opt-in): the list stays open for the next pick
			if (closeOnSelect !== false) handleClose();
		}
	};

	// The box is a controlled input off searchText, and searchText only follows the
	// store when bindingPath2 is set. Returning early without one froze the field at
	// '' — isSearchable rendered a search box that could not be typed in. The binding
	// is what makes the text readable from the page (and what an onSearch event needs),
	// so it stays authoritative when present; without one the local state is enough.
	const handleSearch = (event: ChangeEvent<HTMLInputElement>) => {
		const value = event.target.value;
		if (searchBindingPath) setData(searchBindingPath, value, context.pageName);
		else setSearchText(value);
	};

	// Debounced server-side search. The ref remembers the text the event last ran for,
	// so the same text never searches twice.
	//
	// It used to be assigned the searchEvent OBJECT inside the runEvent argument list
	// (`currentSearchText.current = searchEvent`), against a ref declared as a string
	// and compared to searchText one line above. So after the first search the guard
	// could never be false again, and because the dependency list includes
	// locationHistory and props.pageDefinition -- whose identity changes on any
	// re-render of the page -- an unrelated re-render re-fired the search 500ms later
	// with text that had not changed. Every one of those refires re-fetched the option
	// list, which is what could drop a selected-but-unsearched row out of it.
	React.useEffect(() => {
		if (!onSearch) return;
		const timer = setTimeout(() => {
			if (searchText === currentSearchText.current) return;
			currentSearchText.current = searchText;
			(async () =>
				await runEvent(
					searchEvent,
					key,
					context.pageName,
					locationHistory,
					props.pageDefinition,
				))();
		}, 500);
		return () => clearTimeout(timer);
	}, [searchText, searchEvent, locationHistory, props.pageDefinition]);

	React.useEffect(() => {
		if (onSearch) return;
		let searchExpression: string | RegExp;
		try {
			searchExpression = new RegExp(searchText, 'i');
		} catch (error) {
			searchExpression = '';
		}
		setSearchDropdownData(
			dropdownData
				.filter(e => !isNullValue(e?.label))
				.filter(e => {
					if ((e?.label + '').search(searchExpression) !== -1) return true;
					// optionSecondaryKey (opt-in): the secondary text, e.g. an ID, matches too.
					if (!optionSecondaryKey) return false;
					const secondary = readRowField(e, optionSecondaryKey);
					return !isNullValue(secondary) && (secondary + '').search(searchExpression) !== -1;
				}),
		);
	}, [searchText, dropdownData, optionSecondaryKey]);

	const [mouseIsInside, setMouseIsInside] = useState(false);
	const mouseIsInsideRef = useRef(false);

	const setMouseInside = useCallback((value: boolean) => {
		mouseIsInsideRef.current = value;
		setMouseIsInside(value);
	}, []);

	const [wrapperRect, setWrapperRect] = useState<{
		top: number;
		left: number;
		width: number;
		height: number;
	} | null>(null);

	const updateWrapperRect = useCallback(() => {
		const wrapper = inputRef.current?.closest('.compDropdown') as HTMLElement | null;
		if (!wrapper) return;
		const r = wrapper.getBoundingClientRect();
		setWrapperRect({ top: r.top, left: r.left, width: r.width, height: r.height });
	}, []);

	// openBelow scrolls the page once per opening to make room under the field.
	const scrolledForRoom = useRef(false);
	// When openBelow scrolls the page, the field moves out from under a resting pointer and
	// the browser reports a mouse leave nobody made; closeOnMouseLeave must not act on it.
	const selfScrolledAt = useRef(0);
	const leaveCloses = () =>
		closeOnMouseLeave && Date.now() - selfScrolledAt.current > SELF_SCROLL_LEAVE_GRACE;
	// A field near the end of the page has nothing left to scroll. Like a list placed under
	// the field in the page flow, an invisible spacer then lengthens the page while the
	// list is open, so the page can scroll the list into view. It sits IN the flow, as the
	// last child of the field's own container (so what follows the field moves down under
	// the list, and a sticky footer after the content stays at the bottom); an absolutely
	// placed one would only stretch the overflow and lift such a footer with it.
	const [roomSpacer, setRoomSpacer] = useState<number | undefined>(undefined);
	const searchBoxRef = useRef<HTMLInputElement>(null);

	useLayoutEffect(() => {
		if (!showDropdown) {
			setWrapperRect(null);
			scrolledForRoom.current = false;
			setRoomSpacer(undefined);
			return;
		}
		updateWrapperRect();
		const handler = () => updateWrapperRect();
		window.addEventListener('scroll', handler, true);
		window.addEventListener('resize', handler);
		return () => {
			window.removeEventListener('scroll', handler, true);
			window.removeEventListener('resize', handler);
		};
	}, [showDropdown, updateWrapperRect]);

	const handleClose = useCallback(() => {
		if (!showDropdown) return;

		if (runEventOnDropDownClose && isMultiSelect && isChanged) {
			callClickEvent();
		}
		setShowDropdown(false);
		setFocus(false);
		inputRef?.current?.blur();
		clearSearchTextOnClose && setSearchText('');
		setIsChanged(false);
	}, [
		showDropdown,
		isChanged,
		setShowDropdown,
		setFocus,
		inputRef,
		clearSearchTextOnClose,
		setSearchText,
		callClickEvent,
		runEventOnDropDownClose,
	]);

	// closeOnMouseLeave used to shut the panel the instant the cursor left it, which
	// makes the control hostile to aim: the gap between the box and the panel, or a
	// short detour off the edge while scanning a long list, threw the selection away.
	// Leaving now only ARMS a close, and re-entering either the box or the panel
	// disarms it, so a brief wander costs nothing.
	const closeTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

	const cancelPendingClose = useCallback(() => {
		if (closeTimerRef.current === undefined) return;
		clearTimeout(closeTimerRef.current);
		closeTimerRef.current = undefined;
	}, []);

	const schedulePendingClose = useCallback(() => {
		cancelPendingClose();
		closeTimerRef.current = setTimeout(() => {
			closeTimerRef.current = undefined;
			// The cursor may have come back after the timer was armed but before it
			// fired; the ref is the live answer, the state would be a frame stale.
			if (!mouseIsInsideRef.current) handleClose();
		}, MOUSE_LEAVE_CLOSE_DELAY);
	}, [cancelPendingClose, handleClose]);

	useEffect(() => cancelPendingClose, [cancelPendingClose]);

	// One floating panel at a time (util/floatingLayer): opening this list closes other
	// open dropdowns and popovers, but not a popover this dropdown sits inside.
	const portalRef = useRef<HTMLDivElement>(null);
	const handleCloseRef = useRef(handleClose);
	handleCloseRef.current = handleClose;
	useEffect(() => {
		if (!showDropdown) return;
		const anchor = () => inputRef.current?.closest('.comp.compDropdown');
		return openFloating({
			close: () => handleCloseRef.current(),
			contains: el => !!(anchor()?.contains(el) || portalRef.current?.contains(el)),
			anchor,
		});
	}, [showDropdown]);

	const getLabel = useCallback(() => {
		let label = '';
		if (selected == undefined || (Array.isArray(selected) && !selected.length)) {
			return '';
		}
		if (!isMultiSelect) {
			label = selectedOptions[0]?.label;
			if (!label && searchEvent) {
				label = selected?.label;
			}
			return label;
		}

		if (showMultipleSelectedValues) {
			return selectedOptions
				.map(e => e.label)
				.filter(e => !isNullValue(e))
				.join(', ');
		}

		// Counted off the selection, not off the options it matched: an id outside the
		// loaded page is still selected.
		const count = Array.isArray(selected) ? selected.length : 0;
		return `${count} Item${count > 1 ? 's' : ''}  selected`;
	}, [selected, selectedOptions, isMultiSelect, showMultipleSelectedValues, searchEvent]);
	const computedStyles = processComponentStylePseudoClasses(
		props.pageDefinition,
		{ focus, disabled: readOnly },
		stylePropertiesWithPseudoStates,
	);

	useEffect(() => {
		if (!validation?.length) return;

		const validationMessages = validate(
			props.definition,
			props.pageDefinition,
			validation,
			selected,
			locationHistory,
			pageExtractor,
		);
		setValidationMessages(validationMessages);

		setData(
			`Store.validations.${context.pageName}.${flattenUUID(definition.key)}`,
			validationMessages.length ? validationMessages : undefined,
			context.pageName,
			true,
		);
		return () =>
			setData(
				`Store.validations.${context.pageName}.${flattenUUID(definition.key)}`,
				undefined,
				context.pageName,
				true,
			);
	}, [selected, validation]);

	useEffect(() => {
		if (!showDropdown || closeOnMouseLeave) return;
		const closeFunction = (e: MouseEvent) => {
			if (mouseIsInside) return;
			// A press on the open list or on the field itself is not outside, even when no
			// mouse enter came first (a tap on a phone, LZT-3044).
			const t = e.target;
			if (isInPanel(t)) return;
			const wrapper = inputRef.current?.closest('.compDropdown');
			if (t instanceof Node && wrapper?.contains(t)) return;
			handleClose();
		};
		window.addEventListener('mousedown', closeFunction);
		return () => window.removeEventListener('mousedown', closeFunction);
	}, [mouseIsInside, showDropdown, searchText, handleClose, closeOnMouseLeave]);

	const scrollEndEvent =
		onScrollReachedEnd && props.pageDefinition.eventFunctions?.[onScrollReachedEnd]
			? async (e: UIEvent<HTMLDivElement>) => {
					const target = e.target as HTMLDivElement;

					if (Math.abs(target.scrollHeight - target.scrollTop - target.clientHeight) > 2)
						return;

					await runEvent(
						props.pageDefinition.eventFunctions?.[onScrollReachedEnd],
						key,
						context.pageName,
						locationHistory,
						props.pageDefinition,
					);
				}
			: undefined;

	const [isAtBottom, setIsAtBottom] = useState(false);
	// Height the list may use on the side it opened, set only when it would not fit there.
	const [roomHeight, setRoomHeight] = useState<number | undefined>(undefined);
	// The theme's list cap (max-height from the stylesheet), read before the inline room cap
	// replaces it: an inline max-height beats the stylesheet, so a long list used to grow to the
	// whole room below the field instead of stopping at the theme's height.
	const themeMaxHeight = useRef<string | undefined>(undefined);
	const sortOrder = useMemo(() => {
		if (!moveSelectedToTop) return undefined;
		return Array.isArray(selectedDataKey) ? [...selectedDataKey] : [selectedDataKey];
	}, [moveSelectedToTop, showDropdown]);

	// The list actually on screen, in ONE place. The panel and the arrow-key handler
	// each used to decide this for themselves and had drifted: the handler tested
	// `searchText` alone, without `&& !onSearch`. With an onSearch event the server owns
	// the filtering and searchDropdownData is never populated (the local filter effect
	// returns early), so the moment anything was typed the handler switched to an
	// undefined list, found no length, cleared the hover key and returned. Arrow-key
	// navigation was dead in every server-searched dropdown, which is all of the client
	// pickers. Sharing the decision is what stops it drifting again.
	const filteredOptions = useMemo(
		() =>
			searchDropdownData?.length || (searchText && !onSearch)
				? searchDropdownData
				: dropdownData,
		[searchDropdownData, searchText, onSearch, dropdownData],
	);
	// optionGroupKey (opt-in): the options of one group together, groups in the order they
	// first appear, so the arrow keys walk the list in the order it is drawn.
	const visibleOptions = useMemo(() => {
		if (!optionGroupKey || !filteredOptions?.length) return filteredOptions;
		const order = new Map<string, number>();
		return filteredOptions
			.map((option, index) => {
				const group = groupOf(option);
				if (!order.has(group)) order.set(group, order.size);
				return { option, index, group };
			})
			.sort((a, b) => order.get(a.group)! - order.get(b.group)! || a.index - b.index)
			.map(e => e.option);
	}, [filteredOptions, optionGroupKey, data]);

	const keyHandler = (e: React.KeyboardEvent<HTMLInputElement>) => {
		if (e.key.startsWith('Arrow')) {
			if (!showDropdown) setShowDropdown(true);
			const data = visibleOptions;
			if (!data?.length) {
				setHoverKey(undefined);
				return;
			}
			const up = e.key.endsWith('Up');
			let index = data?.findIndex(e => e?.key === hoverKey);
			if (index === -1) index = up ? data.length - 1 : 0;
			else index = up ? index - 1 : index + 1;
			// Walk past disabled options, at most once round the list.
			for (let tries = 0; tries < data.length; tries++) {
				if (index < 0) index = data.length - 1;
				if (index >= data.length) index = 0;
				if (!isOptionDisabled(data[index])) break;
				index = up ? index - 1 : index + 1;
			}
			if (index < 0) index = data.length - 1;
			if (index >= data.length) index = 0;
			setHoverKey(isOptionDisabled(data[index]) ? undefined : data[index]?.key);
		} else if (e.key === 'Enter' && showDropdown && hoverKey) {
			handleClick(dropdownData.find(e => e.key === hoverKey)).then();
		} else if (e.key === 'Escape') {
			setHoverKey(undefined);
			setShowDropdown(false);
			// the focus was in the list's search box, which goes with the list
			if (focusSearchOnOpen) setFocus(false);
		}
	};

	const isInPanel = (el: EventTarget | null | undefined) =>
		!!el && el instanceof Node && !!portalRef.current?.contains(el);

	// focusSearchOnOpen: an opened searchable list puts the cursor in its search box, so
	// typing filters at once. The panel renders after wrapperRect is measured.
	const panelShown = showDropdown && !!wrapperRect;
	useEffect(() => {
		if (!panelShown || !focusSearchOnOpen || !isSearchable) return;
		searchBoxRef.current?.focus({ preventScroll: true });
	}, [panelShown, focusSearchOnOpen, isSearchable]);

	let dropdownContainer = null;
	let activeOptionId: string | undefined = undefined;
	if (showDropdown && wrapperRect) {
		let options = visibleOptions;

		if (sortOrder && options?.length) {
			// With groups, the selection moves to the top of its own group.
			const groupOrder = new Map<string, number>();
			if (optionGroupKey)
				options.forEach(o => {
					const g = groupOf(o);
					if (!groupOrder.has(g)) groupOrder.set(g, groupOrder.size);
				});
			options = [...options].sort((a, b) => {
				if (optionGroupKey) {
					const byGroup = groupOrder.get(groupOf(a))! - groupOrder.get(groupOf(b))!;
					if (byGroup) return byGroup;
				}
				let aIndex = sortOrder.indexOf(a.key);
				let bIndex = sortOrder.indexOf(b.key);
				if (aIndex === -1) aIndex = options!.length;
				if (bIndex === -1) bIndex = options!.length;
				return aIndex - bIndex;
			});
		}

		// optionGroupKey: how many of the shown options each group has, for its header.
		const groupCounts = new Map<string, number>();
		if (optionGroupKey)
			options?.forEach(o => {
				const g = groupOf(o);
				groupCounts.set(g, (groupCounts.get(g) ?? 0) + 1);
			});
		// optionSecondaryKey / optionGroupKey draw one-line rows (label, secondary text, tick).
		const richList = !!(optionSecondaryKey || optionGroupKey);
		const highlight = (value: any) => {
			if (!highlightSearchMatch || !searchText || isNullValue(value)) return value;
			if (typeof value !== 'string' && typeof value !== 'number') return value;
			return splitSearchMatches(String(value), searchText).map((p, i) =>
				p.match ? (
					<b key={i} className="_dropdownMatch">
						{p.text}
					</b>
				) : (
					<React.Fragment key={i}>{p.text}</React.Fragment>
				),
			);
		};
		const noMatchLine =
			noMatchText && searchText && !options?.length
				? String(getTranslations(noMatchText, translations) ?? noMatchText).split('{search}').join(searchText)
				: undefined;

		// listWidth (opt-in): the list's own width, placed against the field's left or right
		// edge and kept inside the window.
		let listPlacement: { width: number; left: number } | undefined = undefined;
		const wantWidth =
			typeof listWidth === 'number' ? listWidth : Number.parseFloat(listWidth ?? '');
		if (wantWidth > 0) {
			const room = Math.max(window.innerWidth - 2 * DROPDOWN_VIEWPORT_EDGE, 0);
			const width = Math.min(Math.max(wantWidth, wrapperRect.width), room);
			let left = listAlign === 'RIGHT' ? wrapperRect.width - width : 0;
			const maxRight = window.innerWidth - DROPDOWN_VIEWPORT_EDGE;
			if (wrapperRect.left + left + width > maxRight) left = maxRight - width - wrapperRect.left;
			if (wrapperRect.left + left < DROPDOWN_VIEWPORT_EDGE)
				left = DROPDOWN_VIEWPORT_EDGE - wrapperRect.left;
			listPlacement = { width, left };
		}

		const optionId = (index: number) => `${listboxId}_${index}`;
		const hoverIndex =
			hoverKey === undefined ? -1 : (options?.findIndex(e => e?.key === hoverKey) ?? -1);
		if (hoverIndex !== -1) activeOptionId = optionId(hoverIndex);

		const dropdownPanel = (
			<div
				id={listboxId}
				role="listbox"
				aria-multiselectable={isMultiSelect ? true : undefined}
				aria-label={
					accessibleName
						? getTranslations(accessibleName, translations)
						: label
							? getTranslations(label, translations)
							: undefined
				}
				className={`_dropdownContainer ${isAtBottom ? '_atBottom' : ''}${richList ? ' _richList' : ''}`}
				style={{
					pointerEvents: 'auto',
					...(computedStyles.dropDownContainer ?? {}),
					...(listPlacement && {
						width: `${listPlacement.width}px`,
						left: `${listPlacement.left}px`,
					}),
					...(roomHeight !== undefined && {
						maxHeight:
							(computedStyles.dropDownContainer?.maxHeight ?? themeMaxHeight.current)
								? `min(${computedStyles.dropDownContainer?.maxHeight ?? themeMaxHeight.current}, ${roomHeight}px)`
								: `${roomHeight}px`,
						overflowY: 'auto',
					}),
				}}
				onScroll={scrollEndEvent}
				onMouseEnter={() => {
					setMouseInside(true);
					cancelPendingClose();
				}}
				onMouseLeave={() => {
					setMouseInside(false);
					if (leaveCloses()) schedulePendingClose();
				}}
				ref={element => {
					if (!element || searchText) return;
					const parentRect = element.parentElement?.getBoundingClientRect();
					if (!parentRect) return;
					if (roomHeight === undefined) {
						const cap = window.getComputedStyle(element).maxHeight;
						themeMaxHeight.current = cap && cap !== 'none' ? cap : undefined;
					}
					// Open on the side with more room, and cap the list to that room. It used
					// to flip above whenever it did not fit below, however little room there
					// was above, and never limited its height: a long role list on an
					// Organization popup started 2000px above the top of the window.
					// scrollHeight is the full list height even once it is capped, so this
					// settles instead of flipping back and forth.
					// A px theme cap is as tall as the list ever gets, so judge the room by it.
					const capPx = themeMaxHeight.current?.endsWith('px')
						? Number.parseFloat(themeMaxHeight.current)
						: Number.NaN;
					const natural = Number.isNaN(capPx)
						? element.scrollHeight
						: Math.min(element.scrollHeight, capPx);
					// listBottomGap keeps the bottom of the window free, e.g. for a sticky bar.
					const bottomGap =
						typeof listBottomGap === 'number' && listBottomGap > DROPDOWN_VIEWPORT_EDGE
							? listBottomGap
							: DROPDOWN_VIEWPORT_EDGE;
					const below = window.innerHeight - parentRect.bottom - bottomGap;
					const above = parentRect.top - DROPDOWN_VIEWPORT_EDGE;
					// openBelow: make room under the field by scrolling the page up (once per
					// opening, never past the field's own top) before deciding the side. The
					// scroll moves the field, the scroll listener re-measures it, and this runs
					// again with the new room.
					if (openBelow && natural > below && !scrolledForRoom.current) {
						const need = natural - below;
						const r = scrollRoom(inputRef.current, parentRect.top);
						if (
							r &&
							roomSpacer === undefined &&
							r.canScroll < need &&
							r.fieldRoom > r.canScroll
						) {
							setRoomSpacer(Math.ceil(Math.min(need, r.fieldRoom) - r.canScroll));
							return;
						}
						scrolledForRoom.current = true;
						if (scrollForRoom(inputRef.current, parentRect.top, need)) {
							selfScrolledAt.current = Date.now();
							return;
						}
					}
					// openBelow stays below while the room there holds a usable list.
					const atBottom = openBelow
						? below < Math.min(natural, DROPDOWN_MIN_ROOM) && above > below
						: natural > below && above > below;
					const room = Math.floor(atBottom ? above : below);
					setIsAtBottom(atBottom);
					setRoomHeight(natural > room ? Math.max(room, DROPDOWN_MIN_ROOM) : undefined);
				}}
			>
				<SubHelperComponent
					definition={props.definition}
					subComponentName="dropDownContainer"
				/>
				{isSearchable && (
					<div
						className="_dropdownSearchBoxContainer"
						style={computedStyles.dropdownSearchBoxContainer ?? {}}
					>
						<SubHelperComponent
							definition={props.definition}
							subComponentName="dropdownSearchBoxContainer"
						/>
						{searchIcon ? (
							<i
								className={`_dropdownSearchIcon ${searchIcon}`}
								style={computedStyles.dropDownSearchIcon ?? {}}
							/>
						) : undefined}
						<input
							className="_dropdownSearchBox"
							style={computedStyles.dropdownSearchBox ?? {}}
							value={searchText}
							placeholder={searchLabel}
							aria-label={searchLabel || 'Search'}
							aria-controls={listboxId}
							aria-activedescendant={activeOptionId}
							onChange={handleSearch}
							onMouseDown={e => {
								e.stopPropagation();
							}}
							ref={searchBoxRef}
							onBlur={
								focusSearchOnOpen
									? e => {
											const to = e.relatedTarget;
											if (
												mouseIsInsideRef.current ||
												isInPanel(to) ||
												to === inputRef.current
											)
												return;
											handleClose();
										}
									: undefined
							}
						/>
					</div>
				)}
				{options?.map((each, optionIndex) => {
					const isOptionSelected = getIsSelected(each?.key);
					const isDisabled = isOptionDisabled(each);
					let tick = undefined;

					if (selectionOptionTickType === 'TICK' && isOptionSelected) {
						tick = (
							<i
								className="_dropdownCheckIcon"
								style={computedStyles.dropdownCheckIcon ?? {}}
							>
								<SubHelperComponent
									definition={props.definition}
									subComponentName="dropdownCheckIcon"
								/>
							</i>
						);
					} else if (
						selectionOptionTickType === 'CHECKBOX' ||
						selectionOptionTickType === 'RADIO'
					) {
						tick = (
							<CommonCheckbox
								isChecked={isOptionSelected}
								showAsRadio={selectionOptionTickType === 'RADIO'}
								styles={computedStyles.checkbox ?? {}}
								thumbStyles={computedStyles.thumb ?? {}}
							/>
						);
					}

					const group = optionGroupKey ? groupOf(each) : undefined;
					// An option without a group value gets no header of its own.
					const groupHeader =
						group &&
						(optionIndex === 0 || groupOf(options![optionIndex - 1]) !== group) ? (
							<div className="_dropdownGroupHeader" role="presentation">
								{`${group} · ${groupCounts.get(group) ?? 0}`}
							</div>
						) : undefined;
					const secondary = optionSecondaryKey
						? readRowField(each, optionSecondaryKey)
						: undefined;

					const row = (
						<div
							className={`_dropdownItem ${
								isOptionSelected ? '_selected' : ''
							} ${each.key === hoverKey ? '_hover' : ''}${isDisabled ? ' _disabled' : ''} ${selectedOptionTickPlace}`} // because of default className the background-color is not changing on hover to user defined.
							style={computedStyles.dropdownItem ?? {}}
							key={each?.key}
							id={optionId(optionIndex)}
							onMouseEnter={() => setHoverKey(isDisabled ? undefined : each?.key)}
							onMouseDown={() => handleClick(each)}
							tabIndex={0}
							role="option"
							aria-selected={isOptionSelected}
							aria-disabled={isDisabled ? true : undefined}
						>
							<SubHelperComponent
								definition={props.definition}
								subComponentName="dropdownItem"
							/>
							{firstChild && childDataLocation ? (
								<Children
									pageDefinition={props.pageDefinition}
									renderableChildren={firstChild}
									context={context}
									locationHistory={[
										...locationHistory,
										updateLocationForChild(
											key,
											childDataLocation,
											each.originalObjectKey,
											locationHistory,
											context.pageName,
											pageExtractor,
										),
									]}
								/>
							) : (
								<>
									<label
										style={computedStyles.dropdownItemLabel ?? {}}
										className="_dropdownItemLabel"
									>
										<SubHelperComponent
											definition={props.definition}
											subComponentName="dropdownItemLabel"
										/>
										{highlight(each?.label)}
									</label>
									{richList ? (
										<>
											{!isNullValue(secondary) && secondary !== '' ? (
												<span className="_dropdownItemSecondary">
													{highlight(secondary)}
												</span>
											) : undefined}
											<span className="_dropdownTickSlot">{tick}</span>
										</>
									) : (
										tick
									)}
								</>
							)}
						</div>
					);
					return groupHeader ? (
						<React.Fragment key={`_g_${each?.key}`}>
							{groupHeader}
							{row}
						</React.Fragment>
					) : (
						row
					);
				})}
				{noMatchLine !== undefined ? (
					<div className="_dropdownNoMatch" role="presentation">
						{noMatchLine}
					</div>
				) : undefined}
			</div>
		);

		dropdownContainer = ReactDOM.createPortal(
			<div
				ref={portalRef}
				className={`comp compDropdown _dropdownPortal ${designType ?? ''} ${
					colorScheme ?? ''
				}`}
				style={{
					position: 'fixed',
					top: wrapperRect.top,
					left: wrapperRect.left,
					width: wrapperRect.width,
					height: wrapperRect.height,
					pointerEvents: 'none',
					zIndex: 9999,
					// This div only exists to anchor the panel and to carry the
					// comp/designType/colorScheme classes the panel's selectors need. Without
					// these, the theme's .comp.compDropdown box (background, border, padding,
					// shadow) paints an empty copy of the control over the real one, hiding the
					// selected label and the right icon.
					background: 'transparent',
					border: 'none',
					boxShadow: 'none',
					padding: 0,
				}}
			>
				{!closeOnMouseLeave && (
					<button
						type="button"
						aria-label="Close dropdown"
						tabIndex={-1}
						className="_dropdownBackdrop"
						style={{
							position: 'fixed',
							inset: 0,
							pointerEvents: 'auto',
							zIndex: 0,
							background: 'transparent',
							border: 'none',
							padding: 0,
							cursor: 'default',
						}}
						onMouseDown={e => {
							e.stopPropagation();
							handleClose();
						}}
					/>
				)}
				{dropdownPanel}
			</div>,
			document.body,
		);
	}

	const spacerHost = roomSpacer
		? (inputRef.current?.closest('.compDropdown')?.parentElement ?? undefined)
		: undefined;

	return (
		<CommonInputText
			id={key}
			cssPrefix="comp compDropdown"
			noFloat={noFloat}
			readOnly={readOnly}
			value={getLabel()}
			label={editOn ? '' : label}
			translations={translations}
			rightIcon={
				showDropdown
					? (rightIconOpen ?? 'fa-solid fa-angle-up')
					: (rightIcon ?? 'fa-solid fa-angle-down')
			}
			handleRightIcon={() => {
				if (!showDropdown) {
					inputRef.current?.focus();
				} else {
					setFocus(false);
					setShowDropdown(false);
				}
			}}
			valueType="text"
			isPassword={false}
			placeholder={placeholder}
			hasFocusStyles={stylePropertiesWithPseudoStates?.focus}
			validationMessages={validationMessages}
			context={context}
			hideClearContentIcon={true}
			blurHandler={e => {
				if (mouseIsInside) return;
				// Focus moving into the open list (its search box) is not leaving the control:
				// on a phone a tap there gives no mouse enter first, so mouseIsInside is still
				// false (LZT-3044).
				if (isInPanel(e?.relatedTarget)) return;
				setFocus(false);
				setShowDropdown(false);
			}}
			focusHandler={() => {
				setFocus(true);
				setShowDropdown(true);
			}}
			autoComplete="off"
			styles={computedStyles}
			inputRef={inputRef}
			definition={props.definition}
			designType={designType}
			colorScheme={colorScheme}
			leftIcon={leftIcon}
			//rightIcon = {rightIcon} 'fa-solid fa-angle-up'
			showDropdown={showDropdown}
			onMouseEnter={() => {
				setMouseInside(true);
				cancelPendingClose();
			}}
			onMouseLeave={() => {
				setMouseInside(false);
				if (leaveCloses()) schedulePendingClose();
			}}
			showMandatoryAsterisk={
				!!(
					(validation ?? []).find(
						(e: any) => e.type === undefined || e.type === 'MANDATORY',
					) && showMandatoryAsterisk
				)
			}
			supportingText={supportingText}
			analyticsLabel={analyticsLabel}
			ariaLabel={accessibleName ? getTranslations(accessibleName, translations) : undefined}
			ariaRole="combobox"
			ariaHasPopup="listbox"
			ariaExpanded={panelShown}
			ariaControls={listboxId}
			ariaActiveDescendant={activeOptionId}
			updDownHandler={keyHandler}
			showEditRequest={editOn}
			editRequestIcon={editRequestIcon}
			editConfirmIcon={editConfirmIcon}
			editCancelIcon={editCancelIcon}
			onEditRequest={(editMode, canceled) => {
				if (editMode || !originalBindingPathPath) return;
				if (canceled) {
					setSelected(
						getDataFromPath(originalBindingPathPath, locationHistory, pageExtractor),
					);
				} else {
					setData(originalBindingPathPath, selected, context?.pageName);
					callClickEvent(true);
				}
			}}
		>
			{dropdownContainer}
			{roomSpacer && spacerHost
				? ReactDOM.createPortal(
						<div
							aria-hidden="true"
							className="_dropdownRoomSpacer"
							style={{
								width: 1,
								height: roomSpacer,
								flex: '0 0 auto',
								pointerEvents: 'none',
								visibility: 'hidden',
							}}
						/>,
						spacerHost,
					)
				: undefined}
		</CommonInputText>
	);
}

const { designType, colorScheme } = findPropertyDefinitions(
	propertiesDefinition,
	'designType',
	'colorScheme',
);

const component: Component = {
	order: 7,
	name: 'Dropdown',
	displayName: 'Dropdown',
	description: 'Dropdown component',
	component: DropdownComponent,
	styleComponent: DropdownStyle,
	styleDefaults: styleDefaults,
	propertyValidation: (): Array<string> => [],
	properties: propertiesDefinition,
	stylePseudoStates: ['hover', 'focus', 'disabled'],
	styleProperties: stylePropertiesDefinition,
	bindingPaths: {
		bindingPath: { name: 'Selection Binding' },
		bindingPath2: { name: 'Search Binding' },
	},
	defaultTemplate: {
		key: '',
		name: 'Dropdown',
		type: 'Dropdown',
		properties: {
			label: { value: 'Dropdown' },
		},
	},
	// One child: the template of a whole option row (see firstChild above).
	allowedChildrenType: new Map<string, number>([['', 1]]),
	sections: [{ name: 'Dropdown', pageName: 'dropdown' }],
	propertiesForTheme: [designType, colorScheme],
	stylePropertiesForTheme: stylePropertiesForTheme,
	externalStylePropsForThemeJson: true,
};

export default component;
