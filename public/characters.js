/* ================= Aba Personagens: galeria, desempenho e quem joga com cada um ================= */
let chSearch = '';
let chMember = '';      // filtro por membro da aliança ('' = todos)
let chTagSel = new Set(); // filtro por tags (o personagem precisa ter todas as marcadas)
let chTagMode = '';       // id da tag no "modo marcar" (clicar nos personagens liga/desliga a tag)
let chTagSig = '';
const tagList = () => (state.charTags && state.charTags.tags) || [];
const tagById = (id) => tagList().find(t => t.id === id);
const tagsOf = (cid) => ((state.charTags && state.charTags.map && state.charTags.map[cid]) || []).map(tagById).filter(Boolean);
const passTags = (cid) => !chTagSel.size || [...chTagSel].every(id => ((state.charTags.map || {})[cid] || []).includes(id));
const tagColorOk = (c) => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#8a94a6';
const tagChipHTML = (t, extra = '') => `<span class="tg-chip" style="--tg:${tagColorOk(t.color)}"${extra}>${esc(t.name)}</span>`;
function onCharTagsChanged(){
  const sig = JSON.stringify(state.charTags || {});
  if(sig === chTagSig) return;
  chTagSig = sig;
  [...chTagSel].forEach(id => { if(!tagById(id)) chTagSel.delete(id); });
  if(chTagMode && !tagById(chTagMode)) chTagMode = '';
  if(typeof currentTab !== 'undefined' && currentTab === 'personagens') renderCharacters();
  if($('chTagSec') && chOpenId) $('chTagSec').innerHTML = charTagSecHTML(chOpenId);
  if($('tgMgr')) renderTagMgr();
}      // filtro por membro da aliança ('' = todos)

function charFans(){
  const m = new Map();
  roster.forEach(p => (p.favs || []).forEach(id => { if(!m.has(id)) m.set(id, []); m.get(id).push(p); }));
  return m;
}
function charTilesHTML(){
  const q = normText(chSearch).trim();
  const fans = charFans();
  const list = CHARS.map(c => ({id: c[0], name: c[1]}))
    .filter(c => !q || q.split(/\s+/).every(w => normText(c.name).includes(w)))
    .filter(c => passTags(c.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', {sensitivity: 'base'}));
  if(!list.length) return '<div class="empty-box">Nenhum personagem com esse nome e essas tags.</div>';
  return `<div class="ch-grid">${list.map(c => {
    const n = (fans.get(c.id) || []).length;
    const tg = tagsOf(c.id), on = chTagMode && tg.some(t => t.id === chTagMode);
    return `<button type="button" class="ch-tile${on ? ' tg-on' : ''}" data-id="${c.id}" title="${esc(c.name)}${tg.length ? ' — ' + esc(tg.map(t => t.name).join(', ')) : ''}">${faceHTML(c.id, 60)}<span>${esc(c.name)}</span>${tg.length ? `<span class="tg-dots">${tg.map(t => `<i style="background:${tagColorOk(t.color)}"></i>`).join('')}</span>` : ''}${n ? `<i class="ch-star" title="${n} membro(s) com este personagem entre os preferidos">&#9733; ${n}</i>` : ''}</button>`;
  }).join('')}</div>`;
}

// personagens que um membro joga: os usados nos GVGs (com taxa de vitória) + os preferidos ainda sem registro
function memberTableHTML(){
  const p = roster.find(x => x.nick.toLowerCase() === chMember.toLowerCase());
  if(!p) return charTilesHTML();
  if(!battlesLoaded) return '<div class="small-dim">Carregando batalhas…</div>';
  const q = normText(chSearch).trim();
  const stats = memberCharStats(p.nick), favs = p.favs || [];
  const ids = [...new Set([...stats.keys(), ...favs])].filter(id => !q || q.split(/\s+/).every(w => normText(charName(id)).includes(w))).filter(passTags);
  const rows = ids.map(id => ({id, ...(stats.get(id) || {n: 0, w: 0, l: 0})})).sort((a, b) => b.n - a.n || (favs.includes(b.id) - favs.includes(a.id)) || charName(a.id).localeCompare(charName(b.id), 'pt-BR'));
  const tot = [...stats.values()].reduce((t, e) => ({n: t.n + e.n, w: t.w + e.w, l: t.l + e.l}), {n: 0, w: 0, l: 0});
  const trs = rows.map(r => `<tr class="clickable" data-id="${r.id}">
      <td><div class="name">${faceHTML(r.id, 32)}<span>${esc(charName(r.id))}</span>${favs.includes(r.id) ? '<i class="ch-star" title="Personagem preferido">&#9733;</i>' : ''}</div></td>
      ${r.n ? `<td class="num">${r.n}</td><td>${wlBar(r.w, r.l)}</td><td class="num">${r.w}-${r.l}</td><td class="num">${pctCell(r.w, r.n)}</td>` : '<td class="num" colspan="4"><span class="small-dim">sem GVG lançado</span></td>'}</tr>`).join('');
  return `<div class="an-card full"><h3>Personagens de ${esc(p.nick)}</h3>
    <p class="sub">${tot.n ? `${tot.n} uso${tot.n > 1 ? 's' : ''} nos GVGs lançados · ${tot.w}-${tot.l} · ${Math.round(tot.w / tot.n * 100)}% de vitórias.` : 'Ainda não há GVG lançado com o nick dele.'} Só contam batalhas da We Sink em que o nick foi informado. A estrela marca os preferidos.</p>
    ${rows.length ? `<table class="tbl"><thead><tr><th>Personagem</th><th class="num">Usos</th><th></th><th class="num">V-D</th><th class="num">%</th></tr></thead><tbody>${trs}</tbody></table><p class="note-low">Percentual apagado = menos de ${LOW_N} usos (amostra pequena).</p>`
      : '<div class="empty-box">Nenhum personagem para mostrar.</div>'}</div>`;
}
const chListHTML = () => chMember ? memberTableHTML() : charTilesHTML();

function enterCharacters(){
  if(!battlesLoaded) send({t: 'get_battles'}, true);
  renderCharacters();
}
function renderCharacters(){
  if(uiMode !== 'app' || !tabPersonagens) return;
  const focus = document.activeElement && document.activeElement.id === 'chSearch';
  tabPersonagens.innerHTML = `<div class="narrow-wide" style="max-width:1040px">
    <div class="al-hero" style="padding:14px 16px;margin-bottom:12px">
      <div class="small-dim" style="color:var(--text);margin-bottom:4px"><b>${CHARS.length}</b> personagens</div>
      <div class="small-dim">Clique num personagem para ver o desempenho dele nas batalhas lançadas e quem da aliança joga com ele. Aqui também vão entrar winrate, counters e notas de cada personagem. A estrela mostra quantos membros o colocaram entre os preferidos.</div>
    </div>
    <div class="filters" style="margin-bottom:12px">
      <input class="nick-input" id="chSearch" type="search" placeholder="Buscar personagem…" value="${esc(chSearch)}" style="max-width:280px;padding:8px 10px" autocomplete="off">
      <select id="chMember" class="${chMember ? 'active' : ''}"><option value="">Todos os membros</option>${[...roster].sort(byNick).map(p => `<option value="${esc(p.nick)}"${p.nick === chMember ? ' selected' : ''}>${esc(p.nick)}</option>`).join('')}</select>
    </div>
    ${tagBarHTML()}
    <div id="chList">${chListHTML()}</div>
  </div>`;
  if(focus){ const el = $('chSearch'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
}

function tagBarHTML(){
  const tags = tagList();
  const mgr = isAdmin ? `<button type="button" class="mini-btn on" data-tgact="mgr">&#9998; Gerenciar tags</button>` : '';
  if(!tags.length) return `<div class="tg-bar"><span class="small-dim">${isAdmin ? 'Nenhuma tag criada ainda. Crie as tags (ex.: Segurar ponto, Dominar, Anti-tank) para padronizar a busca.' : 'Ainda não há tags de personagens.'}</span>${mgr}</div>`;
  const chips = tags.map(t => `<button type="button" class="tg-chip tg-btn${chTagSel.has(t.id) ? ' sel' : ''}" style="--tg:${tagColorOk(t.color)}" data-tgf="${t.id}" aria-pressed="${chTagSel.has(t.id)}">${esc(t.name)}</button>`).join('');
  const mark = can('tags') ? (chTagMode
    ? `<div class="tg-mode">Marcando <b>${esc((tagById(chTagMode) || {}).name || '')}</b>: clique nos personagens para ligar/desligar. <button type="button" class="mini-btn on" data-tgact="markoff">Concluir</button></div>`
    : `<select id="tgMark" class="tg-mark"><option value="">Marcar vários personagens…</option>${tags.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select>`) : '';
  return `<div class="tg-bar"><span class="small-dim">Tags:</span>${chips}${chTagSel.size ? '<button type="button" class="mini-btn" data-tgact="clear">Limpar filtro</button>' : ''}${mark}${mgr}</div>`;
}

/* ---------- catálogo de tags (só admin) ---------- */
const TAG_COLORS = ['#e5484d', '#f76b15', '#f5d90a', '#30a46c', '#12a594', '#3e8ef7', '#8e4ec6', '#d6409f', '#8a94a6'];
function renderTagMgr(){
  const el = $('tgMgr'); if(!el) return;
  const rows = tagList().map(t => `<div class="tg-row" data-id="${t.id}">
    <input type="color" value="${tagColorOk(t.color)}" class="tg-col" aria-label="Cor">
    <input type="text" class="nick-input tg-name" maxlength="20" value="${esc(t.name)}" autocomplete="off">
    <button type="button" class="mini-btn on" data-tgact="save">Salvar</button>
    <button type="button" class="mini-btn" data-tgact="del" style="color:var(--bad,#e5484d)">Excluir</button></div>`).join('');
  el.innerHTML = `${rows || '<div class="small-dim">Nenhuma tag ainda.</div>'}
    <div class="tg-row tg-new"><input type="color" value="${TAG_COLORS[tagList().length % TAG_COLORS.length]}" class="tg-col" id="tgNewCol" aria-label="Cor"><input type="text" class="nick-input tg-name" id="tgNewName" maxlength="20" placeholder="Nova tag (ex.: Segurar ponto)" autocomplete="off"><button type="button" class="mini-btn on" data-tgact="add">Criar</button></div>`;
}
function openTagMgr(){
  if(!isAdmin) return;
  openModal(`<h3>Tags de personagens</h3>
    <p class="small-dim" style="margin:0 0 10px">Só o admin cria, renomeia e exclui tags — assim todos usam o mesmo padrão. Excluir uma tag a remove de todos os personagens. Quem tem a permissão "Marcar tags nos personagens" aplica as tags.</p>
    <div id="tgMgr"></div>
    <div class="modal-actions"><button class="ghost-btn" id="tgClose" type="button">Fechar</button></div>`);
  renderTagMgr();
  $('tgClose').addEventListener('click', closeModal);
  $('tgMgr').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tgact]'); if(!b) return;
    const row = b.closest('.tg-row'), name = row.querySelector('.tg-name').value.trim(), color = row.querySelector('.tg-col').value;
    const act = b.dataset.tgact;
    if(act === 'add'){ if(name && send({t: 'tag_save', name, color})) { row.querySelector('.tg-name').value = ''; } }
    else if(act === 'save'){ if(name) send({t: 'tag_save', id: row.dataset.id, name, color}); }
    else if(act === 'del'){ const t = tagById(row.dataset.id); if(t && confirm(`Excluir a tag "${t.name}"? Ela sai de todos os personagens.`)) send({t: 'tag_del', id: t.id}); }
  });
}

/* ---------- tags no modal do personagem ---------- */
function charTagSecHTML(id){
  const mine = new Set(tagsOf(id).map(t => t.id)), all = tagList();
  if(!all.length) return '<span class="small-dim">Nenhuma tag criada ainda.</span>';
  if(can('tags')) return `<div class="tg-edit">${all.map(t => `<button type="button" class="tg-chip tg-btn${mine.has(t.id) ? ' sel' : ''}" style="--tg:${tagColorOk(t.color)}" data-tgset="${t.id}" aria-pressed="${mine.has(t.id)}">${esc(t.name)}</button>`).join('')}</div><p class="note-low">Clique para marcar ou tirar a tag deste personagem.</p>`;
  return mine.size ? `<div class="tg-edit">${tagsOf(id).map(t => tagChipHTML(t)).join('')}</div>` : '<span class="small-dim">Sem tags ainda.</span>';
}

function charStatRow(label, sub, entries, id){
  const mine = entries.filter(e => e.chars.includes(id));
  const t = tallyE(mine);
  if(!t.n) return `<div class="cs-row"><div><b>${label}</b><small>${sub}</small></div><span class="small-dim">sem registros ainda</span></div>`;
  return `<div class="cs-row"><div><b>${label}</b><small>${sub}</small></div>
    <div class="cs-val"><span class="cs-n">${t.n} uso${t.n > 1 ? 's' : ''}</span>${wlBar(t.w, t.l)}<span class="cs-wl">${t.w}-${t.l}</span>${pctCell(t.w, t.n)}</div></div>`;
}

/* ---------- counters: contra quem o personagem é forte e fraco ---------- */
let chSrc = 'tudo';            // 'tudo' | 'gvg' | 'pvp'
let chOpenId = '';
const CN_MIN = 2;              // mínimo de partidas para um confronto aparecer
function counterData(id, src){
  const m = new Map();
  const add = (y, won) => { if(y === id) return; const e = m.get(y) || {n: 0, w: 0}; e.n++; if(won) e.w++; m.set(y, e); };
  if(src !== 'pvp') battles.forEach(b => {
    const [A, B] = sidesOf(b), ia = A.chars.includes(id), ib = B.chars.includes(id);
    if(ia && !ib) B.chars.forEach(y => add(y, A.won));          // espelho (nos dois lados) não conta
    if(ib && !ia) A.chars.forEach(y => add(y, B.won));
  });
  if(src !== 'gvg') pvp.filter(x => !isMirror(x)).forEach(x => {
    const im = x.mine.includes(id), it = x.theirs.includes(id);
    if(im && !it) x.theirs.forEach(y => add(y, x.result === 'w'));
    if(it && !im) x.mine.forEach(y => add(y, x.result === 'l'));
  });
  return [...m].map(([y, e]) => ({id: y, ...e})).filter(e => e.n >= CN_MIN);
}
function counterSectionHTML(id){
  if(!battlesLoaded || !pvpLoaded) return '<div class="small-dim">Carregando partidas…</div>';
  const all = counterData(id, chSrc);
  const sm = (e) => (e.w + 1) / (e.n + 2);
  const weak = all.filter(e => e.w / e.n < .5).sort((a, b) => sm(a) - sm(b) || b.n - a.n).slice(0, 5);
  const strong = all.filter(e => e.w / e.n > .5).sort((a, b) => sm(b) - sm(a) || b.n - a.n).slice(0, 5);
  const tiles = (rows, cls) => rows.length ? `<div class="cn-grid">${rows.map(e => {
    const wp = Math.round(e.w / e.n * 100);
    return `<div class="cn-tile ${cls}" title="${esc(charName(e.id))}: ${e.w} vitórias, ${e.n - e.w} derrotas">${faceHTML(e.id, 48)}<span class="cn-name">${esc(charName(e.id))}</span>
      <b class="cn-w">${wp}%</b><small class="cn-l">derrota ${100 - wp}%</small><small class="cn-n">${e.n} jogos</small></div>`;
  }).join('')}</div>` : '<div class="small-dim" style="padding:6px 0">Ainda não há confrontos suficientes (mínimo de ' + CN_MIN + ' partidas contra o mesmo personagem).</div>';
  return `<div class="card-tools"><div class="seg">${[['tudo', 'Tudo'], ['gvg', 'GVG'], ['pvp', 'PvP']].map(([v, l]) => `<button type="button" data-csrc="${v}" aria-pressed="${chSrc === v}">${l}</button>`).join('')}</div></div>
    <div class="cn-h2">Fraco contra <small>(toma counter de)</small></div>${tiles(weak, 'weak')}
    <div class="cn-h2">Forte contra <small>(counteria)</small></div>${tiles(strong, 'strong')}
    <p class="note-low">% = chance de vitória de ${esc(charName(id))} quando o personagem do quadro está do outro lado. Mesmo personagem nos dois lados (espelho) não conta. No GVG a comparação é composição contra composição, então é menos precisa que no PvP.</p>`;
}
function refreshCounters(){ const el = $('cnSec'); if(el && chOpenId) el.innerHTML = counterSectionHTML(chOpenId); }

function openCharacter(id){
  chOpenId = id;
  if(!pvpLoaded) send({t: 'pvp_get'}, true);
  const fans = (charFans().get(id) || []).sort(byNick);
  const stats = !battlesLoaded
    ? '<div class="small-dim">Carregando batalhas…</div>'
    : [charStatRow('Geral', 'todas as batalhas lançadas', entriesFor(battles, 'todos'), id),
       charStatRow('Com a We Sink', 'quando nós usamos', entriesFor(battles, 'nossos'), id),
       charStatRow('Contra a We Sink', '% = quanto NÓS vencemos quando o rival usou', entriesFor(battles, 'rivais'), id)].join('');
  openModal(`
    <div class="prof-top">
      <div>${faceHTML(id, 84)}</div>
      <div class="prof-who"><b style="font-size:20px">${esc(charName(id))}</b><span class="small-dim">${fans.length ? fans.length + ' membro(s) com ele entre os preferidos' : 'ninguém o marcou como preferido ainda'}</span></div>
    </div>
    <div class="pv-sec"><div class="pv-k">Desempenho</div>${stats}
      <p class="note-low">Percentual apagado = menos de ${LOW_N} usos (amostra pequena).</p></div>
    <div class="pv-sec"><div class="pv-k">Quem da aliança joga com ele</div>
      ${fans.length ? `<div class="cf-list">${fans.map(p => `<button type="button" class="cf" data-nick="${esc(p.nick)}">${avatarHTML(p.nick, 26)}<b>${esc(p.nick)}</b>${(p.primary || (p.roles || [])[0]) ? roleBadge(p.primary || p.roles[0], true) : ''}</button>`).join('')}</div>` : '<span class="small-dim">—</span>'}</div>
    <div class="pv-sec"><div class="pv-k">Tags</div><div id="chTagSec">${charTagSecHTML(id)}</div></div>
    <div class="pv-sec"><div class="pv-k">Counters</div><div id="cnSec">${counterSectionHTML(id)}</div></div>
    <div class="pv-sec"><div class="pv-k">Notas</div><div class="soon">Em breve: notas deste personagem.</div></div>
    <div class="modal-actions"><button class="ghost-btn" id="chClose" type="button">Fechar</button></div>`);
  $('chClose').addEventListener('click', closeModal);
  $('modalBox').addEventListener('click', (e) => {
    const b = e.target.closest('.cf'); if(b) openMemberProfile(b.dataset.nick);
    const g = e.target.closest('[data-tgset]'); if(g){ send({t: 'char_tags_set', char: id, tag: g.dataset.tgset, on: !tagsOf(id).some(t => t.id === g.dataset.tgset)}); }
    const s = e.target.closest('[data-csrc]'); if(s){ chSrc = s.dataset.csrc; refreshCounters(); }
  });
}

tabPersonagens.addEventListener('input', (e) => {
  if(e.target.id !== 'chSearch') return;
  chSearch = e.target.value;
  const el = $('chList'); if(el) el.innerHTML = chListHTML();
});
tabPersonagens.addEventListener('change', (e) => {
  if(e.target.id === 'tgMark'){ chTagMode = e.target.value; renderCharacters(); return; }
  if(e.target.id !== 'chMember') return;
  chMember = e.target.value;
  renderCharacters();
});
tabPersonagens.addEventListener('click', (e) => {
  const f = e.target.closest('[data-tgf]');
  if(f){ chTagSel.has(f.dataset.tgf) ? chTagSel.delete(f.dataset.tgf) : chTagSel.add(f.dataset.tgf); renderCharacters(); return; }
  const a = e.target.closest('[data-tgact]');
  if(a){
    if(a.dataset.tgact === 'mgr') openTagMgr();
    else if(a.dataset.tgact === 'clear'){ chTagSel.clear(); renderCharacters(); }
    else if(a.dataset.tgact === 'markoff'){ chTagMode = ''; renderCharacters(); }
    return;
  }
  const t = e.target.closest('.ch-tile') || e.target.closest('tr[data-id]');
  if(!t) return;
  if(chTagMode && can('tags')){ send({t: 'char_tags_set', char: t.dataset.id, tag: chTagMode, on: !tagsOf(t.dataset.id).some(x => x.id === chTagMode)}); return; }
  openCharacter(t.dataset.id);
});
