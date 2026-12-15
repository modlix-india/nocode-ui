/**
 * Conditions saved with a bare field name (LZT-3031): `stage` reads as
 * `trigger.stage`, so the card and the condition rows find the field (its label
 * and its choices) and the next save writes the name the engine looks up.
 */
import { withTriggerPaths } from '../triggerPaths';
import { variablesFor } from '../sentences';
import { AutomationDoc, Catalog } from '../automationTypes';

const stages = { namespace: 'NS', name: 'stages' };
const CATALOG: Catalog = {
	triggers: [
		{
			key: 'STAGE_CHANGED',
			title: 'Deal stage changed',
			sentence: 'a deal moves to another stage or status',
			fields: [
				{ name: 'dealId', label: 'Deal', type: 'STRING' },
				{ name: 'stage', label: 'Stage', type: 'STRING', options: stages },
				{ name: 'status', label: 'Status', type: 'STRING', dependsOn: 'stage' },
			],
		},
		{
			key: 'WA_STATUS',
			title: 'WhatsApp message status',
			sentence: 'a message is read',
			fields: [
				{ name: 'dealId', label: 'Deal', type: 'STRING' },
				{ name: 'status', label: 'Message status', type: 'STRING' },
			],
		},
	],
	actions: [],
} as any;

const bare = (): AutomationDoc => ({
	trigger: {
		key: 'STAGE_CHANGED',
		filter: {
			operator: 'AND',
			conditions: [
				{ field: 'stage', operator: 'EQUALS', value: '3168' },
				{ field: 'status', operator: 'EQUALS', value: '3174' },
			],
		},
	},
	nodes: {},
	transitions: [],
});

describe('withTriggerPaths', () => {
	it('gives bare trigger fields their prefix, and the editor then knows them', () => {
		const doc = withTriggerPaths(bare(), CATALOG)!;
		const fields = (doc.trigger!.filter!.conditions as any[]).map(c => c.field);
		expect(fields).toEqual(['trigger.stage', 'trigger.status']);
		const vars = variablesFor(doc, CATALOG);
		const stage = vars.find(v => v.path === fields[0]);
		expect(stage?.label).toBe('Stage');
		expect(stage?.options).toEqual(stages);
		expect((doc.trigger!.filter!.conditions[0] as any).value).toBe('3168');
	});

	it('returns the same document when nothing needs it', () => {
		const ok = bare();
		(ok.trigger!.filter!.conditions as any[]).forEach(c => (c.field = `trigger.${c.field}`));
		expect(withTriggerPaths(ok, CATALOG)).toBe(ok);
		const doc = bare();
		expect(withTriggerPaths(doc, undefined)).toBe(doc);
	});

	it('leaves names that are no trigger field, and steps or event paths, alone', () => {
		const doc = bare();
		doc.trigger!.filter!.conditions = [
			{ field: 'nosuch', operator: 'EQUALS', value: 'x' },
			{ field: 'steps.s1.outboxId', operator: 'EQUALS', value: 'y' },
		] as any;
		expect(withTriggerPaths(doc, CATALOG)).toBe(doc);
	});

	it('fixes checks, nested groups and {{ }} wrapped names too', () => {
		const doc = bare();
		doc.nodes = {
			c1: {
				type: 'CHECK',
				condition: {
					operator: 'OR',
					conditions: [
						{ field: '{{stage}}', operator: 'EQUALS', value: '1' },
						{ operator: 'AND', conditions: [{ field: 'dealId', operator: 'IS_NOT_NULL' }] },
					],
				},
			} as any,
		};
		const out = withTriggerPaths(doc, CATALOG)!;
		const c = out.nodes!.c1.condition!.conditions as any[];
		expect(c[0].field).toBe('{{trigger.stage}}');
		expect(c[1].conditions[0].field).toBe('trigger.dealId');
		expect(doc.nodes!.c1.condition!.conditions[0]).toMatchObject({ field: '{{stage}}' });
	});

	it('in a stop rule or a wait for an event, a field of that event becomes event.<name>', () => {
		const doc = bare();
		doc.exitWhen = [
			{
				key: 'WA_STATUS',
				filter: {
					operator: 'AND',
					conditions: [
						{ field: 'status', operator: 'EQUALS', value: 'read' },
						{ field: 'stage', operator: 'EQUALS', value: '3168' },
					],
				},
			},
		];
		doc.nodes = {
			w1: {
				type: 'WAIT',
				untilEvent: {
					key: 'WA_STATUS',
					filter: { operator: 'AND', conditions: [{ field: 'dealId', operator: 'IS_NOT_NULL' }] },
				},
			} as any,
		};
		const out = withTriggerPaths(doc, CATALOG)!;
		expect((out.exitWhen![0].filter!.conditions as any[]).map(c => c.field)).toEqual([
			'event.status',
			'trigger.stage',
		]);
		expect((out.nodes!.w1.untilEvent!.filter!.conditions[0] as any).field).toBe('event.dealId');
	});
});
