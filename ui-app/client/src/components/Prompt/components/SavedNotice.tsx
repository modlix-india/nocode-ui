import React, { useState } from 'react';
import { DraftMode } from '../draftMode';
import { SavedObject, savedNoticeLines, savedNoticeSummary } from '../savedNotice';

/**
 * What the agent saved, and whether it is live or waiting for Publish.
 *
 * A row of its own between the top bar and the messages, never inside the top bar:
 * a page's shell can float its own icons (bell, profile) over that corner, and they
 * covered the notice and its close button (SZ-1045).
 */
export function SavedNotice({
	objects,
	draftMode,
	onDismiss,
}: Readonly<{ objects: SavedObject[]; draftMode: DraftMode; onDismiss: () => void }>) {
	const [showDetails, setShowDetails] = useState(false);
	if (!objects.length) return null;

	return (
		<div className="_promptSavedNotice" role="status">
			<i className="fa fa-circle-info" aria-hidden="true" />
			<div className="_promptSavedText">
				{savedNoticeSummary(objects, draftMode)}{' '}
				<button
					type="button"
					className="_promptSavedDetails"
					aria-expanded={showDetails}
					onClick={() => setShowDetails(v => !v)}
				>
					{showDetails ? 'Hide details' : 'Details'}
				</button>
				{showDetails && savedNoticeLines(objects).map(line => <div key={line}>{line}</div>)}
			</div>
			<button
				type="button"
				className="_promptSavedDismiss"
				title="Dismiss"
				aria-label="Dismiss"
				onClick={() => {
					setShowDetails(false);
					onDismiss();
				}}
			>
				<i className="fa fa-xmark" aria-hidden="true" />
			</button>
		</div>
	);
}
