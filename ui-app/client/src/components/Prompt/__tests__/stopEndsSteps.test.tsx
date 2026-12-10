/**
 * ADZ-1998 (prop Stop Ends Steps): a step still running when the reply is stopped, or
 * ends without its result, ends as "Stopped": the card stops spinning and counting.
 */

import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import {
	StepToolCall,
	buildStepRows,
	cardSeconds,
	stepProgress,
	stepTitle,
	stopRunningCalls,
	stopRunningInMessages,
} from '../stepCard';
import { StepCard } from '../components/StepCard';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const tool = (over: Partial<StepToolCall> & { id: string }): StepToolCall => ({
	toolName: 'campaign_brief',
	displayName: 'Campaign brief',
	isRunning: false,
	success: true,
	...over,
});

describe('stopRunningCalls', () => {
	it('stops only the running steps, with their end time', () => {
		const calls = [
			tool({ id: 'a', startedAt: 1000, endedAt: 2000 }),
			tool({ id: 'b', isRunning: true, startedAt: 1500, step: { name: 'Campaign draft' } }),
		];
		const out = stopRunningCalls(calls, 9000)!;
		expect(out[0]).toBe(calls[0]);
		expect(out[1]).toMatchObject({ isRunning: false, stopped: true, endedAt: 9000 });
		expect(calls[1].isRunning).toBe(true); // not changed in place
	});

	it('returns the same array when nothing runs, so nothing redraws', () => {
		const calls = [tool({ id: 'a' })];
		expect(stopRunningCalls(calls, 1)).toBe(calls);
		expect(stopRunningCalls(undefined, 1)).toBeUndefined();
		const msgs = [{ id: 'm', toolCalls: calls }, { id: 'n' }];
		expect(stopRunningInMessages(msgs, 1)).toBe(msgs);
	});

	it('stops the steps of every message that has one running', () => {
		const msgs = [
			{ id: 'u' },
			{ id: 'm', toolCalls: [tool({ id: 'b', isRunning: true, startedAt: 0 })] },
		];
		const out = stopRunningInMessages(msgs, 5000);
		expect(out).not.toBe(msgs);
		expect(out[0]).toBe(msgs[0]);
		expect(out[1].toolCalls![0].stopped).toBe(true);
	});
});

describe('a stopped step in the card', () => {
	it('reads Stopped, counts what was done, and the clock stops', () => {
		const calls = stopRunningCalls(
			[
				tool({
					id: 'a',
					startedAt: 0,
					endedAt: 2000,
					step: { name: 'Daily budget', done: 'Ready to check' },
				}),
				tool({
					id: 'b',
					isRunning: true,
					startedAt: 0,
					step: { name: 'Campaign draft', live: 'Part 3 of 12' },
				}),
			],
			10000,
		)!;
		const rows = buildStepRows(calls, []).rows;
		expect(rows.map(r => r.status)).toEqual(['success', 'stopped']);
		expect(rows[1].line).toBe('Stopped');
		expect(rows[1].failed).toBeUndefined();
		const p = stepProgress(rows);
		expect(p.running).toBe(false);
		expect(stepTitle(p)).toBe('Stopped, 1 of 2 done');
		expect(cardSeconds(rows, 99999)).toBe(10);
	});

	it('draws a grey stop mark, not the red failure one', () => {
		const container = document.createElement('div');
		document.body.appendChild(container);
		const root: Root = createRoot(container);
		const rows = buildStepRows(
			stopRunningCalls(
				[
					tool({
						id: 'b',
						isRunning: true,
						startedAt: 0,
						step: { name: 'Campaign draft' },
					}),
				],
				4000,
			)!,
			[],
		).rows;
		act(() => root.render(<StepCard rows={rows} />));
		const q = (sel: string) => container.querySelector(sel) as HTMLElement | null;
		expect(q('._agentCardTitle')?.textContent).toBe('Stopped, 0 of 1 done');
		expect(q('._agentCardCheck._stopped')).not.toBeNull();
		expect(q('._agentCardCheck._failed')).toBeNull();
		expect(q('._agentCardSpin')).toBeNull();
		expect(q('._agentItem._stopped ._agentDoing')?.textContent).toBe('Stopped');
		act(() => root.unmount());
		container.remove();
	});

	it('leaves a failed step as it was', () => {
		const rows = buildStepRows([tool({ id: 'a', success: false })], []).rows;
		expect(stepTitle(stepProgress(rows))).toBe('Stopped, 0 of 1 done');
		expect(rows[0].status).toBe('error');
	});
});
