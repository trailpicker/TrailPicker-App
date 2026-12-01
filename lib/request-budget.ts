import "server-only";
import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { prisma } from "@/lib/prisma";

export class RequestBudgetError extends Error {
  constructor(public status: 429 | 503, public reason?: "missing-secret" | "database", public databaseCode?: string) { super(status === 429 ? "Request limit reached. Try again shortly." : "Request protection temporarily unavailable. Try again shortly."); }
}
const LIMITS = { weather: { caller: 60, global: 600 }, routing: { caller: 90, global: 900 }, "water-source": { caller: 10, global: 30 }, "build-create": { caller: 8, global: 80 } } as const;
type Scope = keyof typeof LIMITS;
/** Trust only a platform-controlled header. Self-hosters must configure a proxy
 * that strips inbound copies of its chosen header; otherwise share one bucket. */
export function anonymousCaller(headers: Pick<Headers, "get">): string {
  const header = process.env.VERCEL === "1" ? "x-forwarded-for" : process.env.TRAILPICKER_TRUSTED_IP_HEADER;
  const ip = header ? headers.get(header)?.trim() : undefined;
  return ip && isIP(ip) ? `ip:${ip}` : "anonymous";
}
let nextCleanup = 0;
/** Atomic fixed-window budgets shared by all app instances. A rejected caller
 * rolls back its global debit too. Never retain raw IPs or account identifiers. */
export async function enforceRequestBudget(scope: Scope, caller: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new RequestBudgetError(503, "missing-secret");
  const key = `${scope}:caller:${createHmac("sha256", secret).update(caller).digest("hex")}`;
  try {
    await prisma.$transaction(async tx => {
      for (const [bucket, limit] of [[`${scope}:global`, LIMITS[scope].global], [key, LIMITS[scope].caller]] as const) {
        const rows = await tx.$queryRaw<{ count: number }[]>`
          INSERT INTO "RequestBudget" ("key", "count", "resetAt")
          VALUES (${bucket}, 1, (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + INTERVAL '60 seconds')
          ON CONFLICT ("key") DO UPDATE SET
            "count" = CASE WHEN "RequestBudget"."resetAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') THEN 1 ELSE "RequestBudget"."count" + 1 END,
            "resetAt" = CASE WHEN "RequestBudget"."resetAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') THEN (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + INTERVAL '60 seconds' ELSE "RequestBudget"."resetAt" END
          WHERE "RequestBudget"."resetAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') OR "RequestBudget"."count" < ${limit}
          RETURNING "count"`;
        if (!rows.length) throw new RequestBudgetError(429);
      }
    });
    // Bound each cleanup operation. Expired rows are harmless if cleanup fails.
    if (Date.now() >= nextCleanup) {
      nextCleanup = Date.now() + 600_000;
      await prisma.$executeRaw`DELETE FROM "RequestBudget" WHERE "key" IN (SELECT "key" FROM "RequestBudget" WHERE "resetAt" < (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '1 hour' LIMIT 1000) AND "resetAt" < (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '1 hour'`.catch(() => {});
    }
  } catch (error) { if (error instanceof RequestBudgetError) throw error; const code = (error as { code?: unknown } | null)?.code; throw new RequestBudgetError(503, "database", typeof code === "string" && /^P\d{4}$/.test(code) ? code : undefined); }
}

