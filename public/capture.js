/* ============ marcador: nossa equipe + captura de dados da luta ============ */
// A captura é compartilhada pela equipe (fica no servidor). Enquanto ela está ligada, toda troca de personagem
// (nossa ou do rival) é registrada. Ao finalizar, a luta vai direto para a Análise com adversário e resultado.
const capOf = (tid) => (state.cap || {})[tid] || null;
const ourChars = (tid) => (state.ourc || {})[tid] || {};
const capClock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

function renderCapture(){
  const bar = $('capBar'), row = $('ourRow');
  if(!bar || !row) return;
  const map = typeof currentMapId === 'function' ? currentMapId() : null;
  if(!myTeam || !map){ bar.innerHTML = ''; row.innerHTML = ''; return; }
  const cap = capOf(myTeam), n = cap ? (cap.log || []).length : 0;
  bar.innerHTML = cap
    ? `<div class="cap on"><span class="cap-dot"></span><b>Capturando</b><span id="capTime" class="cap-t">${capClock(serverNow() - cap.startedAt)}</span><span class="small-dim">· ${n} troca${n === 1 ? '' : 's'} de personagem</span>
        <span class="filters">${can('batalhas') ? '<button class="mini-btn on" data-cap="finish" type="button">■ Finalizar</button>' : '<span class="small-dim">quem lança batalhas finaliza</span>'}${can('cura') ? '<button class="mini-btn" data-cap="cancel" type="button">Cancelar</button>' : ''}</span></div>`
    : `<div class="cap"><span class="small-dim">Capture a luta para lançar na Análise com as trocas de personagem.</span>${can('cura') ? '<button class="mini-btn on" data-cap="start" type="button">▶ Iniciar captura de dados</button>' : ''}</div>`;
  const tp = teamPlan(myTeam), oc = ourChars(myTeam);
  row.innerHTML = `<div class="enemy-head"><span class="section-label">Nossa equipe — ${can('cura') ? 'toque para trocar o personagem de alguém' : 'personagens em campo'}:</span></div>
    <div class="face-row our-row">${SLOT_TAGS.map((t, i) => `<div class="face-cell"><button type="button" class="face-btn${oc[i] ? ' set' : ''}" data-oc="${i}" ${can('cura') ? '' : 'disabled'} title="${oc[i] ? esc(charName(oc[i])) : 'Escolher personagem'}">${oc[i] ? faceHTML(oc[i], 42) : '+'}</button><span>${esc(tp.slots[i] || t)}</span></div>`).join('')}</div>`;
}
function renderCapClock(){
  const cap = myTeam && capOf(myTeam), el = $('capTime');
  if(cap && el) el.textContent = capClock(serverNow() - cap.startedAt);
}

function setOurChar(i, id){
  if(!myTeam || !send({t: 'ocar', team: myTeam, slot: i, char: id})) return;
  const m = (state.ourc[myTeam] ||= {});
  if(id) m[i] = id; else delete m[i];
  renderCapture();
}
function pickOurChar(i){
  const tp = teamPlan(myTeam);
  runPicker({doc: document, count: SLOT_TAGS.length, start: i, single: true,
    label: n => 'Nosso · ' + (tp.slots[n] || SLOT_TAGS[n]), get: n => ourChars(myTeam)[n] || '', set: (n, id) => setOurChar(n, id)});
}

function openCapFinish(){
  const cap = capOf(myTeam);
  if(!cap) return;
  if(!battlesLoaded) send({t: 'get_battles'}, true);
  const allies = uniq(battles.flatMap(allianceNames)).sort(), n = (cap.log || []).length;
  let result = '';
  const ph = suggestPhase(new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10), (state.maps || {})[myTeam] || '');
  let phase = ph.phase, stage = ph.stage;
  openModal(`<h3>Finalizar captura</h3>
    <p class="sub">${capClock(serverNow() - cap.startedAt)} de luta · ${n} troca${n === 1 ? '' : 's'} de personagem registrada${n === 1 ? '' : 's'}. Vai para a Análise com o mapa, a equipe, os jogadores e os personagens do início da luta.</p>
    <label class="f" for="cfAl">Contra quem lutamos?</label>
    <input class="nick-input" id="cfAl" type="text" list="dlCf" maxlength="30" placeholder="nome da aliança" autocomplete="off">
    <datalist id="dlCf">${allies.map(a => `<option value="${esc(a)}">`).join('')}</datalist>
    <label class="f">Fase do torneio <span class="small-dim">(opcional)</span></label>
    <div class="ph-ctl" id="phBox">${phaseBoxHTML(phase, stage)}</div>
    <label class="f">Resultado</label>
    <div class="res-btns"><button type="button" class="res-btn w" data-r="w" data-on="false">Vitória</button><button type="button" class="res-btn l" data-r="l" data-on="false">Derrota</button></div>
    <label class="f" for="cfNote">Observação (opcional)</label>
    <input class="nick-input" id="cfNote" type="text" maxlength="200" placeholder="ex.: perdemos o ponto de cura cedo">
    <p class="form-err hidden" id="cfErr"></p>
    <div class="modal-actions"><button class="primary-btn" id="cfSave" type="button">Lançar na Análise</button><button class="ghost-btn" id="cfBack" type="button">Voltar</button></div>`);
  const err = (t) => { const e = $('cfErr'); e.textContent = t; e.classList.remove('hidden'); };
  document.querySelectorAll('#modalBox .res-btn').forEach(b => b.addEventListener('click', () => {
    result = b.dataset.r;
    document.querySelectorAll('#modalBox .res-btn').forEach(x => x.dataset.on = String(x.dataset.r === result));
  }));
  $('phBox').addEventListener('click', (e) => {
    const sg = e.target.closest('[data-stage]');
    if(sg){ stage = stage === sg.dataset.stage ? '' : sg.dataset.stage; $('phBox').innerHTML = phaseBoxHTML(phase, stage); }
    else if(e.target.closest('#fPhaseNext')){ phase = Math.min(8, (phase || 0) + 1); stage = ''; $('phBox').innerHTML = phaseBoxHTML(phase, stage); }
  });
  $('phBox').addEventListener('change', (e) => { if(e.target.id === 'fPhase') phase = Number(e.target.value) || 0; });
  $('cfBack').addEventListener('click', closeModal);
  $('cfSave').addEventListener('click', () => {
    const al = $('cfAl').value.trim();
    if(!al) return err('Informe contra quem lutamos.');
    if(!result) return err('Marque Vitória ou Derrota.');
    if(!send({t: 'cap_finish', team: myTeam, alliance: al, result, note: $('cfNote').value.trim(), phase, stage})) return;
    $('cfSave').disabled = true;
  });
}
function onCapDone(msg){
  closeModal();
  showBanner(`Luta lançada na Análise${msg.trocas ? ' com ' + msg.trocas + ' troca' + (msg.trocas === 1 ? '' : 's') : ''}.`);
  if(typeof battlesLoaded !== 'undefined') send({t: 'get_battles'}, true);
}
function onCapError(){
  const b = $('cfSave'); if(b) b.disabled = false;
  const e = $('cfErr'); if(e){ e.textContent = 'Não foi possível lançar. Confira os campos e tente de novo.'; e.classList.remove('hidden'); }
}

document.addEventListener('click', (e) => {
  const c = e.target.closest('[data-cap]'), o = e.target.closest('[data-oc]');
  if(o && !o.disabled){ pickOurChar(Number(o.dataset.oc)); return; }
  if(!c) return;
  const a = c.dataset.cap;
  if(a === 'start' && can('cura')) send({t: 'cap_start', team: myTeam});
  else if(a === 'cancel' && can('cura')){ if(confirm('Cancelar a captura? As trocas registradas até agora serão descartadas.')) send({t: 'cap_cancel', team: myTeam}); }
  else if(a === 'finish' && can('batalhas')) openCapFinish();
});
