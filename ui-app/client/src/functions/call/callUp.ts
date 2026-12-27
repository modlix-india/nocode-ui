/**
 * Whether a browser call is up in this tab (ringing or connected, also a call this tab only
 * mirrors from the tab holding the phone). The call engine registers its answer when it loads;
 * until then there is no call. Kept apart from session.ts so code outside the call engine (the
 * release check in util/appUpdate.ts, LZT-3118) can ask without loading the engine.
 */
let probe: () => boolean = () => false;

export function setCallUpProbe(fn: () => boolean): void {
	probe = fn;
}

export function callUp(): boolean {
	try {
		return probe();
	} catch {
		return false;
	}
}
