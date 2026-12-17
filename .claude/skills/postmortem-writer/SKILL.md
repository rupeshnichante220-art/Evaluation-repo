---
name: postmortem-writer
description: Write a blameless postmortem from an incident's timeline and actions. Use when an incident is resolved, or the user asks for a postmortem, RCA, or incident review.
---

# Postmortem writer

Input: incident JSON (from `GET /api/incidents/:id`) or its auto-generated draft (`/postmortem`).

## Steps
1. Read the timeline in order; compute time-to-identify and time-to-resolve from timeline entries.
2. Write sections: Summary (3 sentences max), Impact (who/what/how long), Timeline (UTC), Root cause,
   What went well, What went poorly, Follow-up actions (owner + due).
3. Blameless: describe systems and decisions, never blame individuals. Use roles, not names, for judgments.
4. Separate **facts from the timeline** from **inferences**. Mark inferences "Likely:". Never invent a root cause;
   if the timeline does not support one, write "Not yet determined" and list the open questions.
5. Every follow-up must have an owner. Carry over all open actions from the incident.

## Output
Markdown, under 1 page. End with "Open questions" list.
