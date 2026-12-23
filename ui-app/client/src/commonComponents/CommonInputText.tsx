import React, { ChangeEvent, KeyboardEvent, useRef, useState } from 'react';
import { getTranslations } from '../components/util/getTranslations';
import { ComponentDefinition, RenderContext, Translations } from '../types/common';
import { SubHelperComponent } from '../components/HelperComponents/SubHelperComponent';
import { HelperComponent } from '../components/HelperComponents/HelperComponent';

type CommonInputType = {
	styles?: any;
	focusHandler?: (event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
	blurHandler?: (event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
	keyUpHandler?: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
	keyDownHandler?: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
	clearContentHandler?: () => void;
	id: string;
	noFloat?: boolean;
	readOnly: boolean;
	value: string;
	label?: string;
	translations: Translations;
	leftIcon?: any;
	rightIcon?: any;
	valueType?: any;
	isPassword?: any;
	placeholder?: any;
	handleChange?: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
	hasFocusStyles?: boolean;
	validationMessages?: Array<string>;
	context: RenderContext;
	supportingText?: string;
	messageDisplay?: string;
	hideClearContentIcon?: boolean;
	inputRef?: React.RefObject<any>;
	autoComplete?: string;
	definition: ComponentDefinition;
	autoFocus?: boolean;
	hasValidationCheck?: boolean;
	designType: string;
	colorScheme: string;
	cssPrefix: string;
	children?: React.ReactNode;
	onMouseLeave?: (event: React.MouseEvent<HTMLDivElement, MouseEvent>) => void;
	onMouseEnter?: (event: React.MouseEvent<HTMLDivElement, MouseEvent>) => void;
	updDownHandler?: (event: React.KeyboardEvent<HTMLInputElement>) => void;
	inputType?: string;
	maxChars?: number;
	showDropdown?: boolean;
	leftChildren?: React.ReactNode;
	handleLeftIcon?: (event: React.MouseEvent<HTMLDivElement, MouseEvent>) => void;
	handleRightIcon?: (event: React.MouseEvent<HTMLDivElement, MouseEvent>) => void;
	showMandatoryAsterisk?: boolean;
	rows?: number;
	title?: string;
	showEditRequest?: boolean;
	editRequestIcon?: any;
	editConfirmIcon?: any;
	editCancelIcon?: any;
	onEditRequest?: (editMode: boolean, canceled: boolean) => void;
	analyticsLabel?: string;
	/** W3C aria-keyshortcuts token for the input itself. */
	ariaKeyShortcuts?: string;
	/** Opt-in aria-label for the input itself, for a field whose visible label sits outside it. */
	ariaLabel?: string;
	/**
	 * Opt-in ARIA for an input that is really another control, e.g. the Dropdown's
	 * combobox. All left out by default, so a plain text box is unchanged.
	 */
	ariaRole?: string;
	ariaExpanded?: boolean;
	ariaControls?: string;
	ariaHasPopup?: React.AriaAttributes['aria-haspopup'];
	ariaActiveDescendant?: string;
	/**
	 * The key chip from useComponentShortcut. Rendered as a flex item just before the
	 * right icons, so it stays clear of the clear, password, error and success icons
	 * however many of them are live, and is centred by the row's own alignment.
	 */
	shortcutHint?: React.ReactNode;
	/** Appended to the wrapper tooltip, e.g. ' (Ctrl+K)'. */
	shortcutTooltip?: string;
	/**
	 * Opt-in buttons drawn after the input (voice input and Improve text, LZT-2990). Called with whether the
	 * input is disabled (read only, or an edit-on-request field not in edit mode), the last caret or selection
	 * in the input (undefined until the person has been in it) and a way to focus it. Absent: nothing changes.
	 */
	trailingActions?: (api: {
		disabled: boolean;
		getSelection: () => { start: number; end: number } | undefined;
		focusInput: () => void;
	}) => React.ReactNode;
};

function CommonInputText(props: CommonInputType) {
	const {
		styles: computedStyles = {},
		id,
		noFloat,
		readOnly,
		value = '',
		label,
		translations,
		leftIcon,
		rightIcon,
		valueType,
		isPassword,
		placeholder,
		handleChange,
		hasFocusStyles,
		focusHandler,
		blurHandler,
		keyUpHandler,
		keyDownHandler,
		clearContentHandler,
		validationMessages,
		supportingText,
		context,
		messageDisplay = '_floatingMessages',
		hideClearContentIcon,
		inputRef,
		autoComplete,
		definition,
		autoFocus = false,
		hasValidationCheck = false,
		designType,
		colorScheme,
		cssPrefix,
		children,
		onMouseLeave,
		updDownHandler,
		inputType = 'Text',
		maxChars,
		showDropdown,
		leftChildren,
		handleLeftIcon,
		handleRightIcon,
		showMandatoryAsterisk,
		onMouseEnter,
		rows,
		title,
		showEditRequest,
		editRequestIcon,
		editConfirmIcon,
		editCancelIcon,
		analyticsLabel,
		onEditRequest,
		ariaKeyShortcuts,
		ariaLabel,
		ariaRole,
		ariaExpanded,
		ariaControls,
		ariaHasPopup,
		ariaActiveDescendant,
		shortcutTooltip,
		shortcutHint,
		trailingActions,
	} = props;
	const [focus, setFocus] = React.useState(false);
	const [showPassword, setShowPassowrd] = React.useState(false);
	const [isDirty, setIsDirty] = React.useState(false);
	// A page resets its form by deleting Store.validationTriggers.<page>.<form>: when the
	// trigger goes from on to off, forget that the field was touched, or an emptied field
	// keeps its red message after a good save (LZT-3109).
	const showMessages = !!context.showValidationMessages;
	const [prevShowMessages, setPrevShowMessages] = React.useState(showMessages);
	if (prevShowMessages !== showMessages) {
		setPrevShowMessages(showMessages);
		if (prevShowMessages) setIsDirty(false);
	}
	const handleBlurEvent = (event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
		setFocus(false);
		setIsDirty(true);
		if (blurHandler) blurHandler(event);
	};
	const handleFocusEvent = (event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
		setFocus(true);
		if (focusHandler) focusHandler(event);
	};

	const handleChangeEvent = (
		event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
	) => {
		setIsDirty(true);
		if (handleChange) handleChange(event);
	};

	const hasErrorMessages =
		validationMessages?.length && (value || isDirty || context.showValidationMessages);

	let validationsOrSupportText = undefined;
	if (hasErrorMessages)
		validationsOrSupportText = (
			<div
				className={`_validationMessages ${messageDisplay}`}
				style={computedStyles.errorTextContainer ?? {}}
			>
				<SubHelperComponent definition={definition} subComponentName="errorTextContainer" />
				{validationMessages.map(msg => (
					<div
						className={`_eachValidationMessage`}
						style={computedStyles.errorText ?? {}}
						key={msg}
					>
						<SubHelperComponent definition={definition} subComponentName="errorText" />
						{msg}
					</div>
				))}
			</div>
		);

	if (!validationsOrSupportText && supportingText && !hasErrorMessages)
		validationsOrSupportText = (
			<span
				style={computedStyles.supportText ?? {}}
				className={`_supportText ${readOnly ? 'disabled' : ''}`}
			>
				<SubHelperComponent definition={definition} subComponentName="supportText" />
				{supportingText}
			</span>
		);

	let inputStyle = computedStyles.inputBox ?? {};
	if (!handleChange) inputStyle = { ...inputStyle, caretColor: 'transparent' };

	const maxCharsKeyDown = maxChars
		? (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
				if (e.currentTarget.value.length < maxChars) return;
				if (e.metaKey || e.shiftKey || e.ctrlKey || e.key.length > 2) return;
				e.preventDefault();
			}
		: undefined;

	const keyDownEvent =
		maxCharsKeyDown || keyDownHandler
			? (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
					maxCharsKeyDown?.(e);
					if (e.defaultPrevented) return;
					keyDownHandler?.(e);
				}
			: undefined;

	const [editModeOriginal, setEditModeOriginal] = useState(!showEditRequest);

	const setEditMode = (editMode: boolean, canceled: boolean) => {
		if (!editMode && !canceled && validationMessages?.length) return;
		setEditModeOriginal(editMode);
		// The field is disabled on leaving edit mode, and a disabled element does not
		// always report its blur, so the focused look stayed after the tick.
		if (!editMode) setFocus(false);
		onEditRequest?.(editMode, canceled);
	};
	const disabled = readOnly || (showEditRequest && !editModeOriginal);

	const internalRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);

	// The caret or selection last seen in the input, for trailing actions that insert text there. Read on
	// select (caret moves and typing) only when trailingActions is given, so other fields do nothing new.
	const selectionRef = useRef<{ start: number; end: number } | undefined>(undefined);
	const trackSelection = trailingActions
		? (event: React.SyntheticEvent<HTMLInputElement | HTMLTextAreaElement>) => {
				const el = event.currentTarget;
				if (typeof el.selectionStart === 'number')
					selectionRef.current = {
						start: el.selectionStart,
						end: el.selectionEnd ?? el.selectionStart,
					};
			}
		: undefined;

	// Undefined values render no attribute, so callers that pass none of these get the
	// same input as before.
	const roleAria = {
		role: ariaRole || undefined,
		'aria-expanded': ariaExpanded,
		'aria-controls': ariaControls || undefined,
		'aria-haspopup': ariaHasPopup,
		'aria-activedescendant': ariaActiveDescendant || undefined,
	};

	// A floating label rests inside an empty field, exactly where the placeholder is drawn,
	// so both printed on top of each other ("Doe" over "Last name", live 2026-11-21). The
	// placeholder shows once the label has risen: on focus or with the dropdown open. Fields
	// with no label or a label above the box (noFloat) keep their placeholder at all times.
	const labelRestsInside =
		!noFloat && !!label && !focus && !showDropdown && !value?.toString()?.length;
	const shownPlaceholder = labelRestsInside
		? undefined
		: getTranslations(placeholder, translations);

	const inputControl =
		inputType === 'Text' ? (
			<input
				style={inputStyle}
				className={`_inputBox ${noFloat ? '' : 'float'} ${
					valueType === 'NUMBER' ? 'remove-spin-button' : ''
				}`}
				type={isPassword && !showPassword ? 'password' : valueType ? valueType : 'text'}
				value={value}
				onChange={handleChangeEvent}
				placeholder={shownPlaceholder}
				onFocus={handleFocusEvent}
				onBlur={handleBlurEvent}
				onKeyUp={
					showEditRequest
						? event => {
								if (event.key === 'Enter') {
									setEditMode(false, false);
								} else if (event.key === 'Escape') {
									setEditMode(false, true);
								} else keyUpHandler?.(event);
							}
						: keyUpHandler
				}
				name={id}
				id={id}
				disabled={disabled}
				ref={inputRef ?? internalRef}
				autoFocus={autoFocus}
				autoComplete={autoComplete}
				onKeyDown={keyDownEvent}
				aria-keyshortcuts={ariaKeyShortcuts}
				aria-label={ariaLabel || undefined}
				onSelect={trackSelection}
				{...roleAria}
			/>
		) : (
			<textarea
				style={inputStyle}
				className={`_inputBox ${noFloat ? '' : 'float'} ${
					valueType === 'NUMBER' ? 'remove-spin-button' : ''
				}`}
				value={value}
				onChange={handleChangeEvent}
				placeholder={shownPlaceholder}
				onFocus={handleFocusEvent}
				onBlur={showEditRequest ? () => setFocus(false) : event => handleBlurEvent(event)}
				onKeyUp={
					showEditRequest
						? event => {
								if (event.key === 'Escape') {
									setEditMode(false, true);
								}
							}
						: keyUpHandler
				}
				name={id}
				id={id}
				disabled={disabled}
				ref={inputRef ?? internalRef}
				autoFocus={autoFocus}
				autoComplete={autoComplete}
				onKeyDown={keyDownEvent}
				rows={rows}
				aria-keyshortcuts={ariaKeyShortcuts}
				aria-label={ariaLabel || undefined}
				onSelect={trackSelection}
				{...roleAria}
			/>
		);

	const trailing = trailingActions?.({
		disabled: !!disabled,
		getSelection: () => selectionRef.current,
		focusInput: () => {
			const el = (inputRef?.current ?? internalRef.current) as HTMLInputElement | undefined;
			el?.focus?.();
		},
	});

	let controlButtons = undefined;

	if (showEditRequest && !readOnly) {
		let internalButtons = undefined;
		if (editModeOriginal) {
			internalButtons = (
				<>
					<i
						style={computedStyles.editConfirmIcon ?? {}}
						className={`_editConfirmIcon _leftIcon ${editConfirmIcon} ${handleLeftIcon ? '_pointer' : ''}`}
						onClick={() => {
							setEditMode(false, false);
						}}
					>
						<SubHelperComponent
							definition={definition}
							subComponentName="editConfirmIcon"
						/>
					</i>
					<i
						style={computedStyles.editCancelIcon ?? {}}
						className={`_editCancelIcon _leftIcon ${editCancelIcon} ${handleLeftIcon ? '_pointer' : ''}`}
						onClick={() => {
							setEditMode(false, true);
						}}
					>
						<SubHelperComponent
							definition={definition}
							subComponentName="editCancelIcon"
						/>
					</i>
				</>
			);
		} else {
			internalButtons = (
				<i
					style={computedStyles.editRequestIcon ?? {}}
					className={`_editRequestIcon _leftIcon ${editRequestIcon} ${handleLeftIcon ? '_pointer' : ''}`}
					onClick={() => {
						setEditMode(true, false);
						setTimeout(() => {
							inputRef?.current?.focus();
							internalRef.current?.focus();
						}, 100);
					}}
				>
					<SubHelperComponent
						definition={definition}
						subComponentName="editRequestIcon"
					/>
				</i>
			);
		}
		controlButtons = (
			<div
				className="_controlButtons"
				style={computedStyles.editConfirmCancelContainer ?? {}}
			>
				{internalButtons}
			</div>
		);
	}

	return (
		<div
			className={`${cssPrefix} ${
				focus || showDropdown ? '_isActive' : ''
			} ${designType} ${colorScheme} ${leftIcon ? '_hasLeftIcon' : ''} ${
				!focus && value?.toString()?.length ? '_hasValue' : ''
			} ${!hasErrorMessages && hasValidationCheck && isDirty ? '_validationSuccess' : ''} ${
				hasErrorMessages ? '_hasError' : ''
			} ${readOnly ? '_readOnly' : ''} ${showEditRequest && editModeOriginal ? '_editMode' : ''} ${
				// The label element is always rendered (it carries the asterisk), so styles
				// cannot see an unlabelled field on their own: a theme that places messages on
				// the label's line must skip fields that have no such line (QA-0225).
				label ? '' : '_noLabel'
			}${trailingActions ? ' _hasTextAssist' : ''}`}
			style={computedStyles.comp ?? {}}
			onMouseLeave={onMouseLeave}
			onMouseEnter={onMouseEnter}
			onKeyUp={updDownHandler}
			title={
				isPassword
					? undefined
					: `${title ?? value ?? ''}${shortcutTooltip ?? ''}` || undefined
			}
			data-analytics-label={analyticsLabel || undefined}
		>
			<HelperComponent context={props.context} definition={definition} />
			{leftChildren}
			{leftIcon ? (
				<i
					style={computedStyles.leftIcon ?? {}}
					className={`_leftIcon ${leftIcon} ${handleLeftIcon ? '_pointer' : ''}`}
					onClick={handleLeftIcon}
				>
					<SubHelperComponent
						definition={definition}
						subComponentName="leftIcon"
					></SubHelperComponent>
				</i>
			) : undefined}
			{inputControl}
			{trailing}
			{shortcutHint}
			{!hideClearContentIcon && value?.toString()?.length && !readOnly && !isPassword ? (
				<i
					style={computedStyles.rightIcon ?? {}}
					onClick={clearContentHandler}
					className="_clearText _rightIcon fa fa-regular fa-circle-xmark fa-fw"
				>
					<SubHelperComponent definition={definition} subComponentName="rightIcon" />
				</i>
			) : undefined}
			{rightIcon ? (
				<i
					style={computedStyles.rightIcon ?? {}}
					className={`_rightIcon ${rightIcon} ${handleRightIcon ? '_pointer' : ''}`}
					onClick={handleRightIcon}
				>
					<SubHelperComponent
						definition={definition}
						subComponentName="rightIcon"
					></SubHelperComponent>
				</i>
			) : undefined}
			{controlButtons}
			{hasErrorMessages ? (
				<i
					style={computedStyles.rightIcon ?? {}}
					className={`_errorIcon _rightIcon ${
						value?.toString()?.length ? `hasText` : ``
					} fa fa-solid fa-circle-exclamation`}
				>
					<SubHelperComponent definition={definition} subComponentName="rightIcon" />
				</i>
			) : undefined}
			{!hasErrorMessages && hasValidationCheck && isDirty && !showEditRequest ? (
				<i
					style={computedStyles.rightIcon ?? {}}
					className={`_successIcon _rightIcon ${
						value?.toString()?.length ? `hasText` : ``
					} fa fa-solid fa-circle-check`}
				>
					<SubHelperComponent definition={definition} subComponentName="rightIcon" />
				</i>
			) : undefined}
			{/* The show/hide toggle is the control the user reaches for, so it sits at the right
			    edge, after the validation status icon (LZT-1646). */}
			{isPassword && !readOnly ? (
				<i
					style={computedStyles.rightIcon ?? {}}
					className={`_passwordIcon _rightIcon ${
						showPassword ? `fa fa-regular fa-eye` : `fa fa-regular fa-eye-slash`
					}`}
					onClick={() => setShowPassowrd(!showPassword)}
				>
					<SubHelperComponent definition={definition} subComponentName="rightIcon" />
				</i>
			) : undefined}
			<label
				style={computedStyles.label ?? {}}
				htmlFor={id}
				className={`_label ${noFloat || value?.toString()?.length ? '_noFloat' : ''} ${
					readOnly ? 'disabled' : ''
				}${value?.toString()?.length ? `hasText` : ``}`}
			>
				<SubHelperComponent
					definition={definition}
					subComponentName="label"
				></SubHelperComponent>
				{getTranslations(label, translations)}
				<span style={computedStyles.asterisk ?? {}} className="_asterisk">
					<SubHelperComponent
						definition={definition}
						subComponentName="asterisk"
					></SubHelperComponent>
					{showMandatoryAsterisk ? '*' : ''}
				</span>
			</label>
			{validationsOrSupportText}
			{children}
		</div>
	);
}

export default CommonInputText;
