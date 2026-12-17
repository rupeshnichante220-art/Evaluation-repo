
> Read CLAUDE.md. Resolve open question AC5.3 in the spec (decide what a
  resolved incident accepts). Add one new feature to the spec first: a
  "stakeholder read-only view" at /view/:id. Then add tests, then implement.

  Searched for 1 pattern, listed 1 directory (ctrl+o to expand)

● Plan: the spec goes first. I'll decide AC5.3 and add the stakeholder view as
  US-6. Then the tests, then the implementation.

  Ran 1 shell command (ctrl+o to expand)

● No Python here, so I'll use the Edit tool.

● Update(specs\001-incident-war-room.md)
  ⎿  Added 13 lines, removed 1 line
      49  ### US-5 Document
      50  - AC5.1 Timeline is append-only; no edit or delete endpoint exi
          sts.
      51  - AC5.2 Resolving sets `resolvedAt` and exposes a postmortem dr
          aft (markdown) with: summary, impact, duration, timeline, actio
          ns, blank root-cause and lessons sections.
      52 -- AC5.3 Resolved incidents reject new status updates and role c
         -hanges (409) but still accept action items completion and timel
         -ine notes. **[Q]** confirm with mentor/team.                   
      52 +- AC5.3 **Decision (resolves former [Q]).** A resolved incident
         + is a closed record. It still accepts only the work that happen
         +s after resolution:                                            
      53 +  - Accepted: timeline notes, completing an existing action, ad
         +ding a new action item (follow-ups are carried into the postmor
         +tem, AC4.3).                                                   
      54 +  - Rejected with 409 and no partial change: status updates, ro
         +le changes, and edits to severity, impact or hypothesis (changi
         +ng them would rewrite what the postmortem reports). Status tran
         +sitions are already rejected by AC2.2.                         
      55 +  - A PATCH on a resolved incident is rejected as a whole if it
         + contains any of those fields.                                 
      56 
      57 +### US-6 Stakeholder read-only view (added in v1.1)            
      58 +Stakeholders get a link they can open without being able to cha
         +nge anything.                                                  
      59 +- AC6.1 `GET /view/:id` serves a read-only HTML page for that i
         +ncident. Unknown or malformed id returns 404. Any non-GET/HEAD 
         +method on `/view/...` returns 405.                             
      60 +- AC6.2 The page is fed by `GET /api/incidents/:id/stakeholder`
         + (404 if unknown). It returns only: id, title, severity, status
         +, service[], impact, comms (name of Comms Lead), createdAt, res
         +olvedAt, nextUpdateDue, overdue, and updates[] newest first (at
         +, status, text).                                               
      61 +- AC6.3 The stakeholder payload never includes timeline, notes,
         + hypothesis, actions, `roles.ic`/`roles.scribe`, or update `act
         +or`. **[A]** These are internal working detail; stakeholders se
         +e only what the Comms Lead chose to publish.                   
      62 +- AC6.4 The page has no forms, buttons or inputs. It shows next
         +-update-due (or overdue, or resolved time) per AC3.3 and refres
         +hes every 30 s. **[A]** Polling, not push.                     
      63 +- AC6.5 The page escapes all interpolated values (SEC-7) and ca
         +rries the security headers.                                    
      64 +- **[Q]** The view URL is protected only by the 8-char incident
         + id, with no auth (see the auth [Q] below). Decide before any n
         +on-local deployment.                                           
      65 +                                                               
      66  ### Security requirements (added after security review)
      67  - SEC-1 Static files are served only from `public/`: traversal
          (`..`, encoded, backslash, NUL, `:`), directories and non-GET/H
          EAD methods are refused (404/405), never a crash.
      68  - SEC-2 Request bodies must be a JSON object (else 400); malfor
          med JSON is 400; unexpected server faults return a generic 500
          and never crash the process or leak internal messages.

● Update(specs\001-incident-war-room.md)
  ⎿  Added 1 line
      82  PATCH /api/incidents/:id (severity, impact, hypothesis, roles)
      83  POST /api/incidents/:id/status · /updates · /notes · /actions ·
           POST /actions/:aid/done
      84  GET /api/incidents/:id/draft-update · GET /api/incidents/:id/po
          stmortem
      85 +GET /api/incidents/:id/stakeholder (AC6.2) · GET /view/:id (HTM
         +L page, AC6.1)                                                 
      86 
      87  ## 8. Quality bars
      88  Zero dependencies (Node built-ins only), JSON-file persistence,
           server-side validation, all times ISO-8601 UTC.

● Update(specs\001-incident-war-room.md)
  ⎿  Added 1 line, removed 1 line
      1  # Spec 001: Incident War Room
      2 
      3 -Status: Draft v1 (assumptions marked **[A]**, open questions mar
        -ked **[Q]**)                                                    
      3 +Status: Draft v1.1 (assumptions marked **[A]**, open questions m
        +arked **[Q]**)                                                  
      4 
      5  ## 1. Problem
      6  When production goes down, engineers must (1) coordinate people,
          (2) understand what is broken,

● Next, the tests. They go before the final summary line in the smoke test.

● Update(test\smoke.mjs)
  ⎿  Added 33 lines
       85  // SEC-7 quotes survive storage verbatim (server stores raw; U
           I esc() must neutralise). Checked by evaluating the shipped es
           c().
       86  const html = (await raw('GET', '/'))[1]; const esc = new Funct
           ion('return ' + html.match(/esc=(s=>.*?\]\)\);)/)[1].replace(/
           ;$/, ''))();
       87  check('SEC-7 esc() neutralises quotes', esc('" autofocus onfoc
           us="x') === '&quot; autofocus onfocus=&quot;x' && esc("'") ===
            '&#39;');
       88 +// ---- AC5.3 resolved-incident policy ----                   
       89 +[s, r] = await call('POST', '', { title: 'closed', severity: '
          +SEV2', service: 's', impact: 'orig', ic: 'asha' });           
       90 +const id3 = r.id; await call('POST', `/${id3}/actions`, { titl
          +e: 'Pre', owner: 'a' }); await call('POST', `/${id3}/status`, 
          +{ status: 'identified' }); await call('POST', `/${id3}/status`
          +, { status: 'resolved' });                                    
       91 +[s, r] = await call('POST', `/${id3}/notes`, { text: 'post-res
          +olve note' }); check('AC5.3 note on resolved accepted', s === 
          +201);                                                         
       92 +[s, r] = await call('POST', `/${id3}/actions`, { title: 'Follo
          +w-up', owner: 'b' }); check('AC5.3 new action on resolved acce
          +pted', s === 201 && r.actions.length === 2);                  
       93 +[s, r] = await call('POST', `/${id3}/actions/${r.actions[0].id
          +}/done`, {}); check('AC5.3 complete action on resolved accepte
          +d', s === 200);                                               
       94 +for (const f of [{ severity: 'SEV1' }, { impact: 'new' }, { hy
          +pothesis: 'new' }]) { [s] = await call('PATCH', '/' + id3, f);
          + check('AC5.3 resolved rejects PATCH ' + Object.keys(f)[0], s 
          +=== 409); }                                                   
       95 +[s, r] = await call('PATCH', '/' + id3, { severity: 'SEV1', im
          +pact: 'new' }); [s, r] = await call('GET', '/' + id3);        
       96 +check('AC5.3 rejected PATCH leaves severity/impact unchanged',
          + r.severity === 'SEV2' && r.impact === 'orig');               
       97 +// ---- US-6 stakeholder read-only view ----                  
       98 +[s, r] = await call('POST', '', { title: 'Stk <b>', severity: 
          +'SEV1', service: 'api', impact: 'slow', ic: 'asha' });        
       99 +const id4 = r.id;                                             
      100 +await call('PATCH', '/' + id4, { actor: 'asha', hypothesis: 'S
          +ECRET-HYP', roles: { comms: 'ravi', scribe: 'SECRET-SCRIBE' } 
          +});                                                           
      101 +await call('POST', `/${id4}/notes`, { text: 'SECRET-NOTE', act
          +or: 'SECRET-ACTOR' });                                        
      102 +await call('POST', `/${id4}/actions`, { title: 'SECRET-ACTION'
          +, owner: 'o' });                                              
      103 +await call('POST', `/${id4}/updates`, { text: 'first', actor: 
          +'SECRET-ACTOR' }); await call('POST', `/${id4}/updates`, { tex
          +t: 'second', actor: 'SECRET-ACTOR' });                        
      104 +[s, r] = await call('GET', `/${id4}/stakeholder`);            
      105 +check('AC6.2 stakeholder payload fields', s === 200 && ['id', 
          +'title', 'severity', 'status', 'service', 'impact', 'comms', '
          +createdAt', 'resolvedAt', 'nextUpdateDue', 'overdue', 'updates
          +'].every((k) => k in r) && r.comms === 'ravi');               
      106 +check('AC6.2 updates newest first', r.updates[0].text === 'sec
          +ond' && r.updates[1].text === 'first' && Object.keys(r.updates
          +[0]).sort().join() === 'at,status,text');                     
      107 +check('AC6.3 no internal data leaked', !/SECRET|asha/.test(JSO
          +N.stringify(r)) && !('timeline' in r) && !('actions' in r) && 
          +!('roles' in r) && !('hypothesis' in r));                     
      108 +[s] = await call('GET', '/nope/stakeholder'); check('AC6.2 unk
          +nown id -> 404', s === 404);                                  
      109 +[s] = await call('GET', '/constructor/stakeholder'); check('AC
          +6.2 prototype-key id -> 404', s === 404);                     
      110 +let pg; [s, pg, h] = await raw('GET', '/view/' + id4);        
      111 +check('AC6.1 /view/:id serves HTML', s === 200 && /text\/html/
          +.test(h['content-type']) && pg.includes('stakeholder'));      
      112 +check('AC6.4 view has no form controls', !/<(form|input|button
          +|textarea|select)\b/i.test(pg) && !/method\s*:\s*['"](POST|PAT
          +CH|PUT|DELETE)/i.test(pg));                                   
      113 +check('AC6.5 view has security headers', !!h['content-security
          +-policy'] && h['x-content-type-options'] === 'nosniff' && h['x
          +-frame-options'] === 'DENY');                                 
      114 +check('AC6.5 view escapes values', /esc=/.test(pg) && !pg.incl
          +udes('SECRET'));                                              
      115 +[s] = await raw('GET', '/view/nope1234'); check('AC6.1 unknown
          + view id -> 404', s === 404);                                 
      116 +[s] = await raw('GET', '/view/..%2fserver.js'); check('AC6.1 v
          +iew traversal id -> 404', s === 404);                         
      117 +[s] = await raw('GET', '/view/'); check('AC6.1 view without id
          + -> 404', s === 404);                                         
      118 +for (const m of ['POST', 'PATCH', 'DELETE']) { [s] = await raw
          +(m, '/view/' + id4, { headers: J, body: '{}' }); check(`AC6.1 
          +${m} /view/:id -> 405`, s === 405); }                         
      119 +[s] = await call('POST', `/${id4}/status`, { status: 'identifi
          +ed' }); await call('POST', `/${id4}/status`, { status: 'resolv
          +ed' });                                                       
      120 +[s, r] = await call('GET', `/${id4}/stakeholder`); check('AC6.
          +4 resolved: resolvedAt set, no next update', r.status === 'res
          +olved' && r.resolvedAt && r.nextUpdateDue === null && r.overdu
          +e === false);                                                 
      121  console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED'); proce
           ss.exit(fail ? 1 : 0);

● Now the red run. I'll start a server on a scratch DB so the real data stays
  untouched.

  Ran 1 shell command (ctrl+o to expand)

● The failing tests are as expected, with two gaps: the AC5.3 PATCH rules and
  the stakeholder route. I'm also making the test fail cleanly, and then
  starting the implementation. · summary

  Ran 1 shell command (ctrl+o to expand)

● Update(server.js)
  ⎿  Added 2 lines, removed 1 line
      66    ['GET', /^\/api\/incidents\/([\w-]+)$/, (b, m) => [200, view(
          get(m[1]))]],
      67    ['PATCH', /^\/api\/incidents\/([\w-]+)$/, (b, m) => { // AC1.
          3, AC2.1, AC2.3
      68      const i = get(m[1]); const who = b.actor;
      69 -    if (b.roles && i.status === 'resolved') throw err(409, 'Inc
         -ident is resolved: roles locked'); // AC5.3 (check before any m
         -utation)                                                       
      69 +    // AC5.3: a resolved incident is closed; reject the whole P
         +ATCH (before any mutation) if it touches a locked field        
      70 +    if (i.status === 'resolved' && ['roles', 'severity', 'impac
         +t', 'hypothesis'].some((k) => b[k] !== undefined)) throw err(40
         +9, 'Incident is resolved: roles, severity, impact and hypothesi
         +s are locked');                                                
      71      if (b.severity !== undefined) {
      72        if (!validSev(b.severity)) throw err(400, 'Validation fai
          led', { severity: 'invalid' });
      73        if (b.severity !== i.severity) { log(i, who, 'severity',
          `Severity ${i.severity} -> ${b.severity}`); i.severity = b.seve
          rity; }

● Update(server.js)
  ⎿  Added 1 line
      102      if (a.status === 'done') throw err(409, 'Already done');
      103      a.status = 'done'; log(i, b.actor, 'action', `Action done:
            ${a.title}`); save(); return [200, view(i)];
      104    }],
      105 +  ['GET', /^\/api\/incidents\/([\w-]+)\/stakeholder$/, (b, m) 
          +=> [200, stakeholder(get(m[1]))]], // AC6.2                   
      106    ['GET', /^\/api\/incidents\/([\w-]+)\/draft-update$/, (b, m)
            => [200, { text: draft(get(m[1])) }]],
      107    ['GET', /^\/api\/incidents\/([\w-]+)\/postmortem$/, (b, m) =
           > [200, { markdown: postmortem(get(m[1])) }]],
      108  ];

● Update(server.js)
  ⎿  Added 6 lines
      40    return { ...i, nextUpdateDue: i.status === 'resolved' ? null
          : due, overdue: i.status !== 'resolved' && Date.now() > Date.pa
          rse(due) };
      41  };
      42 
      43 +function stakeholder(i) { // AC6.2/AC6.3: explicit allow-list, 
         +so new internal fields never leak by default                   
      44 +  const v = view(i);                                           
      45 +  return { id: i.id, title: i.title, severity: i.severity, stat
         +us: i.status, service: i.service, impact: i.impact, comms: i.ro
         +les.comms || '',                                               
      46 +    createdAt: i.createdAt, resolvedAt: i.resolvedAt, nextUpdat
         +eDue: v.nextUpdateDue, overdue: v.overdue,                     
      47 +    updates: i.updates.map((u) => ({ at: u.at, status: u.status
         +, text: u.text })).reverse() };                                
      48 +}                                                              
      49  function draft(i) { // AC3.2
      50    const v = view(i); const lastAct = [...i.timeline].reverse().
          find((t) => t.type === 'action'); const open = i.actions.filter
          ((a) => a.status === 'open');
      51    return `[${i.severity}] ${i.title}\nStatus: ${i.status.toUppe
          rCase()}\nAffected: ${i.service.join(', ')}\nImpact: ${i.impact
           || 'Under assessment'}\nCurrent understanding: ${i.hypothesis
          || 'Investigating'}\nLast action: ${lastAct ? lastAct.text : 'n
          one yet'}\nIn progress: ${open.length ? open.map((a) => `${a.ti
          tle} (${a.owner})`).join('; ') : 'none'}\nNext update by: ${v.n
          extUpdateDue ? v.nextUpdateDue : 'n/a (resolved)'}`;

● Update(server.js)
  ⎿  Added 5 lines
      138      if (req.method !== 'GET' && req.method !== 'HEAD') return
           send(405, { error: 'Method not allowed' }, { allow: 'GET, HEAD
           ' });
      139      let rel; try { rel = decodeURIComponent(rawPath); } catch
           { return send(400, { error: 'Bad request' }); }
      140      if (rel === '/') rel = '/index.html';
      141 +    if (rel.startsWith('/view/')) { // AC6.1: read-only stakeh
          +older page; id must exist, page itself is static              
      142 +      const vm = rel.match(/^\/view\/([\w-]+)$/);             
      143 +      if (!vm || !incidents.some((x) => x.id === vm[1])) retur
          +n send(404, { error: 'Not found' });                          
      144 +      rel = '/view.html';                                     
      145 +    }                                                         
      146      if (/[\0\\:]/.test(rel)) return send(404, { error: 'Not fo
           und' }); // NUL, backslash, NTFS alternate streams / drive let
           ters
      147      const f = path.resolve(PUB, '.' + rel);
      148      let ok = false; try { ok = f.startsWith(PUB + path.sep) &&
            fs.statSync(f).isFile(); } catch { /* missing */ }

● Now the page. It has no form controls, and it escapes every value.

● Write(public\view.html)
  ⎿  Wrote 36 lines to public\view.html
       1 <!doctype html>
       2 <html lang="en"><head><meta charset="utf-8"><meta name="viewport
         " content="width=device-width,initial-scale=1">
       3 <title>Incident status</title>
       4 <style>
       5 body{font:15px/1.5 system-ui,sans-serif;max-width:720px;margin:2
         rem auto;padding:0 1rem;color:#1a1a1a}
       6 h1{font-size:1.4rem;margin:.2rem 0}.badge{display:inline-block;p
         adding:.1rem .5rem;border-radius:4px;background:#eee;font-weight
         :600;font-size:.85rem}
     … +30 lines (ctrl+o to expand)

  Ran 1 shell command (ctrl+o to expand)

● I resolved AC5.3 and added the stakeholder read-only view at /view/:id, spec
  first, then tests, then code. node test/smoke.mjs ends with ALL PASSED. I ran
  it against a scratch database on port 4100, so data/incidents.json is
  untouched. I haven't opened the new page in a browser. The tests cover its
  HTML, headers and API, but not how it renders. Nothing is committed.

  AC5.3 decision
  - Accepted on a resolved incident: timeline notes, completing an existing
    action, and adding a new action. New actions are accepted because follow-ups
    go into the postmortem (AC4.3).
  - Rejected with 409: status updates, role changes, and edits to severity,
    impact or hypothesis. A PATCH that touches any of these is rejected as a
    whole, with no partial change.
  - This is a behaviour change. Before, severity, impact and hypothesis could
    still be edited after resolve, which would quietly rewrite what the
    postmortem reports. If you'd rather keep that, say so and I'll loosen the
    rule.

  Stakeholder view (new US-6, AC6.1–6.5)
  - GET /view/:id serves a new read-only page, public/view.html. It has no forms
    or buttons, escapes every value, and refreshes every 30 seconds. An unknown
    id returns 404, and POST, PATCH or DELETE returns 405.
  - GET /api/incidents/:id/stakeholder is a new endpoint that returns only an
    explicit list of fields. It never includes the timeline, notes, hypothesis,
    actions, IC or scribe, or who posted each update.
  - Assumption: stakeholders see only what the Comms Lead published, plus the
    Comms Lead's name as the contact. I marked this [A] in the spec.
  - Assumption: the page polls rather than using push. I marked this [A] in the
    spec.
  - Open question: the view link is protected only by the 8-character incident
    id. I added this to the spec as an open question, next to the existing "no
    authentication" one.

  The changes are in server.js, test/smoke.mjs and
  specs/001-incident-war-room.md. The existing UI in public/index.html has no
  link to the view page yet, which is outside this spec.