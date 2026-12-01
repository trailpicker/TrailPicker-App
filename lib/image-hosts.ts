/** Exact host allowlist shared by Next's optimizer and its gear image callers. */
export const imageHosts = [...new Set([
  "durstongear.com", "gearinstitute.com", "hyperlitemountaingear.com", "cascadedesigns.com",
  ...(process.env.NEXT_PUBLIC_TRAILPICKER_IMAGE_HOSTS ?? "").split(",").map(h => h.trim().toLowerCase()).filter(h => /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(h)),
])];
export function safeImageUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password && !url.port && imageHosts.includes(url.hostname) ? url.href : null; }
  catch { return null; }
}
