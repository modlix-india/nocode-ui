/**
 * The page editor sidekick sends a website to the site agent.
 */
import axios from 'axios';
import {
	APPBUILDER_CHAT,
	SITEZUMP_CHAT,
	fetchAppType,
	isSiteAgent,
	resetAppTypesForTests,
	sidekickEndpointFor,
} from '../sidekickAgent';

jest.mock('axios');
const mockedGet = axios.get as jest.Mock;

beforeEach(() => {
	resetAppTypesForTests();
	mockedGet.mockReset();
});

describe('sidekickEndpointFor', () => {
	it('sends a SITE app to the site agent', () => {
		expect(sidekickEndpointFor(APPBUILDER_CHAT, 'SITE')).toBe(SITEZUMP_CHAT);
		expect(sidekickEndpointFor(APPBUILDER_CHAT, 'site')).toBe(SITEZUMP_CHAT);
	});

	it('keeps the query string', () => {
		expect(sidekickEndpointFor(`${APPBUILDER_CHAT}?draftmode=false`, 'SITE')).toBe(
			`${SITEZUMP_CHAT}?draftmode=false`,
		);
	});

	it('leaves APP and POSTER apps, and an unknown type, on AppBuilder', () => {
		for (const t of ['APP', 'POSTER', undefined, ''])
			expect(sidekickEndpointFor(APPBUILDER_CHAT, t)).toBe(APPBUILDER_CHAT);
	});

	it('never overrides an agent a host page chose on purpose', () => {
		expect(sidekickEndpointFor('/api/ai/leadzump/chat', 'SITE')).toBe('/api/ai/leadzump/chat');
	});

	it('names the site agent', () => {
		expect(isSiteAgent(SITEZUMP_CHAT)).toBe(true);
		expect(isSiteAgent(`${SITEZUMP_CHAT}?x=1`)).toBe(true);
		expect(isSiteAgent(APPBUILDER_CHAT)).toBe(false);
	});
});

describe('fetchAppType', () => {
	it('reads the type from the security app record, once per app', async () => {
		mockedGet.mockResolvedValue({ data: { appCode: 'bakery', appType: 'SITE' } });
		expect(await fetchAppType('bakery')).toBe('SITE');
		expect(await fetchAppType('bakery')).toBe('SITE');
		expect(mockedGet).toHaveBeenCalledTimes(1);
		expect(mockedGet.mock.calls[0][0]).toBe('/api/security/applications/appCode/bakery');
	});

	it('answers undefined on a failed lookup and asks again next time', async () => {
		mockedGet.mockRejectedValueOnce(new Error('401'));
		expect(await fetchAppType('crm')).toBeUndefined();
		mockedGet.mockResolvedValueOnce({ data: { appType: 'APP' } });
		expect(await fetchAppType('crm')).toBe('APP');
	});
});
