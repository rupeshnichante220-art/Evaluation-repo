# Incident War Room: steering for Claude

## Workflow (spec-driven)
1. `specs/001-incident-war-room.md` is the source of truth. Change the spec first, then the code.
2. Every behaviour must trace to an acceptance criterion (AC id). Cite AC ids in code comments and tests.
3. Do not add features outside the spec's Scope. Put new ideas under "Open questions" in the spec.
4. Do not claim a feature works unless `node test/smoke.mjs` passes for it.

## Constraints
- Node 22 built-ins only. No npm dependencies. JSON file storage in `data/`.
- Validate on the server; the UI is never trusted.
- Timeline is append-only. Never add edit/delete for timeline entries.
- Label items Assumption / Open question when the spec is silent. Do not silently invent behaviour.

## Skills
- `.claude/skills/postmortem-writer`: turns a resolved incident into a blameless postmortem.

## Run
`node server.js` then open http://localhost:4000 · test: `node test/smoke.mjs` (server running)
