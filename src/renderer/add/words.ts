import type { AddProbe } from "../../shared/bridge";

type Failure = Extract<AddProbe, { ok: false }>["kind"];

// Why an address could not be added.
export function reason(kind: Failure): string {
  if (kind === "unreachable") return "Could not reach that address.";
  if (kind === "challenge") return "That address didn't let the app through.";
  return "That address answered, but not as a Stoop server.";
}

// What stands above a challenge, so the page that came up is accounted for.
export function challengeLine(host: string): string {
  return `${host} is checking your browser before it lets you in.`;
}
