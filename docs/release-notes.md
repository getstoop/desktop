Stoop Desktop 0.7.0 adds a right-click menu with spelling corrections,
opens links between your servers inside the app, and keeps your other
devices quiet while you are at the computer.

**Right-click menu.** Right-clicking on a server's page used to do
nothing. On a misspelled word in a text field it now offers the
suggested corrections and Learn Spelling, then the edit commands. Any
text field gets Undo, Redo, Cut, Copy, Paste and Select All, and
selected text elsewhere gets Copy. Links and images have no menu of
their own yet, and the app's own pages (App settings, add a server) are
unchanged.

**Links between your servers stay in the app.** A link on one server's
page that leads to another server in your list used to go to the
browser and from there back to the app. The app now switches to that
server and opens the page there. Still the browser's: a link to a
server that is not in the list, a link to the server the page is on,
addresses that are not pages (files, sign-in), and a link to a server
you are in a call on, since loading the page there would end the call.

**Quiet on your other devices.** While the computer is in use, the app
tells each server's page once a minute, and the server holds back
pushes to your other devices. It goes by use anywhere on the computer,
not only in Stoop. This is bridge 7, and it needs a server running
Stoop 0.27.0 or newer; an older server behaves as before.

**The switcher keeps up.** Opening the server switcher asks each
reachable server for its name and icon, so a server renamed or given a
new icon by its admin shows it there, in the title strip, the menu and
the tray, without waiting for the window to come back to the front. An
icon that failed to download gets another try.

**Linux: links open the AppImage.** A `stoop://` link (an invite, the
hand-back after signing in with a provider) did nothing for someone
running the AppImage. The AppImage now registers itself for those links
when it starts, in
`~/.local/share/applications/stoop-desktop-appimage.desktop`, and keeps
the entry right when the file is moved or updated. In the `.deb` the
window class changes from `Stoop` to `stoop-desktop`, which matters
only to a window rule written against the old one.

**Needs a server running Stoop 0.1.0 or newer**, unchanged. The bridge
moves from 6 to 7.

**Updates.** An app on 0.2.x or newer finds this release on its own,
within hours of it being published or at once from App settings →
About → Check now, and offers a restart in the title strip, the tray
and About.

**Known issues.** A link opened in another server reloads that server's
page, so an upload in flight there is lost; drafts survive. The
AppImage's link entry stays behind when the AppImage is deleted, and an
AppImage kept under a path containing `%` does not receive links. Use
of the computer has not been checked on Linux under Wayland, where the
other devices may not go quiet. App settings → Servers still does not
redraw when a server's name or icon changes while it is open. As in
0.4.0: if another app already holds Ctrl+` or the volume keys as a
global shortcut, they do nothing here and App settings does not say
why, and neither can be changed yet. What turns up goes in
[GitHub issues](https://github.com/getstoop/desktop/issues); security
problems go through
[private reporting](https://github.com/getstoop/desktop/security/advisories/new).

The list below is every change merged since 0.6.0.

Changes since 0.6.0:

- Right-click menu on a server's page, with spelling corrections (e45a1b1)
- Right-click menu: Undo and Redo in a text field (bdc2d23)
- Tell server pages when the computer is in use (STOOP-588) (d4feeae)
- Switcher: ask servers for their name and icon when it opens (49d1d96)
- Switcher refresh: fetch the new icon, and let the newer answer win both ways (d7fd283)
- Linux: an AppImage registers itself for stoop:// links (6fa1459)
- A link to another server in the list opens in the app (091deac)
- Leave a link to the browser while a call is on in its server (43873a1)
- Voice signalling is not a page either (31a7dc4)
