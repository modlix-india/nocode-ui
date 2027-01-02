import React, { useState } from 'react';

export interface AgentFile {
	path: string;
	name: string;
	size?: number;
}

interface AgentFilesProps {
	files: AgentFile[];
	/** Reads one file as the person signed in. */
	load: (path: string) => Promise<Blob>;
	fileIcon: string;
}

export function sizeText(bytes?: number): string {
	if (bytes === undefined) return '';
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** What an agent's script made in this chat, each saved with a click. */
export function AgentFiles({ files, load, fileIcon }: Readonly<AgentFilesProps>) {
	const [saving, setSaving] = useState<string | undefined>();
	const [failed, setFailed] = useState<string | undefined>();

	const save = async (file: AgentFile) => {
		if (saving) return;
		setSaving(file.path);
		setFailed(undefined);
		try {
			const href = URL.createObjectURL(await load(file.path));
			const a = document.createElement('a');
			a.href = href;
			a.download = file.name;
			document.body.appendChild(a);
			a.click();
			a.remove();
			setTimeout(() => URL.revokeObjectURL(href), 10000);
		} catch {
			setFailed(file.path);
		} finally {
			setSaving(undefined);
		}
	};

	return (
		<div className="_agentFiles">
			{files.map(f => (
				<button
					key={f.path}
					type="button"
					className="_agentFile"
					title={`Save ${f.name}`}
					disabled={saving === f.path}
					onClick={() => save(f)}
				>
					<i className={fileIcon} />
					<span className="_agentFileName">{f.name}</span>
					<span className="_agentFileSize">
						{failed === f.path ? 'Not there any more' : sizeText(f.size)}
					</span>
				</button>
			))}
		</div>
	);
}
