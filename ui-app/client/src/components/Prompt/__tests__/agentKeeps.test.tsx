/** What an agent remembers and has scheduled: shown under the chats, removed with two clicks. */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { AgentKeeps, keepsThings } from '../components/AgentKeeps';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe('agent keeps', () => {
	let host: HTMLDivElement;
	let root: Root;
	let notes: string[];
	let schedules: any[];
	let sent: any[];
	const opened = jest.fn();
	const headers = () => ({});
	beforeEach(() => {
		host = document.body.appendChild(document.createElement('div'));
		root = createRoot(host);
		notes = ['Likes short answers', 'Works in Pune'];
		schedules = [
			{
				id: 4,
				title: 'Morning deals',
				when: 'Every day at 09:00',
				on: true,
				lastSession: 'c1',
			},
			{ id: 5, title: 'Old one', when: 'x', on: false, problem: 'Your sign-in ended.' },
		];
		sent = [];
		(globalThis as any).fetch = jest.fn(async (url: string, init: any = {}) => {
			if (init.method) sent.push([init.method, url, init.body && JSON.parse(init.body)]);
			if (init.method === 'PUT') notes = JSON.parse(init.body).notes;
			if (init.method === 'DELETE')
				schedules = schedules.filter(s => !url.endsWith(`/${s.id}`));
			return {
				ok: true,
				json: async () => (url.endsWith('memory') ? { notes } : { schedules }),
			};
		});
	});
	afterEach(() => {
		act(() => root.unmount());
		host.remove();
	});
	const show = () =>
		act(async () =>
			root.render(
				<AgentKeeps
					baseUrl="/api/ai/agents/a"
					getHeaders={headers}
					refreshOn={1}
					onOpenChat={opened}
					deleteIcon="d"
				/>,
			),
		);
	const click = (label: string) =>
		act(async () => host.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click());

	it('shows both, and opens the last answer', async () => {
		await show();
		expect(host.textContent).toContain('Scheduled (2)');
		expect(host.textContent).toContain('Every day at 09:00');
		expect(host.textContent).toContain('Turned offYour sign-in ended.');
		expect(host.textContent).toContain('Remembers (2)');
		await act(async () => host.querySelector<HTMLButtonElement>('._agentKeepOpen')!.click());
		expect(opened).toHaveBeenCalledWith('c1');
	});

	it('removes a schedule on the second click only', async () => {
		await show();
		await click('Remove Morning deals');
		expect(sent).toEqual([]);
		await click('Remove Morning deals');
		expect(sent).toEqual([['DELETE', '/api/ai/agents/a/schedules/4', undefined]]);
		expect(host.textContent).toContain('Scheduled (1)');
	});

	it('forgets one note and keeps what was noted since', async () => {
		await show();
		notes = [...notes, 'Noted just now'];
		await click('Forget this');
		await click('Forget this');
		expect(sent[0][2]).toEqual({ notes: ['Works in Pune', 'Noted just now'] });
	});

	it('is not there with nothing to show, nor for the hand written agents', async () => {
		notes = [];
		schedules = [];
		await show();
		expect(host.textContent).toBe('');
		expect(keepsThings('/api/ai/agents/assistant')).toBe(true);
		expect(keepsThings('/api/ai/leadzump')).toBe(false);
	});
});
