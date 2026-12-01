import { createClient } from "@/lib/supabase/server";

// MIDLERTIDIG feilsøking av kjøp i appen: tar imot logglinjer fra
// RevenueCat-tillegget i appen og skriver dem til serverloggen (Vercel → Logs,
// søk etter «vistiller-applog»). Bare innloggede brukere, og begrenset størrelse.
// Fjernes når kjøp i appen virker.

const MAX_LINES = 100;
const MAX_LINE = 600;

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response(null, { status: 401 });

  let lines: unknown;
  try {
    lines = ((await request.json()) as { lines?: unknown }).lines;
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!Array.isArray(lines)) return new Response(null, { status: 400 });

  const who = user.id.slice(0, 8);
  for (const line of lines.slice(0, MAX_LINES)) {
    if (typeof line === "string") console.log(`[vistiller-applog] ${who} ${line.slice(0, MAX_LINE)}`);
  }
  return new Response(null, { status: 204 });
}
