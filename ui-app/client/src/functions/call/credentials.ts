import axios from 'axios';
import { authHeaders } from './auth';
import { CallCredentials } from './types';

/**
 * The agent's browser phone credential, fetched by the call engine itself from a server function
 * (LZT-2162). Neither provider offers a short lived per agent credential (TeleCMI's is the
 * agent's durable SIP password), so the only levers are where it travels and revoking it. Fetched
 * here it never passes through a page expression, a KIRun step output or the store: it goes from
 * the response straight to the adapter's sign in, and the session keeps only a way to fetch it
 * again (a closure), never the value.
 *
 * The server function is the only issuer, runs as the signed in agent, and answers with
 * `{ enabled, credential, providerUserId, provider, region, expiresIn }` (the older shape
 * `{ enabled, agentId, password, region }` is read too).
 */

export class CredentialError extends Error {
	/** Not worth asking again: the server refused (not enabled, not allowed), not a network blip. */
	readonly permanent: boolean;
	/** The HTTP status of a failed request; 0 when there was no answer or the body was unusable. */
	readonly status: number;
	constructor(message: string, permanent: boolean, status = 0) {
		super(message);
		this.permanent = permanent;
		this.status = status;
	}
}

export type CredentialFetcher = (
	fn: string,
	args: Record<string, any>,
) => Promise<Record<string, any>>;

export const CREDENTIAL_TIMEOUT_MS = 20000;

/** The output of a server function execution: the first `output` event's results. */
export function functionOutput(data: any): Record<string, any> {
	const events = Array.isArray(data) ? data : [data];
	const ev = events.find(e => e?.name === 'output') ?? events[0];
	if (!ev || typeof ev !== 'object')
		throw new CredentialError('The credential function returned nothing.', false);
	if (ev.name === 'error')
		throw new CredentialError(
			String(ev.result?.message ?? 'The credential function refused.'),
			true,
		);
	const results = ev.result ?? {};
	// A function that names its one output (`result`) is read through it.
	const inner = results.result;
	return inner && typeof inner === 'object' && !Array.isArray(inner) ? inner : results;
}

const serverFetch: CredentialFetcher = async (fn, args) => {
	const dot = fn.lastIndexOf('.');
	const namespace = fn.slice(0, dot).trim();
	const name = fn.slice(dot + 1).trim();
	if (dot <= 0 || !name || !namespace)
		throw new CredentialError(`"${fn}" is not a Namespace.name function.`, true, 400);
	let data: any;
	try {
		// Relative on purpose: the gateway reads the app and client from the page's own path.
		const response = await axios.post(
			`api/core/function/execute/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`,
			args ?? {},
			{ headers: authHeaders(), timeout: CREDENTIAL_TIMEOUT_MS },
		);
		data = response.data;
	} catch (e: any) {
		// The body is never echoed: only the status says what went wrong.
		const status = Number(e?.response?.status) || 0;
		throw new CredentialError(
			`The calling credential could not be fetched${status ? ` (${status})` : ''}.`,
			status >= 400 && status < 500 && status !== 408 && status !== 429,
			status,
		);
	}
	return functionOutput(data);
};

let fetcher: CredentialFetcher = serverFetch;

/** For tests: a fake fetcher, or undefined for the server's. */
export function setCredentialFetcher(f: CredentialFetcher | undefined) {
	fetcher = f ?? serverFetch;
}

/**
 * Runs a server function (`Namespace.name`) as the signed in user and answers its output, for the
 * engine's own calls that are not credentials (the call diagnostics note, LZT-2762).
 */
export function callServerFunction(
	fn: string,
	args: Record<string, any>,
): Promise<Record<string, any>> {
	return fetcher(fn, args ?? {});
}

/**
 * The same call as callServerFunction while the page is closing (LZT-3049): a `fetch` with
 * `keepalive`, which the browser finishes after the page is gone. Not sendBeacon: that cannot carry
 * the Authorization header. Answers the function's output like callServerFunction, and fails the
 * same way: a CredentialError with the HTTP status (0 for no answer or an unreadable body).
 */
export async function callServerFunctionKeepalive(
	fn: string,
	args: Record<string, any>,
): Promise<Record<string, any>> {
	const dot = fn.lastIndexOf('.');
	const namespace = fn.slice(0, dot).trim();
	const name = fn.slice(dot + 1).trim();
	if (dot <= 0 || !name || !namespace)
		throw new CredentialError(`"${fn}" is not a Namespace.name function.`, true, 400);
	if (typeof fetch !== 'function') return callServerFunction(fn, args);
	let response: Response;
	try {
		response = await fetch(
			`api/core/function/execute/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`,
			{
				method: 'POST',
				keepalive: true,
				headers: { ...authHeaders(), 'Content-Type': 'application/json' },
				body: JSON.stringify(args ?? {}),
			},
		);
	} catch {
		throw new CredentialError('The server function could not be reached.', false);
	}
	const status = Number(response?.status) || 0;
	if (!response?.ok)
		throw new CredentialError(
			`The server function failed${status ? ` (${status})` : ''}.`,
			status >= 400 && status < 500 && status !== 408 && status !== 429,
			status,
		);
	let data: any;
	try {
		data = await response.json();
	} catch {
		throw new CredentialError('The server function answered with no readable body.', false);
	}
	return functionOutput(data);
}

const text = (v: any) => (v === undefined || v === null || v === '' ? undefined : String(v));

/**
 * What the server function answered, as the adapter's credentials for `provider`. Refuses an
 * answer that says browser calling is off for this agent, or that carries no credential.
 */
export function toCredentials(provider: string, raw: Record<string, any>): CallCredentials {
	if (!raw || typeof raw !== 'object')
		throw new CredentialError('The credential function returned nothing.', false);
	if (raw.enabled === false)
		throw new CredentialError('Browser calling is not turned on for this user.', true);
	const {
		enabled,
		credential,
		token,
		providerUserId,
		agentId,
		expiresIn,
		provider: _provider,
		connectionName,
		extension,
		...rest
	} = raw;
	const secret = text(credential) ?? text(rest.password) ?? text(token);
	const user = text(providerUserId) ?? text(rest.userId) ?? text(agentId);
	if (!secret) throw new CredentialError('The credential function returned no credential.', true);
	const out: CallCredentials = { ...rest };
	if (provider === 'exotel') {
		out.secret = text(rest.secret) ?? secret;
		if (user && !out.userName) out.userName = user;
	} else {
		out.password = secret;
		if (user) out.userId = user;
	}
	return out;
}

/** Asks the server function for the agent's credential, once. */
export async function fetchCredentials(
	provider: string,
	fn: string,
	args: Record<string, any>,
): Promise<CallCredentials> {
	return toCredentials(provider, await fetcher(fn, args ?? {}));
}
