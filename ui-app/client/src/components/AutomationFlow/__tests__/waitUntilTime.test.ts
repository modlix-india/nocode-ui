/**
 * "Wait until a date and time" (LZT-3031): the node it saves, its sentence, and its
 * "If the time had passed" way out, drawn and removed like an IF's lanes.
 */
import { AutomationDoc, Catalog } from '../automationTypes';
import { insertAt, removeNode, setIfPassed } from '../editOps';
import { layoutAutomation, BranchItem, MISSED_LABEL } from '../layout';
import { cardPlainText, nodeCard, variablesFor, isTimeVariable } from '../sentences';
import { clockToWords, parseOffset, toOffset } from '../period';

const catalog: Catalog = {
	triggers: [
		{
			key: 'APPT',
			title: 'Appointment booked',
			sentence: 'an appointment is booked',
			fields: [
				{ name: 'dealId', label: 'Deal' },
				{ name: 'appointmentAt', label: 'Appointment time', type: 'DATETIME' },
			],
		},
	],
	actions: [
		{
			key: 'LeadZumpV2.autoDealLatest',
			title: 'Get latest deal',
			sentence: 'get the latest deal',
			outputs: [
				{
					name: 'stage',
					label: 'Stage',
					type: 'STRING',
					options: { namespace: 'LeadZumpV2', name: 'autoOptStages' },
				},
				{
					name: 'status',
					label: 'Status',
					type: 'STRING',
					options: { namespace: 'LeadZumpV2', name: 'autoOptStatuses' },
					dependsOn: 'stage',
				},
			],
		},
	],
};

const base = (wait: Record<string, any>): AutomationDoc => ({
	trigger: { key: 'APPT' },
	start: 'w',
	nodes: {
		w: { type: 'WAIT', ...wait },
		send: { type: 'ACTION', action: 'x' },
	},
	transitions: [{ from: 'w', to: 'send' }],
});

const words = (doc: AutomationDoc, key = 'w') =>
	cardPlainText(nodeCard(doc, catalog, key, variablesFor(doc, catalog)));

describe('wait until a date and time', () => {
	it('offers it at every gap and saves the engine node', () => {
		const r = insertAt(
			{ trigger: { key: 'APPT' } },
			{ indices: [], start: true },
			'WAIT_UNTIL',
		);
		expect(r.doc.nodes![r.key]).toEqual({
			type: 'WAIT',
			untilTime: { from: '' },
			ifPassed: 'now',
		});
	});

	it('reads in plain words', () => {
		expect(
			words(
				base({
					untilTime: { from: '{{trigger.appointmentAt}}', offset: '-PT24H' },
					ifPassed: 'skip',
				}),
			),
		).toBe('Wait until 24 hours before Appointment time (skip if passed)');
		expect(
			words(
				base({
					untilTime: { from: '{{trigger.appointmentAt}}', offset: '-P1D', at: '18:00' },
				}),
			),
		).toBe('Wait until the day before Appointment time at 6:00 PM');
		expect(
			words(
				base({
					untilTime: {
						from: '{{event.appointmentAt}}',
						offset: 'PT30M',
						quiet: { from: '21:00', to: '08:00' },
					},
				}),
			),
		).toBe('Wait until 30 minutes after Appointment time, outside 9:00 PM to 8:00 AM');
	});

	it('offers only dates and times to start from', () => {
		const vars = variablesFor(base({}), catalog, 'w').filter(isTimeVariable);
		expect(vars.map(v => v.path)).toEqual(['trigger.appointmentAt']);
	});

	it('draws "If the time had passed" when it skips, and takes it away on "go on now"', () => {
		let doc = setIfPassed(
			base({ untilTime: { from: '{{trigger.appointmentAt}}' }, ifPassed: 'now' }),
			'w',
			'skip',
		);
		let item = layoutAutomation(doc).seq.items[0] as BranchItem;
		expect(item.kind).toBe('branch');
		expect(item.lanes.map(l => l.label)).toEqual(['When the time comes', MISSED_LABEL]);
		// A step added in the missed lane is saved on the `missed` branch.
		const gap = item.lanes[1].seq.tail!;
		const r = insertAt(doc, gap, 'ACTION');
		doc = r.doc;
		expect(doc.transitions).toContainEqual({ from: 'w', to: r.key, branch: 'missed' });
		item = layoutAutomation(doc).seq.items[0] as BranchItem;
		expect(item.lanes[1].seq.items.map(i => (i.kind === 'goto' ? '' : i.key))).toEqual([r.key]);
		// Back to "go on now": the missed lane and its steps go, the normal way stays.
		const back = setIfPassed(doc, 'w', 'now');
		expect(back.nodes![r.key]).toBeUndefined();
		expect(back.transitions).toEqual([{ from: 'w', to: 'send' }]);
		expect(back.nodes!.w.ifPassed).toBe('now');
	});

	it('removing a skipping wait keeps the normal way on', () => {
		let doc = setIfPassed(
			base({ untilTime: { from: '{{trigger.appointmentAt}}' } }),
			'w',
			'skip',
		);
		const item = layoutAutomation(doc).seq.items[0] as BranchItem;
		doc = insertAt(doc, item.lanes[1].seq.tail!, 'ACTION').doc;
		const gone = removeNode(doc, 'w');
		expect(gone.start).toBe('send');
		expect(Object.keys(gone.nodes!)).toEqual(['send']);
	});

	it('gives a later step output its choices and its sibling', () => {
		const doc: AutomationDoc = {
			trigger: { key: 'APPT' },
			start: 'g',
			nodes: {
				g: { type: 'ACTION', action: 'LeadZumpV2.autoDealLatest' },
				c: { type: 'CHECK', condition: { operator: 'AND', conditions: [] } },
			},
			transitions: [{ from: 'g', to: 'c' }],
		};
		const status = variablesFor(doc, catalog, 'c').find(v => v.path === 'steps.g.status');
		expect(status?.options?.name).toBe('autoOptStatuses');
		expect(status?.dependsOn).toBe('steps.g.stage');
	});

	it('writes offsets and clock times as the engine reads them', () => {
		expect(toOffset(true, 24, 'hours')).toBe('-PT24H');
		expect(parseOffset('-P1D')).toEqual({ before: true, amount: 1, unit: 'days' });
		expect(parseOffset('PT90M')).toEqual({ before: false, amount: 90, unit: 'minutes' });
		expect(parseOffset('')).toBeUndefined();
		expect(clockToWords('00:30')).toBe('12:30 AM');
	});
});
