type Luxon = typeof import('luxon');

let library: Luxon | undefined;
let loading: Promise<Luxon> | undefined;

/**
 * luxon is not part of the first load: it is fetched when a date is first formatted with it.
 * Every caller gets the same promise, so a component can hand it to React's `use`. A failed
 * load is forgotten, so the next call tries again.
 */
export function loadDateLibrary(): Promise<Luxon> {
	loading ??= import('luxon').then(
		l => {
			library = l;
			return l;
		},
		err => {
			loading = undefined;
			throw err;
		},
	);
	return loading;
}

/** luxon once `loadDateLibrary()` has finished, undefined before that. */
export function dateLibrary(): Luxon | undefined {
	return library;
}
