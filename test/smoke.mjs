// Smoke tests mapped to acceptance criteria in specs/001. Run with server up: node test/smoke.mjs
const B = process.env.BASE || 'http://localhost:4000/api/incidents';
let fail = 0;
const call = async (m, u, b) => { const r = await fetch(B + u, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return [r.status, await r.json()]; };
const check = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };

let [s, r] = await call('POST', '', { title: 'x' });
check('AC1.1 missing fields -> 400', s === 400 && r.fields.severity);
[s, r] = await call('POST', '', { title: 'API down', severity: 'SEV1', service: 'api, db', impact: '500s', ic: 'asha' });
const id = r.id;
check('AC1.2 declared, investigating, timeline entry', s === 201 && r.status === 'investigating' && r.timeline.length === 1);
[s, r] = await call('PATCH', '/' + id, { actor: 'asha', roles: { comms: 'ravi' } });
check('AC1.3 role change logged', r.roles.comms === 'ravi' && r.timeline.length === 2);
[s, r] = await call('POST', `/${id}/status`, { status: 'resolved' });
check('AC2.2 invalid transition -> 409', s === 409);
[s, r] = await call('PATCH', '/' + id, { severity: 'SEV2', actor: 'asha' });
check('AC2.3 severity change logged', r.severity === 'SEV2' && r.timeline.at(-1).type === 'severity');
[s, r] = await call('POST', `/${id}/updates`, { text: 'Investigating', actor: 'ravi' });
check('AC3.1 update stored', s === 201 && r.updates.length === 1);
[s, r] = await call('GET', `/${id}/draft-update`);
check('AC3.2 draft generated', r.text.includes('SEV2') && r.text.includes('API down'));
[s, r] = await call('GET', '/' + id);
check('AC3.3 next update due (SEV2 = 30 min)', Math.abs(Date.parse(r.nextUpdateDue) - Date.parse(r.updates[0].at) - 30 * 60000) < 1000);
[s, r] = await call('POST', `/${id}/actions`, { title: 'Rollback' });
check('AC4.1 action needs owner', s === 400);
[s, r] = await call('POST', `/${id}/actions`, { title: 'Rollback', owner: 'asha' });
const aid = r.actions[0].id;
[s, r] = await call('POST', `/${id}/actions/${aid}/done`, {});
check('AC4.2 action done logged', r.timeline.at(-1).text.startsWith('Action done'));
await call('POST', `/${id}/actions`, { title: 'Add alert', owner: 'ravi' });
await call('POST', `/${id}/status`, { status: 'identified' });
[s, r] = await call('POST', `/${id}/status`, { status: 'resolved' });
check('AC4.3 resolve allowed with open action', s === 200 && r.resolvedAt);
[s, r] = await call('GET', `/${id}/postmortem`);
check('AC5.2 postmortem has timeline + open follow-up', r.markdown.includes('## Timeline') && r.markdown.includes('[ ] Add alert'));
[s] = await call('POST', `/${id}/updates`, { text: 'late' });
check('AC5.3 update on resolved -> 409', s === 409);
[s] = await call('PATCH', '/' + id, { roles: { ic: 'z' } });
check('AC5.3 role change on resolved -> 409', s === 409);
[s] = await call('DELETE', `/${id}/timeline/0`);
check('AC5.1 no timeline delete route', s === 404);
// regression checks from walkthrough
[s, r] = await call('POST', '', { title: 'bad', severity: 'constructor', service: 'x' });
check('AC1.1 severity prototype key -> 400', s === 400 && r.fields.severity);
[s, r] = await call('POST', '', { title: 'bad', severity: 'SEV1', service: ',' });
check('AC1.1 blank service list -> 400', s === 400 && r.fields.service);
[s, r] = await call('GET', '');
check('AC1.1 list still healthy after bad input', s === 200);
[s, r] = await call('POST', '', { title: 'm', severity: 'SEV3', service: 's' });
const id2 = r.id; await call('POST', `/${id2}/status`, { status: 'identified' }); await call('POST', `/${id2}/status`, { status: 'monitoring' });
[s] = await call('POST', `/${id2}/status`, { status: 'investigating' });
check('AC2.2 no backward transition monitoring -> investigating', s === 409);
await call('POST', `/${id2}/actions`, { title: 'Scale up', owner: 'x' });
[s, r] = await call('GET', `/${id2}/draft-update`);
check('AC3.2 draft includes last action', r.text.includes('Last action: Action added: Scale up'));
await call('POST', `/${id2}/status`, { status: 'resolved' });
[s] = await call('PATCH', '/' + id2, { impact: 'changed', roles: { ic: 'z' } });
[s, r] = await call('GET', '/' + id2);
check('AC5.3 rejected PATCH leaves no partial change', r.impact === '');
// ---- security regression checks (SEC-*) ----
import http from 'node:http'; import { execFileSync } from 'node:child_process';
const U = new URL(B);
const raw = (method, path, { headers = {}, body } = {}) => new Promise((ok) => { const rq = http.request({ host: U.hostname, port: U.port, method, path, headers }, (rs) => { let d = ''; rs.on('data', (c) => (d += c)); rs.on('end', () => ok([rs.statusCode, d, rs.headers])); }); rq.on('error', (e) => ok([0, String(e), {}])); if (body !== undefined) rq.write(body); rq.end(); });
const J = { 'content-type': 'application/json' };
for (const p of ['/..%2fserver.js', '/%2e%2e/server.js', '/..%5cserver.js', '/public/../server.js', '/%00', '/index.html::$DATA', '/../data/incidents.json', '/..']) { const [c, d] = await raw('GET', p); check('SEC-1 traversal blocked ' + p, (c === 404 || c === 400) && !d.includes('createServer')); }
[s] = await raw('GET', '/'); check('SEC-1 index still served', s === 200);
[s] = await raw('GET', '//['); check('SEC-1 odd request target does not crash', s !== 0);
[s] = await raw('POST', '/', { headers: J, body: '{}' }); check('SEC-1 static POST -> 405', s === 405);
let h; [s, , h] = await raw('GET', '/'); check('SEC-7 security headers', !!h['content-security-policy'] && h['x-content-type-options'] === 'nosniff' && h['x-frame-options'] === 'DENY');
for (const bd of ['null', '5', '"str"', '[1]']) { [s] = await raw('POST', U.pathname, { headers: J, body: bd }); check('SEC-2 non-object body ' + bd + ' -> 400', s === 400); }
[s] = await raw('PATCH', U.pathname + '/' + id2, { headers: J, body: 'null' }); check('SEC-2 PATCH null -> 400 not 500', s === 400);
[s, r] = await raw('POST', U.pathname, { headers: J, body: '{bad' }); check('SEC-2 malformed JSON -> 400', s === 400);
[s] = await raw('POST', U.pathname, { headers: { 'content-type': 'text/plain' }, body: '{"title":"t","severity":"SEV1","service":"s"}' }); check('SEC-5 text/plain POST -> 415', s === 415);
[s] = await raw('POST', U.pathname, { body: '{}' }); check('SEC-5 missing content-type -> 415', s === 415);
[s, , h] = await raw('GET', U.pathname); check('SEC-5 no CORS headers', !h['access-control-allow-origin']);
[s] = await raw('POST', U.pathname, { headers: J, body: JSON.stringify({ title: 'a', severity: 'SEV1', service: 's', pad: 'x'.repeat(70000) }) }); check('SEC-3 oversize body -> 413', s === 413);
[s, r] = await call('GET', ''); check('SEC-3 server alive after oversize', s === 200);
[s, r] = await call('POST', '', { title: 'x'.repeat(2001), severity: 'SEV1', service: 's' }); check('SEC-4 over-long title -> 400', s === 400 && r.fields.title);
[s, r] = await call('POST', '', { title: 't', severity: 'SEV1', service: Array(51).fill('s') }); check('SEC-4 too many services -> 400', s === 400 && r.fields.service);
[s, r] = await call('PATCH', '/' + id2, { roles: { ic: 'y'.repeat(2001) } }); check('SEC-4 over-long nested role -> 400', s === 400 && r.fields['roles.ic']);
[s] = await raw('POST', U.pathname, { headers: J, body: '{"title":"p","severity":"__proto__","service":"s"}' }); check('SEC-4 __proto__ severity -> 400', s === 400);
[s, r] = await raw('POST', U.pathname, { headers: J, body: '{"title":"p","severity":"SEV3","service":"s","__proto__":{"polluted":1},"roles":{"__proto__":{"x":1}}}' });
check('SEC-4 __proto__ keys do not pollute', s === 201 && ({}).polluted === undefined && JSON.parse(r).polluted === undefined);
[s] = await call('POST', '/constructor/status', { status: 'resolved' }); check('SEC-4 prototype-key id -> 404', s === 404);
// SEC-7 quotes survive storage verbatim (server stores raw; UI esc() must neutralise). Checked by evaluating the shipped esc().
const html = (await raw('GET', '/'))[1]; const esc = new Function('return ' + html.match(/esc=(s=>.*?\]\)\);)/)[1].replace(/;$/, ''))();
check('SEC-7 esc() neutralises quotes', esc('" autofocus onfocus="x') === '&quot; autofocus onfocus=&quot;x' && esc("'") === '&#39;');
// ---- AC5.3 resolved-incident policy ----
[s, r] = await call('POST', '', { title: 'closed', severity: 'SEV2', service: 's', impact: 'orig', ic: 'asha' });
const id3 = r.id; await call('POST', `/${id3}/actions`, { title: 'Pre', owner: 'a' }); await call('POST', `/${id3}/status`, { status: 'identified' }); await call('POST', `/${id3}/status`, { status: 'resolved' });
[s, r] = await call('POST', `/${id3}/notes`, { text: 'post-resolve note' }); check('AC5.3 note on resolved accepted', s === 201);
[s, r] = await call('POST', `/${id3}/actions`, { title: 'Follow-up', owner: 'b' }); check('AC5.3 new action on resolved accepted', s === 201 && r.actions.length === 2);
[s, r] = await call('POST', `/${id3}/actions/${r.actions[0].id}/done`, {}); check('AC5.3 complete action on resolved accepted', s === 200);
for (const f of [{ severity: 'SEV1' }, { impact: 'new' }, { hypothesis: 'new' }]) { [s] = await call('PATCH', '/' + id3, f); check('AC5.3 resolved rejects PATCH ' + Object.keys(f)[0], s === 409); }
[s, r] = await call('PATCH', '/' + id3, { severity: 'SEV1', impact: 'new' }); [s, r] = await call('GET', '/' + id3);
check('AC5.3 rejected PATCH leaves severity/impact unchanged', r.severity === 'SEV2' && r.impact === 'orig');
// ---- US-6 stakeholder read-only view ----
[s, r] = await call('POST', '', { title: 'Stk <b>', severity: 'SEV1', service: 'api', impact: 'slow', ic: 'asha' });
const id4 = r.id;
await call('PATCH', '/' + id4, { actor: 'asha', hypothesis: 'SECRET-HYP', roles: { comms: 'ravi', scribe: 'SECRET-SCRIBE' } });
await call('POST', `/${id4}/notes`, { text: 'SECRET-NOTE', actor: 'SECRET-ACTOR' });
await call('POST', `/${id4}/actions`, { title: 'SECRET-ACTION', owner: 'o' });
await call('POST', `/${id4}/updates`, { text: 'first', actor: 'SECRET-ACTOR' }); await call('POST', `/${id4}/updates`, { text: 'second', actor: 'SECRET-ACTOR' });
[s, r] = await call('GET', `/${id4}/stakeholder`);
check('AC6.2 stakeholder payload fields', s === 200 && ['id', 'title', 'severity', 'status', 'service', 'impact', 'comms', 'createdAt', 'resolvedAt', 'nextUpdateDue', 'overdue', 'updates'].every((k) => k in r) && r.comms === 'ravi');
check('AC6.2 updates newest first', r.updates?.[0]?.text === 'second' && r.updates[1]?.text === 'first' && Object.keys(r.updates[0] ?? {}).sort().join() === 'at,status,text');
check('AC6.3 no internal data leaked', !/SECRET|asha/.test(JSON.stringify(r)) && !('timeline' in r) && !('actions' in r) && !('roles' in r) && !('hypothesis' in r));
[s] = await call('GET', '/nope/stakeholder'); check('AC6.2 unknown id -> 404', s === 404);
[s] = await call('GET', '/constructor/stakeholder'); check('AC6.2 prototype-key id -> 404', s === 404);
let pg; [s, pg, h] = await raw('GET', '/view/' + id4);
check('AC6.1 /view/:id serves HTML', s === 200 && /text\/html/.test(h['content-type']) && pg.includes('stakeholder'));
check('AC6.4 view has no form controls', !/<(form|input|button|textarea|select)\b/i.test(pg) && !/method\s*:\s*['"](POST|PATCH|PUT|DELETE)/i.test(pg));
check('AC6.5 view has security headers', !!h['content-security-policy'] && h['x-content-type-options'] === 'nosniff' && h['x-frame-options'] === 'DENY');
check('AC6.5 view escapes values', /esc=/.test(pg) && !pg.includes('SECRET'));
[s] = await raw('GET', '/view/nope1234'); check('AC6.1 unknown view id -> 404', s === 404);
[s] = await raw('GET', '/view/..%2fserver.js'); check('AC6.1 view traversal id -> 404', s === 404);
[s] = await raw('GET', '/view/'); check('AC6.1 view without id -> 404', s === 404);
for (const m of ['POST', 'PATCH', 'DELETE']) { [s] = await raw(m, '/view/' + id4, { headers: J, body: '{}' }); check(`AC6.1 ${m} /view/:id -> 405`, s === 405); }
[s] = await call('POST', `/${id4}/status`, { status: 'identified' }); await call('POST', `/${id4}/status`, { status: 'resolved' });
[s, r] = await call('GET', `/${id4}/stakeholder`); check('AC6.4 resolved: resolvedAt set, no next update', r.status === 'resolved' && r.resolvedAt && r.nextUpdateDue === null && r.overdue === false);
// ---- spec v1.2 changed criteria (D1-D5): AC1.4, AC3.1, AC3.3 clock, AC5.2 duration, SEC-8 ----
import net from 'node:net'; import os from 'node:os';
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const near = (a, b, tol = 500) => Math.abs(Date.parse(a) - Date.parse(b) - 0) < tol; // ISO strings within tol ms
const plus = (iso, min) => new Date(Date.parse(iso) + min * 60000).toISOString();
// AC1.4 impactStartedAt
[s, r] = await call('POST', '', { title: 'imp default', severity: 'SEV3', service: 's' });
check('AC1.4 impactStartedAt defaults to createdAt', s === 201 && !!r.impactStartedAt && r.impactStartedAt === r.createdAt);
const idI = r.id;
const past = new Date(Date.now() - 90 * 60000).toISOString();
[s, r] = await call('POST', '', { title: 'imp past', severity: 'SEV3', service: 's', impactStartedAt: past });
check('AC1.4 explicit past impactStartedAt is kept', s === 201 && r.impactStartedAt === past);
const idP = r.id;
for (const [label, v] of [['future', new Date(Date.now() + 3600000).toISOString()], ['not a date', 'not-a-date'], ['number', 12345]]) {
  [s, r] = await call('POST', '', { title: 'imp bad', severity: 'SEV3', service: 's', impactStartedAt: v });
  check('AC1.4 ' + label + ' impactStartedAt -> 400 field error', s === 400 && !!r.fields?.impactStartedAt);
}
// AC5.2 duration is measured from impactStartedAt, not createdAt
await call('POST', `/${idP}/status`, { status: 'identified' }); await call('POST', `/${idP}/status`, { status: 'resolved' });
[s, r] = await call('GET', `/${idP}/postmortem`);
check('AC5.2 duration computed from impactStartedAt (90 min)', s === 200 && r.markdown.includes('**Duration:** 90 min'));
// AC3.3 clock stops on resolve
[s, r] = await call('GET', '/' + idP);
check('AC3.3 resolved: nextUpdateDue null, overdue false', r.nextUpdateDue === null && r.overdue === false);
// AC3.1 update never changes status; server records the current status and ignores a body status
[s, r] = await call('POST', `/${idI}/updates`, { text: 'u1', actor: 'ravi', status: 'resolved' });
check('AC3.1 update with body status 201, incident status unchanged', s === 201 && r.status === 'investigating');
check('AC3.1 update records status current when posted, body status ignored', r.updates?.[0]?.status === 'investigating');
const u1at = r.updates?.[0]?.at;
// AC3.3 clock from last update (SEV3 = 60 min)
[s, r] = await call('GET', '/' + idI);
check('AC3.3 clock starts at last update (SEV3 = 60 min)', near(r.nextUpdateDue, plus(u1at, 60)));
// AC3.3 status transition does not reset the clock
await call('POST', `/${idI}/status`, { status: 'identified' });
[s, r] = await call('GET', '/' + idI);
check('AC3.3 status transition does not reset clock', near(r.nextUpdateDue, plus(u1at, 60)));
// AC3.3 severity change resets the clock to the change time with the new interval (SEV1 = 15 min)
await sleep(1100);
[s, r] = await call('PATCH', '/' + idI, { severity: 'SEV1', actor: 'asha' });
const chAt = r.timeline.at(-1).at;
[s, r] = await call('GET', '/' + idI);
check('AC3.3 severity change resets clock (SEV1 = 15 min from change)', r.timeline.at(-1).type === 'severity' && near(r.nextUpdateDue, plus(chAt, 15)) && !near(r.nextUpdateDue, plus(u1at, 15)));
// AC3.3 a later update takes over from the severity change
await sleep(1100);
[s, r] = await call('POST', `/${idI}/updates`, { text: 'u2', actor: 'ravi' });
const u2at = r.updates.at(-1).at;
[s, r] = await call('GET', '/' + idI);
check('AC3.3 later update restarts clock', near(r.nextUpdateDue, plus(u2at, 15)) && !near(r.nextUpdateDue, plus(chAt, 15)));
// AC3.3 severity change with no update: clock runs from the change, not createdAt
[s, r] = await call('POST', '', { title: 'clock no update', severity: 'SEV3', service: 's' });
const idN = r.id, createdN = r.createdAt;
await sleep(1100);
[s, r] = await call('PATCH', '/' + idN, { severity: 'SEV2', actor: 'asha' });
const chN = r.timeline.at(-1).at;
[s, r] = await call('GET', '/' + idN);
check('AC3.3 no update: severity change resets clock (SEV2 = 30 min from change)', near(r.nextUpdateDue, plus(chN, 30)) && !near(r.nextUpdateDue, plus(createdN, 30)));
// SEC-8 server is bound to 127.0.0.1 only
const reach = (host) => new Promise((ok) => { const c = net.connect({ host, port: Number(U.port), timeout: 1500 }, () => { c.destroy(); ok(true); }); c.on('error', () => ok(false)); c.on('timeout', () => { c.destroy(); ok(false); }); });
check('SEC-8 reachable on 127.0.0.1', await reach('127.0.0.1'));
const lan = Object.values(os.networkInterfaces()).flat().find((n) => n && n.family === 'IPv4' && !n.internal);
if (lan) check('SEC-8 not reachable on this machine\'s LAN address', !(await reach(lan.address)));
else console.log('SKIP SEC-8 LAN check (no non-loopback IPv4 interface found)');
console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED'); process.exit(fail ? 1 : 0);
