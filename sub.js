// 자막 읽기(SRT, VTT, SMI), 문장으로 잇기, 장면·덩어리 나누기, 받아쓰기 맞춰 보기. 화면과 상관없는 계산만 둔다.
(function (X) {
  X.decode = (buf) => {
    const b = new Uint8Array(buf);
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
    if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('euc-kr').decode(b); } // 옛 한글 자막
  };
  const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const clean = (s) => s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/\{\\[^}]*\}/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&(nbsp|amp|lt|gt|quot|apos);?/gi, (_, n) => ENT[n.toLowerCase()])
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/[♪♫#]+[^♪♫#\n]*[♪♫#]+|[♪♫]/g, ' ').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[ \t]+/g, ' ')
    .split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
  X.clean = clean;
  const shut = (c) => { const t = X.clean(c.text); return !t || X.ended(t) || /[—–-]["']?$/.test(t); }; // 말이 끝났거나 끊긴 자막
  // 장면을 처음 읽을 때 어디서 멈출지: 30초가 넘고 말이 2.5초 끊기면, 1분이 넘으면 1초만 끊겨도, 2분이 넘으면 문장이 끝나는 대로. 문장 중간에서는 멈추지 않는다(4초 넘게 조용하거나 2분 20초가 되면 멈춘다).
  X.sceneDone = (c, t, open, start) => { const n = c.length, on = t - start; if (on > 140 || (!n && on > 125)) return true; if (!n || open) return false; const len = c[n - 1].b - c[0].a, gap = t - c[n - 1].b, fin = shut(c[n - 1]); return on > 125 ? fin : (fin || gap >= 4) && ((len >= 30 && gap >= 2.5) || (len >= 60 && gap >= 1)); };
  // 읽은 자막 가운데 문장이 온전한 데만: [처음, 끝 다음]. 앞이 잘린 첫 문장과 뒤가 잘린 마지막 문장을 뺀다(네 장까지만 살핀다. 끝난 데를 못 찾으면 그대로 둔다)
  X.whole = (c) => {
    let i = 0, j = c.length, k; if (j && /^["']?[a-z]/.test(X.clean(c[0].text))) { k = c.findIndex(shut); if (k >= 0 && k < 4 && k < j - 1) i = k + 1; }
    for (k = j; k > i && j - k < 4 && !shut(c[k - 1]); ) k--; return [i, k > i && shut(c[k - 1]) ? k : j];
  };
  const T = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})\s*-->\s*(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;
  const sec = (h, m, s, f) => (+h || 0) * 3600 + +m * 60 + +s + +(f.padEnd(3, '0')) / 1000;
  const isKo = (cs) => { const t = cs.slice(0, 200).map((c) => c.text).join(''); return (t.match(/[가-힣]/g) || []).length > (t.match(/[a-z]/gi) || []).length * 0.4; };
  // 돌려주는 값: [{lang:'en'|'ko', cues:[{a,b,text}]}]
  X.parse = (raw) => {
    raw = raw.replace(/\r\n?/g, '\n');
    if (/<sync/i.test(raw)) {
      const by = {}, open = {};
      raw.split(/<sync/i).slice(1).forEach((p) => {
        const m = p.match(/start\s*=\s*["']?(\d+)/i); if (!m) return; const t = +m[1] / 1000, body = p.slice(p.indexOf('>') + 1).replace(/<\/?(body|sami)>[\s\S]*/i, '');
        body.split(/(?=<p[\s>])/i).forEach((q) => {
          if (!q.trim()) return; const k = ((q.match(/class\s*=\s*["']?([\w-]+)/i) || [])[1] || 'x').toUpperCase(), text = clean(q.replace(/\n/g, ' '));
          by[k] = by[k] || []; if (open[k]) { open[k].b = Math.min(t, open[k].a + 8); by[k].push(open[k]); open[k] = null; } if (text) open[k] = { a: t, b: t + 4, text };
        });
      });
      Object.keys(open).forEach((k) => open[k] && by[k].push(open[k]));
      return Object.values(by).filter((c) => c.length).map((cues) => ({ lang: isKo(cues) ? 'ko' : 'en', cues }));
    }
    const cues = [], ls = raw.split('\n');
    for (let i = 0; i < ls.length; i++) {
      const m = ls[i].match(T); if (!m) continue; const t = [];
      while (++i < ls.length && ls[i].trim() && !T.test(ls[i])) t.push(ls[i]);
      if (i < ls.length && T.test(ls[i])) { i--; if (/^\d+$/.test((t[t.length - 1] || '').trim())) t.pop(); }
      const text = clean(t.join('\n')); if (text) cues.push({ a: sec(m[1], m[2], m[3], m[4]), b: sec(m[5], m[6], m[7], m[8]), text });
    }
    cues.sort((x, y) => x.a - y.a); return cues.length ? [{ lang: isKo(cues) ? 'ko' : 'en', cues }] : [];
  };
  // 자막 조각을 말한 문장으로 잇는다. 한 조각에 두 사람이 말하면 글자 길이로 나눈다(대략).
  X.lines = (cues) => {
    const one = [];
    cues.forEach((c) => {
      const r = c.text.split('\n'), two = r.length > 1 && r.filter((l) => /^[-–]/.test(l)).length > 1 ? r.reduce((o, l) => (/^[-–]/.test(l) || !o.length ? o.push(l) : (o[o.length - 1] += ' ' + l), o), []) : [r.join(' ')];
      const sum = two.reduce((n, l) => n + l.length, 0); let t = c.a;
      two.forEach((l, i) => { const d = (c.b - c.a) * l.length / sum; let who = ''; const text = l.replace(/^[-–]\s*/, '').replace(/^([A-Z][A-Z .'-]{1,20}):\s*/, (_, w) => ((who = w.trim()), '')).trim(); if (text) one.push({ a: t, b: t + d, text, who, rough: two.length > 1, first: !i }); t += d; });
    });
    const out = [], cnt = (t) => t.split(/\s+/).filter(Boolean).length;
    one.forEach((c) => {
      const p = out[out.length - 1], low = /^(\.{2,}|…)?\s*["']?[a-z]/.test(c.text), gap = p ? c.a - p.b : 99; c.seg = [[c.a, c.b, cnt(c.text)]];
      const on = p && gap < 1.6 && c.b - p.a <= 20 && (!c.who || c.who === p.who) && (!c.rough || (c.first && low)) && (X.ended(p.text) ? /(\.{2,}|…)["']?$/.test(p.text) && low : !/[—–-]["']?$/.test(p.text) || low);
      if (on && (gap < 0.8 || X.breaks(p.text + ' ' + c.text)[cnt(p.text)] >= 2)) { p.b = c.b; p.text += ' ' + c.text; p.seg.push(...c.seg); p.rough = p.rough || c.rough; } else out.push({ ...c });
    });
    return out.flatMap((l) => (l.b - l.a > 8 ? part(l) : [l])).map((l) => ({ a: l.a, b: l.b, text: l.text, who: l.who, rough: l.rough, seg: l.seg.map(([a, b, n]) => [a - l.a, b - l.a, n]) }));
  };
  // 8초가 넘는 문장은 자막이 바뀌는 때나 문장이 끝난 때 가운데 뜻이 덜 깨지는 곳에서 나눈다
  const part = (l) => {
    const w = l.text.split(/\s+/).filter(Boolean), c = X.breaks(l.text), t = X.times(l.text, l.seg), at = new Map(); let k = 0; l.seg.forEach(([a, b, n], i) => { at.set(k, [a, i ? l.seg[i - 1][1] : a]); k += n; });
    const s = (i) => (i === w.length ? l.b : at.has(i) ? at.get(i)[0] : t[i]), e = (j) => (j === w.length ? l.b : at.has(j) ? at.get(j)[1] : t[j]);
    return split(w.length, (i) => (at.has(i) ? c[i] : X.ended(w[i - 1]) ? c[i] + 1 : c[i] <= -2 ? c[i] + 3 : 99), (i, j) => { const d = e(j) - s(i); return 0.6 + (d < 1.2 ? 2 : 0) + (d > 5 ? (d - 5) * 0.4 : 0) + (d > 8 ? (d - 8) * 2 : 0); }).map(([i, j]) => {
      const seg = []; let q = 0; l.seg.forEach(([a, b, n]) => { const x = Math.max(i, q), y = Math.min(j, q + n); if (y > x) seg.push([x === q ? a : t[x], y === q + n ? b : t[y], y - x]); q += n; }); return { ...l, a: s(i), b: e(j), text: w.slice(i, j).join(' '), seg };
    });
  };
  X.pair = (en, ko, shift = 0) => {
    const o = en.map(() => []);
    (ko || []).forEach((k) => {
      let best = -1, v = 0; const a = k.a + shift, b = k.b + shift;
      en.forEach((e, i) => { const x = Math.min(b, e.b) - Math.max(a, e.a); if (x > v) { v = x; best = i; } });
      if (best >= 0) o[best].push(k.text.replace(/\n/g, ' ').replace(/^[-–]\s*/, ''));
    });
    return o.map((x) => x.join(' '));
  };
  // 30초~2분짜리 장면으로 나눈다. 말이 끊기는 곳을 먼저 고른다.
  X.scenes = (ls) => {
    const out = []; let s = 0;
    for (let i = 1; i <= ls.length; i++) {
      if (i === ls.length) { out.push([s, i - 1]); break; }
      const len = ls[i - 1].b - ls[s].a, gap = ls[i].a - ls[i - 1].b;
      if ((len >= 30 && gap >= 2.5) || (len >= 60 && gap >= 1) || ls[i].b - ls[s].a > 120 || gap > 20) { out.push([s, i - 1]); s = i; }
    }
    return ls.length ? out : [];
  };
  /* ── 뜻 덩어리 ── 낱말 사이마다 "여기서 끊는 값"을 매기고, 값의 합이 가장 작은 나눔을 고른다. 낱말 수가 많다고 아무 데서나 끊지 않는다. */
  const set = (s) => new Set(s.split(' ')), own = 'll d ve'.split(' ');
  const SUBJ = set('i he she we they ' + ['i', 'he', 'she', 'we', 'they', 'you', 'it', 'that', 'there'].flatMap((p) => own.map((x) => `${p}'${x}`)).join(' ') + " i'm he's she's it's that's there's we're they're you're here's"), AMB = set('you it this that there everybody everyone somebody someone nobody anybody anyone'), OBJ = set('me him her us them myself yourself himself herself ourselves themselves itself');
  const AUX = set("am is are was were be been being do does did have has had will would can could shall should may might must cannot gonna wanna gotta let's ain't let"), isAux = (k) => AUX.has(k) || /n't$/.test(k), DET = set('the a an my your our their every'), DET2 = set('his her this that these those some any no each another both all one two three four five six seven eight nine ten few several many');
  const PREP = set('in on at with for from by about into onto through without under over during around near toward towards against between behind beside across inside outside within among except despite'), PART = set('up out off down back away along apart ahead together'), EITHER = set('in on over around by through'), STILL = set('hold come go hang move put turn get keep log sign fill carry drop stop bring take going coming');
  const SUB = set('because cause if when while until till unless although though whether whenever since once before after'), WH = set('what how why who whom whose which where whatever whoever wherever'), CO = set('and but or so nor'), DEG = set('very so too really just quite pretty more most less such as only even still also never always not ever almost already rather kinda sorta super exactly'), LEAD = set('even just only especially except right maybe'), HARD = set('the a an my your our their every and but or if because as even only just very of');
  const NOW = set('today tonight tomorrow yesterday now later again anymore anyway then'), WHEN = set('day days night nights morning afternoon evening week weeks weekend month months year years time times summer winter second minute hour'), INGNOT = set('thing something anything nothing everything morning evening king ring bring sing spring during wedding building meeting feeling');
  const FEEL = set("look looks looked looking feel feels felt feeling sound sounds sounded seem seems something anything nothing stuff more just be is was it's that's not"), MAKE = set('let make makes made help helped see saw watch hear heard have had'), VERB = set('know think want need like love get go come say feel look mean see have make take do said told got never always'), TALK = set('go come try wait stay nice good more sit sick');
  const TIGHT = new Set("as if|as though|what if|such as|because of|instead of|kind of|sort of|lot of|lots of|out of|front of|each other|one another|at all|as well|right now|right here|right there|right away|no one|or not|or something|or anything|or whatever|or so|or else|and stuff|and everything|of course|at least|how come|how about|what about|how much|how many|how long|how far|how old|how often|what time|what kind|no matter|never mind|come on|deal with|so much|so many|so far|more than|less than|rather than|other than|next to|close to|used to|got to|have to|has to|had to|having to|going to|want to|wants to|wanted to|need to|needs to|needed to|try to|trying to|tried to|supposed to|able to|about to|like to|love to|ought to|get to|gets to|ready to|how to|what to|where to|when to|who to|seem to|seems to|someone to|something to|anything to|nothing to|everything to|time to|you know|i mean|you guys|ice cream|thank you|a lot|a little|once in|in front|in case|of them|of us|of you|of it".split('|'));
  const key = (s) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ''), SHORT = /^["'(]*(mr|mrs|ms|dr|jr|sr|prof|st|vs)\.$/i;
  X.ended = (t) => { const w = String(t).trim().split(/\s+/).pop() || ''; return /[.?!…]["')\]]*$/.test(w) && !SHORT.test(w); }; // 문장이 끝났는지. "Mr."의 점은 문장 끝이 아니다
  // 낱말 i의 앞에서 끊는 값. 낮을수록 끊기 좋고, 8이 넘으면 뜻이 깨지는 자리다
  const cost = (raw, k, i) => {
    const r = raw[i - 1], L = k[i - 1], R = k[i], N = k[i + 1] || '', L2 = k[i - 2] || '', stop = (x) => x >= raw.length || /[^\w'’]$/.test(raw[x]), open = (x) => x === 0 || /[^\w'’]$/.test(raw[x - 1]), alone = stop(i), clause = SUBJ.has(N) || DET.has(N) || DET2.has(N) || AMB.has(N) || /^[A-Z]/.test(raw[i + 1] || '');
    if (X.ended(r)) return -4; if (/([;:—–]|--)["')]*$/.test(r) || /^[—–]|^--/.test(raw[i])) return -3; if (/,["')]*$/.test(r)) return -2;
    if (TIGHT.has(L + ' ' + R) || /^-\w/.test(raw[i])) return 9;
    const and = (R === 'and' || R === 'or') && !alone, pairUp = and && !SUBJ.has(k[i + 1] === 'i' ? '' : N) && (N === 'i' || OBJ.has(N) || (!clause && !WH.has(N) && !SUB.has(N) && !(STILL.has(N) && !TALK.has(L)) && ((R === 'and' ? TALK.has(L) || N === L || /^(forth|down)$/.test(N) : false) || stop(i + 1) || isAux(k[i + 2] || '') || PREP.has(k[i + 2] || '') || /^(that|who|to)$/.test(k[i + 2] || '')))) || (and && N === 'i' && (i === 1 || L2 === 'and')), strong = !alone && (SUB.has(R) || R === 'but' || (R === 'and' && !pairUp) || (R === 'so' && (SUBJ.has(N) || AMB.has(N) || DET.has(N) || SUB.has(N) || WH.has(N))));
    if (strong) return HARD.has(L) || LEAD.has(L) || (PREP.has(L) && /^(before|after|since|once)$/.test(R)) || (/^(am|is|are|was|were)$/.test(L) && !/^(and|but|so)$/.test(R)) || (L === 'ever' && R === 'since') || ((L === 'long' || L === 'soon' || L === 'right' || L === 'until') && DEG.has(L2)) ? 9 : R === 'and' ? (SUBJ.has(N) || AMB.has(N) ? 0.3 : 1) : 0.3;
    if (pairUp) return TALK.has(L) || N === L ? 7 : 5;
    // 앞 낱말이 뒤를 붙잡는 자리
    if (SUBJ.has(L) || DET.has(L) || CO.has(L) || SUB.has(L) || WH.has(L) || L === 'of' || L === 'than') return 9;
    if (isAux(L)) return 9; if (L === 'to' || (PREP.has(L) && !(EITHER.has(L) && (PREP.has(R) || R === 'to')))) return 9; if (L === 'like' && !SUBJ.has(L2) && !isAux(L2)) return 9;
    const cue = (PREP.has(R) || R === 'to') && !alone;
    if (L2 === 'how' && (SUBJ.has(R) || AMB.has(R))) return 8; if (L === 'that' && (SUBJ.has(R) || AMB.has(R))) return 9;
    if (AMB.has(L)) { if (isAux(R) || VERB.has(R)) return isAux(R) && (PREP.has(L2) || L2 === 'to') ? 2.6 : 9; if (!SUBJ.has(R) && !cue && !WH.has(R) && !DET.has(R) && !NOW.has(R) && !LEAD.has(R) && !/^(that|than|as|like)$/.test(R)) return /^(this|that)$/.test(L) ? 9 : 7.5; }
    if (DET2.has(L) && !SUBJ.has(R) && !cue && !WH.has(R) && !(L === 'her' && (DET.has(R) || DET2.has(R) || R === 'that'))) return 9; if (DEG.has(L)) return 8; if (OBJ.has(L) && MAKE.has(L2) && !cue && !WH.has(R)) return 8; if (L === 'all' && PREP.has(R)) return 9; if (/'s$/.test(L)) return 8; if (/^(last|next)$/.test(L)) return 9; if (/^(mr|mrs|ms|dr|jr|sr|prof|st)$/.test(L)) return 9;
    // 뒤 낱말로 가리는 자리
    if (R === 'of') return 6.5; if (PART.has(R)) return PART.has(L) ? 4 : 7; if (/^(here|there|home)$/.test(R)) return 6;
    if (R === 'ever' && N === 'since') return 0.5; if (R === 'all' && PREP.has(N)) return 2; if ((R === 'this' || R === 'that' || OBJ.has(R)) && PART.has(N)) return 8;
    if (LEAD.has(R) && (SUB.has(N) || WH.has(N))) return 0.5; if (R === 'as') return k.slice(Math.max(0, i - 4), i).includes('as') ? 8 : 1.5; if (R === 'than') return 2;
    if (R === 'to') { if (alone) return 9; const me = (OBJ.has(N) || N === 'you' || N === 'it') && (stop(i + 1) || !AUX.has(k[i + 2] || '')); return me ? 6 : /^(go|goes|going|went|gone|come|get|got|back)$/.test(L) ? 5 : OBJ.has(L) || L === 'you' ? 2.6 : 1.8; }
    if (R === 'like') return FEEL.has(L) ? 7 : 3.5;
    if (PREP.has(R)) { if (alone) return 8; if (OBJ.has(N) || ((N === 'you' || N === 'it') && !isAux(k[i + 2] || ''))) return 5.5; if (/^(here|there)$/.test(N)) return 3; if (EITHER.has(R) && STILL.has(L)) return clause ? 3.6 : 6.5; if (EITHER.has(R) && STILL.has(L) && (PREP.has(N) || N === 'to' || CO.has(N))) return 7; if (EITHER.has(L) && !STILL.has(L2)) return 4; return /^(look|listen|wait|talk|think|ask|car|worr|deal|pay|hop)(s|e|es|ed|ing|y|ying|ied)?$/.test(L) ? 2.4 : 2; }
    if (WH.has(R)) return alone ? 8 : R === 'who' || R === 'which' || R === 'where' ? 0.6 : 0.8;
    if (R === 'that') return alone || !N ? 7 : isAux(N) || VERB.has(N) ? 1.2 : clause ? 0.7 : /^(way|time|kind|one|much|bad|good|guy|thing)$/.test(N) ? 5 : 2.5;
    if (SUBJ.has(R)) return 1.2; if (AMB.has(R)) return MAKE.has(L) ? 8 : isAux(N) || VERB.has(N) ? 1.6 : R === 'this' && !alone ? 3.5 : /^(every|some|no|any)/.test(R) ? 4 : 8; if (OBJ.has(R) && !(R === 'her' && !alone)) return 8;
    if ((/^(last|next|this|every|all|one|the)$/.test(R) && WHEN.has(N)) || (/^(tomorrow|yesterday|friday|saturday|sunday|monday|tuesday|wednesday|thursday)$/.test(R) && WHEN.has(N))) return 1.8; if (WHEN.has(R)) return 8;
    if (DET.has(R) || DET2.has(R)) return OBJ.has(L) || L === 'you' || PART.has(L) ? 3 : 3.8; if (isAux(R)) return i > 2 && !open(i - 1) ? 2.6 : 7; if (R === 'maybe') return 1; if (NOW.has(R)) return 4.5;
    if (/ing$/.test(R) && !INGNOT.has(R)) return WHEN.has(L) || OBJ.has(L) ? 1.8 : 3.4; return 6;
  };
  const LONG = [9, 3.2, 1, 0, 0, 0, 0.5, 1.4, 2.8, 4.5, 6.3, 8.2, 10.5], long = (n) => { const a = Math.floor(n); return a >= 12 ? 10.5 + (n - 12) * 3 : LONG[a] + (LONG[a + 1] - LONG[a]) * (n - a); };
  // 가장 나은 나눔 고르기. at(i): i 앞에서 끊는 값, len(i, j): i부터 j 앞까지를 한 덩어리로 할 때의 값
  const split = (n, at, len) => { const B = [0], P = [0]; for (let j = 1; j <= n; j++) { B[j] = Infinity; for (let i = 0; i < j; i++) { const v = B[i] + (i ? at(i) : 0) + len(i, j); if (v < B[j] - 1e-9) { B[j] = v; P[j] = i; } } } const o = []; for (let j = n; j > 0; j = P[j]) o.unshift([P[j], j]); return o; };
  X.breaks = (text) => { const raw = text.split(/\s+/).filter(Boolean), k = raw.map(key); return raw.map((_, i) => (i ? cost(raw, k, i) : 0)); };
  X.chunks = (text) => {
    const raw = text.split(/\s+/).filter(Boolean), c = X.breaks(text), sy = raw.map((w) => X.syl(w)), sum = [0]; sy.forEach((x) => sum.push(sum[sum.length - 1] + x));
    return split(raw.length, (i) => c[i], (i, j) => 0.6 + long(Math.max(1, (j - i + (sum[j] - sum[i]) / 1.3) / 2))).map(([i, j]) => raw.slice(i, j).join(' '));
  };
  // 문장 안 낱말마다 말하기 시작하는 시각을 어림잡는다. 자막 조각이 바뀌는 때는 확실히 아는 시각이므로 거기에 맞추고, 그 안에서만 음절 수와 쉼표로 나눈다.
  // seg: [[시작, 끝, 낱말 수]]. slow: 한 음절에 많아야 이만큼(초). 자막은 말이 끝난 뒤에도 떠 있을 때가 많다.
  X.times = (text, seg, slow = 0.3) => {
    const w = text.split(/\s+/).filter(Boolean), out = []; let k = 0;
    seg.forEach(([a, b, n]) => {
      const ws = w.slice(k, k + n), v = ws.map((x, i) => Math.max(1, X.syl(x)) + (i === n - 1 ? 0.6 : X.ended(x) ? 1.8 : /[,;:—–-]["')]*$/.test(x) ? 0.9 : 0)), all = v.reduce((s, x) => s + x, 0) || 1, d = Math.min(b - a, all * slow + 0.2); let t = a;
      v.forEach((x) => { out.push(t); t += (d * x) / all; }); k += n;
    });
    return out;
  };
  X.syl = (t) => (t.toLowerCase().match(/[a-z']+/g) || []).reduce((n, w) => n + Math.max(1, (w.replace(/'(s|t|re|ve|ll|d|m)$/, '').replace(/(?<=[^aeiouyl])e$/, '').replace(/(?<=[^td])ed$/, '').match(/[aeiouy]+/g) || []).length), 0);
  const norm = (w) => w.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9']/g, '');
  X.words = (t) => t.split(/[\s—–-]+/).map((s) => ({ s, k: norm(s) })).filter((x) => x.k);
  // 받아쓴 것과 정답을 순서대로 맞춰 본다
  X.diff = (answer, typed) => {
    const A = X.words(answer), B = X.words(typed), n = A.length, m = B.length, D = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) D[i][j] = A[i].k === B[j].k ? D[i + 1][j + 1] + 1 : Math.max(D[i + 1][j], D[i][j + 1]);
    let i = 0, j = 0; const hit = new Array(n).fill(false);
    while (i < n && j < m) { if (A[i].k === B[j].k) { hit[i] = true; i++; j++; } else if (D[i + 1][j] >= D[i][j + 1]) i++; else j++; }
    return { words: A.map((x, q) => ({ s: x.s, ok: hit[q] })), hit: hit.filter(Boolean).length, all: n, extra: m - hit.filter(Boolean).length };
  };
  // 글자만 보고 짐작한 '붙어 들리기 쉬운 곳'. 실제 소리를 잰 것이 아니다.
  const RED = [[/\bgoing to (?=[a-z])/i, 'going to', 'gonna처럼 줄어들 수 있어요'], [/\bwant to\b/i, 'want to', 'wanna처럼 줄어들 수 있어요'], [/\bgot to\b/i, 'got to', 'gotta처럼 줄어들 수 있어요'], [/\b(have|has) to\b/i, 'have to', 'v가 f처럼, to가 짧게 들릴 수 있어요'], [/\b(did|would|could|should) you\b/i, null, 'd와 y가 붙어 "쥬"처럼 들릴 수 있어요'], [/\b(what|don't|won't|can't|but|get|let) you\b/i, null, 't와 y가 붙어 "츄"처럼 들릴 수 있어요'], [/\bkind of\b/i, 'kind of', 'kinda처럼 줄어들 수 있어요'], [/\b(\w+n't)\b/i, null, '끝의 t가 거의 안 들릴 수 있어요']];
  X.hints = (t) => {
    const o = []; RED.forEach(([r, n, h]) => { const m = t.match(r); if (m) o.push([(n || m[0]).trim(), h]); });
    const w = X.words(t.replace(/[,.;:?!]/g, '$& |')); const raw = t.split(/\s+/);
    for (let i = 0; i < raw.length - 1 && o.length < 4; i++) { if (/[a-z]$/i.test(raw[i]) && /[bcdfgklmnpstvz]e?$/i.test(raw[i]) && /^[aeiou]/i.test(raw[i + 1]) && !/^(one|use|uni|eu)/i.test(raw[i + 1])) o.push([raw[i] + ' ' + raw[i + 1].replace(/[^\w']/g, ''), '앞 낱말 끝소리가 다음 낱말로 넘어가요']); }
    return o.slice(0, 4);
  };
})(typeof module !== 'undefined' ? module.exports : (window.Sub = {}));
