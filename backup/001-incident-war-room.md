# Spec 001: Incident War Room

Status: Draft v1.1 (assumptions marked **[A]**, open questions marked **[Q]**)

## 1. Problem
When production goes down, engineers must (1) coordinate people, (2) understand what is broken,
(3) communicate updates, (4) track actions, (5) document what happened. Today this is scattered
across Slack threads, calls and memory, so ownership is unclear, stakeholders are left guessing,
and postmortems are reconstructed from memory days later.

## 2. Product goal
One page per incident that is the single source of truth from declaration to postmortem.
Success = a responder can declare an incident in under 30 seconds, and a postmortem draft exists
the moment the incident is resolved with no manual reconstruction.

## 3. Personas
- **Incident Commander (IC)**: owns the incident, decides severity, resolves.
- **Responder**: investigates and executes actions.
- **Comms Lead**: sends stakeholder updates. **[A]** may be the same person as IC.
- **Stakeholder**: read-only, wants current status and next update time.

## 4. Scope (v1)
In: declare, roles, impact/affected services, timeline, status updates, action items, resolve, postmortem draft.
Out (non-goals): paging/alerting integrations, real Slack/email sending, auth/SSO, multi-tenant,
metrics ingestion. **[A]** Notifications are simulated by a copy-ready update draft.

## 5. User stories and acceptance criteria

### US-1 Declare an incident (coordinate people)
- AC1.1 Declare requires title, severity (SEV1-SEV3), affected service. Missing fields return 400 with field errors.
- AC1.2 New incident starts in state `investigating`; a timeline entry "Incident declared" is auto-created.
- AC1.3 IC, Comms Lead and Scribe roles can be assigned and reassigned; each change is a timeline entry.

### US-2 Understand what is broken
- AC2.1 Incident holds affected services, customer impact text and current hypothesis; edits are timeline entries.
- AC2.2 Incident status moves only: investigating -> identified -> monitoring -> resolved. Invalid transitions return 409.
- AC2.3 Severity can be raised or lowered; change is logged with who and when.

### US-3 Communicate
- AC3.1 Comms Lead posts a status update (text + status). It is stored, timestamped and shown newest first.
- AC3.2 System generates a copy-ready stakeholder draft from current state (severity, impact, status, last action, next update time).
- AC3.3 Next-update-due countdown is derived from severity: SEV1 15 min, SEV2 30 min, SEV3 60 min. Shown as overdue when passed and incident not resolved.

### US-4 Track actions
- AC4.1 Action item has title, owner, status (open|done), optional due. Title and owner required.
- AC4.2 Completing an action adds a timeline entry.
- AC4.3 Resolve is allowed with open actions; they are carried into the postmortem as follow-ups.

### US-5 Document
- AC5.1 Timeline is append-only; no edit or delete endpoint exists.
- AC5.2 Resolving sets `resolvedAt` and exposes a postmortem draft (markdown) with: summary, impact, duration, timeline, actions, blank root-cause and lessons sections.
- AC5.3 **Decision (resolves former [Q]).** A resolved incident is a closed record. It still accepts only the work that happens after resolution:
  - Accepted: timeline notes, completing an existing action, adding a new action item (follow-ups are carried into the postmortem, AC4.3).
  - Rejected with 409 and no partial change: status updates, role changes, and edits to severity, impact or hypothesis (changing them would rewrite what the postmortem reports). Status transitions are already rejected by AC2.2.
  - A PATCH on a resolved incident is rejected as a whole if it contains any of those fields.

### US-6 Stakeholder read-only view (added in v1.1)
Stakeholders get a link they can open without being able to change anything.
- AC6.1 `GET /view/:id` serves a read-only HTML page for that incident. Unknown or malformed id returns 404. Any non-GET/HEAD method on `/view/...` returns 405.
- AC6.2 The page is fed by `GET /api/incidents/:id/stakeholder` (404 if unknown). It returns only: id, title, severity, status, service[], impact, comms (name of Comms Lead), createdAt, resolvedAt, nextUpdateDue, overdue, and updates[] newest first (at, status, text).
- AC6.3 The stakeholder payload never includes timeline, notes, hypothesis, actions, `roles.ic`/`roles.scribe`, or update `actor`. **[A]** These are internal working detail; stakeholders see only what the Comms Lead chose to publish.
- AC6.4 The page has no forms, buttons or inputs. It shows next-update-due (or overdue, or resolved time) per AC3.3 and refreshes every 30 s. **[A]** Polling, not push.
- AC6.5 The page escapes all interpolated values (SEC-7) and carries the security headers.
- **[Q]** The view URL is protected only by the 8-char incident id, with no auth (see the auth [Q] below). Decide before any non-local deployment.

### Security requirements (added after security review)
- SEC-1 Static files are served only from `public/`: traversal (`..`, encoded, backslash, NUL, `:`), directories and non-GET/HEAD methods are refused (404/405), never a crash.
- SEC-2 Request bodies must be a JSON object (else 400); malformed JSON is 400; unexpected server faults return a generic 500 and never crash the process or leak internal messages.
- SEC-3 Request bodies over 64 KiB are rejected with 413.
- SEC-4 Any string field over 2000 chars, or array over 50 items, is rejected with 400. Prototype keys (`constructor`, `__proto__`) are never treated as valid values.
- SEC-5 State-changing API requests must send `Content-Type: application/json` (else 415), which blocks cross-site form CSRF. No CORS headers are sent.
- SEC-6 Persisted records that fail validation at load are quarantined (not served, not deleted). Saves replace the data file atomically (temp file + rename) so a crash cannot leave a half-written file.
- SEC-7 The UI escapes all interpolated values, including quotes, so stored input cannot break out of HTML attributes. Responses carry CSP, nosniff and frame-deny headers.
- **[Q]** The API has no authentication and listens on all interfaces; `actor` is self-declared. Out of scope for v1; decide before any non-local deployment.

## 6. Data model
Incident { id, title, severity, service[], impact, hypothesis, status, roles{ic,comms,scribe}, createdAt, resolvedAt,
  timeline[ {at, actor, type, text} ], updates[ {at, actor, status, text} ], actions[ {id, title, owner, status, due} ] }

## 7. API
POST /api/incidents · GET /api/incidents · GET /api/incidents/:id
PATCH /api/incidents/:id (severity, impact, hypothesis, roles)
POST /api/incidents/:id/status · /updates · /notes · /actions · POST /actions/:aid/done
GET /api/incidents/:id/draft-update · GET /api/incidents/:id/postmortem
GET /api/incidents/:id/stakeholder (AC6.2) · GET /view/:id (HTML page, AC6.1)

## 8. Quality bars
Zero dependencies (Node built-ins only), JSON-file persistence, server-side validation, all times ISO-8601 UTC.

## 9. Verification
Each AC maps to a check in `test/smoke.mjs`. Nothing is claimed done unless that script passes.
