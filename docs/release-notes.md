Stoop Desktop 0.8.0 lets you say what you are sharing when you share
your screen in a voice room, so a game goes out smooth and a document
goes out sharp.

**What are you sharing?** The screen picker has a new choice under the
screens and windows:

- **Documents and text**, for docs, code, slides and websites. Small
  text stays sharp and readable: the sharpest picture, at 15 frames a
  second. This is how every share went out before.
- **Games and video**, for anything that moves. Motion stays smooth and
  fine text is a little softer: 30 frames a second, at up to 1080p.

The app remembers the last one you picked and starts there next time.
The choice holds for the share it was made for; stop and share again to
change it. It is yours alone: nothing changes for the people watching.
A screen recording made in the message box goes out as before whichever
is picked.

**Needs a server running Stoop 0.29.0 or newer for the choice to take
effect.** This is bridge 8. On an older server the picker still shows
the choice, and the share goes out as it always did, as Documents and
text. The app still opens any server running Stoop 0.1.0 or newer. The
bridge moves from 7 to 8.

**Stoop 0.29.0 also changes the voice room around the picker**, in this
app as in a browser: the room's chat moves to the side panel, the
camera and microphone buttons gain menus with a camera preview and a
microphone test, and the volume panel chooses which speakers or
headphones the call plays through. None of that needs this release;
the server's own notes have the details.

**Updates.** An app on 0.2.x or newer finds this release on its own,
within hours of it being published or at once from App settings →
About → Check now, and offers a restart in the title strip, the tray
and About.

**Known issues.** On Linux under Wayland the system's own picker is
used, which has no such choice, so a share there is always Documents
and text. The choice cannot be changed while a share is running. How
large and how smooth a Games and video share comes out has not been
measured on every platform. As in 0.7.0: a link opened in another
server reloads that server's page, so an upload in flight there is
lost; drafts survive. The AppImage's link entry stays behind when the
AppImage is deleted, and an AppImage kept under a path containing `%`
does not receive links. Use of the computer has not been checked on
Linux under Wayland, where the other devices may not go quiet. App
settings → Servers still does not redraw when a server's name or icon
changes while it is open. As in 0.4.0: if another app already holds
Ctrl+` or the volume keys as a global shortcut, they do nothing here
and App settings does not say why, and neither can be changed yet. What
turns up goes in
[GitHub issues](https://github.com/getstoop/desktop/issues); security
problems go through
[private reporting](https://github.com/getstoop/desktop/security/advisories/new).

The list below is every change merged since 0.7.0.

Changes since 0.7.0:

- Screen picker: choose Detail or Motion, and tell the page (bridge 8) (9744b0c)
- Screen picker: replace the mode chips with two labelled cards (7fb499a)
