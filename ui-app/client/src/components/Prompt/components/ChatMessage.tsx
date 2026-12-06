import React, { useCallback, useState } from 'react';
import { ComponentDefinition } from '../../../types/common';
import { MarkdownParser } from '../../../commonComponents/Markdown/MarkdownParser';
import { SubHelperComponent } from '../../HelperComponents/SubHelperComponent';
import { useTypedText } from '../useTypedText';
import { QUEUED_NOTE } from '../steer';

interface ChatMessageProps {
	role: 'user' | 'assistant';
	content: string;
	componentKey: string;
	styles?: any;
	/** The reply is still running: its copy and feedback buttons wait. */
	isStreaming?: boolean;
	/** A tool or sub-agent is running: its row or card shows the work, so no typing cursor. */
	working?: boolean;
	/** False for a part of a reply drawn above a sub-agent card. */
	showActions?: boolean;
	/** What Copy copies, when it's more than this part (the whole reply). */
	copyText?: string;
	/** A steer on its way to a running turn: sent, not yet read by the agent. */
	pending?: boolean;
	definition: ComponentDefinition;
	copyIcon?: string;
	copySuccessIcon?: string;
	enableFeedback?: boolean;
	feedbackRating?: number;
	turnNumber?: number;
	messageId?: string;
	onFeedback?: (messageId: string, turnNumber: number, rating: number) => void;
	thumbsUpIcon?: string;
	thumbsDownIcon?: string;
	/**
	 * On the user's own sent message: Edit opens the message in place, and Send
	 * hands the new text here. The chat cuts itself back to this message and asks
	 * again, so the new answer takes the old one's place. Resolves false when that
	 * failed (the editor stays open with a note). Absent = no Edit button.
	 */
	onEdit?: (text: string) => Promise<boolean> | boolean;
	/** Edit shows but cannot be used (a reply is still being written). */
	editDisabled?: boolean;
	editIcon?: string;
	/** Shown as the reply arrives (a map, an upload request). */
	children?: React.ReactNode;
	/** Shown with the copy buttons once the reply has settled (its chips). */
	footer?: React.ReactNode;
}

export function ChatMessage({
	role,
	content,
	componentKey,
	styles,
	isStreaming,
	working,
	showActions = true,
	copyText,
	pending,
	definition,
	copyIcon = 'fa fa-clone',
	copySuccessIcon = 'fa fa-check',
	enableFeedback = false,
	feedbackRating,
	turnNumber,
	messageId,
	onFeedback,
	thumbsUpIcon = 'fa fa-thumbs-up',
	thumbsDownIcon = 'fa fa-thumbs-down',
	onEdit,
	editDisabled,
	editIcon = 'fa fa-pen',
	children,
	footer,
}: Readonly<ChatMessageProps>) {
	const [copied, setCopied] = useState(false);
	const [editing, setEditing] = useState(false);
	const [editDraft, setEditDraft] = useState('');
	const [editSaving, setEditSaving] = useState(false);
	const [editFailed, setEditFailed] = useState(false);
	const copyValue = copyText ?? content;
	// Only a reply that was live here types out and fades in; an old chat shows at once.
	const [wasLive, setWasLive] = useState(!!isStreaming);
	if (isStreaming && !wasLive) setWasLive(true);
	const shown = useTypedText(content, wasLive);
	const catchingUp = shown.length < content.length;
	const showCursor = (isStreaming && !working && !!content) || catchingUp;
	// Chips and copy buttons arrive together, once, after the last word.
	const settled = !isStreaming && !catchingUp;
	const withActions = showActions && !!copyValue;

	const handleCopy = useCallback(() => {
		navigator.clipboard.writeText(copyValue).then(() => {
			setCopied(true);
			setTimeout(() => setCopied(false), 2000);
		});
	}, [copyValue]);

	const handleThumbsUp = useCallback(() => {
		if (!onFeedback || !messageId || turnNumber === undefined) return;
		const newRating = feedbackRating === 1 ? 0 : 1;
		onFeedback(messageId, turnNumber, newRating);
	}, [onFeedback, messageId, turnNumber, feedbackRating]);

	const handleThumbsDown = useCallback(() => {
		if (!onFeedback || !messageId || turnNumber === undefined) return;
		const newRating = feedbackRating === -1 ? 0 : -1;
		onFeedback(messageId, turnNumber, newRating);
	}, [onFeedback, messageId, turnNumber, feedbackRating]);

	const startEdit = useCallback(() => {
		setEditDraft(content);
		setEditFailed(false);
		setEditing(true);
	}, [content]);

	const cancelEdit = useCallback(() => {
		setEditing(false);
		setEditFailed(false);
	}, []);

	const sendEdit = useCallback(async () => {
		const text = editDraft.trim();
		if (!onEdit || !text || editSaving || editDisabled) return;
		if (text === content.trim()) {
			// Nothing changed: nothing to ask again.
			setEditing(false);
			return;
		}
		setEditSaving(true);
		setEditFailed(false);
		let ok = false;
		try {
			ok = (await onEdit(text)) !== false;
		} catch {
			ok = false;
		}
		setEditSaving(false);
		if (ok) setEditing(false);
		else setEditFailed(true);
	}, [onEdit, editDraft, editSaving, editDisabled, content]);

	if (role === 'user') {
		const canEdit = !!onEdit && !pending && !!content;
		return (
			<div className={`_userTurn${editing ? ' _editing' : ''}`}>
				<div
					className={`_promptMessage _user${pending ? ' _pending' : ''}${editing ? ' _editing' : ''}`}
					style={styles?.userMessage ?? {}}
					title={pending ? 'Queued for the agent' : undefined}
				>
					<SubHelperComponent definition={definition} subComponentName="userMessage" />
					{editing ? (
						<div className="_editMessage">
							<textarea
								className="_editMessageInput"
								value={editDraft}
								autoFocus
								rows={Math.min(8, Math.max(2, editDraft.split('\n').length))}
								aria-label="Edit message"
								disabled={editSaving}
								onChange={e => setEditDraft(e.target.value)}
								onKeyDown={e => {
									if (e.key === 'Escape') {
										e.preventDefault();
										cancelEdit();
									} else if (
										e.key === 'Enter' &&
										!e.shiftKey &&
										!e.nativeEvent.isComposing
									) {
										e.preventDefault();
										sendEdit();
									}
								}}
							/>
							{editFailed && (
								<span className="_editMessageError">
									Could not change this message. Please try again.
								</span>
							)}
							<div className="_editMessageButtons">
								<button
									type="button"
									className="_editMessageCancel"
									onClick={cancelEdit}
									disabled={editSaving}
								>
									Cancel
								</button>
								<button
									type="button"
									className="_editMessageSend"
									onClick={sendEdit}
									disabled={editSaving || editDisabled || !editDraft.trim()}
								>
									{editSaving ? 'Sending...' : 'Send'}
								</button>
							</div>
						</div>
					) : (
						<span>{content}</span>
					)}
					{pending && (
						// Said in words, not only by the fading: a message sent while a
						// reply is being written is not a new conversation turn running
						// beside it. The agent reads it when it finishes its current
						// step and answers it after.
						<span className="_pendingNote">{QUEUED_NOTE}</span>
					)}
				</div>
				{canEdit && !editing && (
					// Under the bubble, as on the reply's Copy row. Send in the editor
					// cuts the chat back to this message and asks again, so the new
					// answer replaces the old one (what the agent already did on the
					// old message is not undone).
					<div className="_messageActions _userMessageActions">
						<button
							type="button"
							className="_actionButton _editMessageButton"
							onClick={startEdit}
							disabled={editDisabled}
							title={editDisabled ? 'Wait for the reply to finish' : 'Edit'}
							aria-label="Edit message"
						>
							<i className={editIcon} />
						</button>
					</div>
				)}
			</div>
		);
	}

	return (
		<div className="_promptMessage _assistant" style={styles?.assistantMessage ?? {}}>
			<SubHelperComponent definition={definition} subComponentName="assistantMessage" />
			<div className="_assistantContent">
				<MarkdownParser componentKey={componentKey} text={shown} styles={styles ?? {}} />
				{showCursor && <span className="_streamingCursor" />}
				{children}
				{settled && (footer || withActions) && (
					<div className={wasLive ? '_replySettled _entering' : '_replySettled'}>
						{footer}
						{withActions && (
							<div className="_messageActions">
								<button className="_actionButton" onClick={handleCopy} title="Copy">
									<i className={copied ? copySuccessIcon : copyIcon} />
								</button>
								{enableFeedback && turnNumber !== undefined && (
									<>
										<button
											className={`_actionButton _feedbackButton${feedbackRating === 1 ? ' _active' : ''}`}
											onClick={handleThumbsUp}
											title="Good response"
										>
											<i className={thumbsUpIcon} />
										</button>
										<button
											className={`_actionButton _feedbackButton${feedbackRating === -1 ? ' _active' : ''}`}
											onClick={handleThumbsDown}
											title="Bad response"
										>
											<i className={thumbsDownIcon} />
										</button>
									</>
								)}
							</div>
						)}
					</div>
				)}
			</div>
		</div>
	);
}
