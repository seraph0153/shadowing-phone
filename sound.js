// 녹음과 소리 재기. 모두 이 맥 안에서만 한다. 잴 수 없는 것(발음 정확도, 강세, 연음)은 점수를 만들지 않는다.
(function (X) {
  let ctx, vid, out, tapV, tapM, stream, micSrc, boot, cur;
  const tap = () => { const n = new AudioWorkletNode(ctx, 'tap'), z = ctx.createGain(); z.gain.value = 0; n.connect(z).connect(ctx.destination); n.on = null; n.port.onmessage = (e) => n.on && n.on.push(e.data); return n; };
  X.init = async (video) => {
    cur = video; if (!boot) boot = (async () => { ctx = new AudioContext(); await ctx.audioWorklet.addModule('tap.js'); out = ctx.createGain(); out.connect(ctx.destination); })(); await boot;
    if (!video.isNetflix && !vid) { vid = ctx.createMediaElementSource(video); tapV = tap(); vid.connect(out); vid.connect(tapV); }
    if (ctx.state !== 'running') await ctx.resume();
  };
  X.mute = (m) => { if (cur && cur.isNetflix) cur.muted = m; else if (out) out.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.015); };
  X.mic = async () => {
    if (stream && stream.active) return;
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true } });
    if (!tapM) tapM = tap(); micSrc = ctx.createMediaStreamSource(stream); micSrc.connect(tapM);
  };
  X.micOff = () => { if (stream) { stream.getTracks().forEach((t) => t.stop()); micSrc.disconnect(); stream = null; } };
  X.micOn = () => !!(stream && stream.active);
  const R = 16000;
  const join = (ps) => { const n = ps.reduce((s, p) => s + p.length, 0), o = new Float32Array(n); let k = 0; ps.forEach((p) => { o.set(p, k); k += p.length; }); return o; };
  const down = (x, r) => { const q = r / R, o = new Float32Array(Math.floor(x.length / q)); for (let i = 0; i < o.length; i++) { const a = Math.floor(i * q), b = Math.max(a + 1, Math.floor((i + 1) * q)); let s = 0; for (let k = a; k < b; k++) s += x[k]; o[i] = s / (b - a); } return o; };
  X.start = (w) => { const n = w === 'mic' ? tapM : tapV; n.on = []; };
  X.stop = (w) => { const n = w === 'mic' ? tapM : tapV; const p = n.on || []; n.on = null; return down(join(p), ctx.sampleRate); };
  X.level = () => { const p = tapM && tapM.on; if (!p || !p.length) return 0; const x = p[p.length - 1]; let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / x.length); };
  X.wav = (x) => {
    const b = new DataView(new ArrayBuffer(44 + x.length * 2)), s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
    s(0, 'RIFF'); b.setUint32(4, 36 + x.length * 2, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, R, true); b.setUint32(28, R * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, x.length * 2, true);
    for (let i = 0; i < x.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true); return new Blob([b.buffer], { type: 'audio/wav' });
  };
  X.unwav = (buf) => { const i = new Int16Array(buf, 44), o = new Float32Array(i.length); for (let k = 0; k < i.length; k++) o[k] = i[k] / 32768; return o; };
  let play = null;
  X.play = (x) => new Promise((ok) => { X.hush(); const b = ctx.createBuffer(1, Math.max(1, x.length), R); b.copyToChannel(x, 0); const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.onended = () => { if (play === s) play = null; ok(); }; play = s; s.start(); });
  X.hush = () => { if (play) { try { play.stop(); } catch {} play = null; } };
  // 배경 소리 때문에 높이가 한 옥타브쯤 순간 이동한 토막을 이웃에 맞춘다. 천천히 오르내린 것은 그대로 둔다.
  const octave = (g) => {
    for (let turn = 0; turn < 24; turn++) {
      const seg = []; let p = -99; g.forEach((q, i) => { if (!q) return; if (i - p > 4 || Math.abs(12 * Math.log2(q / g[p])) > 8.5) seg.push([i, i, i - p <= 4]); else seg[seg.length - 1][1] = i; p = i; }); let hit = false;
      for (let k = 1; k < seg.length; k++) { if (!seg[k][2]) continue; const A = seg[k - 1], B = seg[k], d = 12 * Math.log2(g[B[0]] / g[A[1]]), s = A[1] - A[0] < B[1] - B[0] ? A : B, oct = Math.abs(d) >= 9.5 && Math.abs(d) <= 14.5, f = oct ? ((s === B) === (d > 0) ? 0.5 : 2) : s[1] - s[0] < 8 ? 0 : 1; if (f === 1) continue; for (let i = s[0]; i <= s[1]; i++) g[i] *= f; hit = true; break; }
      if (!hit) break;
    }
  };
  // 10ms마다 크기와 높낮이를 잰다
  X.measure = (x, r = R) => {
    const h = Math.round(r * 0.01), n = Math.floor(x.length / h), env = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let k = i * h; k < (i + 1) * h; k++) s += x[k] * x[k]; env[i] = Math.sqrt(s / h); }
    const sm = env.map((_, i) => ((env[i - 1] || 0) + env[i] + (env[i + 1] || 0)) / 3), so = [...sm].sort((a, b) => a - b), top = so[Math.floor(n * 0.95)] || 0, floor = so[Math.floor(n * 0.1)] || 0;
    if (top < 0.004) return { quiet: true, env, dur: 0, pauses: [], f0: [], n };
    const th = Math.max(top * 0.1, Math.min(floor * 2.5, top * 0.35), 0.002), on = [...sm].map((v) => v > th);
    let a = on.findIndex((v, i) => v && on[i + 1] && on[i + 2] && on[i + 3]), b = n - 1; while (b > a && !(on[b] && on[b - 1] && on[b - 2])) b--; if (a < 0) return { quiet: true, env, dur: 0, pauses: [], f0: [], n };
    const pauses = []; for (let i = a, s = -1; i <= b; i++) { if (!on[i]) { if (s < 0) s = i; } else { if (s >= 0 && i - s >= 25) pauses.push([s, i]); s = -1; } }
    const lo = Math.floor(r / 400), hi = Math.ceil(r / 75), W = Math.round(r * 0.032), f0 = new Array(n).fill(0);
    for (let i = a; i <= b; i++) {
      if (!on[i]) continue; const p = i * h; if (p + W + hi >= x.length) break; let best = 0, L = 0, e0 = 0; for (let k = 0; k < W; k++) e0 += x[p + k] ** 2; const c = [];
      for (let l = lo; l <= hi; l++) { let s = 0, e = 0; for (let k = 0; k < W; k += 2) { s += x[p + k] * x[p + k + l]; e += x[p + k + l] ** 2; } const v = (2 * s) / Math.sqrt(e0 * e * 2 + 1e-12) / 1.4142; c[l] = v; if (v > best) { best = v; L = l; } }
      if (best > 0.62) { for (let l = lo + 1; l < L; l++) if (c[l] > best * 0.9 && c[l] >= c[l - 1] && c[l] >= c[l + 1]) { L = l; break; } f0[i] = r / L; }
    }
    const med = (v) => { v = v.slice().sort((p, q) => p - q); return v[v.length >> 1]; }, g = f0.map((v, i) => { if (!v) return 0; const w = f0.slice(Math.max(0, i - 2), i + 3).filter(Boolean); return w.length < 3 ? 0 : med(w); });
    octave(g); const v = g.filter(Boolean), base = v.length ? med(v) : 0, st = g.map((q) => (q ? 12 * Math.log2(q / base) : null)), ss = st.filter((q) => q !== null).sort((p, q) => p - q), voiced = v.length / (b - a + 1);
    return { env, a, b, n, dur: (b - a + 1) / 100, pauses, st, voiced, base, range: v.length >= 20 && voiced > 0.25 ? ss[Math.floor(ss.length * 0.95)] - ss[Math.floor(ss.length * 0.05)] : null };
  };
  // 원본과 내 녹음을 견줘 '무엇을 고칠지'를 말로 적는다. 잰 것만 말한다.
  X.advice = (o, m, syl) => {
    if (m.quiet) return { rows: [], tips: ['목소리가 거의 들어오지 않았어요. 마이크를 확인하고 조금 더 크게 말해 보세요.'] };
    const f = (x) => x.toFixed(1), talk = (q) => q.dur - q.pauses.reduce((s, p) => s + (p[1] - p[0]) / 100, 0), rows = [], tips = [], ok = o && !o.quiet;
    rows.push(['말한 시간', ok ? f(o.dur) + '초' : '–', f(m.dur) + '초']); rows.push(['1초에 말한 음절', ok ? '약 ' + f(syl / talk(o)) : '–', '약 ' + f(syl / talk(m))]);
    rows.push(['중간에 쉰 곳', ok ? o.pauses.length + '번' : '–', m.pauses.length + '번']); rows.push(['높낮이 폭', ok && o.range !== null ? f(o.range) + '반음' : '못 쟀어요', m.range !== null ? f(m.range) + '반음' : '못 쟀어요']);
    if (ok) {
      const d = m.dur - o.dur;
      if (m.pauses.length > o.pauses.length) { const p = m.pauses[0]; tips.push(`시작하고 ${f((p[0] - m.a) / 100)}초쯤에서 끊겼어요. 그 앞뒤를 한 덩어리로 붙여 보세요.`); }
      if (m.dur > o.dur * 1.25) tips.push(`원본보다 ${f(d)}초 길어요. 힘을 줄 낱말만 또렷하게, 나머지는 짧게 해 보세요.`); else if (m.dur < o.dur * 0.75) tips.push(`원본보다 ${f(-d)}초 빨라요. 중요한 낱말을 조금 더 길게 끌어 보세요.`);
      if (o.range !== null && m.range !== null && m.range < o.range * 0.6) tips.push('원본보다 높낮이가 평평해요. 힘준 낱말에서 소리를 더 올려 보세요.');
      if (!tips.length) tips.push('길이, 쉬는 곳, 높낮이가 원본과 비슷해요. 이제 자막을 끄고 해 보세요.');
    }
    return { rows, tips };
  };
  X.RATE = R;
})(typeof module !== 'undefined' ? module.exports : (window.Snd = {}));
