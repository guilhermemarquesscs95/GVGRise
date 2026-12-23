/* Estudo da aliança (aba Análise): aparece quando uma aliança está selecionada no filtro.
   Mostra o que ela mais joga e o que tem mais chance de vencê-la. Cálculo em scout-engine.js. */
function scoutCard(){
  if(!flt.alliance || typeof ScoutEngine === 'undefined') return '';
  const r = ScoutEngine.scout(battles, {ally: flt.alliance, map: flt.map || ''});
  const pc = (v) => Math.round(v * 100);
  const cls = (v, n) => n < 3 ? 'low' : v >= .6 ? 'hi' : v <= .4 ? 'lo' : '';
  const faces = (ids, s) => `<span class="faces-inline">${ids.map(id => faceHTML(id, s || 30)).join('')}</span>`;
  const head = `<h3>🎯 Estudo: ${esc(r.ally)}${flt.map ? ' · ' + esc(mapName(flt.map)) : ''}</h3>`;
  if(!r.nAll) return `<div class="an-card full sc-card">${head}<div class="empty-box">Ainda não há lutas lançadas com composição dessa aliança.</div></div>`;
  const scope = r.scopeMap ? `${r.mapN} lutas dela neste mapa` : flt.map ? `só ${r.mapN} luta(s) dela neste mapa, então uso todas as ${r.nAll}` : `${r.nAll} lutas dela, em todos os mapas`;
  const conf = `<span class="sc-conf ${r.confidence}">confiança ${r.confidence}</span>`;
  const comps = r.comps.slice(0, 3).map(c => `
    <div class="sc-row">${faces(c.chars)}<span class="sc-meta"><b>${c.n}x</b> · ela ${c.w}-${c.l}${c.last ? ' · ' + fmtDate(c.last) : ''}</span></div>`).join('');
  const chars = r.chars.map(x => `<span class="sc-chip" title="${esc(charName(x.c))}: ${x.n} lutas">${faceHTML(x.c, 26)}<i>${pc(x.share)}%</i></span>`).join('');
  const tested = r.tested.map(t => `
    <div class="sc-row">${faces(t.chars)}
      <span class="sc-meta"><b class="pct ${cls(t.score, t.n)}">${pc(t.score)}%</b> de chance
      · ${t.w + t.l ? `contra ela ${t.w}-${t.l}` : 'ainda não usada contra ela'}
      ${t.players.length ? `<br><span class="dim">Última vez: ${t.players.map(x => esc(x.p)).join(', ')}</span>` : ''}</span></div>`).join('');
  const picks = r.picks.filter(x => x.chance > 0.5).map(x => `
    <div class="sc-pick" title="${esc(charName(x.c))}">${faceHTML(x.c, 34)}<span>${esc(charName(x.c))}</span><b class="pct ${cls(x.chance, x.ev)}">${pc(x.chance)}%</b>
      <span class="dim">${x.ev} lutas${x.players.length ? ' · ' + x.players.map(p => esc(p.p) + ' ' + p.w + '-' + (p.n - p.w)).join(', ') : ''}${x.used ? '' : ' · nunca usamos'}</span></div>`).join('');
  const lowNote = r.confidence === 'baixa' ? `<p class="sub sc-warn">Poucas lutas dessa aliança: trate como pista, não como certeza. Quanto mais lutas lançadas (com os personagens), mais preciso fica.</p>` : '';
  return `<div class="an-card full sc-card">${head}
    <p class="sub">Baseado em ${scope}. ${conf}</p>${lowNote}
    <div class="sc-cols">
      <div><h4>O que ela mais joga</h4>${comps}<div class="sc-chips">${chars}</div></div>
      <div><h4>Composições nossas com mais chance</h4>
        ${tested || '<div class="empty-box">Ainda sem composições nossas para comparar.</div>'}
        <h4>Personagens que mais ganham contra ela</h4>
        <div class="sc-picks">${picks || '<div class="empty-box">Nenhum personagem com vantagem comprovada ainda (precisa de pelo menos 2 lutas e mais vitórias que derrotas contra ela).</div>'}</div>
      </div>
    </div>
    <p class="sub">A chance combina o placar de cada personagem contra os que ela usa (inclusive em lutas de outras alianças), o histórico das nossas composições contra ela e o desempenho dos nossos jogadores com cada personagem. Lutas recentes pesam mais.</p></div>`;
}
