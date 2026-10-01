# apps/web

Reserved for the frontend, which another team owns. Nothing here is built yet.

When it lands, it should take its request and response types from
`@residencia/contracts` (add `"@residencia/contracts": "workspace:*"` to its
`package.json`) rather than redeclaring them, so the API and the client cannot
drift apart. See the repository README for the session, CSRF and error
contracts every request follows.
