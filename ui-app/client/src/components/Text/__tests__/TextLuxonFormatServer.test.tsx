/**
 * @jest-environment node
 *
 * The server render (ssr/serverEntry.tsx uses the same prerender) waits for luxon: the
 * HTML of a text in a luxon format carries the formatted date, never the raw number,
 * inside the Suspense boundary the browser will also build.
 *
 * REAL: the component, formatString, the date library loader and luxon. STUBBED: the
 * store, the definition resolver, style processing and the helper overlays.
 */
import React from 'react';
import { prerenderToNodeStream } from 'react-dom/static';

jest.mock('../../../context/StoreContext', () => ({
	PageStoreExtractor: { getForContext: () => ({ getPageName: () => 'testpage' }) },
	UrlDetailsExtractor: { getForContext: () => ({}) },
	addListenerAndCallImmediatelyWithChildrenActivity: () => () => {},
	getDataFromPath: () => undefined,
}));
jest.mock('../../../util/styleProcessor', () => ({
	processComponentStylePseudoClasses: () => ({}),
}));
jest.mock('../TextStyle', () => ({ __esModule: true, default: () => null }));
jest.mock('../../HelperComponents/SubHelperComponent', () => ({
	SubHelperComponent: () => null,
}));
jest.mock('../../HelperComponents/HelperComponent', () => ({ HelperComponent: () => null }));
jest.mock('../../../commonComponents/Markdown/MarkdownParser', () => ({
	MarkdownParser: () => null,
}));

const SECONDS = 1700000000;

jest.mock('../../util/useDefinition', () => ({
	__esModule: true,
	default: () => ({
		key: 'txt',
		properties: {
			textContainer: 'SPAN',
			textColor: '',
			text: String(1700000000),
			stringFormat: 'LUXON_FORMAT',
			luxonFormat: 'dd LLL yyyy',
		},
		stylePropertiesWithPseudoStates: {},
	}),
}));

import textDescriptor from '../Text';
import { dateLibrary } from '../../../util/dateLibrary';

const Text = textDescriptor.component as React.FunctionComponent<any>;

it('waits for luxon and renders the formatted date', async () => {
	expect(dateLibrary()).toBeUndefined();

	const { prelude } = await prerenderToNodeStream(
		<Text
			definition={{
				key: 'txt',
				name: 'txt',
				type: 'Text',
				properties: { stringFormat: { value: 'LUXON_FORMAT' } },
			}}
			pageDefinition={{ name: 'testpage', translations: {} }}
			locationHistory={[]}
			context={{ pageName: 'testpage' }}
		/>,
	);
	const chunks: Buffer[] = [];
	for await (const chunk of prelude) chunks.push(Buffer.from(chunk));
	const html = Buffer.concat(chunks).toString('utf8');

	const expected = dateLibrary()!.DateTime.fromSeconds(SECONDS).toFormat('dd LLL yyyy');
	expect(html).toContain(expected);
	expect(html).not.toContain(String(SECONDS));
	// The boundary's markers, which the browser's tree has to match.
	expect(html).toContain('<!--$-->');
});
