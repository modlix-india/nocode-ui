import axios from 'axios';
import { returnFileSize } from '../../components/util/getFileSize';

/**
 * What to tell a person whose upload failed (CXZ-2254). A file over the size the web server accepts is
 * refused before the files service sees it: over HTTP/1.1 that is a 413, over HTTP/2 the browser often
 * reports only a closed connection, with no answer to read. Undefined when the upload was cancelled.
 */
export function uploadFailureMessage(
	file: { name: string; size: number },
	error: any,
): string | undefined {
	if (axios.isCancel(error)) return undefined;

	const size = returnFileSize(file.size);
	const what = `"${file.name}"${size ? ` (${size})` : ''} was not uploaded.`;
	const status = error?.response?.status;

	if (status === 413)
		return `${what} The file is larger than this site accepts. Reduce its size or split it, and try again.`;
	if (!error?.response)
		return `${what} The connection closed before the upload finished. The file may be larger than this site accepts, or the network dropped. Try again, or upload a smaller file.`;
	if (status === 401) return `${what} You're signed out. Please sign in again.`;

	const said = error.response.data?.message;
	if (typeof said === 'string' && said.trim() !== '') return `${what} ${said}`;
	if (status === 403) return `${what} You don't have access to this folder.`;
	return `${what} Something went wrong on our side. Try again in a moment.`;
}
