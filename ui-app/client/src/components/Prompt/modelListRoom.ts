// Between the button and the list, and between the list and the edge of what is visible.
const GAP = 6;
const EDGE = 8;
// The list never grows past this, however much room there is.
export const MODEL_LIST_MAX_HEIGHT = 480;

export interface ModelListPlace {
	below: boolean;
	maxHeight: number;
}

/**
 * The band of the window in which something absolutely placed next to `el` is not cut off: the
 * window, less whatever the scrolling and clipping boxes around `el` hide.
 */
export function visibleBand(el: HTMLElement): { top: number; bottom: number } {
	let top = 0;
	let bottom = document.documentElement.clientHeight;
	for (let e: HTMLElement | null = el; e && e !== document.body; e = e.parentElement) {
		const style = getComputedStyle(e);
		if (e !== el && /auto|scroll|hidden|clip/.test(style.overflowY)) {
			const rect = e.getBoundingClientRect();
			top = Math.max(top, rect.top);
			bottom = Math.min(bottom, rect.bottom);
		}
		// Boxes outside a fixed one do not clip it.
		if (style.position === 'fixed') break;
	}
	return { top, bottom };
}

/**
 * Above the button when the whole list fits there, below when it only fits there, else on the
 * roomier side, cut down to the room so that it scrolls. It used to be a fixed 320px above, and
 * the chat box cut its first options off on a short laptop screen (LZT-3170).
 */
export function modelListPlace(
	button: { top: number; bottom: number },
	band: { top: number; bottom: number },
	listHeight: number,
): ModelListPlace {
	const above = button.top - band.top - GAP - EDGE;
	const belowRoom = band.bottom - button.bottom - GAP - EDGE;
	const wanted = Math.min(listHeight, MODEL_LIST_MAX_HEIGHT);
	const below = above < wanted && belowRoom > above;
	return {
		below,
		maxHeight: Math.max(0, Math.min(MODEL_LIST_MAX_HEIGHT, below ? belowRoom : above)),
	};
}
