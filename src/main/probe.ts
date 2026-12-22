import type { Probe } from "../shared/bridge";

// Servers older than this get the "needs updating" page. It is the first
// version that publishes GET /version; a dev build passes.
export const MIN_SERVER_VERSION = "0.1.0";

// How a request is made: the global fetch, or the fetch of a server's own
// session, which goes out as its view does (serverFetch in slot.ts).
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

// Turns whatever was typed into an origin: adds https:// when no scheme
// was given, drops any path. Returns null when it is not a URL at all.
export function normalizeServerUrl(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  const withScheme = /^[a-z]+:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

// Asks a server what it is. GET /version says whether it is Stoop and
// which version; the instance status gives what it calls itself: its
// name, its description and its icon.
export async function probeServer(
  origin: string,
  request: Fetch = fetch,
): Promise<Probe> {
  let res: Response;
  try {
    res = await request(`${origin}/version`, {
      // A session has an HTTP cache, and only a fresh answer is a check.
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
      headers: { accept: "application/json" },
    });
  } catch (err) {
    return { ok: false, kind: "unreachable", detail: describe(err) };
  }
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || !type.includes("application/json")) {
    return {
      ok: false,
      // Cloudflare marks its challenge page with this header.
      kind:
        res.headers.get("cf-mitigated") === "challenge"
          ? "challenge"
          : "not-stoop",
      detail: `Got ${res.status} ${type.split(";")[0] || "no content type"} from ${origin}/version`,
    };
  }
  let body: { name?: unknown; version?: unknown; bridge?: unknown };
  try {
    body = await res.json();
  } catch {
    return {
      ok: false,
      kind: "not-stoop",
      detail: `${origin}/version is not JSON`,
    };
  }
  if (body.name !== "stoop" || typeof body.version !== "string") {
    return {
      ok: false,
      kind: "not-stoop",
      detail: `${origin}/version answered, but not as Stoop`,
    };
  }
  return {
    ok: true,
    version: body.version,
    bridge: typeof body.bridge === "number" ? body.bridge : 0,
    ...(await probeIdentity(origin, request)),
  };
}

// What a server calls itself, asked on its own: the instance status alone,
// without the version check. For a server already up and showing, where
// the question is only whether its name or icon moved (the description
// comes along and is kept, though only the add page shows it).
// named is false when it did not answer, which refreshIdentity ignores.
export async function probeIdentity(
  origin: string,
  request: Fetch = fetch,
): Promise<{
  named: boolean;
  name: string;
  description: string;
  iconFileId: string;
}> {
  const status = await instanceStatus(origin, request);
  return {
    named: status !== null,
    name: status?.name || new URL(origin).host,
    description: status?.description ?? "",
    iconFileId: status?.iconFileId ?? "",
  };
}

// The longest description a server publishes.
const DESCRIPTION_MAX = 160;

// A file id is a UUID. Anything else a server sends is no icon.
const FILE_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isFileId = (id: unknown): id is string =>
  typeof id === "string" && FILE_ID.test(id);

// What the instance calls itself, from the same RPC the login page uses,
// as JSON. Null when it does not answer: all of this is cosmetic, and a
// status that failed says nothing about what the name or the icon is.
// A server from before descriptions and icons sends neither field, and
// JSON leaves an empty one out, so absent reads as none.
async function instanceStatus(
  origin: string,
  request: Fetch,
): Promise<{ name: string; description: string; iconFileId: string } | null> {
  try {
    const res = await request(
      `${origin}/stoop.instance.v1.InstanceService/GetInstanceStatus`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
        signal: AbortSignal.timeout(6000),
      },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as {
      instanceName?: unknown;
      instanceDescription?: unknown;
      instanceIconFileId?: unknown;
    } | null;
    if (!body || typeof body !== "object") return null;
    return {
      name: typeof body.instanceName === "string" ? body.instanceName : "",
      description: oneLine(body.instanceDescription),
      iconFileId: isFileId(body.instanceIconFileId)
        ? body.instanceIconFileId
        : "",
    };
  } catch {
    return null;
  }
}

// The server already sends one trimmed line; a page that draws it should
// not have to trust that.
function oneLine(text: unknown): string {
  if (typeof text !== "string") return "";
  return [...text.replace(/\s+/g, " ").trim()]
    .slice(0, DESCRIPTION_MAX)
    .join("");
}

// True when the server is at least the minimum. "dev" and anything
// unparseable pass: a build without a stamp is newer than any release.
export function meetsMinimum(version: string): boolean {
  const got = parse(version);
  const min = parse(MIN_SERVER_VERSION);
  if (!got || !min) return true;
  for (let i = 0; i < 3; i++) {
    if (got[i] !== min[i]) return got[i] > min[i];
  }
  return true;
}

function parse(v: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(v);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function describe(err: unknown): string {
  const cause = (err as { cause?: { code?: string } })?.cause?.code;
  // Node names the failure in the cause, Chromium in the message.
  const message = err instanceof Error ? err.message : String(err);
  if (cause === "ECONNREFUSED" || message === "net::ERR_CONNECTION_REFUSED")
    return "Connection refused. Check the address, or that the server is running.";
  // Offline, Node cannot resolve the name; Chromium says it is offline.
  if (
    cause === "ENOTFOUND" ||
    message === "net::ERR_NAME_NOT_RESOLVED" ||
    message === "net::ERR_INTERNET_DISCONNECTED"
  )
    return "That host name does not resolve. Check the address.";
  if (err instanceof Error && err.name === "TimeoutError")
    return "No answer within six seconds.";
  return message;
}
