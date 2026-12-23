/* ================= Motor de sugestão de equipes =================
   Entrada: membros (com funções), batalhas já lançadas, regras de duplas e o mapa de cada equipe.
   Saída: 4 equipes (6 titulares + 2 reservas), com o motivo de cada escolha.
   - Resultado de cada jogador (e dele em cada mapa) com peso maior nas lutas recentes (meia-vida de 60 dias)
     e "puxado" para a média quando há poucas lutas (pouca amostra não manda sozinha).
   - Sinergia de duplas: como o par se saiu junto, comparado ao que se esperaria de cada um.
   - Regras da liderança: "só joga com" (obrigatória), "prefere" e "não fica com".
   Sem biblioteca e sem aleatoriedade: o mesmo dado gera sempre a mesma sugestão. */
(function (root) {
  const SLOT_RULES = [
    { roles: ['tank'], label: 'Tank' }, { roles: ['support'], label: 'Support' }, { roles: ['ranged'], label: 'DPS Ranged' },
    { roles: ['melee', 'bruiser'], label: 'DPS Melee ou Bruiser' }, { roles: ['melee', 'bruiser'], label: 'DPS Melee ou Bruiser' }, { roles: ['melee', 'bruiser'], label: 'DPS Melee ou Bruiser' }
  ];
  const N_RES = 2, HALF_LIFE_DAYS = 60, K_PLAYER = 4, K_MAP = 3, K_PAIR = 4;
  const PRIMARY_BONUS = 4, PREFER_BONUS = 10, AVOID_PENALTY = 25, SYN_WEIGHT = 0.5, BALANCE_LAMBDA = 0.01, EMPTY_PENALTY = 40;

  const STAGE_WEIGHT = { quartas: 1.25, semi: 1.5, final: 2 }; // lutas decisivas contam mais
  function battleTime(b) {
    const t = Date.parse(String(b.date || '') + 'T20:00:00-03:00');
    return Number.isFinite(t) ? t : (b.ts || 0);
  }

  function buildStats(battles, now) {
    const players = {}, pairs = {};
    let gW = 0, gN = 0, used = 0;
    const get = (n) => (players[n] ||= { W: 0, N: 0, wins: 0, n: 0, maps: {} });
    for (const b of battles || []) {
      if (!b || b.kind === 'third' || (b.result !== 'w' && b.result !== 'l')) continue;
      const nicks = [...new Set((b.our || []).map((s) => String(s.p || '').toLowerCase()).filter(Boolean))];
      if (!nicks.length) continue;
      used++;
      const age = Math.max(0, (now - battleTime(b)) / 864e5), w = Math.pow(0.5, age / HALF_LIFE_DAYS) * (STAGE_WEIGHT[b.stage] || 1), win = b.result === 'w' ? 1 : 0;
      gW += w * win; gN += w;
      for (const n of nicks) {
        const p = get(n); p.W += w * win; p.N += w; p.n++; p.wins += win;
        const m = (p.maps[b.map] ||= { W: 0, N: 0, wins: 0, n: 0 }); m.W += w * win; m.N += w; m.n++; m.wins += win;
      }
      for (let i = 0; i < nicks.length; i++) for (let j = i + 1; j < nicks.length; j++) {
        const k = [nicks[i], nicks[j]].sort().join('|');
        const q = (pairs[k] ||= { W: 0, N: 0, wins: 0, n: 0 }); q.W += w * win; q.N += w; q.n++; q.wins += win;
      }
    }
    return { players, pairs, prior: gN > 0 ? gW / gN : 0.5, used };
  }

  function suggest(opts) {
    const now = opts.now || Date.now(), balance = opts.balance !== false;
    const teams = opts.teams || [{ id: '1', map: '' }, { id: '2', map: '' }, { id: '3', map: '' }, { id: '4', map: '' }];
    const stats = buildStats(opts.battles, now);
    const low = (s) => String(s || '').toLowerCase();
    const members = (opts.roster || []).map((m) => ({ nick: m.nick, key: low(m.nick), roles: m.roles || [], primary: m.primary || '' }));
    const byKey = Object.fromEntries(members.map((m) => [m.key, m]));
    const rules = (opts.rules || []).filter((r) => byKey[low(r.a)] && byKey[low(r.b)] && low(r.a) !== low(r.b)).map((r) => ({ a: low(r.a), b: low(r.b), k: r.k }));
    const onlyRules = rules.filter((r) => r.k === 'only');

    const overall = (key) => { const p = stats.players[key]; return ((p ? p.W : 0) + K_PLAYER * stats.prior) / ((p ? p.N : 0) + K_PLAYER); };
    const mapRate = (key, map) => {
      const o = overall(key); if (!map) return o;
      const m = stats.players[key] && stats.players[key].maps[map];
      return ((m ? m.W : 0) + K_MAP * o) / ((m ? m.N : 0) + K_MAP);
    };
    const synergy = (a, b) => {
      const q = stats.pairs[[a, b].sort().join('|')]; if (!q) return 0;
      const base = (overall(a) + overall(b)) / 2;
      return ((q.W + K_PAIR * base) / (q.N + K_PAIR) - base) * 100;
    };
    const canTitular = (m, i) => m.roles.some((r) => SLOT_RULES[i].roles.includes(r));
    const reserveOnly = (m) => !m.roles.some((r) => r !== 'reserva');
    const slotScore = (m, i, map) => 100 * mapRate(m.key, map) + (SLOT_RULES[i].roles.includes(m.primary) ? PRIMARY_BONUS : 0);
    const reserveScore = (m, map) => 100 * mapRate(m.key, map) * 0.5;

    // posições: ['t', time, vaga, 's'|'r']; where[key] = posição
    const posList = [];
    teams.forEach((t, ti) => { for (let i = 0; i < SLOT_RULES.length; i++) posList.push({ ti, kind: 's', i }); for (let i = 0; i < N_RES; i++) posList.push({ ti, kind: 'r', i }); });
    const grid = teams.map(() => ({ s: Array(SLOT_RULES.length).fill(null), r: Array(N_RES).fill(null) }));
    const placedAt = {}; // key -> {ti, kind, i}
    const put = (key, p) => { if (key) { grid[p.ti][p.kind][p.i] = key; placedAt[key] = p; } };
    const take = (p) => { const k = grid[p.ti][p.kind][p.i]; if (k) { grid[p.ti][p.kind][p.i] = null; delete placedAt[k]; } return k; };
    const eligible = (key, p) => { const m = byKey[key]; if (!m) return false; if (p.kind === 'r') return true; return !reserveOnly(m) && canTitular(m, p.i); };

    const violations = () => { let v = 0; for (const r of onlyRules) { const pa = placedAt[r.a]; if (pa) { const pb = placedAt[r.b]; if (!pb || pb.ti !== pa.ti) v++; } } return v; };
    const teamKeys = (ti) => [...grid[ti].s, ...grid[ti].r].filter(Boolean);
    const strengths = () => teams.map((t, ti) => grid[ti].s.reduce((sum, k, i) => sum + (k ? slotScore(byKey[k], i, opts.useMaps === false ? '' : t.map) : 0), 0));
    function objective() {
      let total = 0;
      teams.forEach((t, ti) => {
        const map = opts.useMaps === false ? '' : t.map;
        grid[ti].s.forEach((k, i) => { if (k) total += slotScore(byKey[k], i, map); else total -= EMPTY_PENALTY; });
        grid[ti].r.forEach((k) => { if (k) total += reserveScore(byKey[k], map); });
        const ks = teamKeys(ti);
        for (let x = 0; x < ks.length; x++) for (let y = x + 1; y < ks.length; y++) total += synergy(ks[x], ks[y]) * SYN_WEIGHT;
        for (const r of rules) {
          if (r.k === 'only') continue;
          if (ks.includes(r.a) && ks.includes(r.b)) total += r.k === 'prefer' ? PREFER_BONUS : -AVOID_PENALTY;
        }
      });
      total -= violations() * 10000;
      if (balance) { const S = strengths(), mean = S.reduce((a, b) => a + b, 0) / S.length; total -= BALANCE_LAMBDA * S.reduce((a, s) => a + (s - mean) * (s - mean), 0) / SLOT_RULES.length; }
      return total;
    }

    const dependsOn = {}; onlyRules.forEach((r) => { (dependsOn[r.a] ||= []).push(r.b); });
    const blocked = {}; // key -> motivo

    const reset = () => { grid.forEach((g) => { g.s.fill(null); g.r.fill(null); }); for (const k of Object.keys(placedAt)) delete placedAt[k]; for (const k of Object.keys(blocked)) delete blocked[k]; };
    function construct(mode) {
      reset();
      // 1) duplas obrigatórias entram juntas (quem "só joga com" alguém vem na mesma equipe dele)
      const freePos = (ti, onlyKind) => posList.filter((p) => p.ti === ti && !grid[p.ti][p.kind][p.i] && (!onlyKind || p.kind === onlyKind));
      function bestPlaceFor(key, teamIdx) {
        let best = null, bestObj = -Infinity;
        for (const ti of teamIdx) for (const p of freePos(ti)) {
          if (!eligible(key, p)) continue;
          put(key, p); const o = objective(); take(p);
          if (o > bestObj) { bestObj = o; best = p; }
        }
        return best;
      }
      const pending = [...onlyRules];
      for (let guard = 0; guard < 50 && pending.length; guard++) {
        const r = pending.shift();
        if (placedAt[r.a]) continue;
        const all = teams.map((_, i) => i);
        if (placedAt[r.b]) {
          const p = bestPlaceFor(r.a, [placedAt[r.b].ti]);
          if (p) put(r.a, p); else blocked[r.a] = 'não coube na equipe de ' + byKey[r.b].nick;
          continue;
        }
        if (dependsOn[r.b] && dependsOn[r.b].some((x) => !placedAt[x] && x !== r.a)) { /* b também depende de alguém: segue a ordem */ }
        // escolhe a equipe onde o par rende mais
        let best = null, bestObj = -Infinity;
        for (const ti of all) {
          const pb = bestPlaceFor(r.b, [ti]); if (!pb) continue;
          put(r.b, pb);
          const pa = bestPlaceFor(r.a, [ti]);
          if (pa) { put(r.a, pa); const o = objective(); take(pa); if (o > bestObj) { bestObj = o; best = { ti, pb, pa }; } }
          take(pb);
        }
        if (best) { put(r.b, best.pb); put(r.a, best.pa); } else blocked[r.a] = 'não há vaga compatível junto de ' + byKey[r.b].nick;
      }

      // 2) preenche as vagas: a equipe mais fraca escolhe primeiro (equilibra) e cada vaga recebe o melhor disponível
      const okDep = (key, ti) => !(dependsOn[key] || []).some((b) => !placedAt[b] || placedAt[b].ti !== ti);
      const pool = () => members.filter((m) => !placedAt[m.key] && !blocked[m.key]);
      for (const slotIdx of [0, 1, 2, 3, 4, 5]) {
        const order = mode === 'balanced' ? teams.map((_, i) => i).sort((x, y) => strengths()[x] - strengths()[y] || x - y) : teams.map((_, i) => i);
        for (const ti of order) {
          if (grid[ti].s[slotIdx]) continue;
          const map = opts.useMaps === false ? '' : teams[ti].map;
          const cand = pool().filter((m) => eligible(m.key, { kind: 's', i: slotIdx }) && okDep(m.key, ti)).sort((x, y) => slotScore(y, slotIdx, map) - slotScore(x, slotIdx, map) || x.key.localeCompare(y.key));
          if (cand.length) put(cand[0].key, { ti, kind: 's', i: slotIdx });
        }
      }
      for (let ri = 0; ri < N_RES; ri++) for (let ti = 0; ti < teams.length; ti++) {
        if (grid[ti].r[ri]) continue;
        const map = opts.useMaps === false ? '' : teams[ti].map;
        const cand = pool().filter((m) => okDep(m.key, ti)).sort((x, y) => (reserveOnly(y) - reserveOnly(x)) || (reserveScore(y, map) - reserveScore(x, map)) || x.key.localeCompare(y.key));
        if (cand.length) put(cand[0].key, { ti, kind: 'r', i: ri });
      }

      // 3) melhora por trocas (entre vagas, ou com quem ficou de fora) enquanto a nota subir
      const slots = posList.filter(() => true);
      for (let pass = 0; pass < 40; pass++) {
        let improved = false;
        let cur = objective();
        for (let x = 0; x < slots.length; x++) {
          for (let y = x + 1; y < slots.length + 1; y++) {
            const A = slots[x], B = y < slots.length ? slots[y] : null; // B = null: "ficar de fora"
            const ka = grid[A.ti][A.kind][A.i];
            if (!B) continue;
            const kb = grid[B.ti][B.kind][B.i];
            if (!ka && !kb) continue;
            if ((ka && !eligible(ka, B)) || (kb && !eligible(kb, A))) continue;
            take(A); take(B); if (kb) put(kb, A); if (ka) put(ka, B);
            const o = objective();
            if (o > cur + 1e-6) { cur = o; improved = true; } else { take(A); take(B); if (ka) put(ka, A); if (kb) put(kb, B); }
          }
          // troca com quem está fora das equipes
          const ka = grid[slots[x].ti][slots[x].kind][slots[x].i];
          for (const m of members) {
            if (placedAt[m.key] || blocked[m.key]) continue;
            if (!eligible(m.key, slots[x])) continue;
            take(slots[x]); put(m.key, slots[x]);
            const o = objective();
            if (o > cur + 1e-6) { cur = o; improved = true; }
            else { take(slots[x]); if (ka) put(ka, slots[x]); }
            if (improved && placedAt[m.key]) break;
          }
          // esvaziar a vaga só vale se tira alguém que quebra uma regra (acontece quando uma troca desfez uma dupla)
        }
        if (!improved) break;
      }
      // quem ainda dependeria de alguém fora da equipe sai
      for (const r of onlyRules) { const pa = placedAt[r.a]; if (pa && (!placedAt[r.b] || placedAt[r.b].ti !== pa.ti)) { take(pa); blocked[r.a] = 'só joga com ' + byKey[r.b].nick + ', que não está na mesma equipe'; } }


      return objective();
    }
    // duas montagens de partida (equipe mais fraca escolhe primeiro / ordem fixa); fica a de maior nota
    let bestSnap = null;
    for (const mode of ['balanced', 'ordered']) {
      const o = construct(mode);
      if (!bestSnap || o > bestSnap.o + 1e-9) bestSnap = { o, grid: JSON.parse(JSON.stringify(grid)), placed: JSON.parse(JSON.stringify(placedAt)), blocked: { ...blocked } };
    }
    reset();
    bestSnap.grid.forEach((g, ti) => { grid[ti].s.splice(0, g.s.length, ...g.s); grid[ti].r.splice(0, g.r.length, ...g.r); });
    Object.assign(placedAt, bestSnap.placed); Object.assign(blocked, bestSnap.blocked);

    // ---- saída com motivos ----
    const pctTxt = (w, n) => Math.round((100 * w) / n) + '%';
    function why(key, ti, kind, i) {
      const m = byKey[key], p = stats.players[key], map = opts.useMaps === false ? '' : teams[ti].map, out = [];
      if (p && p.n) out.push(p.n + (p.n === 1 ? ' luta' : ' lutas') + ' · ' + pctTxt(p.wins, p.n) + ' de vitória'); else out.push('sem lutas registradas ainda');
      const pm = map && p && p.maps[map];
      if (pm && pm.n) out.push('neste mapa: ' + pm.wins + '/' + pm.n);
      if (kind === 's' && SLOT_RULES[i].roles.includes(m.primary)) out.push('posição primária');
      const links = [];
      for (const k of teamKeys(ti)) {
        if (k === key) continue;
        const rl = rules.find((r) => (r.a === key && r.b === k) || (r.a === k && r.b === key));
        const q = stats.pairs[[key, k].sort().join('|')];
        if (rl && rl.k === 'only' && rl.a === key) out.push('só joga com ' + byKey[k].nick);
        else if (rl && rl.k === 'prefer') out.push('prefere jogar com ' + byKey[k].nick);
        else if (q && q.n >= 2 && Math.abs(synergy(key, k)) >= 3) links.push({ s: synergy(key, k), t: (synergy(key, k) > 0 ? 'rende com ' : 'rende menos com ') + byKey[k].nick + ' (' + q.wins + '-' + (q.n - q.wins) + ')' });
      }
      links.sort((x, y) => Math.abs(y.s) - Math.abs(x.s)).slice(0, 2).forEach((l) => out.push(l.t));
      return out;
    }
    const mapIds = opts.maps || [];
    const result = teams.map((t, ti) => {
      const map = opts.useMaps === false ? '' : t.map;
      const titulares = grid[ti].s.map((k, i) => k ? { nick: byKey[k].nick, label: SLOT_RULES[i].label, score: Math.round(slotScore(byKey[k], i, map)), why: why(k, ti, 's', i) } : { nick: '', label: SLOT_RULES[i].label, missing: true });
      const reservas = grid[ti].r.map((k, i) => k ? { nick: byKey[k].nick, label: 'Reserva', score: Math.round(reserveScore(byKey[k], map) * 2), why: why(k, ti, 'r', i) } : { nick: '', label: 'Reserva', missing: true });
      const ks = grid[ti].s.filter(Boolean);
      const bestMaps = ks.length ? mapIds.map((id) => ({ id, rate: ks.reduce((a, k) => a + mapRate(k, id), 0) / ks.length, n: ks.reduce((a, k) => a + ((stats.players[k] && stats.players[k].maps[id]) ? stats.players[k].maps[id].n : 0), 0) })).filter((x) => x.n > 0).sort((x, y) => y.rate - x.rate).slice(0, 3).map((x) => ({ id: x.id, pct: Math.round(x.rate * 100), n: x.n })) : [];
      const strength = ks.length ? Math.round(ks.reduce((a, k, ) => a + 100 * mapRate(k, map), 0) / ks.length) : 0;
      return { id: t.id, map: t.map || '', titulares, reservas, strength, bestMaps };
    });
    const left = members.filter((m) => !placedAt[m.key]).map((m) => ({ nick: m.nick, why: blocked[m.key] || (reserveOnly(m) ? 'só reserva e as vagas de reserva acabaram' : 'sem vaga compatível com a função') }));
    const warnings = [];
    result.forEach((r) => { const miss = r.titulares.filter((s) => s.missing).map((s) => s.label); if (miss.length) warnings.push(`Equipe ${r.id}: faltam ${miss.join(', ')}.`); });
    if (stats.used < 10) warnings.push(`Só ${stats.used} luta(s) com nick registrada(s): a sugestão ainda se apoia mais nas funções e nas regras do que nos resultados. Quanto mais relatórios, melhor ela fica.`);
    return { teams: result, left, warnings, battlesUsed: stats.used };
  }

  const api = { suggest, buildStats, SLOT_RULES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SuggestEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
