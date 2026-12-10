/**
 * Names for saved option values a picker's list lacks (LZT-2961): an inactive
 * product, or one added after the list was fetched, shows its name on the card
 * and in the picker instead of its raw id, and stays chosen.
 */
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

const mockPost = jest.fn();
jest.mock('axios', () => ({
	__esModule: true,
	default: { post: (...a: any[]) => mockPost(...a), get: jest.fn() },
}));
jest.mock('../../../context/StoreContext', () => ({
	__esModule: true,
	getDataFromPath: () => undefined,
}));

import { clearOptionCaches, loadOptions, resolveOptionValues } from '../automationApi';
import { ConditionBuilder } from '../FlowEditorPanel';
import { useOptionLabels } from '../useOptions';
import { AutomationDoc, Catalog, ConditionGroup } from '../automationTypes';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const prods = { namespace: 'NS', name: 'prods' };
const ACTIVE = [
	{ label: 'Ajio Careers', value: 'p1' },
	{ label: 'Skyline', value: 'p2' },
];
const INACTIVE = [{ label: 'Old Towers (inactive)', value: 'p9' }];
const flush = () => act(async () => void (await new Promise(r => setTimeout(r, 0))));

beforeEach(() => {
	clearOptionCaches();
	mockPost.mockReset();
	mockPost.mockImplementation((_url: string, body: any) => {
		const vals: string[] | undefined = body?.values;
		if (vals)
			return Promise.resolve({
				data: [...ACTIVE, ...INACTIVE].filter(o => vals.includes(o.value)),
			});
		return Promise.resolve({ data: ACTIVE });
	});
});

describe('resolveOptionValues', () => {
	it('asks once for exactly the missing values and answers their options', async () => {
		const got = await resolveOptionValues(prods, 'app', ['p9', 'p9', '', null, 'zz']);
		expect(mockPost).toHaveBeenCalledTimes(1);
		expect(mockPost.mock.calls[0][1]).toEqual({ values: ['p9', 'zz'] });
		expect(got).toEqual(INACTIVE);
		await resolveOptionValues(prods, 'app', ['p9']);
		expect(mockPost).toHaveBeenCalledTimes(1);
	});

	it('drops the cached lists of the function so the next picker fetches again', async () => {
		await loadOptions(prods, 'app');
		await loadOptions(prods, 'app');
		expect(mockPost).toHaveBeenCalledTimes(1);
		await resolveOptionValues(prods, 'app', ['p9']);
		await loadOptions(prods, 'app');
		expect(mockPost).toHaveBeenCalledTimes(3);
	});

	it('asks again after a failed call', async () => {
		mockPost.mockRejectedValueOnce(new Error('down'));
		expect(await resolveOptionValues(prods, 'app', ['p9'])).toEqual([]);
		expect(await resolveOptionValues(prods, 'app', ['p9'])).toEqual(INACTIVE);
		expect(mockPost).toHaveBeenCalledTimes(2);
	});
});

describe('pickers and cards', () => {
	let host: HTMLDivElement;
	let root: Root;
	beforeEach(() => {
		host = document.createElement('div');
		document.body.appendChild(host);
		root = createRoot(host);
	});
	afterEach(() => {
		act(() => root.unmount());
		host.remove();
	});

	const vars = [{ path: 'trigger.productId', label: 'Product', options: prods }];
	const group = (v: any, op = 'EQUALS'): ConditionGroup => ({
		operator: 'AND',
		conditions: [{ field: 'trigger.productId', operator: op as any, value: v }],
	});

	it('the picker names an inactive saved product and keeps it chosen', async () => {
		const onChange = jest.fn();
		await act(async () => {
			root.render(
				<ConditionBuilder
					label="Only when"
					value={group('p9')}
					vars={vars as any}
					appCode="app"
					onChange={onChange}
				/>,
			);
		});
		await flush();
		await flush();
		const sel = Array.from(host.querySelectorAll('select')).find(s =>
			Array.from(s.options).some(o => o.value === 'p1'),
		) as HTMLSelectElement;
		expect(sel).toBeTruthy();
		expect(sel.value).toBe('p9');
		expect(sel.options[sel.selectedIndex].text).toBe('Old Towers (inactive)');
		expect(host.textContent).not.toContain('Choose…p9');
		expect(onChange).not.toHaveBeenCalled();
	});

	it('the card names a saved value its list lacks', async () => {
		const catalog = {
			triggers: [
				{
					key: 'deal.created',
					label: 'Deal created',
					fields: [{ name: 'productId', label: 'Product', options: prods }],
				},
			],
			actions: [],
		} as unknown as Catalog;
		const doc = { trigger: { key: 'deal.created' }, nodes: {} } as unknown as AutomationDoc;
		let labeller: any;
		function Probe() {
			labeller = useOptionLabels(doc, catalog, 'app');
			return (
				<span>
					{String(labeller('trigger.productId', 'p9') ?? 'raw') +
						'|' +
						String(labeller('trigger.productId', 'p1') ?? 'raw')}
				</span>
			);
		}
		await act(async () => root.render(<Probe />));
		await flush();
		await flush();
		await flush();
		expect(host.textContent).toBe('Old Towers (inactive)|Ajio Careers');
		const named = mockPost.mock.calls.filter(c => c[1]?.values);
		expect(named.length).toBe(1);
		expect(named[0][1]).toEqual({ values: ['p9'] });
	});
});
