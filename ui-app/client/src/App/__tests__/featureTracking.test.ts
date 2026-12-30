import axios from 'axios';
import { runEvent } from '../../components/util/runEvent';
import { STORE_PREFIX } from '../../constants';
import { setData } from '../../context/StoreContext';
import { beginGesture, listenForGestures, syncCompany } from '../featureTracking';

/**
 * What a person did, as `page.function`, sent from the one place that runs page functions.
 * These hold what is counted, what is not, and that nothing but the two names ever leaves.
 */
jest.mock('axios');
const http = axios as unknown as jest.Mock;

const step = (name: string, parameters: Record<string, unknown> = {}, after?: string) => ({
	[name]: {
		statementName: name,
		namespace: 'UIEngine',
		name: name.replace(/\d+$/, ''),
		parameterMap: Object.fromEntries(
			Object.entries(parameters).map(([k, value], i) => [
				k,
				{ [`p${i}`]: { key: `p${i}`, type: 'VALUE', value, order: 1 } },
			]),
		),
		...(after ? { dependentStatements: { [after]: true } } : {}),
	},
});
const fn = (name: string, steps = {}) => ({ name, namespace: '_', steps });
const save = (method = 'POST') =>
	step('SendData1', { url: 'api/x', method, payload: { phone: '9876543210' } });

const page: any = {
	name: 'dealProfile',
	componentDefinition: {},
	properties: { onLoadEvent: 'load' },
	eventFunctions: {},
};
const run = (definition: any, key = 'k1') => runEvent(definition, key, 'dealProfile', [], page);

const app = (analytics: any) =>
	setData(`${STORE_PREFIX}.application`, { appCode: 'a', properties: { analytics } });

describe('feature tracking', () => {
	let mlx: jest.Mock;
	const sent = () => mlx.mock.calls.map(c => `${c[1]} ${c[3]}`);

	beforeEach(async () => {
		// A gesture lasts to the end of its task: let the last test's end.
		await new Promise(resolve => setTimeout(resolve, 0));
		mlx = jest.fn();
		(globalThis as any).mlx = mlx;
		(globalThis as any).isDesignMode = false;
		(globalThis as any).isDebugMode = false;
		http.mockReset();
		http.mockResolvedValue({ data: {}, headers: {}, status: 200 });
		app({ enabled: true, captureFeatures: true });
	});

	it('counts what a person started, and says it worked', async () => {
		beginGesture();
		await run(fn('addNote', save()));
		expect(sent()).toEqual([
			'$feature dealProfile.addNote',
			'$feature_done dealProfile.addNote',
		]);
	});

	it('sends the two names and nothing else', async () => {
		beginGesture();
		await run(fn('addNote', save()));
		expect(JSON.stringify(mlx.mock.calls)).not.toContain('9876543210');
		mlx.mock.calls.forEach(c => expect(c[2]).toBeUndefined());
	});

	it('says it failed when the server refused', async () => {
		http.mockRejectedValue({ response: { status: 500, data: { message: 'no' }, headers: {} } });
		beginGesture();
		await run(fn('addNote', save()));
		expect(sent()).toEqual([
			'$feature dealProfile.addNote',
			'$feature_failed dealProfile.addNote',
		]);
	});

	it('claims no result for an action that changed nothing on the server', async () => {
		beginGesture();
		await run(fn('openPopup'));
		beginGesture();
		await run(fn('reload', save('GET')), 'k2');
		expect(sent()).toEqual(['$feature dealProfile.openPopup', '$feature dealProfile.reload']);
	});

	it('counts one gesture once, for the first function', async () => {
		beginGesture();
		const inner = run(fn('deleteRow'));
		const card = run(fn('openRow'), 'k2');
		await Promise.all([inner, card]);
		expect(sent()).toEqual(['$feature dealProfile.deleteRow']);
	});

	it('leaves out what the page does by itself', async () => {
		await run(fn('tick'));
		beginGesture();
		await run(fn('onLoad'), 'load');
		beginGesture();
		await new Promise(resolve => setTimeout(resolve, 5));
		await run(fn('later'));
		expect(sent()).toEqual([]);
	});

	it('is off unless the app asks for it', async () => {
		for (const analytics of [undefined, { enabled: true }, { captureFeatures: true }]) {
			app(analytics);
			beginGesture();
			await run(fn('addNote', save()));
		}
		expect(sent()).toEqual([]);
	});

	it('is off in the page editor', async () => {
		(globalThis as any).isDesignMode = true;
		beginGesture();
		await run(fn('addNote'));
		(globalThis as any).isDesignMode = false;
		expect(sent()).toEqual([]);
	});

	it('does not take a click made by code for a person', async () => {
		listenForGestures();
		// jsdom's own click() is not trusted, exactly like a click made by code.
		document.body.click();
		await run(fn('download'));
		expect(sent()).toEqual([]);
	});

	describe('the company', () => {
		const signIn = (client?: any) =>
			setData(
				`${STORE_PREFIX}.auth`,
				client && { user: { id: 1, emailId: 'a@b.c' }, client },
			);
		const told = () => mlx.mock.calls.filter(c => c[0] === 'account').map(c => c[1]);

		afterEach(() => {
			signIn();
			syncCompany();
		});

		it('is told by its code once, and taken back on sign-out', () => {
			signIn({ code: 'ACME', typeCode: 'BUS', name: 'Acme Homes' });
			syncCompany();
			syncCompany();
			signIn();
			syncCompany();
			expect(told()).toEqual(['ACME', '']);
		});

		it('is never a person, not even one replacing a company', () => {
			signIn({ code: 'ASHAR', typeCode: 'INDV', name: 'Asha Rao' });
			syncCompany();
			signIn({ code: 'ODD' });
			syncCompany();
			expect(told()).toEqual([]);
			signIn({ code: 'ACME', typeCode: 'BUS' });
			syncCompany();
			signIn({ code: 'ASHAR', typeCode: 'INDV' });
			syncCompany();
			expect(told()).toEqual(['ACME', '']);
		});

		it('is not told for an app that does not count features', () => {
			app({ enabled: true });
			signIn({ code: 'ACME', typeCode: 'BUS' });
			syncCompany();
			expect(told()).toEqual([]);
		});
	});
});
