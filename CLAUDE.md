# Incident War Room: steering for Claude

## Workflow (spec-driven)
1. `specs/001-incident-war-room.md` is the source of truth. Change the spec first, then the code.
2. Every behaviour must trace to an acceptance criterion (AC id). Cite AC ids in code comments and tests.
3. Do not add features outside the spec's Scope. Put new ideas under "Open questions" in the spec.
4. Do not claim a feature works unless `node test/smoke.mjs` passes for it. Report failing checks as failing; a criterion that is specified but not implemented is "specified", not "done".
5. A changed requirement: update the spec first, record it in the spec's decisions log (5.1), then list the affected ACs, API, data model and tests before touching code. Update tests only for the changed criteria.
6. Items in the spec's Deferred list (4.2) are not built. Open questions stay unbuilt until answered in the spec.
7. Terminology: "update" is the Comms Lead's stakeholder post (AC3.1); "status" is the incident state (AC2.2). Do not mix them.

## Constraints
- Node 22 built-ins only. No npm dependencies. JSON file storage in `data/`.
- Validate on the server; the UI is never trusted.
- Timeline is append-only. Never add edit/delete for timeline entries.
- Label items Assumption / Open question when the spec is silent. Do not silently invent behaviour.
- v1 is a local demo: bind to `127.0.0.1`, no auth, roles are labels only (spec 4.1). Do not add auth or role checks without a spec change.

## Skills
- `.claude/skills/postmortem-writer`: turns a resolved incident into a blameless postmortem.

## Run
`node server.js` then open http://localhost:4000 · test: `node test/smoke.mjs` (server running)
