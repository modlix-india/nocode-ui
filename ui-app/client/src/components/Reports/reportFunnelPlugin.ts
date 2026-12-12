import type { Chart as ChartJS, Plugin } from 'chart.js';
import { withAlpha } from './reportChartConfig';

/**
 * The FUNNEL view's drawing (LZT-2976), on top of the centred bars that `funnelConfig` builds:
 * the tapered sides from each step down to the next (a faint fill in the next step's colour),
 * and on each step its name and its value with the share of the step before. Registered once
 * with chart.js; it draws nothing for a chart whose options carry no `plugins.reportFunnel`.
 * Every colour comes from the options (the theme's palette, text and surface colours).
 */

export interface FunnelStep {
	name: string;
	value: string;
	pct?: number;
	/** What the share is of ("messaged" reads "51% of messaged"); none: of the step before. */
	pctOf?: string;
	/** A drop off level: drawn hatched. */
	drop?: boolean;
}

export interface FunnelOptions {
	steps: FunnelStep[];
	colors: string[];
	text: string;
	surface: string;
	muted?: string;
	font?: string;
	compact?: boolean;
	labels?: boolean;
}

interface Box {
	left: number;
	right: number;
	top: number;
	bottom: number;
}

function boxes(chart: ChartJS): Box[] {
	const meta = chart.getDatasetMeta(0);
	return (meta?.data ?? []).map((el: any) => {
		const p = el.getProps ? el.getProps(['x', 'base', 'y', 'height'], true) : el;
		const h = Number(p.height) || 0;
		return {
			left: Math.min(p.x, p.base),
			right: Math.max(p.x, p.base),
			top: p.y - h / 2,
			bottom: p.y + h / 2,
		};
	});
}

function optionsOf(chart: ChartJS): FunnelOptions | undefined {
	const o = (chart.options?.plugins as any)?.reportFunnel;
	return o && Array.isArray(o.steps) ? o : undefined;
}

/** Relative luminance (0 dark to 1 light) of a #hex or rgb() colour; undefined when unknown. */
export function luminance(color: string | undefined): number | undefined {
	const c = String(color ?? '').trim();
	let r: number, g: number, b: number;
	const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c);
	const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(c);
	if (hex) {
		let h = hex[1];
		if (h.length === 3)
			h = h
				.split('')
				.map(v => v + v)
				.join('');
		r = Number.parseInt(h.slice(0, 2), 16);
		g = Number.parseInt(h.slice(2, 4), 16);
		b = Number.parseInt(h.slice(4, 6), 16);
	} else if (rgb) {
		r = Number(rgb[1]);
		g = Number(rgb[2]);
		b = Number(rgb[3]);
	} else return undefined;
	const lin = (v: number) => {
		const s = v / 255;
		return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
	};
	return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Of the theme's text and surface colours, the one that reads better on `fill`. */
export function readableOn(fill: string, text: string, surface: string): string {
	const f = luminance(fill);
	const t = luminance(text);
	const s = luminance(surface);
	if (f === undefined || t === undefined || s === undefined) return surface;
	return Math.abs(f - t) >= Math.abs(f - s) ? text : surface;
}

/** The second line of a step: its value, then the share of the step before when there is one. */
export function stepDetail(step: FunnelStep): string {
	if (step.pct === undefined) return step.value;
	return `${step.value} · ${step.pct}% of ${step.pctOf || 'previous'}`;
}

export const reportFunnelPlugin: Plugin = {
	id: 'reportFunnel',
	beforeDatasetsDraw(chart: ChartJS) {
		const o = optionsOf(chart);
		if (!o) return;
		const bs = boxes(chart);
		const ctx = chart.ctx;
		ctx.save();
		for (let i = 0; i + 1 < bs.length; i++) {
			const a = bs[i];
			const b = bs[i + 1];
			if (b.top <= a.bottom) continue;
			ctx.beginPath();
			ctx.moveTo(a.left, a.bottom);
			ctx.lineTo(a.right, a.bottom);
			ctx.lineTo(b.right, b.top);
			ctx.lineTo(b.left, b.top);
			ctx.closePath();
			ctx.fillStyle = withAlpha(o.colors[i + 1] ?? o.muted ?? o.text, 0.28);
			ctx.fill();
		}
		ctx.restore();
	},
	afterDatasetsDraw(chart: ChartJS) {
		const o = optionsOf(chart);
		if (!o) return;
		const bs = boxes(chart);
		const area = chart.chartArea;
		const ctx = chart.ctx;
		// Drop off levels: diagonal lines over the faint fill, clipped to the level.
		ctx.save();
		bs.forEach((b, i) => {
			if (!o.steps[i]?.drop || b.right - b.left < 1) return;
			ctx.save();
			ctx.beginPath();
			ctx.rect(b.left, b.top, b.right - b.left, b.bottom - b.top);
			ctx.clip();
			ctx.beginPath();
			const h = b.bottom - b.top;
			for (let x = b.left - h; x < b.right; x += 8) {
				ctx.moveTo(x, b.bottom);
				ctx.lineTo(x + h, b.top);
			}
			ctx.strokeStyle = withAlpha(o.colors[i] ?? o.muted ?? o.text, 0.6);
			ctx.lineWidth = 1;
			ctx.stroke();
			ctx.restore();
		});
		ctx.restore();
		if (o.labels === false) return;
		const size = o.compact ? 11 : 12;
		const family = o.font || 'sans-serif';
		ctx.save();
		ctx.textBaseline = 'middle';
		bs.forEach((b, i) => {
			const st = o.steps[i];
			if (!st) return;
			const name = st.name;
			const detail = stepDetail(st);
			const h = b.bottom - b.top;
			const twoLines = h >= size * 2 + 6;
			const lines = twoLines ? [name, detail] : [`${name} · ${detail}`];
			ctx.font = `600 ${size}px ${family}`;
			const w0 = ctx.measureText(lines[0]).width;
			ctx.font = `${size}px ${family}`;
			const w1 = lines[1] ? ctx.measureText(lines[1]).width : 0;
			const width = Math.max(w0, w1);
			const mid = (b.top + b.bottom) / 2;
			const ys = twoLines ? [mid - size * 0.6, mid + size * 0.65] : [mid];
			let x: number;
			let color: string;
			if (width + 16 <= b.right - b.left) {
				ctx.textAlign = 'center';
				x = (b.left + b.right) / 2;
				color = st.drop ? o.text : readableOn(o.colors[i] ?? o.surface, o.text, o.surface);
			} else if (b.right - b.left >= 1 && b.right + 8 + width <= area.right) {
				ctx.textAlign = 'left';
				x = b.right + 8;
				color = o.text;
			} else if (b.right - b.left >= 1 && b.left - 8 - width >= area.left) {
				ctx.textAlign = 'right';
				x = b.left - 8;
				color = o.text;
			} else {
				// No room beside a narrow step: the text goes over it on a backdrop of the card's
				// own colour, so it still reads where it crosses the step's edges.
				ctx.textAlign = 'center';
				x = (area.left + area.right) / 2;
				color = o.text;
				if (b.right - b.left >= 1) {
					const bh = lines.length * size * 1.25 + 6;
					ctx.fillStyle = withAlpha(o.surface, 0.85);
					ctx.fillRect(x - width / 2 - 6, mid - bh / 2, width + 12, bh);
				}
			}
			ctx.fillStyle = color;
			lines.forEach((line, li) => {
				ctx.font = `${li === 0 ? '600 ' : ''}${size}px ${family}`;
				ctx.fillText(line, x, ys[li]);
			});
		});
		ctx.restore();
	},
};
