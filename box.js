// 컴퓨터와 폰 사이의 보관함. 문장 글자만 암호로 잠가 넣고 꺼낸다. 열쇠는 네모 무늬(QR)로만 건네고 보관함에는 올리지 않는다.
// 보관함(파이어베이스 실시간 데이터베이스) 안: box/<이름>/i/<칸> = 넣은 때, box/<이름>/s/<칸> = 잠근 글
(function (X) {
  const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const un = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), te = new TextEncoder(), sha = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode(s))), hex = (u, n) => [...u.subarray(0, n)].map((x) => x.toString(16).padStart(2, '0')).join('');
  X.secret = () => b64(crypto.getRandomValues(new Uint8Array(16)));
  X.link = (app, db, s) => `${app}#p=1~${db}~${s}`;
  X.parse = (t) => { const m = /#p=1~([\w.:-]+)~([\w-]{22})(?![\w-])/.exec(String(t)); return m && /^([\w-]+(\.[\w-]+)?\.(firebasedatabase\.app|firebaseio\.com)|localhost:\d+)$/.test(m[1]) ? { db: m[1], s: m[2] } : null; }; // 정해 둔 보관함 주소만 받는다
  X.open = async ({ db, s }) => {
    const id = hex(await sha('box ' + s), 16), key = await crypto.subtle.importKey('raw', await sha('key ' + s), 'AES-GCM', false, ['encrypt', 'decrypt']), root = `${db.startsWith('localhost') ? 'http' : 'https'}://${db}/box/${id}`;
    const ask = async (p, o = {}) => { const r = await fetch(`${root}/${p}.json${o.method ? '?print=silent' : ''}`, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(15000), ...o }); if (!r.ok) throw new Error('box ' + r.status); return o.method ? null : r.json(); };
    return {
      id, name: async (k) => hex(await sha(`name ${s} ${k}`), 8), index: async () => (await ask('i')) || {},
      put: async (k, v) => { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(k) }, key, te.encode(JSON.stringify(v)))), a = new Uint8Array(12 + c.length); a.set(iv); a.set(c, 12); await ask('s/' + k, { method: 'PUT', body: JSON.stringify(b64(a)) }); await ask('i/' + k, { method: 'PUT', body: String(Date.now()) }); },
      get: async (k) => { const t = await ask('s/' + k); if (!t) return null; const a = un(t); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: a.subarray(0, 12), additionalData: te.encode(k) }, key, a.subarray(12)))); },
      del: async (k) => { await ask('i/' + k, { method: 'DELETE' }); await ask('s/' + k, { method: 'DELETE' }); }, drop: () => ask('', { method: 'DELETE' }),
    };
  };
})(typeof module !== 'undefined' ? module.exports : (window.Box = {}));
