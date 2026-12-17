/* ================= App instalável + notificações push ================= */
let pushSub = null, pushKey = '', pushState = {prefs: {equipe: true, gvg: true, aviso: true}, devices: 0}, pushSyncedFor = '', pushMsg = '';
let installEvt = null;
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isStandalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const b64uToBytes = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); s += '='.repeat((4 - s.length % 4) % 4); return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
const bytesToB64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

let swReg = null;
if('serviceWorker' in navigator){
  navigator.serviceWorker.register('sw.js').then(async (r) => {
    swReg = r;
    try { pushSub = await r.pushManager.getSubscription(); } catch(_) {}
  }).catch(() => {});
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if($('pushBox')) renderPushModal(); });
window.addEventListener('appinstalled', () => { installEvt = null; if($('pushBox')) renderPushModal(); });

function updatePushBtn(){
  const b = $('pushBtn'); if(!b) return;
  const me = uiMode === 'app' && typeof myMember === 'function' ? myMember() : null;
  b.classList.toggle('hidden', !me);
  // reaproveita a inscrição deste aparelho para a conta atual (ex.: quem trocou de conta no mesmo celular)
  if(me && pushSub && Notification.permission === 'granted' && pushSyncedFor !== me.nick){
    pushSyncedFor = me.nick;
    send({t: 'push_sub', sub: subPayload(pushSub)}, true);
  }
}
function subPayload(sub){
  const j = sub.toJSON();
  return {endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth};
}

async function enablePush(){
  pushMsg = '';
  try {
    if(!swReg) swReg = await navigator.serviceWorker.ready;
    const perm = await Notification.requestPermission();
    if(perm !== 'granted'){ pushMsg = 'Permissão negada. Libere as notificações do QG nas configurações do navegador/celular e tente de novo.'; return renderPushModal(); }
    if(!pushKey){ send({t: 'push_key_get'}, true); await new Promise(r => { const t = setInterval(() => { if(pushKey){ clearInterval(t); r(); } }, 100); setTimeout(() => { clearInterval(t); r(); }, 6000); }); }
    if(!pushKey){ pushMsg = 'Não consegui falar com o servidor. Tente de novo.'; return renderPushModal(); }
    pushSub = await swReg.pushManager.getSubscription() || await swReg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: b64uToBytes(pushKey)});
    send({t: 'push_sub', sub: subPayload(pushSub)}, true);
    pushMsg = 'Notificações ativadas neste aparelho.';
  } catch(err){
    pushMsg = 'Não foi possível ativar: ' + (err && err.message ? err.message : err);
  }
  renderPushModal();
}
async function disablePush(){
  try {
    if(pushSub){ const ep = pushSub.endpoint; await pushSub.unsubscribe(); send({t: 'push_unsub', endpoint: ep}, true); pushSub = null; }
  } catch(_) {}
  pushMsg = 'Notificações desligadas neste aparelho.';
  renderPushModal();
}

function onPushMsg(msg){
  if(msg.t === 'push_key'){ pushKey = msg.key || ''; return; }
  if(msg.t === 'push_state'){ pushState = {prefs: msg.prefs || pushState.prefs, devices: msg.devices || 0}; }
  if(msg.t === 'push_error') pushMsg = 'O endereço de notificação deste aparelho não foi aceito. Atualize o navegador e tente de novo.';
  if(msg.t === 'push_test_done') pushMsg = msg.sent ? 'Teste enviado. A notificação deve chegar em instantes.' : 'Nada foi entregue. Ative as notificações neste aparelho primeiro.';
  if(msg.t === 'push_sent') pushMsg = `Aviso enviado para ${msg.to}: ${msg.sent} aparelho(s)${msg.failed ? `, ${msg.failed} falhou` : ''}.`;
  if($('pushBox')) renderPushModal();
}

const PUSH_KINDS_UI = [['equipe', 'Minha equipe foi confirmada', 'mapa e equipe quando a liderança confirma'], ['gvg', 'GVG em 30 minutos', 'todo domingo às 19:30'], ['aviso', 'Avisos da liderança', 'recados para a aliança ou para a equipe']];
function renderPushModal(){
  const box = $('pushBox'); if(!box) return;
  const sup = pushSupported(), granted = sup && Notification.permission === 'granted' && !!pushSub, ios = isIOS(), std = isStandalone();
  let install;
  if(std) install = '<span class="small-dim">&#10003; Você já está usando o app instalado.</span>';
  else if(installEvt) install = '<button type="button" class="mini-btn on" id="pushInstall">&#11015; Instalar app</button>';
  else if(ios) install = '<span class="small-dim">No iPhone: abra este link no <b>Safari</b>, toque em <b>Compartilhar</b> (quadrado com seta) e depois em <b>Adicionar à Tela de Início</b>. Depois abra o QG pelo ícone novo para ativar as notificações.</span>';
  else install = '<span class="small-dim">No Android (Chrome): menu <b>&#8942;</b> &rarr; <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>). No computador, use o ícone de instalar na barra de endereço.</span>';
  let pushPart;
  if(!sup || (ios && !std)) pushPart = `<span class="small-dim">${ios && !std ? 'No iPhone as notificações só funcionam com o app instalado pela Tela de Início (iOS 16.4 ou mais novo). Instale e abra por lá.' : 'Este navegador não suporta notificações push.'}</span>`;
  else if(Notification.permission === 'denied') pushPart = '<span class="small-dim">As notificações estão bloqueadas para o QG. Libere nas configurações do navegador ou do celular e volte aqui.</span>';
  else pushPart = granted
    ? `<div class="push-row"><span class="push-on">&#128276; Ativadas neste aparelho</span><button type="button" class="mini-btn" id="pushOff">Desativar</button><button type="button" class="mini-btn on" id="pushTest">Enviar teste</button></div>`
    : '<button type="button" class="mini-btn on" id="pushOn">&#128276; Ativar notificações neste aparelho</button>';
  const prefs = granted ? `<div class="push-prefs">${PUSH_KINDS_UI.map(([k, l, h]) => `<label class="push-pref"><input type="checkbox" data-pk="${k}"${pushState.prefs[k] !== false ? ' checked' : ''}><span><b>${l}</b><small>${h}</small></span></label>`).join('')}</div>` : '';
  const sendPart = can('avisos') ? `<div class="pv-sec"><div class="pv-k">Enviar aviso</div>
    <div class="push-send"><select id="pushTo"><option value="">Para toda a aliança</option>${TEAMS.map(t => `<option value="${t.id}">Só ${esc(t.name)}</option>`).join('')}</select>
    <input class="nick-input" id="pushTitle" maxlength="40" placeholder="Título (opcional)" autocomplete="off">
    <input class="nick-input" id="pushText" maxlength="180" placeholder="Mensagem (ex.: Todos no Norte às 20h)" autocomplete="off">
    <button type="button" class="mini-btn on" id="pushSendBtn">Enviar aviso</button></div>
    <p class="note-low">Chega só para quem ativou as notificações e deixou "Avisos da liderança" ligado.</p></div>` : '';
  box.innerHTML = `<div class="pv-sec"><div class="pv-k">App no celular</div>${install}</div>
    <div class="pv-sec"><div class="pv-k">Notificações</div>${pushPart}${prefs}${pushMsg ? `<p class="push-msg">${esc(pushMsg)}</p>` : ''}</div>${sendPart}`;
}
function openPushModal(){
  pushMsg = '';
  send({t: 'push_state_get'}, true);
  openModal(`<h3>App e notificações</h3><div id="pushBox"></div><div class="modal-actions"><button class="ghost-btn" id="pushClose" type="button">Fechar</button></div>`);
  renderPushModal();
  $('pushClose').addEventListener('click', closeModal);
  const box = $('pushBox');
  box.addEventListener('click', async (e) => {
    const id = e.target.id;
    if(id === 'pushOn') enablePush();
    else if(id === 'pushOff') disablePush();
    else if(id === 'pushTest'){ pushMsg = 'Enviando teste…'; renderPushModal(); send({t: 'push_test'}); }
    else if(id === 'pushInstall' && installEvt){ installEvt.prompt(); try { await installEvt.userChoice; } catch(_) {} installEvt = null; renderPushModal(); }
    else if(id === 'pushSendBtn'){
      const text = $('pushText').value.trim(); if(!text) return;
      if(send({t: 'push_send', to: $('pushTo').value, title: $('pushTitle').value.trim(), text})){ $('pushText').value = ''; pushMsg = 'Enviando aviso…'; renderPushModal(); }
    }
  });
  box.addEventListener('change', (e) => {
    if(!e.target.dataset.pk) return;
    const prefs = {}; box.querySelectorAll('[data-pk]').forEach(c => { prefs[c.dataset.pk] = c.checked; });
    pushState.prefs = prefs; send({t: 'push_prefs_set', prefs}, true);
  });
}
$('pushBtn').addEventListener('click', openPushModal);
