export const MAX_BUILD_IMPORT_BYTES = 2_000_000;
export const MAX_ROUTE_REQUEST_BYTES = 2048;
export class RequestTooLarge extends Error {}
export function fitsByteLimit(text: string, maxBytes: number) { return new TextEncoder().encode(text).byteLength <= maxBytes; }
/** Enforce actual stream bytes before decoding; Content-Length is only a fast rejection. */
export async function readBoundedText(message: Request | Response, maxBytes: number): Promise<string> {
  if (Number(message.headers.get("content-length") ?? 0) > maxBytes) throw new RequestTooLarge("Request or response too large.");
  if (!message.body) return "";
  const reader = message.body.getReader(), decoder = new TextDecoder("utf-8", { fatal: true });
  let total = 0, text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      total += value.byteLength;
      if (total > maxBytes) throw new RequestTooLarge("Request or response too large.");
      text += decoder.decode(value, { stream: true });
    }
  } catch (error) { await reader.cancel().catch(() => {}); throw error; }
  finally { reader.releaseLock(); }
}
