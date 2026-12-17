# Spec 001: Incident War Room

Status: Draft v1.2 (assumptions marked **[A]**, open questions marked **[Q]**, confirmed decisions marked **[D]**)

Changelog v1.2 (decisions D1-D5, see 5.1; spec and tests updated, server not yet changed):
status vs updates independence, due-clock definition, `impactStartedAt`, local-only trust model,
roles as labels, explicit deferred list.
Review pass (spec only, no behaviour invented): resolved spec/code/test conflicts, made vague criteria
testable, added missing ACs for existing endpoints, added need-traceability, corrected the verification claim (section 10).

## 1. Problem
When production goes down, engineers must (1) coordinate people, (2) understand what is broken,
(3) communicate updates, (4) track actions, (5) document what happened. Today this is scattered
across Slack threads, calls and memory, so ownership is unclear, stakeholders are left guessing,
and postmortems are reconstructed from memory days later.

## 2. Product goal
One page per incident that is the single source of truth from declaration to postmortem.
Success targets:
- Declaring is fast: only three fields are required (title, severity, service), see AC1.1. The "under 30 seconds" figure is a design target, not timed by any test.
- A postmortem draft exists the moment the incident is resolved, built from the stored timeline and actions with no manual reconstruction. Testable via AC5.2.

## 3. Personas
- **Incident Commander (IC)**: owns the incident, decides severity, resolves.
- **Responder**: investigates and executes actions.
- **Comms Lead**: sends stakeholder updates. **[A]** may be the same person as IC.
- **Stakeholder**: read-only, wants current status and next update time.

**Scribe** appears as a role label in AC1.3 and the data model but is not in the problem statement and has no behaviour of its own. **[A]** It is kept as a label only (see 4.2).

## 4. Scope (v1)
In: declare, roles, impact/affected services, timeline, stakeholder updates, action items, resolve, postmortem draft.
Out (non-goals): paging/alerting integrations, real Slack/email sending, auth/SSO, multi-tenant,
metrics ingestion. **[A]** Notifications are simulated by a copy-ready update draft.

### 4.1 Trust model **[D]**
v1 is a single-machine, local demo. The server binds to `127.0.0.1` only. Shared or networked use is
out of scope and requires authentication, to be decided and specified before any deployment.
**[D]** Roles (IC, Comms Lead, Scribe) are labels only. The server does not enforce who may do what,
and `actor` is a trusted free-text name. Role enforcement is deferred together with auth, because
without authentication anyone could claim to be the IC.

### 4.2 Deferred (not built in v1, kept visible)
- Reopening a resolved incident, a false-alarm/cancelled outcome, and a "related incident" link.
- Saved, append-only postmortem section (root cause, lessons). v1 postmortem is a generated, copy-out draft.
- Authentication, role enforcement, and any networked deployment.
- Editing affected services after declare; filtering and pagination of the incident list; reopening a completed action.
- Service catalog (services stay free text), SEV4 or a configurable scale, Scribe as a formal persona.
- Editing or reassigning action items; push-based live refresh for responders; pagination, retention, display timezone.
- Real Slack/email delivery.

## 5. User stories and acceptance criteria
Traceability: each story maps to one of the five needs in section 1. US-6 maps to "stakeholders are
left guessing" (communicate). SEC-1 to SEC-8 do not come from the problem statement; they come from the
CLAUDE.md constraint "validate on the server, the UI is never trusted" and the security review.

### US-1 Declare an incident (coordinate people)
- AC1.1 Declare requires title, severity (SEV1-SEV3) and at least one affected service. Missing or invalid fields return 400 with a per-field error map. A `service` given as a comma-separated string is split into a list and blank entries are dropped, so `,` alone is rejected. **[A]** `impact` and `ic` are optional.
- AC1.2 New incident starts in state `investigating`; a timeline entry of type `declared` is auto-created.
- AC1.3 IC, Comms Lead and Scribe roles can be assigned and reassigned; each change is a timeline entry.
- AC1.4 **[D]** Declare accepts an optional `impactStartedAt`. If omitted it defaults to `createdAt`. **[A]** It must be an ISO-8601 UTC string (ending in `Z`) not later than the server's current time, else 400 with a `impactStartedAt` field error; it is set at declare only and is not editable.
- AC1.5 `GET /api/incidents` lists all incidents, most recently declared first, each with `nextUpdateDue` and `overdue` (AC3.3). `GET /api/incidents/:id` returns one incident; an unknown id returns 404. **[A]** No filtering or pagination in v1 (4.2).

### US-2 Understand what is broken
- AC2.1 Incident holds affected services (set at declare), customer impact text and current hypothesis. Impact and hypothesis can be edited through PATCH; an edit that changes the value adds a timeline entry (type `impact` or `hypothesis`). **[A]** An edit that does not change the value adds no entry. Affected services are not editable in v1 (deferred, 4.2).
- AC2.2 Incident status allows only these transitions: investigating -> identified; identified -> monitoring or resolved; monitoring -> resolved. Any other value or move (backward, investigating -> resolved, anything out of resolved) returns 409 and changes nothing; a missing status returns 400. Each transition adds a timeline entry (type `status`); moving to `resolved` sets `resolvedAt`. **[A]** `monitoring` may be skipped (identified -> resolved), because the existing smoke flows rely on it. See Q8.
- AC2.3 Severity (SEV1-SEV3) can be raised or lowered through PATCH; an invalid value returns 400. A change adds a timeline entry (type `severity`) recording the `actor` and the time. **[A]** Setting the same severity adds no entry.
- AC2.4 A free-text note can be added to the timeline at any time, including after resolve (AC5.3). `text` is required (else 400); it is stored as a timeline entry of type `note` with actor and time.

### US-3 Communicate
- AC3.1 Comms Lead posts a stakeholder update (`text` required). It is stored with timestamp, actor and the incident status at that moment, and also adds a timeline entry (type `update`). The incident API returns updates in chronological order; the stakeholder payload (AC6.2) and the responder UI show them newest first. Terminology: "update" means this stakeholder post; "status" means the incident state of AC2.2. **[D]** An update never changes the incident status: `/status` is the only way to change state. The server sets the recorded status. **[A]** A `status` field in the request body is ignored, not rejected.
- AC3.2 System generates a plain-text, copy-ready stakeholder draft from current state. It must contain: `[severity] title`, status, affected services, impact (or "Under assessment" if empty), hypothesis (or "Investigating"), last action (the most recent action-type timeline entry, or "none yet"), open actions with owners (or "none"), and next update time (or "n/a (resolved)"). Generating a draft changes nothing and is not an update.
- AC3.3 Next-update-due is derived from severity: SEV1 15 min, SEV2 30 min, SEV3 60 min. The API returns `nextUpdateDue` (ISO-8601) and `overdue`, which is true only when the current time is later than `nextUpdateDue` and the incident is not resolved. **[D]** Due-clock rule: the clock starts at the time of the most recent stakeholder update, or at `createdAt` if there is none. A severity change (AC2.3) resets the clock to the time of the change, using the new severity's interval. **[A]** When both an update and a severity change exist, the later of the two start times applies. Resolving stops the clock: `nextUpdateDue` is null and `overdue` is false. **[A]** Moving between `investigating`, `identified` and `monitoring` does not reset the clock.

### US-4 Track actions
- AC4.1 Action item has title, owner, status (open|done), optional due. Title and owner required (else 400). Actions can be added in any state, including resolved (AC5.3). **[A]** `owner` and `due` are free text and are not validated; there is no overdue-action logic in v1.
- AC4.2 Completing an action adds a timeline entry (`Action done: <title>`). **[A]** Completing an action that is already done returns 409 and adds no entry; an unknown action id returns 404. Completion is one-way; reopening is deferred (4.2).
- AC4.3 Resolve is allowed with open actions; they are carried into the postmortem as follow-ups.

### US-5 Document
- AC5.1 Timeline is append-only: no route exists to edit or delete a timeline entry (`DELETE /api/incidents/:id/timeline/:n` returns 404).
- AC5.2 Resolving sets `resolvedAt`. From that moment `GET /api/incidents/:id/postmortem` returns a markdown draft containing: summary, impact, duration, every timeline entry, every action (open or done, AC4.3), and blank root-cause, what-went-well and what-went-poorly sections. Before resolve it returns 409. **[D]** Duration is `resolvedAt` minus `impactStartedAt` (AC1.4). The draft is generated and read-only; root cause and lessons are filled in outside the system (saving them is deferred, see 4.2).
- AC5.3 **Decision (resolves former [Q]).** A resolved incident is a closed record. It still accepts only the work that happens after resolution:
  - Accepted: timeline notes, completing an existing action, adding a new action item (follow-ups are carried into the postmortem, AC4.3).
  - Rejected with 409 and no partial change: stakeholder updates (AC3.1), role changes, and edits to severity, impact or hypothesis (changing them would rewrite what the postmortem reports). Status transitions are already rejected by AC2.2.
  - A PATCH on a resolved incident is rejected as a whole if it contains any of those fields.

### US-6 Stakeholder read-only view (added in v1.1)
Stakeholders get a link they can open without being able to change anything.
- AC6.1 `GET /view/:id` serves a read-only HTML page for that incident. Unknown or malformed id returns 404. Any non-GET/HEAD method on `/view/...` returns 405.
- AC6.2 The page is fed by `GET /api/incidents/:id/stakeholder` (404 if unknown). It returns only: id, title, severity, status, service[], impact, comms (name of Comms Lead), createdAt, resolvedAt, nextUpdateDue, overdue, and updates[] newest first (at, status, text).
- AC6.3 The stakeholder payload never includes timeline, notes, hypothesis, actions, `roles.ic`/`roles.scribe`, or update `actor`. **[A]** Stakeholders see the incident's header fields (title, severity, status, services, impact, Comms Lead name) and the updates the Comms Lead published; everything else is internal working detail.
- AC6.4 The page has no forms, buttons or inputs. It shows next-update-due (or overdue, or resolved time) per AC3.3 and re-fetches the payload every 30 s. **[A]** Polling, not push. The 30 s interval is a design value, not covered by `smoke.mjs` (section 10).
- AC6.5 The page escapes all interpolated values (SEC-7) and carries the security headers.
- **[D]** The view URL is protected only by the 8-char incident id. This is accepted for v1 because the server is local-only (4.1). Revisit before any networked deployment.

### Security requirements (SEC-1 to SEC-8)
- SEC-1 Static files are served only from `public/`: traversal (`..`, encoded, backslash, NUL, `:`), directories and non-GET/HEAD methods are refused (404/405), never a crash.
- SEC-2 Request bodies must be a JSON object (else 400); malformed JSON is 400; unexpected server faults return a generic 500 and never crash the process or leak internal messages.
- SEC-3 Request bodies over 64 KiB are rejected with 413.
- SEC-4 Any string field over 2000 chars, or array over 50 items, is rejected with 400. Prototype keys (`constructor`, `__proto__`) are never treated as valid values.
- SEC-5 State-changing API requests must send `Content-Type: application/json` (else 415), which blocks cross-site form CSRF. No CORS headers are sent.
- SEC-6 Persisted records that fail validation at load are quarantined (not served, not deleted). Saves replace the data file atomically (temp file + rename) so a crash cannot leave a half-written file.
- SEC-7 The UI escapes all interpolated values, including quotes, so stored input cannot break out of HTML attributes. Responses carry CSP, nosniff and frame-deny headers.
- SEC-8 **[D]** The server listens on `127.0.0.1` only. The API has no authentication and `actor` is self-declared; this is acceptable only because of that binding. Networked use requires authentication first (4.1, 4.2).

### 5.1 Decisions log
| # | Date | Decision | Affects |
|---|---|---|---|
| D1 | 2026-12-17 | Stakeholder updates are independent of incident status; `/status` is the only way to change state. An update records the status current when posted. The due clock runs from the last update (or `createdAt`), resets on severity change, stops on resolve. | AC3.1, AC3.3 |
| D2 | 2026-12-17 | No reopen and no cancelled/false-alarm outcome in v1. A resolved incident stays closed. Reopen, cancelled and "related incident" are deferred. | AC5.3, 4.2 |
| D3 | 2026-12-17 | Postmortem stays a generated, read-only, copy-out draft. A saved append-only postmortem section is deferred. Optional `impactStartedAt` is added (defaults to `createdAt`); duration is computed from it. | AC1.4, AC5.2, 4.2 |
| D4 | 2026-12-17 | v1 is a local, single-machine demo. Server binds to `127.0.0.1`. Networked use requires authentication, decided before any deployment. Closes the 8-char-id and no-auth questions for v1. | 4.1, SEC-8, AC6 |
| D5 | 2026-12-17 | Roles are labels only; `actor` is a trusted free-text name. Role enforcement is deferred together with auth. | 4.1, 4.2 |

## 6. Data model
Incident { id, title, severity, service[], impact, hypothesis, status, roles{ic,comms,scribe}, createdAt, impactStartedAt, resolvedAt,
  timeline[ {at, actor, type, text} ], updates[ {at, actor, status, text} ], actions[ {id, title, owner, status, due} ] }
Timeline `type` values: declared, severity, impact, hypothesis, role, status, update, note, action.
`updates[].status` is the incident status when the update was posted (AC3.1). `actor` is free text (4.1).

## 7. API
POST /api/incidents · GET /api/incidents · GET /api/incidents/:id
PATCH /api/incidents/:id (severity, impact, hypothesis, roles)
POST /api/incidents/:id/status · /updates · /notes · /actions · POST /actions/:aid/done
GET /api/incidents/:id/draft-update · GET /api/incidents/:id/postmortem
GET /api/incidents/:id/stakeholder (AC6.2) · GET /view/:id (HTML page, AC6.1)
Request fields: declare `title, severity, service, impact?, ic?, impactStartedAt?`; status `status`; updates and notes `text`;
actions `title, owner, due?`; PATCH `severity?, impact?, hypothesis?, roles?{ic,comms,scribe}`. All writes accept an optional `actor`.
Errors: 400 validation (with `fields` map), 404 unknown id or route, 405 wrong method on static or `/view`, 409 state conflict, 413 body too large, 415 wrong content type.

## 8. Quality bars
Zero dependencies (Node built-ins only), JSON-file persistence, server-side validation, all times ISO-8601 UTC.

## 9. Open questions
Not decided. Per CLAUDE.md, none of these is built until it is answered here first.
- ~~Q1 Service wording~~ closed in the review pass: AC1.1 now says "at least one affected service" (wording only).
- **[Q2] IC at declare.** AC1.1 records `ic` as optional **[A]**, matching the code. Confirm, or require it / default it to the declarer. **Recommendation:** keep it optional so declare stays at three required fields (section 2).
- **[Q3] Several roles, one person.** **[A]** One person may hold more than one role (already assumed for IC and Comms Lead). Confirm it also applies to Scribe.
- **[Q4] Concurrent editors.** Two responders writing at once get last-write-wins on one JSON file, with no conflict detection. Acceptable for a single-machine demo (4.1)? **Recommendation:** yes for v1; revisit with any networked use.
- **[Q5] Action owner.** `owner` is free text and is not checked against the named roles. **Recommendation:** keep free text for v1; editing and reassigning actions is deferred (4.2).
- **[Q6] Blameless postmortem.** The generated timeline lists named actors, which sits awkwardly with a blameless review. **Recommendation:** leave names in the data and keep the prose blameless; decide whether the draft should omit them.
- **[Q7] Who is responding?** The problem names "coordinate people", but the only people recorded are the three role labels and action owners. There is no responder list. **Recommendation:** no roster in v1; derive "who is involved" from action owners and timeline actors, and decide after real use.
- **[Q8] Is `monitoring` mandatory?** AC2.2 allows identified -> resolved because the smoke flows rely on it, but the earlier wording implied a strict chain. **Recommendation:** keep it skippable. `server.js` line 25 has a comment pointing to a "spec open question" that did not exist; this is that question.
- **Closed and deferred, not open:** reopen, cancelled outcome, saved postmortem, auth and role enforcement (4.2, D2 to D5).

## 10. Verification
Each AC should map to a check in `test/smoke.mjs`. Nothing is claimed done unless that script passes.
This is a target, not a current fact. Coverage gaps found in the review pass (no check yet):
- AC1.1 optional `impact`/`ic`; AC1.5 unknown id on `GET /api/incidents/:id` (only the stakeholder 404 is tested).
- AC2.1 impact/hypothesis edit entries and no-change edits; AC2.4 note on an unresolved incident (only the resolved case is tested).
- AC3.1 update ordering; AC3.2 empty-field fallbacks.
- AC4.2 duplicate completion (409) and unknown action (404); AC5.2 postmortem before resolve (409).
- AC6.4 the 30 s refresh; SEC-2 generic 500 on unexpected faults; SEC-6 quarantine and atomic save.
As of the last run, the checks for AC1.4, the AC3.3 severity-change reset, the AC5.2 duration and SEC-8 exist but fail, because `server.js` does not implement them yet.
