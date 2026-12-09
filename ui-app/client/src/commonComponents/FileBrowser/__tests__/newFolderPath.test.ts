import { newFolderPath } from '../LazyFileBrowser';

// LZT-2931: Create folder at the root of Asset management posted directory///name and got a 400.
describe('newFolderPath', () => {
	test('root folder', () => {
		expect(newFolderPath('/', 'Test Folder')).toBe('Test%20Folder');
		expect(newFolderPath('', 'Test Folder')).toBe('Test%20Folder');
		expect(newFolderPath(undefined, 'a')).toBe('a');
	});
	test('nested folder', () => {
		expect(newFolderPath('/creatives', 'june')).toBe('creatives/june');
		expect(newFolderPath('/creatives/2026/', 'june')).toBe('creatives/2026/june');
	});
	test('blank name gives nothing to create', () => {
		expect(newFolderPath('/', '   ')).toBe('');
	});
});
