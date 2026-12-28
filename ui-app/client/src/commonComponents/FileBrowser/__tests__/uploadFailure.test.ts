import axios, { AxiosError } from 'axios';
import { uploadFailureMessage } from '../uploadFailure';

// CXZ-2254: a 190 MB legal document was refused by the web server and the file browser said nothing.
describe('uploadFailureMessage', () => {
	const file = { name: 'title deeds.pdf', size: 190 * 1024 * 1024 };
	const answered = (status: number, data?: any) => ({ response: { status, data } });

	test('413 says the file is too large, whatever the body', () => {
		const text = uploadFailureMessage(file, answered(413, '<html>413</html>'));
		expect(text).toContain('"title deeds.pdf" (190.0MB) was not uploaded.');
		expect(text).toContain('larger than this site accepts');
	});
	test('a closed connection names both likely causes', () => {
		const text = uploadFailureMessage(file, new AxiosError('Network Error', 'ERR_NETWORK'));
		expect(text).toContain('connection closed');
		expect(text).toContain('larger than this site accepts, or the network dropped');
	});
	test("the service's own words are passed on", () => {
		expect(uploadFailureMessage(file, answered(400, { message: 'Bad name' }))).toBe(
			'"title deeds.pdf" (190.0MB) was not uploaded. Bad name',
		);
	});
	test('statuses without a readable body', () => {
		expect(uploadFailureMessage(file, answered(401))).toContain('signed out');
		expect(uploadFailureMessage(file, answered(403, ''))).toContain("don't have access");
		expect(uploadFailureMessage(file, answered(504, '<html>'))).toContain('our side');
	});
	test('a cancelled upload says nothing', () => {
		expect(uploadFailureMessage(file, new axios.CanceledError())).toBeUndefined();
	});
});
