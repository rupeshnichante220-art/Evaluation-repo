# Step-by-step plan: building Incident War Room with Claude Code

Rule for every session: one session = one phase. At the end of the session, type `/export` (the command
itself, not copy-paste) and save the file as `exports/sessN-<topic>.md`. Commit and push it before
starting the next session. Never combine sessions into one file.

## One-time setup
1. `cd incident-war-room` then `git init`, create the remote repo, `git remote add origin <url>`.
2. Create `exports/` folder. Commit CLAUDE.md, specs/, .claude/ as the first commit.
3. Start Claude Code in this folder so CLAUDE.md and the skill load automatically.

## Sessions

| Session | Goal | Prompt focus | Done when | Export |
|---|---|---|---|---|
| sess1 | Requirements and spec | "Analyse the problem, list ambiguities, ask me questions, then write specs/001 with personas, scope, non-goals, numbered acceptance criteria." Use plan mode. | Spec reviewed by you, open questions listed | `exports/sess1-spec.md` |
| sess2 | Steering and skills | "Create CLAUDE.md rules and a postmortem-writer skill." Test the skill on a sample incident. | CLAUDE.md and SKILL.md committed, skill triggers | `exports/sess2-steering-skill.md` |
| sess3 | Test-first | "Write test/smoke.mjs from the acceptance criteria only. Do not write the app." Run it, confirm all fail. | Tests exist and fail for the right reasons | `exports/sess3-tests.md` |
| sess4 | Backend | "Implement server.js until tests pass. Cite AC ids. No scope beyond the spec." | All smoke checks pass | `exports/sess4-backend.md` |
| sess5 | UI | "Build public/index.html against the API. Verify in the browser pane." | Declare, update, action, resolve, postmortem work in browser | `exports/sess5-ui.md` |
| sess6 | Review and hardening | `/code-review` and `/security-review`; fix findings; update spec for any change first. | Findings fixed, tests green | `exports/sess6-review.md` |
| sess7 | Spec v2 (optional) | Resolve open question on AC5.3, add one feature (e.g. Slack webhook) spec-first. | Spec, tests, code all updated | `exports/sess7-iteration.md` |

## Per-session routine
1. Start: "Read CLAUDE.md and specs/001. Today's goal: <phase>."
2. Steer: use plan mode for design, correct drift ("that is outside scope, add it to open questions").
3. Verify: run `node test/smoke.mjs`; do not accept "done" without evidence.
4. End: `/export`, move the file into `exports/`, then:
```
git add -A
git commit -m "sessN: <topic>"
git push
```

## Steering points to demonstrate (what is being evaluated)
- Spec before code, and spec changes before code changes.
- CLAUDE.md constraints enforced (no dependencies, append-only timeline).
- A skill that encodes a repeatable workflow.
- Tests tied to acceptance criteria; evidence before claims.
- Small, reviewed increments; one commit and one export per session.
