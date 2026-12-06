export const FRAME_PERIOD = 1 / 30;

/** Keep the original frame phase across display refreshes. Skip deadlines
 * missed during a stall instead of submitting several frames to catch up. */
export function advanceRenderDeadline(deadline, time) {
  if (deadline === null) return time + FRAME_PERIOD;
  const periods = Math.max(1, Math.floor((time - deadline + 1e-7) / FRAME_PERIOD) + 1);
  return deadline + periods * FRAME_PERIOD;
}

export const FRAME_QUALITY = Object.freeze([
  Object.freeze({ pixelScale: 1, groundScale: 1 }),
  Object.freeze({ pixelScale: .82, groundScale: .75 }),
  Object.freeze({ pixelScale: .68, groundScale: .55 }),
]);

/** Count completed presentation opportunities during active play. A single
 * long frame contributes at most 100 ms; recovery requires several good
 * windows so changing resolution doesn't itself produce a frame-rate loop. */
export function createFrameQualityController() {
  let level = 0, lastTime = null, samples = 0, seconds = 0, goodWindows = 0;
  let recoveryWindows = 8;
  function reset() {
    lastTime = null;
    samples = seconds = goodWindows = 0;
  }
  return {
    reset,
    sample(time) {
      if (!Number.isFinite(time)) return null;
      const previous = lastTime;
      lastTime = time;
      if (previous === null || time <= previous) return null;
      seconds += Math.min(time - previous, .1);
      if (++samples < 24) return null;
      const average = seconds / samples;
      samples = seconds = 0;
      let next = level;
      if (average > .044) {
        goodWindows = 0;
        next = Math.min(FRAME_QUALITY.length - 1, level + 1);
      } else if (average < .035) {
        if (level > 0 && ++goodWindows >= recoveryWindows) {
          next = level - 1;
          recoveryWindows = Math.min(64, recoveryWindows * 2);
        }
      } else {
        goodWindows = 0;
      }
      if (level === next) return null;
      goodWindows = 0;
      level = next;
      return FRAME_QUALITY[level];
    },
  };
}
