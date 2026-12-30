import {
	FunctionExecutionParameters,
	KIRunFunctionRepository,
	KIRunSchemaRepository,
} from '@fincity/kirun-js';
import { navigateInApp } from '../../components/util/navigateInApp';
import { reopenedCount } from '../../components/util/shownAddress';
import { Navigate } from '../Navigate';

// getHref pulls the whole store and component tree in; the path is already absolute here.
jest.mock('../../components/util/getHref', () => ({ getHref: (p: string) => p }));
jest.mock('../../sso/ssoModule', () => ({ isLeavingForBeacon: () => false }));

/**
 * `addressOnly` changes the address bar only: the current history entry is replaced, nothing is
 * pushed, and no back / forward runs (that dance is what makes the app open the page again).
 */

const run = (args: Record<string, any>) =>
	new Navigate().execute(
		new FunctionExecutionParameters(
			new KIRunFunctionRepository(),
			new KIRunSchemaRepository(),
		).setArguments(new Map(Object.entries(args))),
	);

describe('Navigate addressOnly', () => {
	let push: jest.SpyInstance, back: jest.SpyInstance, replace: jest.SpyInstance;

	beforeEach(() => {
		window.history.replaceState({ key: 'k1' }, '', '/newCampaign');
		push = jest.spyOn(window.history, 'pushState');
		back = jest.spyOn(window.history, 'back').mockImplementation(() => {});
		replace = jest.spyOn(window.history, 'replaceState');
	});

	afterEach(() => jest.restoreAllMocks());

	it('replaces the address and keeps the history state, without opening the page again', async () => {
		await run({ linkPath: '/newCampaign/01ABC', addressOnly: true });
		expect(window.location.pathname).toBe('/newCampaign/01ABC');
		expect(replace).toHaveBeenCalledWith({ key: 'k1' }, '', '/newCampaign/01ABC');
		expect(push).not.toHaveBeenCalled();
		expect(back).not.toHaveBeenCalled();
	});

	it('does nothing when the address is already the same', async () => {
		await run({ linkPath: '/newCampaign', addressOnly: true });
		expect(replace).not.toHaveBeenCalled();
		expect(push).not.toHaveBeenCalled();
	});

	it('navigates as before without addressOnly', async () => {
		await run({ linkPath: '/newCampaign/01ABC' });
		expect(push).toHaveBeenCalledWith(undefined, '', '/newCampaign/01ABC');
		expect(back).toHaveBeenCalled();
	});

	describe('a link followed from such an address (ADZ-2828)', () => {
		const pops: string[] = [];
		const onPop = () => pops.push(window.location.pathname);

		beforeEach(() => {
			pops.length = 0;
			window.addEventListener('popstate', onPop);
		});

		afterEach(() => window.removeEventListener('popstate', onPop));

		it('opens at once, never by way of the address the router did not open', async () => {
			await run({ linkPath: '/newCampaign/01ABC', addressOnly: true });
			const before = reopenedCount();
			navigateInApp('/newCampaign');
			expect(pops).toEqual(['/newCampaign']);
			expect(back).not.toHaveBeenCalled();
			expect(reopenedCount()).toBe(before + 1);
			// without a new key the router would not tell its readers about the same address again
			expect(window.history.state.key).toBe(`reopened${before + 1}`);
		});

		it('does the same for the Navigate step', async () => {
			await run({ linkPath: '/newCampaign/01ABC', addressOnly: true });
			await run({ linkPath: '/campaigns' });
			expect(pops).toEqual(['/campaigns']);
			expect(back).not.toHaveBeenCalled();
		});

		it('is used once: the next link navigates the usual way', async () => {
			await run({ linkPath: '/newCampaign/01ABC', addressOnly: true });
			navigateInApp('/newCampaign');
			const before = reopenedCount();
			navigateInApp('/campaigns');
			expect(back).toHaveBeenCalledTimes(1);
			expect(reopenedCount()).toBe(before);
		});

		it('is not used once the address moved on by itself (the back button)', async () => {
			await run({ linkPath: '/newCampaign/01ABC', addressOnly: true });
			window.history.replaceState(null, '', '/dashboard');
			navigateInApp('/campaigns');
			expect(back).toHaveBeenCalledTimes(1);
		});
	});
});
