Stoop Desktop 0.8.2 is a small fix to links. A link to a server's
`/hooks/…` address now opens in the app like any other link to that
server, instead of in the browser, as the server is removing incoming
webhooks. Nothing else changes from 0.8.1.

**Needs a server running Stoop 0.1.0 or newer**, unchanged. The bridge
stays at 8. Known issues are those of 0.8.1.

Changes since 0.8.1:

- Deep links: /hooks is no longer a server endpoint (b7827cc)
