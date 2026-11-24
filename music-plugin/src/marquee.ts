/** Text shown between the end of the title and its next repetition while scrolling. */
export const MARQUEE_GAP = "   •   ";

/** Number of frames the marquee rests at the start of the text before each pass. */
export const MARQUEE_PAUSE_FRAMES = 8;

/**
 * Returns frame `frame` of a marquee scrolling `text` to the left one character per frame.
 *
 * The returned string starts at the scroll position and is long enough to fill the text
 * item; the layout clips whatever doesn't fit. Each pass rests on the unscrolled text for
 * `MARQUEE_PAUSE_FRAMES` frames, then scrolls until the next repetition reaches the start,
 * which looks identical to the unscrolled text, so the loop is seamless.
 */
export function marqueeFrame(text: string, frame: number): string {
	// Split into code points so emoji and other astral characters are never cut in half.
	const loop = Array.from(text + MARQUEE_GAP);
	const period = MARQUEE_PAUSE_FRAMES + loop.length;
	const offset = Math.max(0, (frame % period) - MARQUEE_PAUSE_FRAMES);
	const visible = [...loop.slice(offset), ...Array.from(text)].join("");
	// The touch strip strips leading whitespace, which would freeze the marquee while the
	// gap's spaces pass the left edge; an invisible word joiner in front keeps them.
	return /^\s/.test(visible) ? WORD_JOINER + visible : visible;
}

const WORD_JOINER = "⁠";
