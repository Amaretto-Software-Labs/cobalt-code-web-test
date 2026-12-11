# Issue #50 QA verification evidence

PR [#51](https://github.com/Amaretto-Software-Labs/cobalt-code-web-test/pull/51)
uses `cobalt/qa-workstream-issue-50-20261211` and targets only
`qa/workstream-delivery-20261211`. This note records supplied independent
validation of **37cb0c47a8e8d503cffcb93d546b16363b1665f2**; its author read the
attachments and verified their checksums, but did not execute those validations
or provide independent review approval.

## Evidence for that revision

- `issue51-test-all.txt`: 63/63 unit tests and 10/10 real PostgreSQL integration
  tests passed. The separate test authority reports a brand-new isolated PG17
  cluster with a private Unix socket, never an existing database.
  SHA256: `e72e199d4659d48cf1aa69f84afff8ea08f4b9fc4d68a83e797542aa28bf0f82`.
- `issue51-browser-proof.json`: identifies the exact revision and production
  build ID `CpsQJN50Ph3YbxVqEVOmr`. Independent Chromium checks confirm exact
  `Search notes` textbox name and unchanged placeholder, case-insensitive trimmed
  title/body matching, no-match feedback, and restoration by both Clear search
  and manual keyboard clearing. The separate production Next.js 16.3 build used
  another fresh isolated PG17 fixture with additive setup and two notes created
  through the ordinary API.
  SHA256: `1df1bafec49be0e7b53c701baaad972b1d3ba2cb58f02d863910b4c994c49016`.
- `issue51-preview-filtered.png`: `COFFEE` leaves only Shopping list, whose body
  is Ground coffee and plant milk. `issue51-preview-restored.png`: empty search
  shows the Search notes placeholder and both Shopping list and Workspace alpha.
  Screenshots corroborate visible behavior; the JSON records accessibility checks.
- [Native QA run 48841605911](https://github.com/Amaretto-Software-Labs/cobalt-code-web-test/actions/runs/48841605911)
  succeeded on the exact revision above, confirmed through GitHub.

The named attachments remain external evidence; raw logs, local fixture paths,
credentials and binary screenshots are not included in this repository.

## Repeatable isolated verification checklist

1. Record `git rev-parse HEAD` in each evidence record. Read `AGENTS.md`,
   `.cobalt/README.md` and the installed Next.js guides. Use locked dependencies
   (`npm ci`) in the verification fixture when needed.
2. The separate test authority must provision a **new PG17 cluster**, fresh data
   directory and private socket directory outside the checkout, with TCP disabled
   (`listen_addresses=''`). Create a dedicated empty test database. Set
   `DATABASE_URL` only to that private socket/database and verify the connection's
   server version, data directory and database before running `npm run test:all`.
   Never point this suite at an existing or shared database: it removes its own
   temporary schemas. This checklist is not authorization to run destructive
   operations; execution belongs to the separately authorized isolated test fixture.
   Capture the full result and checksum externally; retain the fixture without
   manual database cleanup.
3. Provision a separate fresh PG17 browser fixture with additive-only setup.
   Configure `DATABASE_URL` and local authentication variables per the setup guide
   without committing values. Run `npm run db:migrate`, `npm run db:check`,
   `npm run lint`, and `npm run build`. Start production with
   `cobaltcode-service start application 3000 -- npm run preview`; check service
   status/logs and HTTP responses, then register/refresh the Cobalt preview.
4. Add Workspace alpha / Pilot plan and milestones, then Shopping list / Ground
   coffee and plant milk through the normal authenticated API. In Chromium,
   select `getByRole('textbox', { name: /^Search notes$/ })`; confirm placeholder
   `Search notes` when empty and populated. Enter `  wOrKsPaCe  ` and `COFFEE`
   to prove title/body matching and exclusion of the other note. Enter a unique
   nonmatch and verify no-match feedback. Click Clear search, then separately
   filter and clear by keyboard; each must restore both notes in newest-first
   order. Recheck the exact textbox name after clearing. Capture JSON and filtered/
   restored screenshots with revision and production build ID, without deleting notes.

Exact validation will be repeated on the new docs-only head; the evidence above
must not be represented as a completed run on that future revision. No application,
test or workflow behavior changes here. The QA-only retry marker remains confined
to the approved QA scope; this note performs or authorizes no merge or deployment.
