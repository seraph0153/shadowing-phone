'use strict';
// 폰용 영어훈련. 컴퓨터에서 읽어 둔 문장을 받아, 폰의 영어 목소리로 듣고 따라 말한다.
// 녹음과 기록은 이 폰 안에만 둔다. 넷플릭스 영상과 소리는 다루지 않는다.
const $ = (q, r = document) => r.querySelector(q), esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), I = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const IC = { back: I('<path d="M15 5l-7 7 7 7"/>'), gear: I('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'), sync: I('<path d="M20 11a8 8 0 00-14.3-4L4 9M4 4v5h5M4 13a8 8 0 0014.3 4l1.7-2M20 20v-5h-5"/>'), play: I('<path d="M8 5v14l11-7z" fill="currentColor"/>'), stop: I('<path d="M7 7h10v10H7z" fill="currentColor"/>'), mic: I('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>'), ok: I('<path d="M5 12.5l4.5 4.5L19 7.5"/>'), prev: I('<path d="M18 6l-8 6 8 6zM6 6v12"/>'), next: I('<path d="M6 6l8 6-8 6zM18 6v12"/>'), mark: I('<path d="M6 4h12v16l-6-4-6 4z"/>'), ear: I('<path d="M5 9v6h4l5 4V5L9 9zM17.5 9a4 4 0 010 6"/>') };
const MODES = [['repeat', '듣고 따라', '문장을 듣고 따라 말해요.'], ['chunk', '덩어리씩', '뜻 덩어리마다 듣고 바로 따라 해요.'], ['back', '뒤에서부터', '마지막 덩어리부터 앞으로 하나씩 붙여 말해요.'], ['listen', '이어 듣기', '손대지 않아도 다음 문장으로 넘어가요. 사이에 따라 말하세요.']], RATES = [1, 0.85, 0.7], DUE = [0, 1, 3, 7, 14, 30];
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1), APP = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const S = { view: 'home', sc: null, i: 0, on: false, ph: '', chunk: null, res: null, sync: '', open: false }, clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, today = (n = 0) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let set = { mode: 'repeat', rate: 1, ko: true, voice: '' }, link = null, box = null, scs = [], pr = {}, xs = [], rev = {}, last = '', job = 0;

/* ── 저장 ── */
const Db = {}; { let d; const open = () => (d ? Promise.resolve(d) : new Promise((r, j) => { const q = indexedDB.open('pet-phone', 1); q.onupgradeneeded = () => { q.result.createObjectStore('kv'); q.result.createObjectStore('sc', { keyPath: 'id' }); q.result.createObjectStore('rec', { keyPath: 'id', autoIncrement: true }).createIndex('line', 'line'); }; q.onsuccess = () => r((d = q.result)); q.onerror = () => j(q.error); }));
  const run = async (s, m, f) => { const b = await open(); return new Promise((r, j) => { const t = b.transaction(s, m), q = f(t.objectStore(s)); t.oncomplete = () => r(q && q.result); t.onerror = t.onabort = () => j(t.error); }); };
  Db.get = (k) => run('kv', 'readonly', (s) => s.get(k)); Db.set = (k, v) => run('kv', 'readwrite', (s) => s.put(v, k)); Db.scs = () => run('sc', 'readonly', (s) => s.getAll()); Db.putSc = (x) => run('sc', 'readwrite', (s) => s.put(x)); Db.delSc = (id) => run('sc', 'readwrite', (s) => s.delete(id));
  Db.addRec = (r) => run('rec', 'readwrite', (s) => s.add(r)); Db.recs = (l) => run('rec', 'readonly', (s) => s.index('line').getAll(l)); Db.hasRec = (id) => run('rec', 'readonly', (s) => s.index('line').count(IDBKeyRange.bound(id + '#', id + '$', false, true))); Db.delRec = (id) => run('rec', 'readwrite', (s) => s.delete(id)); }
const keep = () => Db.set('set', set), prog = (id = S.sc.id) => (pr[id] = pr[id] || { i: 0, done: {}, mark: {} }), keepPr = () => Db.set('pr', pr), line = () => S.sc.lines[S.i], lid = () => `${S.sc.id}#${line().t}`, doneN = (x) => x.lines.filter((l) => prog(x.id).done[l.t]).length;
let tt; const toast = (m) => { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), 4500); }, dlg = (h) => { $('#dlg').innerHTML = h; if (!$('#dlg').open) $('#dlg').showModal(); };
const btn = (d, t, c = '', x = '') => `<button class="btn ${c}" data-do="${d}" ${x}>${t}</button>`, ic = (d, i, n, c = '', x = '') => `<button class="ic ${c}" data-do="${d}" aria-label="${n}" ${x}>${i}</button>`;

/* ── 컴퓨터에서 받기 ── */
async function join(l) { box = await Box.open(l); link = l; await Db.set('link', l); }
let pulling = null; const pull = (loud) => (pulling = pulling || pullNow(loud).finally(() => (pulling = null)));
async function pullNow(loud) {
  if (!box) return; S.sync = 'on'; if (S.view === 'home') home();
  try {
    const now = await box.index(), had = (await Db.get('had')) || {}, xk = await box.name('x'); let n = 0;
    for (const k of Object.keys(now)) { if (had[k] && had[k].at === now[k]) continue; const v = await box.get(k); if (!v) continue; if (k === xk) { xs = v.x || []; await Db.set('xs', xs); had[k] = { at: now[k] }; } else { if (!had[k]) n++; await Db.putSc({ ...v, at: v.at || now[k] }); had[k] = { at: now[k], id: v.id }; } await Db.set('had', had); }
    for (const k of Object.keys(had)) if (!(k in now)) { const id = had[k].id; if (id && !(await Db.hasRec(id)) && !(S.sc && S.sc.id === id)) await Db.delSc(id); if (k === xk) await Db.set('xs', (xs = [])); delete had[k]; await Db.set('had', had); } // 컴퓨터에서 지운 장면. 여기서 녹음해 둔 것이 있으면 남긴다
    S.sync = 'ok'; scs = await Db.scs(); if (n && S.view === 'home') toast(`새 장면 ${n}개를 받았어요.`); else if (loud) toast(scs.length ? '새로 받을 장면이 없어요.' : '연결됐어요. 컴퓨터에서 장면을 보면 여기로 와요.');
  } catch (e) { S.sync = e.name === 'OperationError' ? 'key' : 'bad'; if (loud) toast(S.sync === 'key' ? '연결 열쇠가 맞지 않아요. 컴퓨터에서 네모 무늬를 다시 찍어 주세요.' : '인터넷이 끊겨 있어 새 장면을 받지 못했어요. 받아 둔 장면은 그대로 쓸 수 있어요.'); }
  if (S.view === 'home') home();
}

/* ── 소리 ── */
const A = new Audio(); let blobUrl = '', voices = [], ut = null;
const SIL = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=', sess = (t) => { try { if (navigator.audioSession) navigator.audioSession.type = t; } catch (e) {} };
const JOKE = /Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Junior|Kathy|Ralph|Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley/i, vs = (v) => { const n = v.name + ' ' + v.voiceURI; return (/^en[-_]US/i.test(v.lang) ? 10 : 4) + (/premium|프리미엄/i.test(n) ? 7 : /enhanced|고품질|향상/i.test(n) ? 5 : /natural|neural/i.test(n) ? 6 : 0) + (/Ava|Zoe|Evan|Nathan|Joelle|Samantha|Allison|Google US/i.test(n) ? 2 : 0) + (v.localService ? 1 : 0) - (JOKE.test(v.name) ? 20 : 0); };
const readVoices = () => { voices = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang) && vs(v) > 0).sort((a, b) => vs(b) - vs(a)).filter((v, i, l) => l.findIndex((q) => q.name === v.name && q.lang === v.lang) === i); }, voice = () => voices.find((v) => v.voiceURI === set.voice) || voices[0]; readVoices(); speechSynthesis.addEventListener && speechSynthesis.addEventListener('voiceschanged', readVoices);
const until = (f, j) => new Promise((r) => { const id = setInterval(() => { if (j !== job || f()) { clearInterval(id); r(j === job); } }, 30); }), rest = (s, j) => { const t = performance.now() + s * 1000; return until(() => performance.now() >= t, j); };
let spoke = 0; // 마지막으로 말하는 데 걸린 시간(초)
const say = (t, j, rate = set.rate) => new Promise((res, rej) => {
  if (!voices.length) readVoices(); const u = (ut = new SpeechSynthesisUtterance(t.replace(/^[-–—.\s]+|[–—]+|--+/g, ' ').trim())), vo = voice(), t0 = performance.now(); let a = 0, end = false; u.lang = vo ? vo.lang : 'en-US'; if (vo) u.voice = vo; u.rate = rate;
  const fin = (e) => { if (end) return; end = true; clearInterval(w); spoke = a ? (performance.now() - a) / 1000 : 0; if (e) rej(e); else res(j === job); }, w = setInterval(() => { const n = performance.now(); if (j !== job) { speechSynthesis.cancel(); fin(); } else if (!a && n - t0 > 4000) { speechSynthesis.cancel(); fin(new Error('voice')); } else if (a && n - a > 2500 + (t.length * 130) / rate) { speechSynthesis.cancel(); fin(); } }, 40);
  u.onstart = () => (a = performance.now()); u.onend = () => fin(a ? null : j === job ? new Error('voice') : null); u.onerror = (e) => fin(j !== job || /interrupted|canceled/.test(e.error) ? null : new Error('voice')); speechSynthesis.speak(u);
});
const Mic = { st: null, async on() { Mic.off(); sess('play-and-record'); Mic.st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } }); }, off() { if (Mic.st) { Mic.st.getTracks().forEach((t) => t.stop()); Mic.st = null; } sess('playback'); } }; // 마이크를 켜 둔 채로는 아이폰이 소리를 작게 낸다. 말할 때만 켠다
async function record(sec, j) {
  await Mic.on(); if (j !== job) { Mic.off(); return null; } const r = new MediaRecorder(Mic.st), p = [], stopped = new Promise((ok) => (r.onstop = ok)); r.ondataavailable = (e) => e.data.size && p.push(e.data); r.start(); S.cut = false; phase('rec'); const t = performance.now(), ok = await until(() => S.cut || performance.now() - t > sec * 1000, j); if (r.state !== 'inactive') r.stop(); await stopped; Mic.off(); return ok ? new Blob(p, { type: r.mimeType || 'audio/mp4' }) : null;
}
const pcm = async (b) => { const C = window.OfflineAudioContext || window.webkitOfflineAudioContext, c = new C(1, 16000, 16000); return new Promise(async (ok, no) => { const p = c.decodeAudioData(await b.arrayBuffer(), ok, no); if (p && p.then) p.then(ok, no); }).then((x) => x.getChannelData(0)); };
const playBlob = (b, j) => new Promise((ok) => { if (blobUrl) URL.revokeObjectURL(blobUrl); A.src = blobUrl = URL.createObjectURL(b); const w = setInterval(() => { if (j !== job) { A.pause(); fin(); } }, 40), fin = () => { clearInterval(w); A.onended = A.onerror = null; ok(j === job); }; A.onended = A.onerror = fin; A.play().catch(fin); });
let lock = null; const awake = async (on) => { try { if (on && !lock && navigator.wakeLock) lock = await navigator.wakeLock.request('screen'); if (!on && lock) { const l = lock; lock = null; await l.release(); } } catch (e) { lock = null; } };

/* ── 연습 ── */
const phase = (p) => { S.ph = p; practice(); }, halt = () => { if (S.on && S.sc && S.view === 'practice') { prog().i = S.i; keepPr(); } job++; speechSynthesis.cancel(); A.pause(); Mic.off(); S.on = false; S.ph = ''; S.chunk = null; awake(false); };
const markDone = () => { prog().done[line().t] = 1; prog().i = S.i; last = S.sc.id; keepPr(); Db.set('last', last); };
async function run(f) {
  halt(); const j = job; S.on = true; S.res = null; awake(true); A.src = SIL; A.play().catch(() => {}); // 아이폰은 누른 순간에 한 번 틀어 두어야 나중에 녹음을 들려줄 수 있다
  try { await f(j); } catch (e) { if (j === job) toast(/NotAllowed|Permission|Security/i.test(e.name) ? '마이크를 쓸 수 없어요. 폰 설정에서 이 앱의 마이크를 허용해 주세요.' : /NotFound|NotReadable/.test(e.name) ? '마이크를 켜지 못했어요. 통화나 다른 녹음 앱이 켜져 있는지 봐 주세요.' : e.message === 'voice' ? '영어 목소리가 나오지 않아요. 오른쪽 위 설정에서 목소리를 골라 주세요.' : '멈췄어요. 다시 눌러 주세요.'); console.warn(e); }
  if (j === job) { halt(); practice(); }
}
const start = () => run(async (j) => {
  const mode = set.mode;
  if (mode === 'listen') { for (; S.i < S.sc.lines.length; S.i++) { phase('say'); if (!(await say(line().t, j))) return; const d = spoke; phase('turn'); if (!(await rest((d / 1) * 1.25 + 0.9, j))) return; markDone(); } S.i = S.sc.lines.length - 1; toast('이 장면을 끝까지 들었어요.'); return; }
  if (!set.mic) { phase('ask'); await Mic.on(); Mic.off(); set.mic = 1; keep(); if (j !== job) return; } // 처음 한 번, 듣기 전에 마이크 허용부터 묻는다
  const t = line().t, c = Sub.chunks(t), N = c.length;
  if (N > 1 && mode !== 'repeat') for (let k = 0; k < (mode === 'back' ? N - 1 : N); k++) { S.chunk = mode === 'back' ? [N - 1 - k, N - 1] : [k, k]; phase('say'); if (!(await say(c.slice(S.chunk[0], S.chunk[1] + 1).join(' '), j))) return; const d = spoke; phase('turn'); if (!(await rest(d * 1.35 + 0.7, j))) return; }
  S.chunk = null; phase('say'); if (!(await say(t, j))) return; const d = spoke; phase('wait'); const b = await record(d * 1.45 + 1.4, j); if (!b) return; phase('mine'); const m = Snd.measure(await pcm(b)); if (j !== job) return;
  if (!m.quiet) { await Db.addRec({ line: lid(), at: Date.now(), blob: b, dur: m.dur }); const old = (await Db.recs(lid())).slice(1, -4); for (const r of old) await Db.delRec(r.id); markDone(); } // 문장마다 처음 것 하나와 요즘 것 네 개만 남긴다
  S.res = { b, m, d, first: m.quiet ? null : (await Db.recs(lid())).slice(0, -1)[0] || null }; practice(); if (!m.quiet) await playBlob(b, j);
});
const move = (d) => { const n = S.i + d; if (n < 0 || n >= S.sc.lines.length) return; halt(); S.i = n; S.res = null; prog().i = n; keepPr(); practice(); };
const openSc = (id, i) => { halt(); S.sc = scs.find((x) => x.id === id); if (!S.sc) return home(); S.i = Math.min(i ?? prog().i ?? 0, S.sc.lines.length - 1); S.res = null; S.view = 'practice'; $('#toast').hidden = true; last = id; Db.set('last', id); history.pushState({ v: 'p' }, ''); practice(); };

/* ── 화면 ── */
const label = (x) => x.name.replace(/^페어런트후드 /, ''), SAY = { say: '들어 보세요', turn: '따라 말하세요', wait: '잠깐만요', ask: '마이크를 허용해 주세요', rec: '말하세요', mine: '내 목소리' };
function home() {
  S.view = 'home'; const L = scs.slice().sort((a, b) => b.at - a.at), x = L.find((q) => q.id === last) || L[0], due = xs.filter((q) => q.ko && (!rev[q.en] || rev[q.en].due <= today()));
  if (!link) { $('#app').innerHTML = `<div class="top"><span class="brand">PARENTHOOD</span></div><div class="scroll"><h1>컴퓨터와 한 번만 이어 주세요</h1><p class="say">컴퓨터에서 넷플릭스로 공부한 문장이 폰으로 저절로 와요.</p><ol class="how"><li>컴퓨터에서 연습 창을 열어요.</li><li>처음 화면의 "폰 잇기"를 눌러요.</li><li>나온 네모 무늬를 폰의 카메라로 찍고, 뜨는 주소를 눌러요.</li></ol><p class="fine">무늬를 찍었는데도 이 화면이면 <button data-do="paste"><u>연결 글자를 직접 넣기</u></button></p></div>`; return; }
  const st = { on: ['', '받는 중'], ok: ['ok', '컴퓨터와 이어져 있어요'], bad: ['bad', '인터넷 연결을 확인해 주세요'], key: ['bad', '다시 이어야 해요'] }[S.sync] || ['', ''];
  $('#app').innerHTML = `<div class="top"><span class="brand">PARENTHOOD</span>${ic('sync', IC.sync, '새 장면 받기')}${ic('set', IC.gear, '설정')}</div><div class="scroll"><p class="st ${st[0]}"><i></i>${st[1]}</p>${!APP && !set.tip ? `<div class="card" id="tip"><p class="q">홈 화면에 추가해 두면 앱처럼 열려요</p><p class="say">${IOS ? '아래 가운데(또는 오른쪽 위)의 공유 단추를 누르고 "홈 화면에 추가"를 고르세요.' : '오른쪽 위의 점 세 개를 누르고 "홈 화면에 추가"를 고르세요.'}</p><div class="row">${btn('tip', '알겠어요')}</div></div>` : ''}
${x ? `<button class="go" data-do="open" data-v="${esc(x.id)}"><b>${doneN(x) ? '이어서 하기' : '시작하기'}</b><span>${esc(label(x))}, ${clock(x.start)}부터 · ${doneN(x)} / ${x.lines.length}문장</span><p lang="en">${esc((x.lines[Math.min(prog(x.id).i, x.lines.length - 1)] || { t: '' }).t)}</p></button>` : `<h1>아직 받은 장면이 없어요</h1><p class="say">컴퓨터에서 넷플릭스 장면을 한 번 보면 그 문장이 여기로 와요.</p>`}
${due.length ? `<h2>내 표현</h2><button class="it" data-do="rev"><div><b>오늘 복습할 표현</b><small>뜻을 보고 영어로 말해 보세요</small></div><span class="n">${due.length}개</span></button>` : ''}
${L.length ? `<h2>장면</h2>${L.map((q) => { const n = doneN(q); return `<button class="it" data-do="open" data-v="${esc(q.id)}"><div><b>${esc(label(q))}</b><small>${clock(q.start)}부터</small></div><span class="n ${n === q.lines.length ? 'full' : ''}">${n} / ${q.lines.length}</span></button>`; }).join('')}` : ''}<p class="fine">녹음과 연습 기록은 이 폰 안에만 있어요. 배우 목소리 대신 폰의 영어 목소리가 나와요.</p></div>`;
}
function practice() {
  if (S.view !== 'practice') return; const x = S.sc, l = line(), n = x.lines.length, c = Sub.chunks(l.t), M = MODES.find((m) => m[0] === set.mode), r = S.res, P = prog(), at = $('.stage') && $('.stage').dataset.i === String(S.i) ? $('.stage').scrollTop : 0;
  const big = S.ph === 'rec' ? ['cut', IC.ok, '다 말했어요', 'rec'] : S.on ? ['stop', IC.stop, '멈추기', S.ph === 'turn' ? 'turn' : ''] : ['go', set.mode === 'listen' ? IC.play : IC.mic, '시작', ''];
  $('#app').innerHTML = `<div class="top">${ic('home', IC.back, '장면 목록')}<span class="t">${esc(label(x))}<small>${S.i + 1} / ${n}</small></span>${ic('mark', IC.mark, '어려운 문장', P.mark[l.t] ? 'on' : '', `aria-pressed="${!!P.mark[l.t]}"`)}</div><progress max="${n}" value="${S.i + 1}" aria-label="진행"></progress>
<div class="stage" data-i="${S.i}"><div class="mid">${l.w ? `<p class="who">${esc(l.w)}</p>` : ''}<p class="en" lang="en">${c.map((q, i) => `<span class="ck ${S.chunk ? (i >= S.chunk[0] && i <= S.chunk[1] ? 'now' : 'off') : ''}">${esc(q)}</span>`).join(' ')}</p>${l.k ? `<p class="ko">${set.ko ? esc(l.k) : ''}</p>` : ''}${r ? result(r) : ''}</div></div>
<div class="modes" role="group" aria-label="연습 방법">${MODES.map((m) => `<button data-do="mode" data-v="${m[0]}" aria-pressed="${m[0] === set.mode}">${m[1]}</button>`).join('')}</div>
<p class="sign ${S.ph === 'rec' ? 'rec' : S.ph === 'turn' ? 'turn' : S.ph === 'say' ? 'say' : ''}" aria-live="polite">${S.on ? SAY[S.ph] || '' : r ? '' : M[2].length > 22 ? '' : M[2]}</p>
<div class="deck"><div class="side">${ic('ko', '<span class="sp">한글</span>', '한글 뜻 보이기', set.ko ? 'on' : '', `aria-pressed="${set.ko}"`)}${ic('prev', IC.prev, '앞 문장', '', S.i ? '' : 'disabled')}</div><button class="big ${big[3]}" data-do="${big[0]}" aria-label="${big[2]}">${big[1]}</button><div class="side">${ic('next', IC.next, '다음 문장', '', S.i < n - 1 ? '' : 'disabled')}${ic('rate', `<span class="sp">${set.rate}배</span>`, '빠르기', set.rate === 1 ? '' : 'on')}</div></div>`;
  $('.stage').scrollTop = r && !at ? 9999 : at; const m = $('.modes [aria-pressed=true]'), w = $('.modes'); w.scrollLeft = m.offsetLeft - (w.clientWidth - m.offsetWidth) / 2 - w.offsetLeft;
}
const result = (r) => { if (r.m.quiet) return `<div class="res">목소리가 거의 들어오지 않았어요. 폰을 조금 더 가까이 대고 말해 보세요.</div>`; const f = (v) => v.toFixed(1), k = r.m.pauses.length; return `<div class="res">${f(r.m.dur)}초 동안 말했고, ${k ? `중간에 <b>${k}번</b> 쉬었어요. 붙여서 한 번에 말해 보세요.` : '<b>끊김 없이</b> 이어 말했어요.'}<div class="two">${btn('ab', IC.ear + '번갈아 듣기')}${r.first ? btn('old', '처음 녹음') : ''}</div></div>`; };
let rv = null; function review() {
  S.view = 'review'; const due = xs.filter((q) => q.ko && (!rev[q.en] || rev[q.en].due <= today())); rv = due[0]; if (!rv) { toast('오늘 복습을 마쳤어요.'); return home(); }
  $('#app').innerHTML = `<div class="top">${ic('home', IC.back, '처음 화면')}<span class="t">내 표현<small>${due.length}개 남음</small></span><span class="ic"></span></div><div class="scroll"><div class="card"><p class="say">${esc(rv.use || '이 뜻을 영어로 말해 보세요.')}</p><p class="q">${esc(rv.ko)}</p>${S.open ? `<p class="a" lang="en">${esc(rv.en)}</p>${rv.mine ? `<p class="say" lang="en">${esc(rv.mine)}</p>` : ''}` : ''}</div><div class="row">${S.open ? btn('hear', IC.ear, '', 'aria-label="다시 듣기"') + btn('know', '아직이에요', '', 'data-v="0"') + btn('know', '말했어요', 'main', 'data-v="1"') : btn('show', '확인하기', 'main')}</div></div>`;
}
const settings = () => { readVoices(); dlg(`<h1>설정</h1><p class="say">영어 목소리</p>${voices.slice(0, 8).map((q) => `<button class="vo" data-do="voice" data-v="${esc(q.voiceURI)}" aria-pressed="${voice() === q}">${esc(q.name.replace(/ \(.*?English.*?\)/, ''))}<small class="say">${esc(q.lang)}</small></button>`).join('') || '<p>이 폰에 영어 목소리가 없어요. 폰 설정에서 영어 음성을 내려받아 주세요.</p>'}<p class="fine">${IOS ? '아이폰 설정 > 손쉬운 사용 > 읽기 및 말하기 > 음성 > 영어에서 "프리미엄" 목소리를 받으면 더 자연스러워요.' : '휴대폰 설정에서 "텍스트 음성 변환"을 찾아 구글 음성의 영어(미국) 목소리를 받으면 더 자연스러워요.'}</p><div class="row">${btn('unlink', '연결 끊기')}${btn('close', '닫기', 'main')}</div>`); };
const DO = {
  open: (b) => openSc(b.dataset.v), home: () => { halt(); if (history.state && history.state.v) history.back(); else home(); }, go: start, stop: () => { halt(); practice(); }, cut: () => (S.cut = true), prev: () => move(-1), next: () => move(1), mode: (b) => { halt(); set.mode = b.dataset.v; S.res = null; keep(); practice(); }, ko: () => { set.ko = !set.ko; keep(); practice(); }, rate: () => { set.rate = RATES[(RATES.indexOf(set.rate) + 1) % RATES.length]; keep(); practice(); },
  mark: () => { const m = prog().mark, t = line().t; if (m[t]) delete m[t]; else m[t] = 1; keepPr(); practice(); }, ab: () => { const r = S.res; run(async (j) => { S.res = r; phase('say'); if (!(await say(line().t, j)) || !(await rest(0.25, j))) return; phase('mine'); await playBlob(r.b, j); }).then(() => { S.res = S.res || r; practice(); }); }, old: () => { const r = S.res; run(async (j) => { S.res = r; phase('mine'); await playBlob(r.first.blob, j); }); },
  sync: () => pull(true), set: settings, close: () => $('#dlg').close(), voice: (b) => { set.voice = b.dataset.v; keep(); settings(); const j = ++job; sess('playback'); say('Hey, are you still up?', j, 1).catch(() => toast('이 목소리는 나오지 않아요. 다른 목소리를 골라 주세요.')); }, tip: () => { set.tip = 1; keep(); home(); },
  unlink: (b) => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '정말 끊을까요?'; return; } link = box = null; Db.set('link', null); Db.set('had', {}); if (location.hash) history.replaceState(null, '', location.pathname); $('#dlg').close(); home(); },
  paste: () => dlg(`<h1>연결 글자 넣기</h1><p class="say">컴퓨터의 네모 무늬 아래 "연결 글자 복사"를 눌러 카톡으로 보내고, 여기에 붙여 넣으세요.</p><input id="lk" type="text" autocomplete="off" autocapitalize="off" placeholder="https://…"><div class="row">${btn('close', '닫기')}${btn('pasteOk', '잇기', 'main')}</div>`), pasteOk: async () => { const l = Box.parse($('#lk').value); if (!l) return toast('연결 글자가 아니에요. 처음부터 끝까지 복사했는지 봐 주세요.'); $('#dlg').close(); await join(l); pull(true); },
  rev: () => { S.open = false; history.pushState({ v: 'r' }, ''); review(); }, show: () => { S.open = true; review(); DO.hear(); }, hear: () => { const j = ++job; speechSynthesis.cancel(); say(rv.en, j).catch(() => {}); }, know: (b) => { const g = +b.dataset.v, o = rev[rv.en] || { lv: 0 }, lv = g ? Math.min(5, o.lv + 1) : 0; rev[rv.en] = { lv, due: today(Math.max(1, DUE[lv])) }; Db.set('rev', rev); S.open = false; job++; speechSynthesis.cancel(); review(); },
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b && !b.disabled) DO[b.dataset.do](b); else if (e.target === $('#dlg')) $('#dlg').close(); });
addEventListener('hashchange', () => { if (Box.parse(location.href)) location.reload(); }); // 이미 열려 있는 화면에서 무늬를 다시 찍었을 때
addEventListener('popstate', () => { if (S.view !== 'home') { halt(); home(); } }); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (S.on) { halt(); practice(); } } else pull(); });

(async () => {
  Object.assign(set, (await Db.get('set')) || {}); pr = (await Db.get('pr')) || {}; xs = (await Db.get('xs')) || []; rev = (await Db.get('rev')) || {}; last = (await Db.get('last')) || ''; scs = await Db.scs(); sess('playback');
  const saved = await Db.get('link'), l = Box.parse(location.href); if (l && (!saved || saved.s !== l.s || saved.db !== l.db) && !(APP && saved)) { if (saved) await Db.set('had', {}); await join(l); } else if (saved) { link = saved; box = await Box.open(saved); }
  if (!IOS) { document.head.append(Object.assign(document.createElement('link'), { rel: 'manifest', href: 'manifest.webmanifest' })); if (l) history.replaceState(null, '', location.pathname); } // 아이폰은 홈 화면 앱이 사파리와 저장 자리를 나눠 쓰지 않는다. 주소에 열쇠를 남겨 두어야 "홈 화면에 추가"한 앱도 이어진다
  history.replaceState(null, '', location.href); home(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); pull(); if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})().catch((e) => { $('#app').innerHTML = '<div class="scroll"><h1>열지 못했어요</h1><p class="say">개인 정보 보호 창이면 보통 창에서 다시 열어 주세요.</p></div>'; console.warn(e); });
