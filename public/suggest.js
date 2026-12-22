/* ================= Equipes: sugestão inteligente + duplas e regras ================= */
const PAIR_LABEL = {only: 'só joga com', prefer: 'prefere jogar com', avoid: 'não deve ficar com'};
const pairRules = () => (state && state.pairRules) || [];
let sgOpts = {balance: true, useMaps: true};
let sgResult = null, sgTimer = null;

function teamToolsHTML(){
  if(!can('equipes')) return '';
  const n = pairRules().length;
  return `<div class="sg-tools">
    <button type="button" class="mini-btn on" data-sg="open">&#10024; Sugerir equipes</button>
    <button type="button" class="mini-btn" data-sg="rules">&#129309; Duplas e regras${n ? ` (${n})` : ''}</button>
    <span class="small-dim">A sugestão usa as funções, os resultados dos relatórios (mais peso nos recentes), o mapa de cada equipe e as duplas cadastradas.</span></div>`;
}
tabEquipes.addEventListener('click', (e) => {
  const b = e.target.closest('[data-sg]'); if(!b) return;
  if(b.dataset.sg === 'open') openSuggest();
  else if(b.dataset.sg === 'rules') openPairRules();
});
// a liderança mudou as regras (ou o plano): atualiza o que estiver aberto
let pairSig = '';
function onPairRulesChanged(){
  const sig = JSON.stringify(pairRules());
  if(sig === pairSig) return;
  pairSig = sig;
  if($('sgRules')) renderPairRules();
  if($('sgBox')) renderSuggest();
  if(typeof currentTab !== 'undefined' && currentTab === 'equipes' && typeof renderTeams === 'function') renderTeams();
}

/* ---------- duplas e regras ---------- */
function renderPairRules(){
  const box = $('sgRules'); if(!box) return;
  const nicks = roster.map(p => p.nick).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const opt = (sel) => nicks.map(n => `<option${n === sel ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const rows = pairRules().map((r, i) => `<div class="sg-rule"><span><b>${esc(r.a)}</b> ${PAIR_LABEL[r.k]} <b>${esc(r.b)}</b></span><button type="button" class="mini-btn" data-rm="${i}">Remover</button></div>`).join('');
  box.innerHTML = `${rows || '<div class="small-dim" style="margin-bottom:8px">Nenhuma regra ainda.</div>'}
    <div class="sg-form"><select id="sgA">${opt('')}</select>
      <select id="sgK"><option value="only">só joga com</option><option value="prefer">prefere jogar com</option><option value="avoid">não deve ficar com</option></select>
      <select id="sgB">${opt('')}</select>
      <button type="button" class="mini-btn on" id="sgAdd">Adicionar</button></div>`;
}
function openPairRules(){
  openModal(`<h3>Duplas e regras</h3>
    <p class="small-dim" style="margin:0 0 10px"><b>Só joga com:</b> a pessoa só entra se o parceiro estiver na mesma equipe (o parceiro pode jogar sem ela). <b>Prefere:</b> a sugestão dá preferência a colocá-los juntos. <b>Não deve ficar com:</b> a sugestão evita deixá-los na mesma equipe.</p>
    <div id="sgRules"></div><div class="modal-actions"><button class="ghost-btn" id="sgClose" type="button">Fechar</button></div>`);
  renderPairRules();
  $('sgClose').addEventListener('click', closeModal);
  $('sgRules').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rm]');
    if(rm){ const list = pairRules().filter((_, i) => i !== +rm.dataset.rm); send({t: 'pair_rules_set', rules: list}); return; }
    if(e.target.id === 'sgAdd'){
      const a = $('sgA').value, b = $('sgB').value, k = $('sgK').value;
      if(!a || !b || a === b){ showBanner('Escolha duas pessoas diferentes.', true); return; }
      send({t: 'pair_rules_set', rules: [...pairRules(), {a, b, k}]});
    }
  });
}

/* ---------- sugestão ---------- */
function sgInput(){
  return {
    roster, battles: battlesLoaded ? battles : [], rules: pairRules(), now: Date.now(), maps: MAPS.map(m => m.id),
    balance: sgOpts.balance, useMaps: sgOpts.useMaps,
    teams: TEAMS.map(t => ({id: t.id, map: (plan && plan.teams && plan.teams[t.id] && plan.teams[t.id].map) || ''}))
  };
}
function sgRowHTML(s){
  if(s.missing) return `<div class="sg-row miss"><span class="sg-role">${esc(s.label)}</span><span class="sg-nick">— vaga sem ninguém compatível —</span></div>`;
  return `<div class="sg-row"><span class="sg-role">${esc(s.label)}</span><span class="sg-nick">${esc(s.nick)}</span><span class="sg-why">${s.why.map(esc).join(' · ')}</span></div>`;
}
function sgTeamHTML(t){
  const T = TEAMS.find(x => x.id === t.id);
  const best = t.bestMaps.length ? `<div class="sg-best">Melhores mapas para este grupo: ${t.bestMaps.map(m => `<b>${esc(mapName(m.id))}</b> ${m.pct}%`).join(' · ')}</div>` : '';
  return `<div class="sg-team" style="--tc:${T.color}">
    <div class="sg-thead"><b>${esc(T.name)}</b><span class="small-dim">${t.map ? 'mapa ' + esc(mapName(t.map)) : 'mapa não definido'} · força ${t.strength}</span><button type="button" class="mini-btn on" data-apply="${t.id}">Aplicar</button></div>
    ${t.titulares.map(sgRowHTML).join('')}${t.reservas.map(sgRowHTML).join('')}${best}</div>`;
}
function renderSuggest(){
  const box = $('sgBox'); if(!box) return;
  if(!battlesLoaded){ box.innerHTML = '<div class="small-dim">Carregando os relatórios…</div>'; return; }
  sgResult = SuggestEngine.suggest(sgInput());
  const r = sgResult;
  box.innerHTML = `<div class="sg-opts">
      <label><input type="checkbox" id="sgBal"${sgOpts.balance ? ' checked' : ''}> Equilibrar a força das equipes</label>
      <label><input type="checkbox" id="sgMap"${sgOpts.useMaps ? ' checked' : ''}> Considerar o mapa definido de cada equipe</label></div>
    ${r.warnings.map(w => `<div class="sg-warn">${esc(w)}</div>`).join('')}
    <div class="small-dim" style="margin:6px 0 10px">Base: ${r.battlesUsed} relatório(s) com nicks. Aplicar substitui a escala da equipe e tira a confirmação; depois dá para ajustar à mão.</div>
    ${r.teams.map(sgTeamHTML).join('')}
    ${r.left.length ? `<div class="sg-left"><b>Fora das equipes:</b> ${r.left.map(l => `${esc(l.nick)} <span class="small-dim">(${esc(l.why)})</span>`).join(' · ')}</div>` : ''}`;
}
function sgApply(tids){
  const hasPlan = tids.some(tid => { const tp = teamPlan(tid); return [...tp.slots, ...tp.reserves].some(Boolean); });
  if(hasPlan && !confirm('Isso substitui a escala atual ' + (tids.length > 1 ? 'das equipes' : 'da equipe') + ' e tira a confirmação. Continuar?')) return;
  for(const tid of tids){
    const t = sgResult.teams.find(x => x.id === tid); if(!t) continue;
    const tp = teamPlan(tid);
    tp.slots = t.titulares.map(s => s.nick || '');
    tp.reserves = t.reservas.map(s => s.nick || '');
    const inTeam = [...tp.slots, ...tp.reserves].map(x => x.toLowerCase());
    if(tp.leader && !inTeam.includes(tp.leader.toLowerCase())) tp.leader = '';
    [...tp.slots, ...tp.reserves].forEach(n => unplace(n, tid));
    commitTeam(tid, tp, false);
  }
  showBanner(tids.length > 1 ? 'Sugestão aplicada às equipes.' : 'Sugestão aplicada à ' + TEAMS.find(x => x.id === tids[0]).name + '.');
}
function openSuggest(){
  openModal(`<h3>Sugerir equipes</h3><div id="sgBox"></div><div class="modal-actions"><button class="primary-btn" id="sgAll" type="button">Aplicar todas as equipes</button><button class="ghost-btn" id="sgClose" type="button">Fechar</button></div>`);
  document.querySelector('#modalBg .modal-box').classList.add('wide');
  if(!battlesLoaded) send({t: 'get_battles'}, true);
  renderSuggest();
  clearInterval(sgTimer);
  let tries = 0; sgTimer = setInterval(() => { if(!$('sgBox') || ++tries > 40){ clearInterval(sgTimer); return; } if(battlesLoaded){ clearInterval(sgTimer); renderSuggest(); } }, 250);
  $('sgClose').addEventListener('click', closeModal);
  $('sgAll').addEventListener('click', () => { if(sgResult) sgApply(TEAMS.map(t => t.id)); });
  $('sgBox').addEventListener('click', (e) => { const a = e.target.closest('[data-apply]'); if(a && sgResult) sgApply([a.dataset.apply]); });
  $('sgBox').addEventListener('change', (e) => {
    if(e.target.id === 'sgBal') sgOpts.balance = e.target.checked;
    else if(e.target.id === 'sgMap') sgOpts.useMaps = e.target.checked;
    else return;
    renderSuggest();
  });
}
