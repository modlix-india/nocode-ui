import { isBuilderObject, kindWord, savedNoticeLines, savedNoticeSummary } from '../savedNotice';

describe('savedNoticeLines', () => {
	it('says which objects wait for Publish and which were created live', () => {
		expect(
			savedNoticeLines([
				{ kind: 'page', name: 'deals', draft: true },
				{ kind: 'page', name: 'dealProfile', draft: true },
				{
					kind: 'serverfunction',
					name: 'LeadZumpV2.saveDealGender',
					draft: false,
					created: true,
				},
			]),
		).toEqual([
			'Saved as a draft: page deals, page dealProfile',
			'New and live: server function LeadZumpV2.saveDealGender',
		]);
	});

	it('keeps a live change to an existing object on its own line', () => {
		expect(savedNoticeLines([{ kind: 'theme', name: 'monoLight', draft: false }])).toEqual([
			'Changed and live: theme monoLight',
		]);
	});

	it('is empty when nothing was saved', () => {
		expect(savedNoticeLines([])).toEqual([]);
	});

	it('passes unknown kinds through', () => {
		expect(kindWord('profile')).toBe('profile');
		expect(kindWord('uripath')).toBe('URL path');
	});

	it('names a new object changed again in the same turn once, with the draft', () => {
		expect(
			savedNoticeLines([
				{
					kind: 'serverfunction',
					name: 'LeadZumpV2.saveDealGender',
					draft: false,
					created: true,
				},
				{ kind: 'serverfunction', name: 'LeadZumpV2.saveDealGender', draft: true },
				{ kind: 'page', name: 'deals', draft: true },
			]),
		).toEqual([
			'Saved as a draft: server function LeadZumpV2.saveDealGender (first version is live), page deals',
		]);
	});

	it('does not promise a draft when a turn changed a new object live again', () => {
		// A page-only turn (SiteZump) writes server functions live, edits included.
		expect(
			savedNoticeLines([
				{ kind: 'serverfunction', name: 'QaDraftTest.ping', draft: false, created: true },
				{ kind: 'serverfunction', name: 'QaDraftTest.ping', draft: false },
			]),
		).toEqual(['New and live: server function QaDraftTest.ping']);
	});

	it('is about app builder objects only, not the page signals other agents send (ADZ-2242)', () => {
		for (const kind of [
			'page',
			'theme',
			'serverfunction',
			'storage',
			'uripath',
			'profile',
			'user',
		])
			expect(isBuilderObject(kind)).toBe(true);
		for (const kind of [
			'productPick',
			'targeting',
			'campaignPlan',
			'productReview',
			'creative',
			'draftResume',
			'',
		])
			expect(isBuilderObject(kind)).toBe(false);
	});
});

describe('savedNoticeSummary (SZ-1045)', () => {
	const app = { kind: 'application', name: 'quietcrest', draft: false, created: true };
	const theme = { kind: 'theme', name: 'museumPressLight', draft: false, created: true };
	const page = { kind: 'page', name: 'home', draft: true };
	const liveFn = { kind: 'serverfunction', name: 'Site.sendLead', draft: false };

	it('says a new site is live and what happens to later changes', () => {
		expect(savedNoticeSummary([app, theme], 'PAGE_ONLY_DRAFT')).toBe(
			'The first version is live. Later page changes are saved as a draft until you publish.',
		);
		expect(savedNoticeSummary([app, theme, page], 'DRAFT')).toBe(
			'The first version is live. Later changes are saved as a draft until you publish.',
		);
	});

	it('promises no draft in a chat that writes live', () => {
		expect(savedNoticeSummary([app, theme], 'LIVE')).toBe(
			'The first version is live. Later changes go live as soon as they are saved.',
		);
		expect(savedNoticeSummary([theme, liveFn], 'LIVE')).toBe('Your changes are live now.');
	});

	it('tells draft changes from live ones on an app that exists', () => {
		expect(savedNoticeSummary([page], 'DRAFT')).toBe(
			'Your changes are saved as a draft until you publish.',
		);
		expect(savedNoticeSummary([page, liveFn], 'PAGE_ONLY_DRAFT')).toBe(
			'Some changes are live now. The rest are saved as a draft until you publish.',
		);
	});

	it('never names an object', () => {
		const text = savedNoticeSummary([app, theme, page, liveFn], 'PAGE_ONLY_DRAFT');
		for (const o of [app, theme, page, liveFn]) expect(text).not.toContain(o.name);
	});

	it('is empty when nothing was saved', () => {
		expect(savedNoticeSummary([], 'DRAFT')).toBe('');
	});
});
