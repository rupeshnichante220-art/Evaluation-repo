// Incident War Room - implements specs/001-incident-war-room.md. Node built-ins only.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const DB = process.env.DB_FILE || path.join(__dir, 'data', 'incidents.json');
fs.mkdirSync(path.dirname(DB), { recursive: true });
let incidents = fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB, 'utf8')) : [];
const save = () => fs.writeFileSync(DB, JSON.stringify(incidents, null, 2));

const SEV = { SEV1: 15, SEV2: 30, SEV3: 60 }; // AC3.3 minutes between updates
const NEXT = { investigating: ['identified'], identified: ['monitoring', 'resolved'], monitoring: ['resolved'], resolved: [] }; // AC2.2 forward only (identified->resolved: see spec open question)
const validSev = (v) => typeof v === 'string' && Object.hasOwn(SEV, v); // AC1.1/AC2.3: reject 'constructor' etc.
const now = () => new Date().toISOString();
const err = (code, message, fields) => Object.assign(new Error(message), { code, fields });
const clean = (s) => (typeof s === 'string' ? s.trim() : '');

function log(inc, actor, type, text) { inc.timeline.push({ at: now(), actor: clean(actor) || 'unknown', type, text }); } // AC5.1 append-only
function get(id) { const i = incidents.find((x) => x.id === id); if (!i) throw err(404, 'Incident not found'); return i; }
function required(o, keys) {
  const f = {}; keys.forEach((k) => { if (!clean(o[k])) f[k] = 'required'; });
  if (Object.keys(f).length) throw err(400, 'Validation failed', f);
}
const view = (i) => {
  const last = i.updates.length ? i.updates[i.updates.length - 1].at : i.createdAt;
  const due = new Date(new Date(last).getTime() + SEV[i.severity] * 60000).toISOString();
  return { ...i, nextUpdateDue: i.status === 'resolved' ? null : due, overdue: i.status !== 'resolved' && Date.now() > Date.parse(due) };
};

function draft(i) { // AC3.2
  const v = view(i); const lastAct = [...i.timeline].reverse().find((t) => t.type === 'action'); const open = i.actions.filter((a) => a.status === 'open');
  return `[${i.severity}] ${i.title}\nStatus: ${i.status.toUpperCase()}\nAffected: ${i.service.join(', ')}\nImpact: ${i.impact || 'Under assessment'}\nCurrent understanding: ${i.hypothesis || 'Investigating'}\nLast action: ${lastAct ? lastAct.text : 'none yet'}\nIn progress: ${open.length ? open.map((a) => `${a.title} (${a.owner})`).join('; ') : 'none'}\nNext update by: ${v.nextUpdateDue ? v.nextUpdateDue : 'n/a (resolved)'}`;
}
function postmortem(i) { // AC5.2
  if (i.status !== 'resolved') throw err(409, 'Postmortem available after resolve');
  const mins = Math.round((Date.parse(i.resolvedAt) - Date.parse(i.createdAt)) / 60000);
  return `# Postmortem: ${i.title}\n\n**Severity:** ${i.severity}  **Duration:** ${mins} min  **Services:** ${i.service.join(', ')}\n**IC:** ${i.roles.ic || 'unassigned'}\n\n## Summary\n_TODO_\n\n## Impact\n${i.impact || '_TODO_'}\n\n## Timeline (UTC)\n${i.timeline.map((t) => `- ${t.at} [${t.type}] ${t.actor}: ${t.text}`).join('\n')}\n\n## Root cause\n_Not yet determined_ ${i.hypothesis ? `(last hypothesis: ${i.hypothesis})` : ''}\n\n## What went well\n_TODO_\n\n## What went poorly\n_TODO_\n\n## Follow-up actions\n${i.actions.map((a) => `- [${a.status === 'done' ? 'x' : ' '}] ${a.title} (owner: ${a.owner}${a.due ? ', due ' + a.due : ''})`).join('\n') || '_none_'}\n`;
}

const routes = [
  ['POST', /^\/api\/incidents$/, (b) => { // AC1.1, AC1.2
    required(b, ['title', 'severity']);
    const services = (Array.isArray(b.service) ? b.service : String(b.service ?? '').split(',')).map(clean).filter(Boolean);
    const f = {};
    if (!validSev(b.severity)) f.severity = 'must be SEV1, SEV2 or SEV3';
    if (!services.length) f.service = 'required';
    if (Object.keys(f).length) throw err(400, 'Validation failed', f);
    const inc = { id: crypto.randomUUID().slice(0, 8), title: clean(b.title), severity: b.severity, service: services, impact: clean(b.impact), hypothesis: '', status: 'investigating', roles: { ic: clean(b.ic), comms: '', scribe: '' }, createdAt: now(), resolvedAt: null, timeline: [], updates: [], actions: [] };
    log(inc, b.ic, 'declared', `Incident declared (${inc.severity}): ${inc.title}`);
    incidents.push(inc); save(); return [201, view(inc)];
  }],
  ['GET', /^\/api\/incidents$/, () => [200, incidents.map(view).reverse()]],
  ['GET', /^\/api\/incidents\/([\w-]+)$/, (b, m) => [200, view(get(m[1]))]],
  ['PATCH', /^\/api\/incidents\/([\w-]+)$/, (b, m) => { // AC1.3, AC2.1, AC2.3
    const i = get(m[1]); const who = b.actor;
    if (b.roles && i.status === 'resolved') throw err(409, 'Incident is resolved: roles locked'); // AC5.3 (check before any mutation)
    if (b.severity !== undefined) {
      if (!validSev(b.severity)) throw err(400, 'Validation failed', { severity: 'invalid' });
      if (b.severity !== i.severity) { log(i, who, 'severity', `Severity ${i.severity} -> ${b.severity}`); i.severity = b.severity; }
    }
    for (const k of ['impact', 'hypothesis']) if (b[k] !== undefined && clean(b[k]) !== i[k]) { i[k] = clean(b[k]); log(i, who, k, `${k} updated: ${i[k]}`); }
    if (b.roles) {
      if (i.status === 'resolved') throw err(409, 'Incident is resolved: roles locked'); // AC5.3
      for (const r of ['ic', 'comms', 'scribe']) if (b.roles[r] !== undefined && clean(b.roles[r]) !== i.roles[r]) { i.roles[r] = clean(b.roles[r]); log(i, who, 'role', `${r} set to ${i.roles[r] || 'unassigned'}`); }
    }
    save(); return [200, view(i)];
  }],
  ['POST', /^\/api\/incidents\/([\w-]+)\/status$/, (b, m) => { // AC2.2
    const i = get(m[1]); required(b, ['status']);
    if (!(NEXT[i.status] || []).includes(b.status)) throw err(409, `Invalid transition ${i.status} -> ${b.status}`);
    i.status = b.status; if (b.status === 'resolved') i.resolvedAt = now();
    log(i, b.actor, 'status', `Status -> ${b.status}`); save(); return [200, view(i)];
  }],
  ['POST', /^\/api\/incidents\/([\w-]+)\/updates$/, (b, m) => { // AC3.1
    const i = get(m[1]); required(b, ['text']);
    if (i.status === 'resolved') throw err(409, 'Incident is resolved'); // AC5.3
    i.updates.push({ at: now(), actor: clean(b.actor), status: i.status, text: clean(b.text) });
    log(i, b.actor, 'update', `Stakeholder update sent: ${clean(b.text)}`); save(); return [201, view(i)];
  }],
  ['POST', /^\/api\/incidents\/([\w-]+)\/notes$/, (b, m) => { const i = get(m[1]); required(b, ['text']); log(i, b.actor, 'note', clean(b.text)); save(); return [201, view(i)]; }],
  ['POST', /^\/api\/incidents\/([\w-]+)\/actions$/, (b, m) => { // AC4.1
    const i = get(m[1]); required(b, ['title', 'owner']);
    const a = { id: crypto.randomUUID().slice(0, 6), title: clean(b.title), owner: clean(b.owner), status: 'open', due: clean(b.due) || null };
    i.actions.push(a); log(i, b.actor, 'action', `Action added: ${a.title} (owner ${a.owner})`); save(); return [201, view(i)];
  }],
  ['POST', /^\/api\/incidents\/([\w-]+)\/actions\/([\w-]+)\/done$/, (b, m) => { // AC4.2
    const i = get(m[1]); const a = i.actions.find((x) => x.id === m[2]); if (!a) throw err(404, 'Action not found');
    if (a.status === 'done') throw err(409, 'Already done');
    a.status = 'done'; log(i, b.actor, 'action', `Action done: ${a.title}`); save(); return [200, view(i)];
  }],
  ['GET', /^\/api\/incidents\/([\w-]+)\/draft-update$/, (b, m) => [200, { text: draft(get(m[1])) }]],
  ['GET', /^\/api\/incidents\/([\w-]+)\/postmortem$/, (b, m) => [200, { markdown: postmortem(get(m[1])) }]],
];

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x'); const send = (c, o) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (!url.pathname.startsWith('/api/')) { // static UI
    const f = path.join(__dir, 'public', url.pathname === '/' ? 'index.html' : path.normalize(url.pathname).replace(/^(\.\.[\\/])+/, ''));
    if (!f.startsWith(path.join(__dir, 'public')) || !fs.existsSync(f)) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : 'text/plain' }); return res.end(fs.readFileSync(f));
  }
  let raw = ''; req.on('data', (d) => { raw += d; if (raw.length > 1e6) req.destroy(); });
  req.on('end', () => {
    try {
      const body = raw ? JSON.parse(raw) : {};
      for (const [method, rx, fn] of routes) { const m = url.pathname.match(rx); if (m && req.method === method) { const [c, o] = fn(body, m); return send(c, o); } }
      send(404, { error: 'No such route' });
    } catch (e) { send(e instanceof SyntaxError ? 400 : e.code || 500, { error: e.message, fields: e.fields }); }
  });
});
const PORT = process.env.PORT || 4000;
server.listen(PORT, () => console.log(`Incident War Room on http://localhost:${PORT}`));
