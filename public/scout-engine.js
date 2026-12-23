/* Estudo de aliança: o que ela mais joga e o que tem mais chance de vencê-la.
   Puro e determinístico (sem DOM). Usa só as batalhas lançadas:
   - composições e personagens mais usados pela aliança (no mapa, se houver lutas suficientes);
   - placar de cada personagem contra os que ela usa (todas as lutas, nossas e de outras alianças);
   - histórico dos nossos jogadores com cada personagem.
   Tudo suavizado (poucos dados puxam para 50%) e com peso maior para lutas recentes. */
(function(root, factory){ if(typeof module === 'object' && module.exports) module.exports = factory(); else root.ScoutEngine = factory(); })(typeof self !== 'undefined' ? self : this, function(){
  const HALF_LIFE_DAYS = 60, K_MATCH = 4, K_DIRECT = 3, K_PLAYER = 3, MAP_BOOST = 1.5, PLAYER_SHARE = 0.2, MIN_EV = 2;
  const uniq = (a) => [...new Set(a.filter(Boolean))];
  const lc = (s) => String(s || '').trim().toLowerCase();

  function weight(date, now){
    const t = Date.parse((date || '1970-01-01') + 'T12:00:00Z');
    return Math.pow(0.5, Math.max(0, (now - t) / 864e5) / HALF_LIFE_DAYS);
  }
  // [lado A, lado B] de uma batalha. "we" = lado da We Sink.
  function sides(b){
    const third = b.kind === 'third';
    const A = {ally: third ? b.alliance : 'We Sink', we: !third, won: b.result === 'w',
      pl: (b.our || []).map(s => ({p: (third ? s.n : s.p) || '', c: s.c || ''})).filter(x => x.c)};
    const B = {ally: third ? b.alliance2 : b.alliance, we: false, won: b.result === 'l',
      pl: (b.enemy || []).map((c, i) => ({p: ((third ? b.enemyN : b.enemyP) || [])[i] || '', c})).filter(x => x.c)};
    A.chars = uniq(A.pl.map(x => x.c)); B.chars = uniq(B.pl.map(x => x.c));
    return [A, B];
  }
  const keyOf = (chars) => [...chars].sort().join('+');

  function scout(battles, opt){
    const now = opt.now || Date.now(), map = opt.map || '', ally = lc(opt.ally);
    const all = (battles || []).filter(b => b.result === 'w' || b.result === 'l');
    const mapW = (b) => map && b.map === map ? MAP_BOOST : 1;

    /* 1) o que a aliança joga */
    const theirAll = [];
    all.forEach(b => sides(b).forEach(s => { if(!s.we && lc(s.ally) === ally && s.chars.length) theirAll.push({b, s, w: weight(b.date, now)}); }));
    const onMap = map ? theirAll.filter(x => x.b.map === map) : [];
    const scopeMap = !!map && onMap.length >= 2;
    const their = scopeMap ? onMap : theirAll;
    const totalW = their.reduce((a, x) => a + x.w, 0) || 1;

    const compMap = new Map();
    their.forEach(x => {
      const k = keyOf(x.s.chars);
      if(!compMap.has(k)) compMap.set(k, {chars: [...x.s.chars].sort(), n: 0, ws: 0, w: 0, l: 0, last: ''});
      const e = compMap.get(k); e.n++; e.ws += x.w; if(x.s.won) e.w++; else e.l++; if(x.b.date > e.last) e.last = x.b.date;
    });
    const comps = [...compMap.values()].sort((a, b) => b.ws - a.ws || b.n - a.n).slice(0, 4);
    const share = new Map(), rawN = new Map();
    their.forEach(x => x.s.chars.forEach(c => { share.set(c, (share.get(c) || 0) + x.w); rawN.set(c, (rawN.get(c) || 0) + 1); }));
    const chars = [...share].map(([c, v]) => ({c, share: v / totalW, n: rawN.get(c)})).sort((a, b) => b.share - a.share || b.n - a.n);
    let target = chars.filter(x => x.share >= 0.3).slice(0, 6);
    if(target.length < 3) target = chars.slice(0, 5);
    const tSum = target.reduce((a, x) => a + x.share, 0) || 1;
    const u = new Map(target.map(x => [x.c, x.share / tSum]));

    /* 2) placar personagem x personagem (todas as lutas) e jogadores nossos */
    const mm = new Map(), ev = new Map(), pc = new Map(), pAll = new Map(), weUsed = new Map();
    const bump = (m, k) => { if(!m.has(k)) m.set(k, {n: 0, w: 0, rn: 0, rw: 0}); return m.get(k); };
    all.forEach(b => {
      const [A, B] = sides(b), w = weight(b.date, now) * mapW(b);
      [[A, B], [B, A]].forEach(([me, op]) => {
        const hits = op.chars.some(y => u.has(y));
        me.chars.forEach(x => {
          op.chars.forEach(y => { const e = bump(mm, x + '|' + y); e.n += w; e.rn++; if(me.won){ e.w += w; e.rw++; } });
          if(hits) ev.set(x, (ev.get(x) || 0) + 1);
          if(me.we) weUsed.set(x, (weUsed.get(x) || 0) + 1);
        });
        if(me.we) me.pl.forEach(s => {
          if(!s.p) return;
          const e = bump(pc, lc(s.p) + '|' + s.c), a = bump(pAll, lc(s.p));
          [e, a].forEach(z => { z.n += w; z.rn++; if(me.won){ z.w += w; z.rw++; } });
          e.name = s.p;
        });
      });
    });
    const pRate = (p, c) => {
      const a = pAll.get(lc(p)), e = pc.get(lc(p) + '|' + c); if(!e) return null;
      const base = ((a ? a.w : 0) + 2 * 0.5) / ((a ? a.n : 0) + 2);
      return (e.w + K_PLAYER * base) / (e.n + K_PLAYER);
    };
    const playersFor = (c) => {
      const out = [];
      pc.forEach((e, k) => { if(k.endsWith('|' + c) && e.rn >= MIN_EV) out.push({p: e.name, n: e.rn, w: e.rw, rate: pRate(e.name, c)}); });
      return out.sort((a, b) => b.rate - a.rate || b.n - a.n).slice(0, 2);
    };
    const mu = (x) => {
      let s = 0, ws = 0;
      u.forEach((uy, y) => { const e = mm.get(x + '|' + y), p = ((e ? e.w : 0) + K_MATCH * 0.5) / ((e ? e.n : 0) + K_MATCH); s += uy * p; ws += uy; });
      return ws ? s / ws : 0.5;
    };
    const rank = new Map();      // nota do personagem: 80% placar contra eles + 20% melhor jogador nosso nele
    const candChars = new Set([...weUsed.keys(), ...[...ev.keys()]]);
    candChars.forEach(x => {
      const pl = playersFor(x), best = pl.length ? pl[0].rate : 0.5;
      rank.set(x, {c: x, chance: mu(x), r: (1 - PLAYER_SHARE) * mu(x) + PLAYER_SHARE * best, ev: ev.get(x) || 0, used: weUsed.get(x) || 0, players: pl});
    });
    const picks = [...rank.values()].filter(x => x.ev >= MIN_EV).sort((a, b) => b.r - a.r || b.ev - a.ev).slice(0, 6);

    /* 3) composições nossas já testadas, avaliadas contra a aliança */
    const weBat = all.filter(b => b.kind !== 'third');
    const direct = weBat.filter(b => lc(b.alliance) === ally);
    const cm = new Map();
    weBat.forEach(b => {
      const chars = uniq((b.our || []).map(s => s.c)); if(chars.length < 4) return;
      const k = keyOf(chars);
      if(!cm.has(k)) cm.set(k, {chars: [...chars].sort(), n: 0, dn: 0, dw: 0, rdn: 0, rdw: 0, last: '', players: []});
      const e = cm.get(k); e.n++;
      if(b.date >= e.last){ e.last = b.date; e.players = (b.our || []).filter(s => s.p).map(s => ({p: s.p, c: s.c})); }
      if(lc(b.alliance) === ally){ const w = weight(b.date, now) * mapW(b); e.dn += w; e.rdn++; if(b.result === 'w'){ e.dw += w; e.rdw++; } }
    });
    const tested = [...cm.values()].map(e => {
      const cmp = e.chars.reduce((a, c) => a + (rank.has(c) ? rank.get(c).r : 0.5), 0) / e.chars.length;
      const score = (e.dw + K_DIRECT * cmp) / (e.dn + K_DIRECT);
      const evid = e.chars.reduce((a, c) => a + (ev.get(c) || 0), 0) / e.chars.length;
      return {chars: e.chars, n: e.n, w: e.rdw, l: e.rdn - e.rdw, score, evid, last: e.last, players: e.players};
    }).sort((a, b) => b.score - a.score || b.n - a.n).slice(0, 3);

    const nAll = theirAll.length;
    return {ally: opt.ally, map, scopeMap, mapN: onMap.length, nAll, nUsed: their.length, weN: direct.length,
      comps, chars: chars.slice(0, 8), target: target.map(x => x.c), picks, tested,
      confidence: nAll < 3 ? 'baixa' : nAll < 8 ? 'média' : 'alta'};
  }
  return {scout};
});
