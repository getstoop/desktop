Stoop Desktop 0.8.1 gives the add-a-server page the layout of the web
app's front door, and opens that same page for a link to a server you
have not added yet. Nothing else changes from 0.8.0.

**Add a server.** The page is now two panes. At the left stand the
app's mark and name until an address is checked; then the server's
icon, name, description and address take their place. The form is on a
panel at the right, and Cancel is a quiet link under Add. In a narrow,
zoomed-in window the two panes stack. A screen reader hears what was
found.

**A link to a server you have not added.** It used to open a page with
a sentence of its own ("A link asks to open…"). It now opens the same
add-a-server page with the address filled in. After you add the server,
the app still goes where the link pointed.

**Needs a server running Stoop 0.1.0 or newer**, unchanged. The bridge
stays at 8.

**Updates.** An app on 0.2.x or newer finds this release on its own,
within hours of it being published or at once from App settings →
About → Check now, and offers a restart in the title strip, the tray
and About.

**Known issues.** The new page has not been tried with a screen reader.
As in 0.8.0: on Linux under Wayland the system's own screen picker is
used, which has no choice of what you are sharing, so a share there is
always Documents and text, and the choice cannot be changed while a
share is running. A link opened in another server reloads that server's
page, so an upload in flight there is lost; drafts survive. The
AppImage's link entry stays behind when the AppImage is deleted, and an
AppImage kept under a path containing `%` does not receive links. Use
of the computer has not been checked on Linux under Wayland, where the
other devices may not go quiet. App settings → Servers still does not
redraw when a server's name or icon changes while it is open. If
another app already holds Ctrl+` or the volume keys as a global
shortcut, they do nothing here and App settings does not say why, and
neither can be changed yet. What turns up goes in
[GitHub issues](https://github.com/getstoop/desktop/issues); security
problems go through
[private reporting](https://github.com/getstoop/desktop/security/advisories/new).

The list below is every change merged since 0.8.0.

Changes since 0.8.0:

- Add page: the front door layout, and one page for links and typing (116459f)
- Add page: announce a found server, not the way back (2a3f3d2)
- Add page: stack the panes in a narrow window (afc751c)
