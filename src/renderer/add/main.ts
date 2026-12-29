import { followTheme } from "../theme";
import { paintTile } from "../tile";
import { challengeLine, reason } from "./words";

followTheme();

const form = document.getElementById("open") as HTMLFormElement;
const input = document.getElementById("url") as HTMLInputElement;
const error = document.getElementById("error") as HTMLParagraphElement;
const detail = document.getElementById("detail") as HTMLParagraphElement;
const submit = document.getElementById("submit") as HTMLButtonElement;
const cancel = document.getElementById("cancel") as HTMLButtonElement;
const challenge = document.getElementById("challenge") as HTMLParagraphElement;
const mark = document.getElementById("mark") as HTMLImageElement;
const plateName = document.getElementById("plateName") as HTMLHeadingElement;
const foundTile = document.getElementById("foundTile") as HTMLSpanElement;
const foundDescription = document.getElementById(
  "foundDescription",
) as HTMLParagraphElement;
const foundHost = document.getElementById("foundHost") as HTMLParagraphElement;
// Says what was found to a screen reader. The nameplate itself is not
// the live region: going back to the app's own name is not news.
const foundStatus = document.getElementById(
  "foundStatus",
) as HTMLParagraphElement;

// An address from a deep link arrives in the query string: filled in,
// not submitted. The page is otherwise the one a person opens by hand;
// where the link goes after the add is the main process's to remember.
const params = new URLSearchParams(location.search);
const invited = params.get("url");
// There is a server to go back to, so Cancel is always here and leaves
// the page. Without one it only lets go of the address that was checked.
const canLeave = params.has("back");
cancel.hidden = !canLeave;
if (invited) {
  input.value = invited;
  submit.focus();
} else {
  input.focus();
}

// The challenge starts below the line, however many rows the line takes
// at this width and zoom.
function placeChallenge() {
  if (!challenge.hidden) window.shell.challengeTop(challenge.offsetHeight);
}
window.shell.onAddChallenge((host) => {
  challenge.hidden = !host;
  challenge.textContent = host ? challengeLine(host) : "";
  placeChallenge();
});
window.addEventListener("resize", placeChallenge);

// Two steps: the address is checked and what answered is shown, then the
// person adds it. What answered takes the nameplate at the left, where
// the app's own name stands until then. It is for the address as it was
// typed when it was checked; changing the address takes it away.
let checked: string | null = null;

function forget() {
  checked = null;
  mark.hidden = false;
  foundTile.hidden = true;
  plateName.textContent = "Stoop";
  foundDescription.hidden = true;
  foundHost.textContent = "";
  foundStatus.textContent = "";
  cancel.hidden = !canLeave;
  submit.textContent = "Continue";
}

function clearError() {
  input.removeAttribute("aria-invalid");
  error.hidden = true;
  detail.hidden = true;
}

// Backed out of a challenge: the address as it was typed, to try again.
function backedOut() {
  forget();
  input.focus();
}

function fail(kind: Parameters<typeof reason>[0], why: string) {
  forget();
  input.setAttribute("aria-invalid", "true");
  error.textContent = reason(kind);
  detail.textContent = why;
  error.hidden = false;
  detail.hidden = false;
  input.focus();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const address = input.value;
  submit.disabled = true;
  if (checked === address) {
    // The add is on its way and cannot be called back, so nothing here
    // may look as though it could: no Cancel, no other address.
    cancel.disabled = true;
    input.disabled = true;
    submit.textContent = "Adding…";
    const probe = await window.shell.addServer(address);
    submit.disabled = false;
    cancel.disabled = false;
    input.disabled = false;
    // On a yes the main process has switched to the server.
    if (!probe) backedOut();
    else if (probe.ok) submit.textContent = "Add";
    else fail(probe.kind, probe.detail);
    return;
  }
  submit.textContent = "Checking…";
  const probe = await window.shell.probe(address);
  submit.disabled = false;
  // The address moved while the answer was on its way: it is not this
  // one's, whether it found a server or failed.
  if (input.value !== address) {
    forget();
    return;
  }
  if (!probe) {
    backedOut();
    return;
  }
  if (!probe.ok) {
    fail(probe.kind, probe.detail);
    return;
  }
  paintTile(foundTile, probe.name, probe.icon);
  mark.hidden = true;
  foundTile.hidden = false;
  plateName.textContent = probe.name;
  foundDescription.textContent = probe.description;
  foundDescription.hidden = !probe.description;
  foundHost.textContent = `${probe.host} · Stoop ${probe.version}`;
  foundStatus.textContent = [
    `Found ${probe.name}`,
    probe.description,
    foundHost.textContent,
  ]
    .filter(Boolean)
    .join(". ");
  cancel.hidden = false;
  clearError();
  submit.textContent = "Add";
  checked = address;
  // The button was disabled while the address was checked, which drops
  // the focus; Enter again should be the yes.
  submit.focus();
});
cancel.addEventListener("click", () => {
  if (canLeave) window.shell.showPage("back");
  else backedOut();
});
input.addEventListener("input", () => {
  clearError();
  forget();
});
