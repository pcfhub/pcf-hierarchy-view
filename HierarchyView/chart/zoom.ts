/**
 * 0.4.2: the org chart's zoom, as arithmetic. Pure — the component holds the
 * number and places what comes back, the suite proves the steps and the fit.
 *
 * The chart is drawn at its one size and scaled as a picture is, so a name is
 * cut at the same letter at every zoom: zooming out is for seeing the shape
 * of a wide family, not for reading more of a long name.
 */

/** Where the two buttons stop, in order. 1 is the size every version before 0.4.2 drew. */
export const ZOOM_STEPS: readonly number[] = [0.4, 0.5, 0.67, 0.8, 1, 1.25, 1.5];

const MIN = ZOOM_STEPS[0];
const MAX = ZOOM_STEPS[ZOOM_STEPS.length - 1];

/** Two zooms a rounding apart are one zoom. */
const EPSILON = 0.005;

/** The next step up, or the largest one. Fit lands between steps, so this looks for the first above. */
export const zoomIn = (zoom: number): number => ZOOM_STEPS.find((step) => step > zoom + EPSILON) ?? MAX;

/** The next step down, or the smallest one. */
export const zoomOut = (zoom: number): number => {
    const below = ZOOM_STEPS.filter((step) => step < zoom - EPSILON);

    return below.length > 0 ? below[below.length - 1] : MIN;
};

export const canZoomIn = (zoom: number): boolean => zoom < MAX - EPSILON;
export const canZoomOut = (zoom: number): boolean => zoom > MIN + EPSILON;

/**
 * The zoom that shows a drawing `total` wide in a view `viewWidth` wide.
 * Never above 1: a small family is not blown up to fill the form. Never below
 * the smallest step either, where a card stops being readable — a family
 * wider than that still scrolls.
 */
export function fitZoom(total: number, viewWidth: number): number {
    if (!(total > 0) || !(viewWidth > 0)) {
        return 1;
    }

    // Down to the hundredth, never up: rounding up would leave a scrollbar.
    return Math.min(1, Math.max(MIN, Math.floor((viewWidth / total) * 100) / 100));
}

/**
 * The `scrollLeft` that keeps what is in the middle of the view in the middle
 * when the zoom goes from `from` to `to`, held inside what can scroll.
 */
export function keepMiddle(scrollLeft: number, viewWidth: number, total: number, from: number, to: number): number {
    const scaled = total * to;

    if (scaled <= viewWidth) {
        return 0;
    }

    // A drawing narrower than its view is centred in it, so its middle is the view's.
    const middle = total * from <= viewWidth ? total / 2 : (scrollLeft + viewWidth / 2) / from;

    return Math.max(0, Math.min(scaled - viewWidth, Math.round(middle * to - viewWidth / 2)));
}

/** `80` for 0.8: what the button between the two reads. */
export const zoomPercent = (zoom: number): number => Math.round(zoom * 100);
