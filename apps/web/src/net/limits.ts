/**
 * Online play runs on Cloudflare's free plan, which has a daily limit for online rooms.
 * It resets at 00:00 UTC. Games against the computer run in the browser and always work.
 */

/** When the daily limit resets, in this device's time ("5:00 PM"). */
export function resetTime(now = new Date()): string {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return next.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** Shown when the server can't open or reach a room. */
export function unavailableText(): string {
  return `Online play isn’t available right now. Usually this means today’s free limit for online games has been used up; it resets at ${resetTime()} your time. You can still play against the computer.`;
}

/** The server said "unavailable", or something in between (like Cloudflare) refused. */
export function isUnavailable(status: number, error: string | undefined): boolean {
  return error === 'unavailable' || status === 429 || status === 503 || status >= 520;
}
