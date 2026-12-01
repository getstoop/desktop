// A server's tile: its icon when it has one, the first letter of its name
// otherwise. The icon is a data URL main made; before it has loaded, for
// a server with none, and should it ever fail to draw, the letter stands.

export const initial = (name: string) =>
  ([...name.trim()][0] ?? "?").toUpperCase();

export function paintTile(tile: HTMLElement, name: string, icon: string) {
  const letter = () => {
    tile.classList.remove("has-icon");
    tile.textContent = initial(name);
  };
  if (!icon) {
    letter();
    return;
  }
  const img = document.createElement("img");
  img.alt = "";
  img.addEventListener("error", letter);
  img.src = icon;
  tile.classList.add("has-icon");
  tile.replaceChildren(img);
}
