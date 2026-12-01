import { followTheme } from "../theme";
import { paintTile } from "../tile";

followTheme();

const form = document.getElementById("open") as HTMLFormElement;
const input = document.getElementById("url") as HTMLInputElement;
const error = document.getElementById("error") as HTMLParagraphElement;
const detail = document.getElementById("detail") as HTMLParagraphElement;
const submit = document.getElementById("submit") as HTMLButtonElement;
const cancel = document.getElementById("cancel") as HTMLButtonElement;
const subtitle = document.getElementById("subtitle") as HTMLParagraphElement;
const found = document.getElementById("found") as HTMLDivElement;
const foundTile = document.getElementById("foundTile") as HTMLSpanElement;
const foundName = document.getElementById("foundName") as HTMLSpanElement;
const foundDescription = document.getElementById(
  "foundDescription",
) as HTMLSpanElement;
const foundHost = document.getElementById("foundHost") as HTMLSpanElement;

// An address from a deep link arrives in the query string: filled in,
// not submitted.
const invited = new URLSearchParams(location.search).get("url");
if (invited) {
  input.value = invited;
  subtitle.textContent = `A link asks to open ${invited}. Add it to go there: it is the address you would use in a browser, and you sign in the same way.`;
  submit.focus();
} else {
  input.focus();
}

// Two steps: the address is checked and what answered is shown, then the
// person adds it. The card is for the address as it was typed when it was
// checked; changing the address takes the card away.
let checked: string | null = null;

function forget() {
  checked = null;
  found.hidden = true;
  cancel.hidden = true;
  submit.textContent = "Continue";
}

function clearError() {
  input.removeAttribute("aria-invalid");
  error.hidden = true;
  detail.hidden = true;
}

function fail(kind: "unreachable" | "not-stoop", why: string) {
  forget();
  input.setAttribute("aria-invalid", "true");
  error.textContent =
    kind === "unreachable"
      ? "Could not reach that address."
      : "That address answered, but not as a Stoop server.";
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
    if (probe.ok) submit.textContent = "Add";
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
  if (!probe.ok) {
    fail(probe.kind, probe.detail);
    return;
  }
  paintTile(foundTile, probe.name, probe.icon);
  foundName.textContent = probe.name;
  foundDescription.textContent = probe.description;
  foundDescription.hidden = !probe.description;
  foundHost.textContent = `${probe.host} · Stoop ${probe.version}`;
  found.hidden = false;
  cancel.hidden = false;
  clearError();
  submit.textContent = "Add";
  checked = address;
  // The button was disabled while the address was checked, which drops
  // the focus; Enter again should be the yes.
  submit.focus();
});
cancel.addEventListener("click", () => {
  forget();
  input.focus();
});
input.addEventListener("input", () => {
  clearError();
  forget();
});
