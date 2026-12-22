Stoop Desktop 0.9.0 opens servers that sit behind a Cloudflare check.
Until now, a server whose host asked the visitor to prove they are not a
bot worked in a browser and failed in the app, which said "That address
answered, but not as a Stoop server."

**Adding such a server.** The check appears where the add page is, under
a line naming the host that is asking. Pass it and the add page comes
back with the server to confirm, as for any other server. Choose Add a
server… again to go back to the address without finishing the check. A
check that ends without letting the app in says "That address didn't let
the app through."

**A server already in your list.** When its host asks, the check shows in
the server's own view, as it would in a browser, and the app carries on
once it is passed. If the host asks again while the app is open, the view
is loaded once more so the check can show; never during a call, where it
waits until the call has ended.

**The user agent names Electron again.** It ended with
`Stoop-Desktop/<version>` and still does, but it no longer claims to be
plain Chrome: a host that checks its visitors refuses an app that says it
is one thing and looks like another. Sign-in with an identity provider is
unaffected, as it goes through the system browser.

**Needs a server running Stoop 0.1.0 or newer**, unchanged. The bridge
stays at 8.

**Known issues.** After a server behind a check is added, the check shows
a second time in the server's own view. An address that redirects to
another one (`http://` to `https://`, for example) and is also behind a
check cannot be added; type the address it leads to. Changing the address
while it is being looked up can still bring up the check for the address
before the change. The check has been tried against Cloudflare on macOS
only, and not with a screen reader. Otherwise those of 0.8.2.

Changes since 0.8.2:

- Keep Electron in the user agent (83431c2)
- Meet a challenge in the server's own view (b921023)
- Send the challenge's clearance with the server check (dd090d8)
- Bring a challenge up under an app that is already open (c55c34b)
- Pass a challenge while adding a server (5204a2b)
- Hold the add page's challenge view to its bounds (297cc87)
- Say on the add page that a challenge is up, and when it was not passed (23f5641)
