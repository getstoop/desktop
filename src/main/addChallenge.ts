import { randomUUID } from "node:crypto";
import { type Session, session, WebContentsView } from "electron";
import type { Probe } from "../shared/bridge";
import { type Fetch, probeServer } from "./probe";
import { desktopUserAgent, serverFetch } from "./slot";

// The add page's check of an address, which may meet a challenge. A server
// in the list meets one in its own view (checkAndLoad); an address being
// added has no view yet, so it gets a throwaway one, in a throwaway
// session, where the add page is. The add page waits on the same answer
// all the while: to it, the check only takes longer.
//
// The view shows whatever the address serves, before anything has said it
// is Stoop. So it has no preload, may ask for nothing, opens nothing,
// downloads nothing and stays on the address.

// What an address being added has: a session once it has met a challenge,
// and a way to back out of it while its view is up.
interface Attempt {
  origin: string;
  ses?: Session;
  fetch?: Fetch;
  leave?: () => void;
}

export interface AddChallengeHost {
  // Puts the view where the add page is, under a line naming the host.
  place(view: WebContentsView, host: string): void;
  // Takes it away again, and gives the page back the keyboard.
  remove(view: WebContentsView): void;
}

type Challenge = Extract<Probe, { ok: false }>;

export class AddChallenge {
  private attempt: Attempt | null = null;
  // The challenge's view while it is up, for the window to lay out.
  view: WebContentsView | null = null;

  constructor(private host: AddChallengeHost) {}

  // Asks an address what it is, from nothing. Null when the person backed
  // out of a challenge: there is no answer, and nothing went wrong.
  probe(origin: string): Promise<Probe | null> {
    this.drop();
    return this.check(origin);
  }

  // Asks again before the server is added, with the clearance of the
  // challenge that was just passed, if there was one.
  async check(origin: string): Promise<Probe | null> {
    if (this.attempt?.origin !== origin) {
      this.drop();
      this.attempt = { origin };
    }
    const attempt = this.attempt as Attempt;
    const probe = await probeServer(origin, attempt.fetch);
    // Dropped while the question was out: the page has been left, and
    // nothing may come up over what took its place.
    if (!isChallenge(probe)) return probe;
    if (this.attempt !== attempt) return null;
    return this.meet(attempt, probe);
  }

  // The fetch the last answer came through, for the icon it named.
  fetchFor(origin: string): Fetch | undefined {
    return this.attempt?.origin === origin ? this.attempt.fetch : undefined;
  }

  // The person backed out, left the add page, or asks about another
  // address: the view comes down, whoever waits is told, and what the
  // session stored is cleared. The empty session itself lasts until the
  // app quits.
  drop() {
    const attempt = this.attempt;
    this.attempt = null;
    attempt?.leave?.();
    void attempt?.ses?.clearStorageData();
  }

  // Shows the challenge until a check gets another answer.
  private meet(attempt: Attempt, challenge: Challenge): Promise<Probe | null> {
    const { origin } = attempt;
    const ses = attempt.ses ?? throwawaySession();
    const ask = serverFetch(ses, origin);
    attempt.ses = ses;
    attempt.fetch = ask;
    const view = new WebContentsView({
      webPreferences: {
        session: ses,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    const wc = view.webContents;
    return new Promise((resolve) => {
      let over = false;
      const end = (probe: Probe | null) => {
        if (over) return;
        over = true;
        attempt.leave = undefined;
        this.view = null;
        resolve(probe);
        this.host.remove(view);
      };
      attempt.leave = () => end(null);
      // The challenge ended by itself, and was not passed.
      const giveUp = () => end(challenge);
      let landings = 0;
      wc.on("did-navigate", async (_event, _url, status) => {
        const landing = ++landings;
        // Past the challenge is only the version as text: the add page,
        // still checking, is the better thing to look at meanwhile.
        const past = status < 400;
        view.setVisible(!past);
        const probe = await probeServer(origin, ask);
        // The view has moved on since, and is asked about anew.
        if (landing !== landings) return;
        // Past it with the check still refused, there is nothing left in
        // the view to pass.
        if (past || !isChallenge(probe)) end(probe);
      });
      wc.on("did-fail-load", (_event, code, _description, _url, isMain) => {
        // -3 is a load another one replaced.
        if (isMain && code !== -3) giveUp();
      });
      wc.on("render-process-gone", giveUp);
      // A page may close itself.
      wc.on("destroyed", giveUp);
      ses.on("will-download", (event) => {
        event.preventDefault();
        giveUp();
      });
      wc.setWindowOpenHandler(() => ({ action: "deny" }));
      wc.on("will-navigate", (event, next) => {
        if (new URL(next).origin !== origin) event.preventDefault();
      });
      wc.on("will-redirect", (event) => {
        if (!event.isMainFrame || new URL(event.url).origin === origin) return;
        // Stopped here the view would have nothing to show.
        event.preventDefault();
        giveUp();
      });
      this.view = view;
      this.host.place(view, new URL(origin).host);
      // How a load ends is heard above.
      wc.loadURL(`${origin}/version`).catch(() => {});
    });
  }
}

function isChallenge(probe: Probe): probe is Challenge {
  return !probe.ok && probe.kind === "challenge";
}

// In memory only, and never the same one twice. It names itself as a
// server's own session does, so the check and the view look alike.
function throwawaySession(): Session {
  const ses = session.fromPartition(`add-${randomUUID()}`);
  ses.setUserAgent(desktopUserAgent(ses.getUserAgent()));
  ses.setPermissionRequestHandler((_wc, _permission, answer) => answer(false));
  ses.setPermissionCheckHandler(() => false);
  return ses;
}
