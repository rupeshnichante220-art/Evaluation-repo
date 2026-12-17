// Incident War Room - implements specs/001-incident-war-room.md. Node built-ins only.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const DB = process.env.DB_FILE || path.join(__dir, 'data', 'incidents.json');
fs.mkdirSync(path.dirname(DB), { recursive: true });
const SEV = { SEV1: 15, SEV2: 30, SEV3: 60 }; // AC3.3 minutes between updates
const STATUSES = ['investigating', 'identified', 'monitoring', 'resolved'];
const isRec = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const validRecord = (i) => isRec(i) && typeof i.id === 'string' && /^[\w-]+$/.test(i.id) && typeof i.severity === 'string' && Object.hasOwn(SEV, i.severity)
  && STATUSES.includes(i.status) && typeof i.title === 'string' && Array.isArray(i.service) && isRec(i.roles)
  && ['timeline', 'updates', 'actions'].every((k) => Array.isArray(i[k])) && !Number.isNaN(Date.parse(i.createdAt));
// SEC-6: records that fail validation (e.g. severity 'constructor' saved by an older version) are quarantined:
// not served (they made GET /api/incidents return 500) and not deleted from the file.
const loaded = fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB, 'utf8')) : [];
if (!Array.isArray(loaded)) throw new Error(`${DB} must contain a JSON array`);
const incidents = loaded.filter(validRecord); const quarantined = loaded.filter((x) => !validRecord(x));
if (quarantined.length) console.warn(`WARNING: ${quarantined.length} invalid record(s) in ${DB} quarantined (kept in file, not served)`);
const save = () => { const tmp = DB + '.tmp'; fs.writeFileSync(tmp, JSON.stringify([...incidents, ...quarantined], null, 2)); fs.renameSync(tmp, DB); }; // atomic replace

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

function stakeholder(i) { // AC6.2/AC6.3: explicit allow-list, so new internal fields never leak by default
  const v = view(i);
  return { id: i.id, title: i.title, severity: i.severity, status: i.status, service: i.service, impact: i.impact, comms: i.roles.comms || '',
    createdAt: i.createdAt, resolvedAt: i.resolvedAt, nextUpdateDue: v.nextUpdateDue, overdue: v.overdue,
    updates: i.updates.map((u) => ({ at: u.at, status: u.status, text: u.text })).reverse() };
}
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
    // AC5.3: a resolved incident is closed; reject the whole PATCH (before any mutation) if it touches a locked field
    if (i.status === 'resolved' && ['roles', 'severity', 'impact', 'hypothesis'].some((k) => b[k] !== undefined)) throw err(409, 'Incident is resolved: roles, severity, impact and hypothesis are locked');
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
  ['GET', /^\/api\/incidents\/([\w-]+)\/stakeholder$/, (b, m) => [200, stakeholder(get(m[1]))]], // AC6.2
  ['GET', /^\/api\/incidents\/([\w-]+)\/draft-update$/, (b, m) => [200, { text: draft(get(m[1])) }]],
  ['GET', /^\/api\/incidents\/([\w-]+)\/postmortem$/, (b, m) => [200, { markdown: postmortem(get(m[1])) }]],
];

const MAX_BODY = 64 * 1024; // SEC-3 request size cap (bytes)
const MAX_STR = 2000, MAX_ITEMS = 50; // SEC-4 per-field caps
const PUB = path.join(__dir, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const SEC_HEADERS = { 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" }; // UI uses inline script/handlers, so 'unsafe-inline' remains

function checkSizes(b) { // SEC-4: bound string length and array size, one nesting level (roles)
  const f = {};
  const chk = (k, v) => {
    if (typeof v === 'string') { if (v.length > MAX_STR) f[k] = `max ${MAX_STR} characters`; }
    else if (Array.isArray(v)) { if (v.length > MAX_ITEMS) f[k] = `max ${MAX_ITEMS} items`; else if (v.some((x) => typeof x === 'string' && x.length > MAX_STR)) f[k] = `items max ${MAX_STR} characters`; }
  };
  for (const [k, v] of Object.entries(b)) { if (isRec(v)) for (const [k2, v2] of Object.entries(v)) chk(`${k}.${k2}`, v2); else chk(k, v); }
  if (Object.keys(f).length) throw err(400, 'Validation failed', f);
}

const server = http.createServer((req, res) => {
  const send = (c, o, extra = {}) => { res.writeHead(c, { 'content-type': 'application/json', 'cache-control': 'no-store', ...SEC_HEADERS, ...extra }); res.end(JSON.stringify(o)); };
  const rawPath = (req.url || '').split(/[?#]/)[0]; // no new URL(): odd request targets can make it throw and crash the process
  if (!rawPath.startsWith('/')) return send(400, { error: 'Bad request' });
  if (!rawPath.startsWith('/api/')) { // static UI, SEC-1
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, { error: 'Method not allowed' }, { allow: 'GET, HEAD' });
    let rel; try { rel = decodeURIComponent(rawPath); } catch { return send(400, { error: 'Bad request' }); }
    if (rel === '/') rel = '/index.html';
    if (rel.startsWith('/view/')) { // AC6.1: read-only stakeholder page; id must exist, page itself is static
      const vm = rel.match(/^\/view\/([\w-]+)$/);
      if (!vm || !incidents.some((x) => x.id === vm[1])) return send(404, { error: 'Not found' });
      rel = '/view.html';
    }
    if (/[\0\\:]/.test(rel)) return send(404, { error: 'Not found' }); // NUL, backslash, NTFS alternate streams / drive letters
    const f = path.resolve(PUB, '.' + rel);
    let ok = false; try { ok = f.startsWith(PUB + path.sep) && fs.statSync(f).isFile(); } catch { /* missing */ }
    if (!ok) return send(404, { error: 'Not found' });
    res.writeHead(200, { 'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', ...SEC_HEADERS });
    return res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(f));
  }
  if (req.method !== 'GET' && req.method !== 'HEAD' && !/^application\/json\s*(;|$)/i.test(req.headers['content-type'] || '')) { // SEC-5: forces a CORS preflight; blocks cross-site form / text-plain CSRF
    req.resume(); return send(415, { error: 'Content-Type must be application/json' });
  }
  if (Number(req.headers['content-length']) > MAX_BODY) { req.resume(); return send(413, { error: 'Request body too large' }, { connection: 'close' }); }
  const chunks = []; let size = 0, over = false;
  req.on('data', (d) => { // SEC-3: cap also applies to chunked bodies
    if (over) return; size += d.length;
    if (size > MAX_BODY) { over = true; chunks.length = 0; send(413, { error: 'Request body too large' }, { connection: 'close' }); return; }
    chunks.push(d);
  });
  req.on('end', () => {
    if (over) return;
    try {
      const raw = Buffer.concat(chunks).toString('utf8');
      const body = raw.trim() ? JSON.parse(raw) : {};
      if (!isRec(body)) throw err(400, 'Body must be a JSON object'); // SEC-2: null / number / string / array
      checkSizes(body);
      for (const [method, rx, fn] of routes) { const m = rawPath.match(rx); if (m && req.method === method) { const [c, o] = fn(body, m); return send(c, o); } }
      send(404, { error: 'No such route' });
    } catch (e) {
      if (e instanceof SyntaxError) return send(400, { error: 'Invalid JSON' });
      if (Number.isInteger(e.code) && e.code >= 400 && e.code < 500) return send(e.code, { error: e.message, fields: e.fields }); // fs errors have string codes ('EACCES'); writeHead would throw
      console.error(e); send(500, { error: 'Internal server error' }); // never leak internal messages
    }
  });
});
const PORT = process.env.PORT || 4000;
server.listen(PORT, () => console.log(`Incident War Room on http://localhost:${PORT}`));
