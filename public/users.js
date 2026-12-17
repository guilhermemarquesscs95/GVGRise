/* ================= Usuários e Permissões (só admin) ================= */
// Cada membro da aliança é uma conta. Todos veem todas as abas; aqui o admin escolhe o que cada um pode FAZER.
const PERM_DEFS = [
  {id: 'cura',     label: 'Usar o Controle de Cura',  hint: 'marcar pontos de cura, mortes e personagens, escolher o mapa na ferramenta'},
  {id: 'equipes',  label: 'Gerenciar Equipes',        hint: 'montar equipes, trocar o mapa de cada uma, definir capitão e confirmar'},
  {id: 'alianca',  label: 'Gerenciar Aliança',        hint: 'adicionar e remover membros, mudar funções e cargos'},
  {id: 'batalhas', label: 'Lançar batalhas',          hint: 'criar, editar e excluir batalhas na Análise'},
  {id: 'pontos',   label: 'Renomear pontos de cura',  hint: 'trocar o nome dos pontos de cura de cada mapa (Norte, Sul, Bar...)'},
  {id: 'tags',     label: 'Marcar tags nos personagens', hint: 'aplicar e tirar as tags (criadas pelo admin) dos personagens'},
  {id: 'avisos',   label: 'Enviar avisos (push)',     hint: 'mandar notificação para a aliança toda ou para uma equipe'}
];
const PERM_PRESETS = [
  {id: 'lider',    label: 'Líder',    perms: ['cura', 'equipes', 'alianca', 'batalhas', 'pontos', 'tags', 'avisos']},
  {id: 'oficial',  label: 'Oficial',  perms: ['cura', 'equipes', 'batalhas']},
  {id: 'oldsinker', label: 'Oldsinker', perms: ['cura']}
];
let users = [];
let usFilter = '';
let statsData = null, statsWeek = 0;
const STAT_LABEL = {cura: 'Controle de Cura', equipes: 'Equipes', analise: 'Análise', alianca: 'Aliança', personagens: 'Personagens', pvp: 'PvP', pve: 'PVE'};
function onStats(msg){ statsData = msg.weeks || []; if(statsWeek >= statsData.length) statsWeek = 0; if(uiMode === 'app' && currentTab === 'usuarios') renderUsers(); }
const wkLabel = (ms) => { const d = (t) => new Date(t - 3 * 3600_000).toISOString().slice(5, 10).split('-').reverse().join('/'); return `${d(ms)} a ${d(ms + 6 * 86400_000)}`; };

function pointNamesCardHTML(){
  const n = Object.values(state.pointNames || {}).reduce((a, m) => a + Object.keys(m).length, 0);
  return `<div class="an-card"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><h3 style="margin:0">Nomes dos pontos de cura</h3><button type="button" class="mini-btn on" data-act="pointnames">&#9998; Editar nomes</button></div>
    <p class="sub">Troque o nome dos pontos de cura de cada mapa (ex.: "Norte" vira "Bar de cima"). ${n ? `${n} ponto${n === 1 ? '' : 's'} com nome personalizado.` : 'Nenhum nome personalizado ainda.'} Para liberar a edição a um membro, marque a permissão "Renomear pontos de cura" (o preset Líder já inclui).</p></div>`;
}

function statsCardHTML(){
  if(!statsData) return '<div class="an-card"><div class="empty-box">Carregando acessos...</div></div>';
  const cur = statsStart();
  const weeks = statsData.some(w => w.start === cur) ? statsData : [{start: cur, logins: 0, tabs: {}, players: []}, ...statsData];
  const w = weeks[Math.min(statsWeek, weeks.length - 1)];
  const views = Object.values(w.tabs).reduce((a, b) => a + b, 0);
  const tabs = Object.entries(w.tabs).sort((a, b) => b[1] - a[1]);
  const maxT = tabs.length ? tabs[0][1] : 1;
  const players = [...w.players].sort((a, b) => b.days.length - a.days.length || b.logins - a.logins || b.views - a.views);
  const absent = users.filter(u => !players.some(p => p.nick.toLowerCase() === u.nick.toLowerCase())).map(u => u.nick);
  const maxW = Math.max(1, ...weeks.map(x => x.players.length));
  const opts = weeks.map((x, i) => `<option value="${i}"${i === statsWeek ? ' selected' : ''}>${i === 0 ? 'Esta semana' : 'Semana'} (${wkLabel(x.start)})</option>`).join('');
  return `<div class="an-card" id="statsCard"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><h3 style="margin:0">Acessos dos players</h3><select data-act="statsweek" class="nick-input" style="width:auto;padding:6px 8px">${opts}</select></div>
    <p class="sub">Semana de segunda a domingo (Brasília). O seu acesso como admin não conta.</p>
    <div class="kpis"><div class="kpi"><div class="v">${w.players.length}</div><div class="k">Players ativos</div></div>
      <div class="kpi"><div class="v">${w.logins}</div><div class="k">Entradas</div></div>
      <div class="kpi"><div class="v">${views}</div><div class="k">Abas abertas</div></div>
      <div class="kpi"><div class="v">${users.length ? Math.round(w.players.length / users.length * 100) : 0}%</div><div class="k">Da aliança</div></div></div>
    <h4 style="margin:12px 0 6px">Abas mais acessadas</h4>
    ${tabs.length ? tabs.map(([t, n]) => `<div class="st-row"><span class="st-n">${esc(STAT_LABEL[t] || t)}</span><span class="st-bar"><i style="width:${Math.round(n / maxT * 100)}%"></i></span><span class="st-v">${n}</span></div>`).join('') : '<div class="empty-box">Ninguém abriu abas nesta semana ainda.</div>'}
    <h4 style="margin:14px 0 6px">Players ativos por semana</h4>
    <div class="st-weeks">${[...weeks].reverse().map(x => `<div class="st-w" title="${wkLabel(x.start)}: ${x.players.length} players, ${x.logins} entradas"><i style="height:${Math.round(x.players.length / maxW * 100)}%"></i><b>${x.players.length}</b><span>${wkLabel(x.start).slice(0, 5)}</span></div>`).join('')}</div>
    <h4 style="margin:14px 0 6px">Quem acessou</h4>
    ${players.length ? `<table class="tbl"><thead><tr><th>Player</th><th class="num">Dias</th><th class="num">Entradas</th><th class="num">Abas</th></tr></thead><tbody>${players.map(p => `<tr><td>${esc(p.nick)}</td><td class="num">${p.days.length}</td><td class="num">${p.logins}</td><td class="num">${p.views}</td></tr>`).join('')}</tbody></table>` : '<div class="empty-box">Ninguém acessou nesta semana ainda.</div>'}
    ${absent.length && users.length ? `<p class="small-dim" style="margin-top:10px"><b>Não acessaram (${absent.length}):</b> ${absent.map(esc).join(', ')}</p>` : ''}</div>`;
}
// início da semana atual (segunda 00:00 de Brasília), igual ao servidor
function statsStart(){ const off = 3 * 3600_000, d = new Date(serverNow() - off), dow = (d.getUTCDay() + 6) % 7; return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow) + off; }

function setUsers(list){
  users = list;
  if(uiMode === 'app' && currentTab === 'usuarios') renderUsers();
}

const samePerms = (a, b) => a.length === b.length && a.every(x => b.includes(x));
const presetOf = (u) => PERM_PRESETS.find(p => samePerms(p.perms, u.perms));

function userCardHTML(u){
  const pre = presetOf(u);
  return `<div class="us-card" data-nick="${esc(u.nick)}">
    <div class="us-head">
      <div class="us-who-wrap">${avatarHTML(u.nick, 34)}<div class="us-who"><b>${esc(u.nick)}</b>${u.cargo ? `<span class="small-dim">${esc(u.cargo)}</span>` : ''}</div></div>
      <span class="us-pw ${u.hasPassword ? 'ok' : ''}">${u.hasPassword ? 'Senha pessoal criada' : 'Aguardando 1º acesso'}</span>
    </div>
    <div class="us-presets">${PERM_PRESETS.map(p => `<button type="button" class="us-preset" data-act="preset" data-preset="${p.id}" data-on="${!!pre && pre.id === p.id}">${p.label}</button>`).join('')}
      <span class="small-dim us-custom">${pre ? '' : 'Personalizado'}</span></div>
    <div class="us-perms">${PERM_DEFS.map(d => `<label class="us-perm"><input type="checkbox" data-act="perm" data-perm="${d.id}"${u.perms.includes(d.id) ? ' checked' : ''}><span><b>${d.label}</b><small>${d.hint}</small></span></label>`).join('')}</div>
    <div class="us-foot"><button type="button" class="mini-btn" data-act="setpw">Definir senha</button><button type="button" class="mini-btn" data-act="reset"${u.hasPassword ? '' : ' disabled'}>Resetar senha</button></div>
  </div>`;
}
function usersListHTML(){
  const q = normText(usFilter).trim();
  const list = users.filter(u => !q || normText(u.nick).includes(q));
  if(!users.length) return '<div class="an-card"><div class="empty-box">Nenhum membro cadastrado. Cadastre os membros na aba Aliança: cada um vira uma conta de acesso.</div></div>';
  if(!list.length) return '<div class="an-card"><div class="empty-box">Nenhum membro com esse nome.</div></div>';
  return `<div class="us-grid">${list.map(userCardHTML).join('')}</div>`;
}

function renderUsers(){
  if(uiMode !== 'app' || !tabUsuarios) return;
  if(!isAdmin){ tabUsuarios.innerHTML = ''; return; }
  const waiting = users.filter(u => !u.hasPassword).length;
  const focus = document.activeElement && document.activeElement.id === 'usSearch';
  tabUsuarios.innerHTML = `<div class="narrow-wide">
    <div class="al-hero" style="padding:14px 16px;margin-bottom:12px">
      <div class="small-dim" style="color:var(--text);margin-bottom:4px"><b>${users.length}</b> contas · <b>${users.length - waiting}</b> com senha pessoal · <b>${waiting}</b> aguardando o primeiro acesso</div>
      <div class="small-dim">Todo membro vê todas as abas. Aqui você define o que cada um pode <b>fazer</b>. No primeiro acesso a pessoa entra com a senha padrão do grupo e é obrigada a criar a sua. "Definir senha" cria uma nova senha para o membro (as senhas ficam protegidas: dá para trocar, não para ver). "Resetar senha" apaga a senha pessoal e ele volta ao primeiro acesso.</div>
    </div>
    ${pointNamesCardHTML()}
    ${statsCardHTML()}
    <input class="nick-input" id="usSearch" type="search" placeholder="Buscar membro…" value="${esc(usFilter)}" style="max-width:240px;padding:8px 10px;margin-bottom:12px" autocomplete="off">
    <div id="usList">${usersListHTML()}</div>
  </div>`;
  if(focus){ const el = $('usSearch'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
}

function savePerms(nick, perms){
  const u = users.find(x => x.nick === nick);
  if(u) u.perms = perms;                       // mostra já; o servidor confirma em seguida
  send({t: 'perms_set', nick, perms});
  const el = $('usList'); if(el) el.innerHTML = usersListHTML();
}

tabUsuarios.addEventListener('input', (e) => {
  if(e.target.id !== 'usSearch') return;
  usFilter = e.target.value;
  const el = $('usList'); if(el) el.innerHTML = usersListHTML();
});
tabUsuarios.addEventListener('change', (e) => {
  const sw = e.target.closest('[data-act="statsweek"]');
  if(sw){ statsWeek = +sw.value || 0; renderUsers(); return; }
  const cb = e.target.closest('[data-act="perm"]');
  if(!cb || !isAdmin) return;
  const nick = cb.closest('.us-card').dataset.nick;
  const u = users.find(x => x.nick === nick);
  if(!u) return;
  const perms = PERM_DEFS.map(d => d.id).filter(id => id === cb.dataset.perm ? cb.checked : u.perms.includes(id));
  savePerms(nick, perms);
});
tabUsuarios.addEventListener('click', (e) => {
  if(!isAdmin) return;
  const b = e.target.closest('button[data-act]');
  if(!b) return;
  if(b.dataset.act === 'pointnames'){ openPointNames(); return; }
  const nick = b.closest('.us-card').dataset.nick;
  if(b.dataset.act === 'preset'){
    const p = PERM_PRESETS.find(x => x.id === b.dataset.preset);
    if(p) savePerms(nick, [...p.perms]);
  } else if(b.dataset.act === 'setpw'){
    openSetPassword(nick);
  } else if(b.dataset.act === 'reset'){
    if(confirm(`Resetar a senha de ${nick}? No próximo acesso ela entra com a senha padrão do grupo e cria outra.`)) send({t: 'pw_reset', nick});
  }
});

/* ---------- nomes dos pontos de cura (admin ou quem tem a permissão "pontos") ---------- */
function openPointNames(){
  if(!can('pontos')) return;
  const cur = state.pointNames || {};
  const maps = MAPS.filter(m => m.points.length);
  openModal(`<h3>Nomes dos pontos de cura</h3>
    <p class="sub">Deixe em branco para usar o nome padrão. Vale para todo mundo (até ${POINT_NAME_MAX} letras).</p>
    <div class="pn-list">${maps.map(m => `<div class="pn-map"><div class="pn-mname">${esc(m.name)}</div>${m.points.map(p => `<label class="pn-row"><span>${esc(p.def)}</span><input class="nick-input pn-in" type="text" maxlength="${POINT_NAME_MAX}" data-m="${m.id}" data-p="${p.id}" placeholder="${esc(p.def)}" value="${esc((cur[m.id] || {})[p.id] || '')}"></label>`).join('')}</div>`).join('')}</div>
    <div class="modal-actions"><button class="primary-btn" id="pnSave" type="button">Salvar nomes</button><button class="ghost-btn" id="pnReset" type="button">Voltar tudo ao padrão</button><button class="ghost-btn" id="pnBack" type="button">Cancelar</button></div>`, true);
  $('pnBack').addEventListener('click', closeModal);
  $('pnReset').addEventListener('click', () => document.querySelectorAll('#modalBox .pn-in').forEach(i => { i.value = ''; }));
  $('pnSave').addEventListener('click', () => {
    const names = {};
    document.querySelectorAll('#modalBox .pn-in').forEach(i => { const v = i.value.trim(); if(v) (names[i.dataset.m] ||= {})[i.dataset.p] = v; });
    if(send({t: 'point_names_set', names})){ closeModal(); showBanner('Nomes dos pontos salvos.'); }
  });
}
// botão para quem pode renomear, na aba Controle de Cura
function updatePointNamesBtn(){ const b = $('ptNamesBar'); if(b) b.classList.toggle('hidden', !can('pontos')); }
document.addEventListener('click', (e) => { if(e.target.closest('#ptNamesBtn')) openPointNames(); });
