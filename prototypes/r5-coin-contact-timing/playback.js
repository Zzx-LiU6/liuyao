export const PLAYBACK_SECONDS = 3.3;

export function createPlayback(plans) {
  const end = Math.max(...plans.map(plan => plan.end));
  const launch = Math.min(...plans.map(plan => plan.launch));
  const contact = Math.min(...plans.map(plan => plan.launch + plan.flight));
  const airDensity = Math.min(1.25, PLAYBACK_SECONDS / end);

  // The antiderivative of smoothstep gives a continuous speed transition
  // while keeping the original preparation interval exactly intact.
  function weight(seconds, start, width) {
    const offset = seconds - start;
    const u = Math.max(0, Math.min(1, offset / width));
    return width * u ** 3 * (1 - .5 * u) + Math.max(0, offset - width);
  }

  function airTime(seconds) {
    return seconds + (airDensity - 1) * weight(seconds, launch, .15);
  }

  const contactStart = contact - .28;
  const contactWidth = .40;
  const contactDensity = (PLAYBACK_SECONDS - airTime(end)) / weight(end, contactStart, contactWidth);
  function playbackTime(seconds) {
    return airTime(seconds) + contactDensity * weight(seconds, contactStart, contactWidth);
  }

  function simulationTime(seconds) {
    if (seconds <= 0) return 0;
    if (seconds >= PLAYBACK_SECONDS) return end;
    let low = 0;
    let high = end;
    for (let i = 0; i < 32; i++) {
      const middle = (low + high) / 2;
      if (playbackTime(middle) < seconds) low = middle;
      else high = middle;
    }
    return (low + high) / 2;
  }
  return { end, playbackTime, simulationTime };
}
