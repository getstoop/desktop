Stoop Desktop 0.6.0 shows each server's own icon and description, and
moves to the Functional Source License.

**A server's icon.** A server's admin can now give it an icon and a
short description. Where the app showed a server as letters, it shows
the icon: the server button in the title strip, the server switcher,
and App settings → Servers. A server with no icon shows the first
letter of its name on the accent colour, where the switcher used to
show two initials and App settings a grey tile.

**Adding a server takes two steps.** Type the address and press
Continue. The app checks the address and shows what answered: the
server's icon, name and description, its address and its version. Add
adds it, and Cancel goes back to the address.

**Names keep up.** A server's name, icon and description are saved with
it and read again when the app starts, when a server that could not be
reached comes back, and when the window returns to the front after a
while. A server renamed by its admin no longer keeps its old name here.

**Icons need a newer server.** The icon and description come from
servers newer than Stoop 0.25.0, once an admin has set them under
Server admin. Every other server looks as it did, with the letter.

**The licence changed.** From 0.6.0 the app is source-available under
the Functional Source License 1.1 (FSL-1.1-ALv2). You can run it,
change it and share it for any purpose except offering it to others in
a commercial product or service that competes with Stoop. Each release
becomes Apache-2.0 two years after it is published. Releases up to and
including 0.5.0 stay Apache-2.0.

**Windows icon.** The app icon and the tray icon have rounded corners.

**Needs a server running Stoop 0.1.0 or newer**, unchanged. The bridge
stays at 6.

**Updates.** An app on 0.2.x or newer finds this release on its own,
within hours of it being published or at once from App settings →
About → Check now, and offers a restart in the title strip, the tray
and About.

**Known issues.** App settings → Servers does not redraw when a
server's name or icon changes while it is open; it shows the next time
the page is opened. A changed icon can take up to five minutes to
appear after the window comes back to the front. Adding a slow server
can show "Checking…" for several seconds while its icon is fetched. As
in 0.4.0: if another app already holds Ctrl+` or the volume keys as a
global shortcut, they do nothing here and App settings does not say
why, and neither can be changed yet. What turns up goes in
[GitHub issues](https://github.com/getstoop/desktop/issues); security
problems go through
[private reporting](https://github.com/getstoop/desktop/security/advisories/new).

The list below is every change merged since 0.5.0.

Changes since 0.5.0:

- Rounded corners on the Windows app icon and tray icon (93f4d98)
- Relicense to the Functional Source License (FSL-1.1-ALv2) (95f48b4)
- Show the server's icon and description (STOOP-582) (488e140)
- Server icon: read the icon under a cap, and the add page's two steps hold together (92b4f4f)
- Add a server: a failed check for an address since changed says nothing (08c7d61)
