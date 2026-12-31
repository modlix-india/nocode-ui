import { TokenValueExtractor } from '@fincity/kirun-js';
import { getPathsFrom } from '../components/util/getPaths';
import {
	addListener,
	getData,
	localStoreExtractor,
	PageStoreExtractor,
	storeExtractor,
} from '../context/StoreContext';
import { ComponentProperty } from '../types/common';

const MARK = 'data-page-icon';

/**
 * Keeps the picture in the browser tab as the page's `icon` property says: a value or an expression,
 * read like the page's title and read again when what it points at changes. Returns what stops the
 * watching. A page without the property shows the icon of the application.
 */
export function watchPageIcon(
	icon: ComponentProperty<string> | undefined,
	pageName: string | undefined,
): (() => void) | undefined {
	if (!icon) {
		applyTabIcon(undefined);
		return undefined;
	}

	const page = PageStoreExtractor.getForContextIfAvailable(pageName);
	const extractors: TokenValueExtractor[] = page ? [page] : [];
	const apply = () => applyTabIcon(getData(icon, [], ...extractors));

	apply();

	const paths = getPathsFrom(
		icon,
		new Map<string, TokenValueExtractor>(
			[storeExtractor, localStoreExtractor, ...extractors].map(e => [e.getPrefix(), e]),
		),
	);
	return paths?.size
		? addListener(page?.getPageName() ?? undefined, apply, ...Array.from(paths))
		: undefined;
}

/**
 * Shows the picture at `href` in the browser tab. The icon the server put in the document stays
 * where it is and comes back when there is no address.
 */
export function applyTabIcon(href: unknown): void {
	const own = document.head.querySelector<HTMLLinkElement>(`link[${MARK}]`);
	const address = typeof href === 'string' ? href.trim() : '';

	// Only a web address or a path of this site: never `javascript:` or `data:`.
	if (!/^(https?:\/\/|\/(?!\/))/i.test(address)) {
		own?.remove();
		return;
	}

	if (own?.getAttribute('href') === address) return;

	// Browsers listen to a new last link more reliably than to a changed one.
	own?.remove();
	const link = document.createElement('link');
	link.rel = 'icon';
	link.setAttribute(MARK, 'true');
	link.setAttribute('href', address);
	document.head.appendChild(link);
}
