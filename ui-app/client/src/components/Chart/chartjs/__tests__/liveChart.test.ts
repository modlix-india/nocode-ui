/**
 * @jest-environment jsdom
 */
import {
	BarController,
	BarElement,
	CategoryScale,
	Chart,
	Legend,
	LineController,
	LineElement,
	LinearScale,
	PointElement,
	Tooltip,
} from 'chart.js';
import { loadAnnotation } from '../lazyPlugins';
import { applyChartOptIns } from '../chartOptIn';
import { applySeriesToOptions, toggleLegend } from '../seriesOptIn';

/**
 * Real chart.js charts on a stub 2d context (jsdom has no canvas), driven by real DOM events
 * through chart.js' own listeners.
 */

Chart.register(
	BarController,
	LineController,
	CategoryScale,
	LinearScale,
	BarElement,
	LineElement,
	PointElement,
	Tooltip,
	Legend,
);

function stubContext(canvas: HTMLCanvasElement): any {
	const noop = () => {};
	const known: any = {
		canvas,
		measureText: (t: string) => ({
			width: String(t ?? '').length * 6,
			actualBoundingBoxAscent: 8,
			actualBoundingBoxDescent: 2,
		}),
		getLineDash: () => [],
		createLinearGradient: () => ({ addColorStop: noop }),
		createRadialGradient: () => ({ addColorStop: noop }),
		getImageData: () => ({ data: [] }),
	};
	return new Proxy(known, {
		get: (t, k) => (k in t ? t[k] : noop),
		set: (t, k, v) => {
			t[k] = v;
			return true;
		},
	});
}

const realGetContext = HTMLCanvasElement.prototype.getContext;
const pageErrors: string[] = [];
const onError = (e: ErrorEvent) => {
	pageErrors.push(String(e.error?.message ?? e.message));
	e.preventDefault();
};

beforeAll(() => {
	(HTMLCanvasElement.prototype as any).getContext = function (this: any) {
		return (this.__ctx ??= stubContext(this));
	};
	window.addEventListener('error', onError);
});

afterAll(() => {
	HTMLCanvasElement.prototype.getContext = realGetContext;
	window.removeEventListener('error', onError);
	Object.values(Chart.instances).forEach(c => c.destroy());
});

beforeEach(() => {
	pageErrors.length = 0;
});

function build(config: any): Chart {
	const box = document.createElement('div');
	document.body.appendChild(box);
	const canvas = document.createElement('canvas');
	canvas.width = 400;
	canvas.height = 200;
	box.appendChild(canvas);
	return new Chart(canvas, config);
}

/** chart.js handles pointer events on the next animation frame. */
const nextFrames = () => new Promise(r => setTimeout(r, 60));

function pointer(chart: Chart, type: string, x: number, y: number) {
	chart.canvas.dispatchEvent(
		new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true }),
	);
}

describe('toggle legend: a hidden series is not drawn', () => {
	// Spend bars and a leads line on one axis; hiding Spend must rescale the axis to the line.
	const config = (legendLook?: string) => {
		const base: any = {
			responsive: false,
			plugins: { legend: { display: true, position: 'top', labels: {} } },
			scales: { x: {}, y: { beginAtZero: true } },
		};
		return {
			type: 'bar',
			data: {
				labels: ['w1', 'w2', 'w3'],
				datasets: [
					{ label: 'Spend', data: [4000, 6000, 5000], backgroundColor: '#2a78d6' },
					{ label: 'Leads', type: 'line', data: [12, 30, 18], borderColor: '#0f766e' },
				],
			},
			options: legendLook
				? applySeriesToOptions(base, { legendLook }, { textColor: '#333333' })
				: base,
		};
	};

	function clickLegend(chart: Chart, index: number) {
		const box = (chart.legend as any).legendHitBoxes[index];
		pointer(chart, 'click', box.left + box.width / 2, box.top + box.height / 2);
	}

	test('hidden at once, axis rescaled, only the legend entry dimmed', async () => {
		const chart = build(config('toggles'));
		expect(chart.scales.y.max).toBeGreaterThanOrEqual(6000);
		const spendDraw = jest.spyOn(chart.getDatasetMeta(0).controller as any, 'draw');

		clickLegend(chart, 0);
		await nextFrames();

		expect(chart.isDatasetVisible(0)).toBe(false);
		// Not drawn, even while the other series are still animating to the new axis.
		expect(chart.getDatasetMeta(0).visible).toBe(false);
		spendDraw.mockClear();
		chart.draw();
		expect(spendDraw).not.toHaveBeenCalled();
		// The axis follows the leads line alone.
		expect(chart.scales.y.max).toBeLessThan(100);
		// The legend entry stays (not struck through), dimmed.
		const item = (chart.legend as any).legendItems[0];
		expect(item.hidden).toBe(false);
		expect(item.fontColor).toMatch(/, 0\.35\)$/);
		expect(item.fillStyle).toMatch(/, 0\.35\)$/);
		expect(pageErrors).toEqual([]);

		// A second click brings it back.
		clickLegend(chart, 0);
		await nextFrames();
		expect(chart.isDatasetVisible(0)).toBe(true);
		expect(chart.getDatasetMeta(0).visible).toBe(true);
		expect(chart.scales.y.max).toBeGreaterThanOrEqual(6000);
		expect((chart.legend as any).legendItems[0].fontColor).not.toContain('0.35');
	});

	test('without the toggle look the legend keeps chart.js default click', () => {
		const opts = config().options as any;
		expect(opts.plugins.legend.onClick).toBeUndefined();
		const chart = build(config());
		expect((chart.options.plugins as any).legend.onClick).toBe(
			(Chart.defaults.plugins as any).legend.onClick,
		);
	});

	test('a click handler already set (disableLegendInteraction) is kept', () => {
		const noop = () => {};
		expect(toggleLegend({ onClick: noop, labels: {} }, {}).onClick).toBe(noop);
	});
});

// Runs last: before the fix, its error inside chart.js' shared animation frame stopped every
// animation in this file, which would hide the toggle legend fault above.
describe('reference lines added after other charts exist', () => {
	test('a chart built before the annotation plugin keeps working on hover', async () => {
		// 1. A chart with no reference lines, built while the annotation plugin is not loaded.
		const first = build({
			type: 'bar',
			data: { labels: ['a', 'b', 'c'], datasets: [{ label: 'Spend', data: [3, 5, 4] }] },
			options: { responsive: false },
		});

		// 2. A second chart turns referenceLines on: the plugin loads and registers globally.
		await loadAnnotation();
		const withLines = applyChartOptIns(
			{ responsive: false },
			{ referenceLines: [{ value: 4, label: 'Target' }] },
			{ palette: [], axisColor: '#999999' },
		);
		const second = build({
			type: 'line',
			data: { labels: ['a', 'b', 'c'], datasets: [{ label: 'CPL', data: [5, 3, 4] }] },
			options: withLines,
		});
		expect(second.options.plugins).toHaveProperty('annotation');

		// 3. Hover over the first chart.
		pointer(first, 'mousemove', 120, 100);
		pointer(first, 'mousemove', 200, 120);
		await nextFrames();
		pointer(first, 'mouseout', 0, 0);
		await nextFrames();

		expect(pageErrors).toEqual([]);
		expect(() => first.draw()).not.toThrow();
		expect(() => first.update()).not.toThrow();
		expect(() => second.draw()).not.toThrow();
	});
});
