import React, { useCallback, useEffect, useState } from 'react';

interface Schedule {
	id: number;
	title: string;
	when: string;
	on: boolean;
	problem?: string | null;
	lastSession?: string | null;
}

interface AgentKeepsProps {
	/** The agent's root, `/api/ai/agents/<name>`. */
	baseUrl: string;
	getHeaders: () => Record<string, string>;
	/** Anything that changes when an answer ends, which is when new ones appear. */
	refreshOn: unknown;
	onOpenChat: (sessionId: string) => void;
	deleteIcon: string;
}

/** Only an agent built in AppBuilder has notes and schedules; the hand written ones have no such routes. */
export const keepsThings = (baseUrl: string): boolean => /\/ai\/agents\//.test(baseUrl);

/** What the agent remembers about this person and does for them at set times, each theirs to remove. */
export function AgentKeeps({
	baseUrl,
	getHeaders,
	refreshOn,
	onOpenChat,
	deleteIcon,
}: Readonly<AgentKeepsProps>) {
	const [notes, setNotes] = useState<string[]>([]);
	const [schedules, setSchedules] = useState<Schedule[]>([]);
	const [asking, setAsking] = useState<string | undefined>();
	const [failed, setFailed] = useState(false);

	const ask = useCallback(
		async (path: string, init?: RequestInit) => {
			const response = await fetch(`${baseUrl}/${path}`, { ...init, headers: getHeaders() });
			if (!response.ok) throw new Error(`${response.status}`);
			return response.json();
		},
		[baseUrl, getHeaders],
	);

	const load = useCallback(async () => {
		// One that does not answer leaves the other on screen.
		const [m, s] = await Promise.allSettled([ask('memory'), ask('schedules')]);
		if (m.status === 'fulfilled') setNotes(m.value?.notes ?? []);
		if (s.status === 'fulfilled') setSchedules(s.value?.schedules ?? []);
	}, [ask]);

	useEffect(() => {
		load();
	}, [load, refreshOn]);

	// The first click asks, the second removes.
	const remove = async (key: string, work: () => Promise<unknown>) => {
		if (asking !== key) {
			setAsking(key);
			return;
		}
		setAsking(undefined);
		setFailed(false);
		try {
			await work();
		} catch {
			setFailed(true);
		}
		await load();
	};

	const forget = async (note: string) => {
		// Read again first: the agent may have noted something since.
		const now: string[] = (await ask('memory'))?.notes ?? [];
		const at = now.indexOf(note);
		if (at < 0) return;
		const left = now.filter((_, i) => i !== at);
		await ask('memory', { method: 'PUT', body: JSON.stringify({ notes: left }) });
	};

	if (!notes.length && !schedules.length) return null;

	const removeButton = (key: string, label: string, work: () => Promise<unknown>) => (
		<button
			type="button"
			className={`_agentKeepRemove ${asking === key ? '_sure' : ''}`}
			title={label}
			aria-label={label}
			onClick={() => remove(key, work)}
			onBlur={() => setAsking(undefined)}
		>
			{asking === key ? 'Remove?' : <i className={deleteIcon} />}
		</button>
	);

	return (
		<div className="_agentKeeps">
			{schedules.length > 0 && (
				<details>
					<summary className="_agentKeepsTitle">Scheduled ({schedules.length})</summary>
					{schedules.map(s => (
						<div key={s.id} className="_agentKeep">
							<div className="_agentKeepText">
								{s.lastSession ? (
									<button
										type="button"
										className="_agentKeepOpen"
										title="Open the last answer"
										onClick={() => onOpenChat(s.lastSession!)}
									>
										{s.title}
									</button>
								) : (
									<span>{s.title}</span>
								)}
								<span className="_agentKeepMore">
									{s.on ? s.when : 'Turned off'}
								</span>
								{s.problem && <span className="_agentKeepMore">{s.problem}</span>}
							</div>
							{removeButton(`s${s.id}`, `Remove ${s.title}`, () =>
								ask(`schedules/${s.id}`, { method: 'DELETE' }),
							)}
						</div>
					))}
				</details>
			)}
			{notes.length > 0 && (
				<details>
					<summary className="_agentKeepsTitle">Remembers ({notes.length})</summary>
					{notes.map((n, i) => (
						<div key={`${i}${n}`} className="_agentKeep">
							<span className="_agentKeepText">{n}</span>
							{removeButton(`n${n}`, 'Forget this', () => forget(n))}
						</div>
					))}
				</details>
			)}
			{failed && <div className="_agentKeepMore">That did not work. Try again.</div>}
		</div>
	);
}
