Stoop Desktop 0.10.0 shows every server you have added in the title
strip, so a mention on a server you are not looking at is in plain sight.
Until now the strip named only the server in front, and the others
waited behind a switcher whose small red dot was easy to miss.

**Every server is a plate.** The strip shows each server's icon and name,
in the order of your list. Click a plate to bring that server to the
front; the + at the row's end adds one. The switcher is gone. The
shortcuts for the first nine servers are unchanged.

**What a plate shows.** A count is the server's alert total, the number
the dock and tray add up: its spaces' mentions and replies and its unread
direct messages, up to 99+. A server on the next Stoop release counts
each unread direct message, so the count is the red badges you see on
opening it; an older one counts each conversation once. A dot means unread messages and nothing
addressed to you. The server in front shows neither, as its own page
does. A server that cannot be reached, or that the app cannot use, is
shown in italics with a mark, and hovering it says why.

**A narrow window.** When the plates do not fit, quiet servers shrink to
their icon first, then servers with a count, the one in front last; past
that the row scrolls, keeping the server in front in view. A count or dot
moves to the icon's corner.

**Voice.** The server you are in a call on has a green ring around its
plate. The voice pill sits at the strip's right, beside the settings,
led by that server's icon, and its panel opens under it.

**Needs a server running Stoop 0.1.0 or newer**, unchanged. The bridge
goes to 9, which adds `setUnread`: a server whose web app sends it lights
the dot, and one that does not shows counts alone. A server reporting
bridge 9 asks older apps to update.

**Known issues.** The voice panel has no Leave button, and it stays open
when you switch server. The plates have been tried on macOS only: on
Windows and Linux, where the window buttons sit at the right, the voice
panel's place beside them has not been checked, nor has a row long enough
to scroll. Otherwise those of 0.9.0.

Changes since 0.9.0:

- Show every server as a plate in the strip (0bc7c3c)
- README: servers are switched from their plates (c29e803)
- Open the voice popover under the pill (abd805c)
