import type { ChromePlate, ChromeState } from "../../shared/bridge";
import { paintTile } from "../tile";
import { ALERT, CAMERA, MIC, SCREEN, SLASH, svg } from "../voiceIcons";
import { updatePill } from "./pill";
import {
  countText,
  fitPlates,
  isPriority,
  plateLabel,
  plateStatus,
  readableOn,
} from "./plates";

const plates = document.getElementById("plates") as HTMLDivElement;
const title = document.getElementById("title") as HTMLButtonElement;
const titleTile = document.getElementById("title-tile") as HTMLSpanElement;
const titleName = document.getElementById("title-name") as HTMLSpanElement;
const add = document.getElementById("add") as HTMLButtonElement;
const right = document.getElementById("right") as HTMLDivElement;
const voiceTile = document.getElementById("voice-tile") as HTMLSpanElement;
const controls = document.getElementById("controls") as HTMLDivElement;
const update = document.getElementById("update") as HTMLButtonElement;
const gear = document.getElementById("gear") as HTMLButtonElement;
const voice = document.getElementById("voice") as HTMLDivElement;
const voiceOpen = document.getElementById("voice-open") as HTMLButtonElement;
const voiceIcons = document.getElementById("voice-icons") as HTMLSpanElement;
const where = document.getElementById("where") as HTMLSpanElement;
const voiceStop = document.getElementById("voice-stop") as HTMLButtonElement;
const notice = document.getElementById("notice") as HTMLSpanElement;
update.addEventListener("click", () => window.shell.updateApp());
voiceOpen.addEventListener("click", () => window.shell.voiceAction("open"));
voiceStop.addEventListener("click", () =>
  window.shell.voiceAction("stop-screen"),
);

add.addEventListener("click", () => window.shell.showPage("add"));
// The one server's title is its plate: clicking it brings the server
// forward, out of App settings or the add page.
title.addEventListener("click", () => {
  if (title.dataset.id) window.shell.chooseServer(title.dataset.id);
});

// Lit means App settings is already the page in front, and the way out of
// it is the way back in — the same journey the settings nav's own Back
// button makes.
gear.addEventListener("click", () => {
  window.shell.showPage(
    gear.getAttribute("aria-pressed") === "true" ? "back" : "settings",
  );
});
for (const button of controls.querySelectorAll<HTMLButtonElement>("button")) {
  button.addEventListener("click", () => {
    window.shell.windowAction(
      button.dataset.action as "minimize" | "maximize" | "close",
    );
  });
}

// The strip hands the keyboard to the page or the server it opened, so
// the button that was clicked should not keep looking pressed.
window.addEventListener("blur", () => {
  document.body.classList.add("pointer-gone");
  if (document.activeElement instanceof HTMLElement)
    document.activeElement.blur();
});
document.addEventListener(
  "pointermove",
  () => document.body.classList.remove("pointer-gone"),
  { passive: true },
);

window.shell.onChromeState((state) => {
  document.body.style.background = state.color;
  document.body.style.color = state.symbol;
  document.body.style.setProperty("--canvas", state.color);
  document.body.style.setProperty("--accent", state.accent);
  document.body.style.setProperty("--on-accent", state.onAccent);
  document.body.style.setProperty(
    "--on-count",
    readableOn(state.accent, state.color, state.onAccent),
  );
  drawPlates(state.plates);
  const pill = updatePill(state.update, state.newer);
  update.hidden = pill.hidden;
  update.textContent = pill.text;
  update.title = pill.title;
  gear.setAttribute("aria-pressed", String(state.settings));
  const mac = state.platform === "darwin";
  gear.title = mac ? "App settings (⌘,)" : "App settings (Ctrl+,)";
  document.body.classList.toggle("no-lights", !mac);
  controls.hidden = mac;
  document.body.style.setProperty("--ok", state.ok);
  document.body.style.setProperty("--danger", state.danger);
  drawVoice(state.voice);
  const holder = state.plates.find((p) => p.inCall);
  voiceTile.hidden = !holder;
  if (holder) paintOnce(voiceTile, holder);
  notice.textContent = state.notice;
  notice.hidden = !state.notice;
  fitRow();
});

// ---- the plates ----

// A tile is painted again only when its picture changes. The state arrives
// for every badge and every change in a call, and the picture is the same
// in nearly all of them.
const painted = new WeakMap<HTMLElement, string>();
function paintOnce(tile: HTMLElement, plate: ChromePlate) {
  const picture = `${plate.icon}\n${plate.name}`;
  if (painted.get(tile) === picture) return;
  paintTile(tile, plate.name, plate.icon);
  painted.set(tile, picture);
}

interface PlateView {
  button: HTMLButtonElement;
  tile: HTMLSpanElement;
  name: HTMLSpanElement;
  status: HTMLSpanElement;
  plate: ChromePlate;
}

// The plates as drawn, by server id, so a repaint keeps each button (and
// the keyboard on it) rather than building the row again.
const drawn = new Map<string, PlateView>();
// The same plates in the order they stand in the row.
let row: PlateView[] = [];

function drawPlates(list: ChromePlate[]) {
  add.hidden = list.length === 0;
  // One server is the strip's title, not a choice.
  const one = list.length === 1 ? list[0] : undefined;
  title.hidden = !one;
  if (one) {
    title.dataset.id = one.id;
    titleName.textContent = one.name;
    paintOnce(titleTile, one);
  }
  const many = list.length > 1;
  plates.hidden = !many;
  const ids = new Set(many ? list.map((p) => p.id) : []);
  for (const [id, view] of drawn) {
    if (ids.has(id)) continue;
    view.button.remove();
    drawn.delete(id);
  }
  row = [];
  if (!many) return;
  for (const plate of list) {
    const view = drawn.get(plate.id) ?? makePlate(plate.id);
    view.plate = plate;
    paintPlate(view);
    // In the saved order; appending a button already here moves it.
    plates.append(view.button);
    row.push(view);
  }
}

function makePlate(id: string): PlateView {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "plate";
  const tile = document.createElement("span");
  tile.className = "plate-tile";
  tile.setAttribute("aria-hidden", "true");
  const name = document.createElement("span");
  name.className = "name";
  const status = document.createElement("span");
  status.setAttribute("aria-hidden", "true");
  status.style.display = "contents";
  button.append(tile, name, status);
  button.addEventListener("click", () => window.shell.chooseServer(id));
  const view = { button, tile, name, status, plate: {} as ChromePlate };
  drawn.set(id, view);
  return view;
}

const OFFLINE =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 18a4 4 0 0 1-.5-7.97M10 6.3A6 6 0 0 1 17.7 10 4 4 0 0 1 20 17"></path><path d="M3 3l18 18"></path></svg>';

function paintPlate({ button, tile, name, status, plate }: PlateView) {
  const shows = plateStatus(plate);
  button.classList.toggle("front", plate.front);
  button.classList.toggle("lit", shows === "count" || shows === "dot");
  button.classList.toggle("offline", shows === "offline");
  button.classList.toggle("in-call", plate.inCall);
  if (plate.front) button.setAttribute("aria-current", "true");
  else button.removeAttribute("aria-current");
  const label = plateLabel(plate);
  button.setAttribute("aria-label", label);
  button.title = label;
  name.textContent = plate.name;
  paintOnce(tile, plate);
  if (status.dataset.shows === `${shows}:${plate.badge}`) return;
  status.dataset.shows = `${shows}:${plate.badge}`;
  status.replaceChildren();
  if (shows === "count") {
    const count = document.createElement("span");
    count.className = "count";
    count.textContent = countText(plate.badge);
    status.append(count);
  } else if (shows === "dot") {
    const dot = document.createElement("span");
    dot.className = "unread-dot";
    status.append(dot);
  } else if (shows === "offline") {
    const glyph = document.createElement("span");
    glyph.className = "offline-glyph";
    glyph.innerHTML = OFFLINE;
    status.append(glyph);
  }
}

// The row's room: the strip less its padding, everything else in it, the
// gaps between them, and a stretch kept free to drag the window by.
const TILE = 24;
const PLATE_GAP = 4;
// The row's own padding at its end (index.html).
const ROW_END = 4;
const STRIP_GAP = 12;
const DRAG = 80;

function room(): number {
  const body = getComputedStyle(document.body);
  const others = [add, right, controls].filter((el) => !el.hidden);
  return (
    document.body.clientWidth -
    Number.parseFloat(body.paddingLeft) -
    Number.parseFloat(body.paddingRight) -
    others.reduce((sum, el) => sum + el.offsetWidth, 0) -
    STRIP_GAP * others.length -
    ROW_END -
    DRAG
  );
}

// Every plate is measured with its name, then the ones that do not fit
// give it up. What is left over scrolls, with the front server in view.
function fitRow() {
  if (plates.hidden) return;
  for (const v of row) v.button.classList.remove("tile");
  const full = fitPlates(
    row.map((v) => ({
      full: v.button.offsetWidth,
      priority: isPriority(v.plate),
      front: v.plate.front,
    })),
    TILE,
    PLATE_GAP,
    room(),
  );
  row.forEach((v, i) => {
    v.button.classList.toggle("tile", !full[i]);
  });
  if (plates.scrollWidth > plates.clientWidth)
    row
      .find((v) => v.plate.front)
      ?.button.scrollIntoView({ block: "nearest", inline: "nearest" });
}

// The window resizing, and the group at the right growing or shrinking as
// a call comes and goes, change the room.
new ResizeObserver(() => fitRow()).observe(document.body);
new ResizeObserver(() => fitRow()).observe(right);

// The pill moves once when a call starts, so people see there are controls
// there; the ping ending is what clears it.
// Leaving lifts it back out before it hides.
let introducing = false;
let leaving = false;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
voice.addEventListener("animationend", (event) => {
  if (event.animationName === "voice-ping") {
    introducing = false;
    voice.classList.remove("intro");
  } else if (event.animationName === "voice-out" && leaving) {
    leaving = false;
    voice.hidden = true;
    voice.classList.remove("outro");
  }
});

function drawVoice(v: ChromeState["voice"]) {
  if (!v) {
    introducing = false;
    if (voice.hidden || leaving) return;
    if (reducedMotion.matches) {
      voice.hidden = true;
      return;
    }
    leaving = true;
    voice.classList.remove("intro");
    voice.classList.add("outro");
    return;
  }
  if (voice.hidden) introducing = true;
  if (leaving) {
    leaving = false;
    voice.classList.remove("outro");
  }
  voice.hidden = false;
  voice.className = introducing ? `${v.kind} intro` : v.kind;
  voiceStop.hidden = v.kind !== "screen";
  const mic = v.mic ? svg(MIC) : svg(MIC + SLASH, 13, true);
  let text = v.where;
  let icons = mic;
  if (v.kind === "screen") {
    icons = svg(SCREEN);
    text = `Sharing your screen · ${v.channel}`;
  } else if (v.kind === "camera") {
    icons = svg(CAMERA) + mic;
  } else if (v.kind === "joining") {
    text = `Joining ${v.channel}…`;
  } else if (v.kind === "error") {
    icons = svg(ALERT);
    text = "Couldn't join voice";
  }
  voiceIcons.innerHTML = icons;
  voiceIcons.style.display = "inline-flex";
  voiceIcons.style.gap = "4px";
  where.textContent = text;
  voiceOpen.setAttribute("aria-label", `${text}. Show voice controls`);
  voiceOpen.title = v.where;
}
