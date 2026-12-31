import { setData } from '../../context/StoreContext';
import { applyTabIcon, watchPageIcon } from '../tabIcon';

const icons = () =>
	Array.from(document.head.querySelectorAll('link[rel=icon]')).map(e => e.getAttribute('href'));

describe('applyTabIcon', () => {
	beforeEach(() => {
		document.head.innerHTML = '<link rel="icon" href="/app.png">';
	});

	test('leaves an app alone that never sets an icon', () => {
		applyTabIcon(undefined);
		applyTabIcon('');
		expect(icons()).toEqual(['/app.png']);
	});

	test('adds the icon after the one of the app, and only once', () => {
		applyTabIcon('/api/files/static/file/A/logo.png');
		applyTabIcon('/api/files/static/file/A/logo.png');
		expect(icons()).toEqual(['/app.png', '/api/files/static/file/A/logo.png']);
	});

	test('replaces its own icon and takes it away again', () => {
		applyTabIcon('/one.png');
		applyTabIcon('https://cdn.example.com/two.png');
		expect(icons()).toEqual(['/app.png', 'https://cdn.example.com/two.png']);
		applyTabIcon(null);
		expect(icons()).toEqual(['/app.png']);
	});

	test('refuses addresses that are not a web address or a path of this site', () => {
		['javascript:alert(1)', 'data:image/png;base64,AA', '//evil.example/x.png', 7].forEach(
			applyTabIcon,
		);
		expect(icons()).toEqual(['/app.png']);
	});
});

describe('watchPageIcon, the icon property of a page', () => {
	let stop: (() => void) | undefined;
	const show = (icon: any, page = 'read') => {
		stop?.();
		stop = watchPageIcon(icon, page);
	};
	const tick = () => new Promise(r => setTimeout(r, 0));

	beforeEach(() => {
		document.head.innerHTML = '<link rel="icon" href="/app.png">';
		setData('Store.space', { icon: '/space.png' });
	});
	afterEach(() => {
		stop?.();
		stop = undefined;
	});

	test('a value', () => {
		show({ value: '/fixed.png' });
		expect(icons()).toEqual(['/app.png', '/fixed.png']);
	});

	test('an expression, read again when its data changes', async () => {
		show({ location: { type: 'EXPRESSION', expression: 'Store.space.icon' } });
		expect(icons()).toEqual(['/app.png', '/space.png']);
		setData('Store.space.icon', '/other.png');
		await tick();
		expect(icons()).toEqual(['/app.png', '/other.png']);
		setData('Store.space.icon', '');
		await tick();
		expect(icons()).toEqual(['/app.png']);
	});

	test('the next page without the property shows the icon of the application', async () => {
		show({ location: { type: 'EXPRESSION', expression: 'Store.space.icon' } });
		show(undefined, 'signIn');
		expect(icons()).toEqual(['/app.png']);
		setData('Store.space.icon', '/late.png');
		await tick();
		expect(icons()).toEqual(['/app.png']);
	});
});
