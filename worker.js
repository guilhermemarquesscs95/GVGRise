// GVG · Painel We Sink — servidor em tempo real (Cloudflare Worker + Durable Object)
//
// Um único "Room" guarda:
//   - o estado ao vivo de cada time (mapa, pontos de cura, inimigos mortos, personagens dos inimigos);
//   - o cadastro de jogadores (nicks);
//   - o histórico de batalhas (vitórias/derrotas) usado na área de Análise.
// Os horários ao vivo são carimbados pelo SERVIDOR, então relógio errado de um aparelho não atrapalha.
//
// LOGIN
//   - Membro: escolhe o nick (da lista cadastrada). No PRIMEIRO acesso entra com a senha padrão do grupo
//     e é obrigado a criar uma senha pessoal; depois disso só vale a senha pessoal.
//   - Admin: usuário + senha de admin. Só o admin define as permissões de cada membro (aba Usuários e Permissões).
//   - Permissões: cura (usar a ferramenta), equipes, alianca, batalhas. Todo membro vê todas as abas.
// Tudo é conferido AQUI no servidor. Para trocar as senhas sem mexer no código, crie *Secrets* no
// painel do Cloudflare (Settings > Variables and Secrets):
//   GVG_PASSWORD, ADMIN_USER, ADMIN_PASSWORD
// Sem eles valem os padrões abaixo.

import { DurableObject } from "cloudflare:workers";
import { newVapid, sendPush, endpointOk } from "./push.js";

const DEFAULT_PASSWORD = "Kahineterno123@";
const DEFAULT_ADMIN_USER = "tiopatinhas";
const DEFAULT_ADMIN_PASSWORD = "admin123";

const CYCLE_MS = 30_000; // tempo que um inimigo fica morto (a cura renasce a cada 60 s, calculado no cliente)
const POINT_DEBOUNCE_MS = 5_000; // ignora duplo clique de dois jogadores no mesmo ponto
const TEAM_IDS = ["1", "2", "3", "4"]; // o jogo só permite 4 equipes
const ENEMY_SLOTS = ["tank", "sup", "p1", "p2", "p3", "p4"];
const ID_RE = /^[a-z0-9_]{1,24}$/;
const MAP_NAMES = { whisk_peak: "Whisk Peak", foosha: "Foosha", shells_town: "Shells Town", orange_town: "Orange Town", cocoyasi: "Cocoyasi", loguetown: "Loguetown", drum_island: "Drum Island", alubarna: "Alubarna", water7: "Water 7", enies_lobby: "Enies Lobby", amazon_lilly: "Amazon Lilly", sabaody: "Sabaody Archipelago" };
const PUSH_SUBJECT = "https://gvg-alerta-cura.wesink.workers.dev";
const PUSH_KINDS = ["equipe", "gvg", "aviso"]; // tipos de aviso que cada membro liga/desliga
const PUSH_MAX_DEVICES = 5;
const GVG_REMIND_UTC = { day: 0, hour: 22, min: 30 }; // domingo 19:30 de Brasília (UTC-3), 30 min antes do GVG
const STAGE_IDS = ["oitavas", "quartas", "semi", "final"]; // etapa decisiva do torneio
const PAIR_KINDS = ["only", "prefer", "avoid"], PAIR_MAX = 60;
const TAG_NAME_MAX = 20, TAG_MAX = 40;
const CHAR_RE = /^[a-z0-9_]{1,40}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_POINTS_PER_TEAM = 32;
const MAX_PLAYERS = 80;
const MAX_CARGOS = 20;
const MAIN_SLOTS = 6; // titulares de cada equipe: Tank, Suporte, DPS Ranged + 3 (DPS Melee ou Bruiser)
const RESERVE_SLOTS = 2;
const ROLE_IDS = ["tank", "melee", "ranged", "bruiser", "support", "reserva"];
const DEFAULT_CARGOS = ["Líder", "Vice-líder", "Oficial", "Membro"];
const MAX_BATTLES = 5000;
const MAX_PVP = 10000;
const PVP_MODES = { "1v1": 1, "2v2": 2, "3v3": 3 };
const STAT_TABS = ["cura", "equipes", "analise", "alianca", "personagens", "pvp", "pve"];
const PERMS = ["cura", "equipes", "alianca", "batalhas", "pontos", "tags", "avisos"]; // o que um membro pode fazer (o admin faz tudo + gerencia usuários)
const ALL_PERMS = [...PERMS, "usuarios"];
const DEFAULT_PERMS = ["cura"];
// pontos de cura de cada mapa (os ids são fixos; o nome pode ser trocado por quem tem a permissão "pontos")
const POINT_IDS = {
  whisk_peak: ["a", "c"], foosha: ["norte", "sul"], shells_town: ["unico"], orange_town: ["a", "b", "c"], cocoyasi: ["unico"],
  drum_island: ["ferreiro", "bar1", "bar2"], alubarna: ["norte", "sul"], water7: ["leste", "oeste"], enies_lobby: ["unico"],
  sabaody: ["norte", "sudoeste", "sudeste"],
};
const POINT_NAME_MAX = 24;
const PW_MIN = 8;
const PW_MAX = 64;
const PBKDF2_ITER = 10000;
const MAX_FAVS = 5;
const MAX_AVATAR = 30000; // caracteres do data URL (a tela reduz a foto para 96x96)
const AVATAR_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_FAILS = 8; // erros de senha por IP...
const BLOCK_MS = 60_000; // ...antes de esperar 1 minuto

function cleanText(v, max) {
  return String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}
const cleanNick = (v) => cleanText(v, 20);

// compara textos sem vazar informação pelo tempo de resposta
async function same(given, expected) {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(String(given ?? "").slice(0, 200))),
    crypto.subtle.digest("SHA-256", enc.encode(String(expected))),
  ]);
  return crypto.subtle.timingSafeEqual(a, b);
}

const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function hashPw(pw, saltB64) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(pw ?? "").slice(0, 200)), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: fromB64(saltB64), iterations: PBKDF2_ITER }, key, 256);
  return toB64(bits);
}
const cleanPerms = (list) => PERMS.filter((p) => Array.isArray(list) && list.includes(p));

function cleanRoles(list, legacyReserve) {
  const out = [];
  for (const r of Array.isArray(list) ? list : []) {
    if (ROLE_IDS.includes(r) && !out.includes(r)) out.push(r);
  }
  if (legacyReserve && !out.includes("reserva")) out.push("reserva");
  return ROLE_IDS.filter((r) => out.includes(r));
}

// posição primária = só uma, e tem que estar entre as funções do membro (Reserva é etiqueta, não posição)
function fixPrimary(roles, wanted) {
  const w = String(wanted ?? "");
  if (w !== "reserva" && roles.includes(w)) return w;
  return roles.find((r) => r !== "reserva") || "";
}
// até 5 personagens preferidos, sem repetir
function cleanFavs(list) {
  const out = [];
  for (const c of Array.isArray(list) ? list : []) {
    const id = String(c ?? "");
    if (CHAR_RE.test(id) && !out.includes(id)) out.push(id);
    if (out.length >= MAX_FAVS) break;
  }
  return out;
}

function sanitizeCargos(list) {
  if (!Array.isArray(list)) return null;
  const out = [];
  for (const c of list.slice(0, MAX_CARGOS)) {
    const name = cleanText(c, 24);
    if (name && !out.some((x) => x.toLowerCase() === name.toLowerCase())) out.push(name);
  }
  return out;
}

// membros: nick + funções (várias) + cargo (um, tem que existir na lista de cargos)
function sanitizePlayers(list, cargos, prev = []) {
  if (!Array.isArray(list)) return null;
  const out = [];
  const seen = new Set();
  for (const p of list.slice(0, MAX_PLAYERS)) {
    const nick = cleanNick(p && p.nick);
    if (nick.length < 2) continue;
    const key = nick.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const asked = cleanText(p && p.cargo, 24);
    const cargo = cargos.find((c) => c.toLowerCase() === asked.toLowerCase()) || "";
    const roles = cleanRoles(p && p.roles, p && p.reserve);
    const old = prev.find((x) => x.nick.toLowerCase() === key);
    // personagens preferidos só o próprio membro muda (pelo perfil): aqui sempre vale o que já estava salvo
    out.push({ nick, roles, cargo, primary: fixPrimary(roles, (p && p.primary) || (old && old.primary)), favs: old ? old.favs || [] : [] });
  }
  return out;
}

// A confirmação das equipes vale só na semana do GVG: zera na segunda-feira 00:00 (horário de Brasília).
function gvgWeekStart(now) {
  const off = 3 * 3600_000;
  const d = new Date(now - off);
  const dow = (d.getUTCDay() + 6) % 7; // segunda = 0
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow) + off;
}
// Controle de Cura: os personagens marcados (rivais e nossos) zeram na virada de domingo para segunda (00:00 de Brasília).
// Devolve "reset" quando zerou, "init" na primeira vez (só marca a semana, sem apagar nada) e "" se não mudou nada.
function weeklyFacesReset(data, now) {
  const wk = gvgWeekStart(now);
  if (data.weekReset === undefined) { data.weekReset = wk; return "init"; }
  if (data.weekReset >= wk) return "";
  data.weekReset = wk;
  data.chars = {};
  data.ourc = {};
  data.cap = {};
  return "reset";
}
// depois de lançar uma luta da equipe, os personagens do marcador dela voltam a ficar vazios (os botões e o mapa continuam)
function clearFaces(data, team) {
  (data.chars ||= {})[team] = {};
  (data.ourc ||= {})[team] = {};
}
// escala das equipes: { "1": { map, slots[6], reserves[2], leader, confirmed }, ... }
function emptyTeamPlan() {
  return { map: "", slots: Array(MAIN_SLOTS).fill(""), reserves: Array(RESERVE_SLOTS).fill(""), leader: "", confirmed: false, confirmedAt: 0 };
}
function emptyPlan() {
  const teams = {};
  for (const t of TEAM_IDS) teams[t] = emptyTeamPlan();
  return { teams };
}
function sanitizeTeamPlan(raw, roster) {
  const canon = (n) => {
    const q = cleanNick(n).toLowerCase();
    const hit = q && roster.find((p) => p.nick.toLowerCase() === q);
    return hit ? hit.nick : "";
  };
  const used = new Set();
  const pickOne = (n) => {
    const c = canon(n);
    if (!c || used.has(c)) return "";
    used.add(c);
    return c;
  };
  const r = raw && typeof raw === "object" ? raw : {};
  const slots = Array.from({ length: MAIN_SLOTS }, (_, i) => pickOne((r.slots || [])[i]));
  const reserves = Array.from({ length: RESERVE_SLOTS }, (_, i) => pickOne((r.reserves || [])[i]));
  const leader = [...slots, ...reserves].includes(canon(r.leader)) ? canon(r.leader) : "";
  const map = ID_RE.test(String(r.map ?? "")) ? String(r.map) : "";
  const confirmed = !!r.confirmed;
  return { map, slots, reserves, leader, confirmed, confirmedAt: confirmed ? Number(r.confirmedAt) || 0 : 0 };
}

// trocas de personagem durante a luta: { s: "our"|"en", k: posição 0..5, p: nick (nossa), from, to, at: segundos desde o início }
function cleanTrocas(arr) {
  const out = [];
  for (const t of (Array.isArray(arr) ? arr : []).slice(0, 40)) {
    if (!t || (t.s !== "our" && t.s !== "en")) continue;
    const k = Number(t.k), from = String(t.from ?? ""), to = String(t.to ?? "");
    if (!(k >= 0 && k <= 5) || !CHAR_RE.test(from) || !CHAR_RE.test(to) || from === to) continue;
    out.push({ s: t.s, k: Math.floor(k), p: t.s === "our" ? cleanNick(t.p) : "", from, to, at: Math.max(0, Math.min(86400, Math.floor(Number(t.at) || 0))) });
  }
  return out;
}

function sanitizeBattle(b) {
  if (!b || typeof b !== "object") return null;
  const date = String(b.date ?? "");
  const map = String(b.map ?? "");
  const result = b.result === "w" ? "w" : b.result === "l" ? "l" : null;
  const alliance = cleanText(b.alliance, 30);
  // kind "third": confronto entre duas OUTRAS alianças. alliance = lado A, alliance2 = lado B,
  // our = composição do lado A, enemy = composição do lado B, result "w" = A venceu, "l" = B venceu.
  const third = b.kind === "third";
  const alliance2 = third ? cleanText(b.alliance2, 30) : "";
  if (!DATE_RE.test(date) || !ID_RE.test(map) || !result || alliance.length < 1) return null;
  if (third && (alliance2.length < 1 || alliance2.toLowerCase() === alliance.toLowerCase())) return null;
  const our = [];
  for (const s of (Array.isArray(b.our) ? b.our : []).slice(0, 8)) {
    const c = String((s && s.c) ?? "");
    const p = third ? "" : cleanNick(s && s.p);
    const n = third ? cleanNick(s && s.n) : ""; // aliança A (outras alianças): nick de quem jogou, fora das estatísticas da We Sink
    if (!p && !c) continue;
    if (c && !CHAR_RE.test(c)) return null;
    our.push(third ? { p, c, ...(n ? { n } : {}) } : { p, c });
  }
  const enemy = [];
  const enemyP = []; // nick (opcional) de cada adversário, alinhado com "enemy"
  const enemyN = []; // outras alianças: nick (opcional) de cada jogador da aliança B, alinhado com "enemy"
  const rawP = Array.isArray(b.enemyP) ? b.enemyP : [];
  for (const [i, c] of (Array.isArray(b.enemy) ? b.enemy : []).slice(0, 8).entries()) {
    const s = String(c ?? "");
    if (!CHAR_RE.test(s)) return null;
    enemy.push(s);
    enemyP.push(third ? "" : cleanNick(rawP[i]));
    enemyN.push(third ? cleanNick((Array.isArray(b.enemyN) ? b.enemyN : [])[i]) : "");
  }
  const phase = Number.isInteger(Number(b.phase)) && Number(b.phase) >= 1 && Number(b.phase) <= 8 ? Number(b.phase) : 0;
  const stage = STAGE_IDS.includes(String(b.stage ?? "")) ? String(b.stage) : "";
  return {
    ...(third ? { kind: "third", alliance2 } : {}),
    ...(phase ? { phase } : {}),
    ...(stage ? { stage } : {}),
    date,
    map,
    alliance,
    result,
    team: !third && TEAM_IDS.includes(String(b.team ?? "")) ? String(b.team) : "",
    our,
    enemy,
    ...(enemyP.some(Boolean) ? { enemyP } : {}),
    ...(enemyN.some(Boolean) ? { enemyN } : {}),
    ...(cleanTrocas(b.trocas).length && !third ? { trocas: cleanTrocas(b.trocas) } : {}),
    note: cleanText(b.note, 200),
  };
}

// match de PvP (1x1, 2x2 ou 3x3). Não identifica jogadores, só personagens. No ranked pode haver até 4 banimentos (opcional).
function sanitizePvp(m) {
  if (!m || typeof m !== "object") return null;
  const mode = String(m.mode ?? "");
  const n = PVP_MODES[mode];
  const date = String(m.date ?? "");
  const result = m.result === "w" ? "w" : m.result === "l" ? "l" : null;
  if (!n || !DATE_RE.test(date) || !result) return null;
  const uniqChars = (arr) => {
    const out = [];
    for (const c of Array.isArray(arr) ? arr : []) {
      const s = String(c ?? "");
      if (!CHAR_RE.test(s) || out.includes(s)) return null;
      out.push(s);
    }
    return out;
  };
  const mine = uniqChars(m.mine);
  const theirs = uniqChars(m.theirs);
  if (!mine || !theirs || mine.length !== n || theirs.length !== n) return null;
  const ranked = !!m.ranked;
  // banimentos (só no ranked, opcionais): bans = os que EU fiz, bansE = os que o rival fez; até 4 de cada lado (8 no total), sem mínimo; o mesmo personagem pode ser banido pelos dois lados
  let bans = [], bansE = [];
  if (ranked) {
    bans = uniqChars(m.bans);
    bansE = uniqChars(m.bansE);
    if (!bans || !bansE || bans.length > 4 || bansE.length > 4) return null;
  }
  return { mode, ranked, date, result, mine, theirs, bans, bansE, note: cleanText(m.note, 200) };
}

// ---------- PvE: PTs disponíveis, quem procura PT e convites ----------
const PVE_ROLES = ["tank", "support", "ranged", "melee"];
const PVE_CONTENTS = {
  enies: { diffs: ["normal", "elite", "hard"], sizes: [4], record: true, bosses: [] },
  enel: { diffs: ["elite", "hard"], sizes: [4], record: true, bosses: [] },
  rush: { diffs: ["elite", "hard"], sizes: [2], record: false, bosses: [] },
  weekly: { diffs: ["normal", "elite", "hard"], sizes: [4, 6], record: false, bosses: ["deathstalker", "barbarossa", "madera", "sanshoo", "hassan"] },
  jaya: { diffs: ["normal", "elite", "hard"], sizes: [4, 6], record: false, bosses: ["van_augur", "jesus_burgess"] },
  novos: { diffs: ["normal", "elite", "hard"], sizes: [4, 6], record: false, bosses: ["yokozuna", "humandrill", "duval"] },
};
const PVE_TTL = 24 * 3600_000; // pedido e convite somem sozinhos depois de 24 h sem atualização
// Todo o conteúdo PVE (raids, Boss Rush e bosses) reseta toda sexta-feira 00:00 (Brasília), na virada de quinta para sexta:
// PT fixa continua (mesmos membros, bosses feitos zerados); PT não fixa acaba. As PTs não têm o prazo de 24 h.
function pveCycleStart(now) {
  const off = 3 * 3600_000;
  const d = new Date(now - off);
  const back = (d.getUTCDay() - 5 + 7) % 7; // dias desde a última sexta
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back) + off;
}
const pveIsBoss = (content) => !!PVE_CONTENTS[content]; // (todo conteúdo reseta na sexta)
const pveMaxChars = (content, diff) => (content === "enies" || content === "enel" ? 4 : content === "rush" ? 2 : diff === "hard" ? 2 : 1);
const pveSlotRoles = (content, size) => (content === "rush" ? ["any", "any"] : size === 6 ? [...PVE_ROLES, "any", "any"] : [...PVE_ROLES]);
const pveChars = (arr, max) => {
  const out = [];
  for (const c of Array.isArray(arr) ? arr : []) {
    const s = String(c ?? "");
    if (CHAR_RE.test(s) && !out.includes(s) && out.length < max) out.push(s);
  }
  return out;
};
// disponibilidade: até 7 blocos {days:[0..6 (0 = segunda)], from:"HH:MM", to:"HH:MM"} (horário de Brasília, no mesmo dia: from < to)
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
function pveAvail(arr) {
  const out = [];
  for (const b of Array.isArray(arr) ? arr : []) {
    if (out.length >= 7 || !b || typeof b !== "object") continue;
    const days = [...new Set((Array.isArray(b.days) ? b.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    const from = String(b.from ?? ""), to = String(b.to ?? "");
    if (!days.length || !TIME_RE.test(from) || !TIME_RE.test(to) || from >= to) continue;
    out.push({ days, from, to });
  }
  return out;
}
const pveId = (now) => now.toString(36) + Math.floor(Math.random() * 46656).toString(36).padStart(3, "0");
const sameNick = (x, y) => !!x && !!y && String(x).toLowerCase() === String(y).toLowerCase();

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.data = null;
    this.roster = null;
    this.cargos = null;
    this.plan = null;
    this.pve = null;
    this.push = null;
    this.accounts = null; // { nick(minúsculo): { salt, hash, perms[] } }
    this.fails = new Map(); // ip -> { n, until }
    // "ping" -> "pong" sem acordar o objeto (mantém a conexão viva sem custo)
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async getData() {
    if (!this.data) {
      const saved = await this.ctx.storage.get("data");
      this.data = saved || { maps: {}, points: {}, enemies: {} };
      this.data.chars ||= {};
      this.data.ourc ||= {}; // personagens da nossa equipe no marcador, por posição (0..5)
      this.data.cap ||= {}; // captura de dados em andamento, por equipe
    }
    return this.data;
  }

  // registra uma troca de personagem (só quando já havia um personagem naquela posição e há uma captura em andamento)
  logSwap(data, team, side, k, p, prev, next, now) {
    const cap = (data.cap || {})[team];
    if (!cap || !prev || !next || prev === next || k < 0) return;
    cap.log = cap.log || [];
    if (cap.log.length >= 60) return;
    cap.log.push({ ts: now, s: side, k, p: p || "", from: prev, to: next });
  }

  async save() {
    await this.ctx.storage.put("data", this.data);
  }

  async getRoster() {
    if (!this.roster) {
      const saved = (await this.ctx.storage.get("roster")) || [];
      // versão antiga guardava só { nick, reserve }
      this.roster = saved.map((p) => {
        const roles = cleanRoles(p.roles, p.reserve);
        return { nick: p.nick, roles, cargo: p.cargo || "", primary: fixPrimary(roles, p.primary), favs: cleanFavs(p.favs) };
      });
    }
    return this.roster;
  }

  async getPve() {
    if (!this.pve) this.pve = (await this.ctx.storage.get("pve")) || { groups: [], lfg: [], invites: [] };
    const now = Date.now();
    const p = this.pve;
    const before = p.groups.length + p.lfg.length + p.invites.length;
    let changed = false, reset = false;
    const cs = pveCycleStart(now);
    if (p.cycle === undefined) { p.cycle = cs; changed = true; }
    else if (cs > p.cycle) {
      p.cycle = cs; changed = true; reset = true;
      p.groups = p.groups.filter((g) => !pveIsBoss(g.content) || g.fixed);
      p.groups.forEach((g) => { if (pveIsBoss(g.content)) g.bossesDone = []; });
      p.lfg = p.lfg.filter((l) => !pveIsBoss(l.content));
    }
    p.groups = p.groups.filter((g) => pveIsBoss(g.content) || now - g.ts < PVE_TTL);
    p.lfg = p.lfg.filter((l) => now - l.ts < PVE_TTL);
    p.invites = p.invites.filter((i) => now - i.ts < PVE_TTL && p.groups.some((g) => g.id === i.group));
    if (changed || p.groups.length + p.lfg.length + p.invites.length !== before) await this.ctx.storage.put("pve", p);
    if (reset) this.broadcast({ t: "pve_dirty" });
    return p;
  }
  async savePve() {
    await this.ctx.storage.put("pve", this.pve);
    this.broadcast({ t: "pve_dirty" });
  }

  async getPlan() {
    if (!this.plan) this.plan = (await this.ctx.storage.get("plan")) || emptyPlan();
    let changed = false;
    const wk = gvgWeekStart(Date.now());
    for (const t of TEAM_IDS) {
      const tp = (this.plan.teams[t] ||= emptyTeamPlan());
      if (tp.confirmed && !(tp.confirmedAt >= wk)) { tp.confirmed = false; tp.confirmedAt = 0; changed = true; }
    }
    if (changed) await this.ctx.storage.put("plan", this.plan);
    return this.plan;
  }

  // contador de acessos: por semana (segunda 00:00 de Brasília), guarda entradas e visitas por aba, por jogador. O admin não conta.
  async bumpStats(nick, kind, tab) {
    const key = String(gvgWeekStart(Date.now()));
    const st = (await this.ctx.storage.get("stats")) || {};
    const w = st[key] || (st[key] = { logins: 0, tabs: {}, players: {} });
    const nk = String(nick).toLowerCase();
    const p = w.players[nk] || (w.players[nk] = { nick, logins: 0, views: 0, days: [] });
    const day = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    if (!p.days.includes(day)) p.days.push(day);
    if (kind === "login") { w.logins++; p.logins++; }
    else { w.tabs[tab] = (w.tabs[tab] || 0) + 1; p.views++; }
    for (const k of Object.keys(st).sort().slice(0, -12)) delete st[k]; // guarda 12 semanas
    await this.ctx.storage.put("stats", st);
  }

  async getAccounts() {
    if (!this.accounts) this.accounts = (await this.ctx.storage.get("accounts")) || {};
    return this.accounts;
  }

  async permsOf(nick) {
    const acc = (await this.getAccounts())[String(nick || "").toLowerCase()];
    return acc && acc.perms ? acc.perms : [...DEFAULT_PERMS];
  }

  // lista para a aba Usuários e Permissões (só vai para o admin)
  async userList() {
    const roster = await this.getRoster();
    const acc = await this.getAccounts();
    return roster.map((p) => {
      const a = acc[p.nick.toLowerCase()];
      return { nick: p.nick, cargo: p.cargo, hasPassword: !!(a && a.hash), perms: a && a.perms ? a.perms : [...DEFAULT_PERMS] };
    });
  }

  async avatarMap() {
    const out = {};
    for (const [k, a] of Object.entries(await this.getAccounts())) if (a && a.avatar) out[k] = a.avatar;
    return out;
  }

  async sendUsers(onlyWs) {
    const payload = JSON.stringify({ t: "users", list: await this.userList() });
    for (const w of onlyWs ? [onlyWs] : this.ctx.getWebSockets()) {
      const at = w.deserializeAttachment();
      if (!at || !at.auth || !at.admin) continue;
      try {
        w.send(payload);
      } catch (_) {}
    }
  }

  async getCargos() {
    if (!this.cargos) this.cargos = (await this.ctx.storage.get("cargos")) || [...DEFAULT_CARGOS];
    return this.cargos;
  }

  async getBattles() {
    const map = await this.ctx.storage.list({ prefix: "b:", limit: MAX_BATTLES + 10 });
    return [...map.values()].sort((a, b) => (a.date === b.date ? a.ts - b.ts : a.date < b.date ? -1 : 1));
  }

  isBlocked(ip) {
    const f = this.fails.get(ip);
    return !!f && f.n >= MAX_FAILS && f.until > Date.now();
  }

  registerFail(ip) {
    const now = Date.now();
    let f = this.fails.get(ip) || { n: 0, until: 0 };
    if (f.until && f.until <= now) f = { n: 0, until: 0 };
    f.n++;
    if (f.n >= MAX_FAILS) f.until = now + BLOCK_MS;
    this.fails.set(ip, f);
  }

  // nicks de todo mundo que está conectado (com ou sem equipe escolhida), para o ponto verde da aba Equipes
  online(exclude) {
    const out = new Set();
    for (const w of this.ctx.getWebSockets()) {
      if (w === exclude) continue;
      const a = w.deserializeAttachment();
      if (a && a.auth && a.nick) out.add(String(a.nick).toLowerCase());
    }
    return [...out];
  }

  presence(exclude) {
    const out = [];
    for (const w of this.ctx.getWebSockets()) {
      if (w === exclude) continue;
      const a = w.deserializeAttachment();
      if (a && a.auth && a.team) out.push({ id: a.id, nick: a.nick || "Sem nick", team: a.team });
    }
    return out;
  }

  // só quem já fez login recebe as atualizações
  broadcast(obj, exclude) {
    const payload = JSON.stringify(obj);
    for (const w of this.ctx.getWebSockets()) {
      if (w === exclude) continue;
      const a = w.deserializeAttachment();
      if (!a || !a.auth) continue;
      try {
        w.send(payload);
      } catch (_) {
        /* conexão já caiu */
      }
    }
  }

  /* ---------- notificações push ---------- */
  async getPush() {
    if (!this.push) this.push = (await this.ctx.storage.get("push")) || { subs: {}, prefs: {} };
    return this.push;
  }
  pushPrefs(push, nick) { const p = push.prefs[nick] || {}; return Object.fromEntries(PUSH_KINDS.map((k) => [k, p[k] !== false])); }
  async savePushData() { await this.ctx.storage.put("push", this.push); }
  async getVapid() {
    let v = await this.ctx.storage.get("vapid");
    if (!v) { v = await newVapid(); await this.ctx.storage.put("vapid", v); }
    return v;
  }
  // envia para os nicks dados (ou para todos com null), respeitando o que cada um deixou ligado
  async pushTo(nicks, kind, message) {
    const push = await this.getPush();
    const vapid = await this.getVapid();
    const want = nicks ? new Set(nicks.map((n) => String(n).toLowerCase())) : null;
    const jobs = [];
    let dirty = false;
    for (const [nick, list] of Object.entries(push.subs)) {
      if (want && !want.has(nick)) continue;
      const pr = push.prefs[nick] || {};
      if (kind && pr[kind] === false) continue;
      for (const sub of list) {
        jobs.push(sendPush(sub, message, vapid, PUSH_SUBJECT, { urgency: kind === "gvg" ? "high" : "normal" }).then((r) => {
          if (r === "gone") { push.subs[nick] = (push.subs[nick] || []).filter((x) => x.endpoint !== sub.endpoint); dirty = true; }
          return r;
        }));
      }
    }
    const res = await Promise.all(jobs);
    for (const [nick, list] of Object.entries(push.subs)) if (!list.length) { delete push.subs[nick]; dirty = true; }
    if (dirty) await this.savePushData();
    return { sent: res.filter((r) => r === "ok").length, failed: res.filter((r) => r !== "ok").length };
  }
  nextGvgRemind(now) {
    const d = new Date(now);
    let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), GVG_REMIND_UTC.hour, GVG_REMIND_UTC.min);
    t += ((GVG_REMIND_UTC.day - d.getUTCDay() + 7) % 7) * 86400_000;
    if (t <= now) t += 7 * 86400_000;
    return t;
  }
  async ensureAlarm() {
    if ((await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(this.nextGvgRemind(Date.now()));
  }
  async alarm() {
    const now = Date.now();
    const next = this.nextGvgRemind(now);
    const target = next - 7 * 86400_000; // o horário que disparou
    await this.ctx.storage.setAlarm(next);
    if (now - target > 20 * 60_000) return; // atrasou demais: o GVG já começou
    await this.pushTo(null, "gvg", { title: "GVG em 30 minutos", body: "O GVG começa às 20:00. Entre no QG e confira sua equipe e o mapa.", tag: "gvg", url: "/" });
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/roster") {
      const roster = await this.getRoster();
      return new Response(JSON.stringify({ players: roster.map((p) => ({ nick: p.nick, cargo: p.cargo })), cargos: await this.getCargos() }), {
        headers: { "content-type": "application/json", "cache-control": "no-store" },
      });
    }
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Use WebSocket", { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      id: crypto.randomUUID().slice(0, 8),
      ip: request.headers.get("CF-Connecting-IP") || "local",
      auth: false,
      admin: false,
      perms: [],
      nick: "",
      team: null,
    });
    // não envia nada aqui: o estado só vai depois do login
    return new Response(null, { status: 101, webSocket: client });
  }

  async checkAdmin(adm) {
    if (!adm || typeof adm !== "object") return false;
    const u = this.env.ADMIN_USER || DEFAULT_ADMIN_USER;
    const p = this.env.ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD;
    const [a, b] = await Promise.all([same(String(adm.user ?? "").trim().toLowerCase(), u.toLowerCase()), same(adm.pass, p)]);
    return a && b;
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== "string" || message.length > 40000) return;
    let msg;
    try {
      msg = JSON.parse(message);
    } catch (_) {
      return;
    }
    if (!msg || typeof msg !== "object") return;

    const a = ws.deserializeAttachment() || {};
    const now = Date.now();

    // ---------- login ----------
    // "login" = entrar; "first_password" = primeiro acesso (senha padrão + nova senha pessoal)
    if (msg.t === "login" || msg.t === "first_password") {
      if (a.auth) return;
      const send = (o) => ws.send(JSON.stringify(o));
      const fail = (reason) => send({ t: "login_fail", reason });
      if (this.isBlocked(a.ip)) return fail("bloqueado");
      const first = msg.t === "first_password";
      const group = this.env.GVG_PASSWORD || DEFAULT_PASSWORD;
      const roster = await this.getRoster();
      const accounts = await this.getAccounts();
      let nick = cleanNick(msg.nick);
      let isAdmin = false;
      let perms = [...DEFAULT_PERMS];
      let newAccount = false;

      if (!first && msg.admin) {
        isAdmin = await this.checkAdmin(msg.admin);
        if (!isAdmin) {
          this.registerFail(a.ip);
          return fail("admin");
        }
        const hit = nick && roster.find((p) => p.nick.toLowerCase() === nick.toLowerCase());
        if (hit) nick = hit.nick;
        if (nick.length < 2) nick = "Admin";
        perms = [...ALL_PERMS];
      } else if (roster.length) {
        const hit = nick && roster.find((p) => p.nick.toLowerCase() === nick.toLowerCase());
        if (!hit) return fail("roster");
        nick = hit.nick;
        const key = nick.toLowerCase();
        const acc = accounts[key];
        if (acc && acc.hash) {
          // já tem senha pessoal: a senha padrão não vale mais
          if (first) return fail("senha");
          if (!(await same(await hashPw(msg.pass, acc.salt), acc.hash))) {
            this.registerFail(a.ip);
            return fail("senha");
          }
          perms = acc.perms || [...DEFAULT_PERMS];
        } else {
          if (!(await same(msg.pass, group))) {
            this.registerFail(a.ip);
            return fail("senha");
          }
          if (!first) return send({ t: "login_need_password" }); // senha padrão certa: precisa criar a própria
          const np = String(msg.newpass ?? "");
          if (np.length < PW_MIN || np.length > PW_MAX) return send({ t: "pw_error", reason: "curta" });
          if (await same(np, group)) return send({ t: "pw_error", reason: "igual" });
          const salt = toB64(crypto.getRandomValues(new Uint8Array(16)));
          perms = acc && acc.perms ? acc.perms : [...DEFAULT_PERMS];
          accounts[key] = { salt, hash: await hashPw(np, salt), perms };
          await this.ctx.storage.put("accounts", accounts);
          newAccount = true;
        }
      } else {
        // ainda não há membros cadastrados: nick livre + senha do grupo
        if (!(await same(msg.pass, group))) {
          this.registerFail(a.ip);
          return fail("senha");
        }
        if (nick.length < 2) return fail("nick");
      }

      this.fails.delete(a.ip);
      a.auth = true;
      a.admin = isAdmin;
      a.perms = perms;
      a.nick = nick;
      a.team = TEAM_IDS.includes(String(msg.team ?? "")) ? String(msg.team) : null;
      ws.serializeAttachment(a);
      if (!isAdmin) await this.bumpStats(nick, "login");
      const data = await this.getData();
      if (weeklyFacesReset(data, now)) await this.save();
    const wkr = weeklyFacesReset(data, now);
    if (wkr) { await this.save(); if (wkr === "reset") this.broadcast({ t: "state", now, data }); }
      const cargos = await this.getCargos();
      const plan = await this.getPlan();
      const mine = accounts[nick.toLowerCase()];
      this.ctx.waitUntil(this.ensureAlarm());
      send({ t: "login_ok", you: a.id, nick, admin: isAdmin, perms, profileSet: !!(mine && mine.profileSet) });
      send({ t: "state", now: Date.now(), data, presence: this.presence(), online: this.online(), you: a.id, roster, cargos, plan, avatars: await this.avatarMap() });
      if (isAdmin) await this.sendUsers(ws);
      if (newAccount) await this.sendUsers();
      this.broadcast({ t: "presence", presence: this.presence(), online: this.online() }, ws);
      return;
    }

    if (!a.auth) return; // sem login, nada funciona

    // ---------- admin (já logado como membro) ----------
    if (msg.t === "admin_login") {
      if (this.isBlocked(a.ip)) return ws.send(JSON.stringify({ t: "admin_fail", reason: "bloqueado" }));
      if (await this.checkAdmin(msg)) {
        this.fails.delete(a.ip);
        a.admin = true;
        a.perms = [...ALL_PERMS];
        ws.serializeAttachment(a);
        ws.send(JSON.stringify({ t: "admin_state", admin: true, perms: a.perms }));
        await this.sendUsers(ws);
      } else {
        this.registerFail(a.ip);
        ws.send(JSON.stringify({ t: "admin_fail", reason: "admin" }));
      }
      return;
    }
    if (msg.t === "admin_logout") {
      a.admin = false;
      a.perms = await this.permsOf(a.nick);
      ws.serializeAttachment(a);
      ws.send(JSON.stringify({ t: "admin_state", admin: false, perms: a.perms }));
      return;
    }

    const data = await this.getData();
    const team = String(msg.team ?? "");
    const can = (p) => a.admin || (a.perms || DEFAULT_PERMS).includes(p);
    const deny = () => ws.send(JSON.stringify({ t: "denied" }));
    if (["map", "point", "enemy", "echar", "echar_clear"].includes(msg.t) && !can("cura")) return deny();

    switch (msg.t) {
      case "tab_view": {
        const tab = String(msg.tab ?? "");
        if (!STAT_TABS.includes(tab) || a.admin) return;
        await this.bumpStats(a.nick, "view", tab);
        return;
      }

      case "stats_get": {
        if (!a.admin) return deny();
        const st = (await this.ctx.storage.get("stats")) || {};
        const weeks = Object.keys(st).sort().reverse().map((k) => ({ start: Number(k), logins: st[k].logins, tabs: st[k].tabs, players: Object.values(st[k].players) }));
        ws.send(JSON.stringify({ t: "stats", weeks, now: Date.now() }));
        return;
      }

      case "hello": {
        a.team = TEAM_IDS.includes(team) ? team : null;
        ws.serializeAttachment(a);
        this.broadcast({ t: "presence", presence: this.presence(), online: this.online() });
        return;
      }

      case "map": {
        const map = String(msg.map ?? "");
        if (!TEAM_IDS.includes(team) || !ID_RE.test(map)) return;
        if (data.maps[team] !== map) {
          data.maps[team] = map;
          // mapa novo = partida nova: zera cura, inimigos e rostos desse time
          data.points[team] = {};
          data.enemies[team] = {};
          data.chars[team] = {};
          (data.ourc ||= {})[team] = {};
          delete (data.cap ||= {})[team];
          await this.save();
        }
        this.broadcast({ t: "state", now, data });
        return;
      }

      case "point": {
        const point = String(msg.point ?? "");
        if (!TEAM_IDS.includes(team) || !ID_RE.test(point)) return;
        const pts = (data.points[team] ||= {});
        if (!(point in pts) && Object.keys(pts).length >= MAX_POINTS_PER_TEAM) return;
        const prev = pts[point];
        if (!prev || now - prev >= POINT_DEBOUNCE_MS) {
          pts[point] = now;
          await this.save();
        }
        this.broadcast({ t: "state", now, data });
        return;
      }

      case "enemy": {
        const slot = String(msg.slot ?? "");
        if (!TEAM_IDS.includes(team) || !ENEMY_SLOTS.includes(slot)) return;
        const en = (data.enemies[team] ||= {});
        const prev = en[slot];
        // trava: só dá pra marcar de novo depois dos 30s completos
        if (!prev || now - prev >= CYCLE_MS) {
          en[slot] = now;
          await this.save();
        }
        this.broadcast({ t: "state", now, data });
        return;
      }

      // rosto do inimigo em cada bolinha (qualquer membro pode trocar, o jogo é dinâmico)
      case "echar": {
        const slot = String(msg.slot ?? "");
        const ch = String(msg.char ?? "");
        if (!TEAM_IDS.includes(team) || !ENEMY_SLOTS.includes(slot)) return;
        if (ch && !CHAR_RE.test(ch)) return;
        const cs = (data.chars[team] ||= {});
        this.logSwap(data, team, "en", ENEMY_SLOTS.indexOf(slot), "", cs[slot], ch, now);
        if (ch) cs[slot] = ch;
        else delete cs[slot];
        await this.save();
        this.broadcast({ t: "state", now, data });
        return;
      }

      // personagem de alguém da NOSSA equipe (posição 0..5 da escala)
      case "ocar": {
        const k = Number(msg.slot), ch = String(msg.char ?? "");
        if (!TEAM_IDS.includes(team) || !(k >= 0 && k <= 5) || !Number.isInteger(k)) return;
        if (ch && !CHAR_RE.test(ch)) return;
        const oc = ((data.ourc ||= {})[team] ||= {});
        const plan = await this.getPlan();
        this.logSwap(data, team, "our", k, (plan.teams[team] && plan.teams[team].slots[k]) || "", oc[k], ch, now);
        if (ch) oc[k] = ch;
        else delete oc[k];
        await this.save();
        this.broadcast({ t: "state", now, data });
        return;
      }

      // captura de dados da luta: começa, cancela ou finaliza (finalizar já lança na Análise)
      // nomes personalizados dos pontos de cura: { mapa: { ponto: "nome" } }; nome vazio volta ao padrão
      case "point_names_set": {
        if (!can("pontos")) return deny();
        const out = {};
        const src = msg.names && typeof msg.names === "object" ? msg.names : {};
        for (const [mapId, ids] of Object.entries(POINT_IDS)) {
          const row = src[mapId];
          if (!row || typeof row !== "object") continue;
          for (const pid of ids) {
            const label = cleanText(row[pid], POINT_NAME_MAX);
            if (label) (out[mapId] ||= {})[pid] = label;
          }
        }
        data.pointNames = out;
        await this.save();
        this.broadcast({ t: "state", now, data });
        return;
      }

      // tags de personagens: o admin cria/edita/apaga o catálogo; admin ou quem tem "tags" aplica nos personagens
      case "tag_save": {
        if (!a.admin) return deny();
        const name = cleanText(msg.name, TAG_NAME_MAX);
        if (!name) return;
        const color = /^#[0-9a-fA-F]{6}$/.test(String(msg.color || "")) ? String(msg.color).toLowerCase() : "#8a94a6";
        const ct = (data.charTags ||= { tags: [], map: {} });
        ct.tags ||= []; ct.map ||= {};
        const low = name.toLowerCase();
        const id = typeof msg.id === "string" && ID_RE.test(msg.id) ? msg.id : "";
        const cur = id ? ct.tags.find((t) => t.id === id) : null;
        if (ct.tags.some((t) => t.name.toLowerCase() === low && t !== cur)) return ws.send(JSON.stringify({ t: "tag_error", reason: "dup" }));
        if (cur) { cur.name = name; cur.color = color; }
        else {
          if (ct.tags.length >= TAG_MAX) return ws.send(JSON.stringify({ t: "tag_error", reason: "max" }));
          ct.tags.push({ id: "t" + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4), name, color });
        }
        await this.save();
        this.broadcast({ t: "state", now, data });
        return;
      }
      case "tag_del": {
        if (!a.admin) return deny();
        const ct = data.charTags;
        if (!ct || !Array.isArray(ct.tags)) return;
        const id = String(msg.id || "");
        ct.tags = ct.tags.filter((t) => t.id !== id);
        for (const [c, list] of Object.entries(ct.map || {})) {
          const nl = list.filter((x) => x !== id);
          if (nl.length) ct.map[c] = nl; else delete ct.map[c];
        }
        await this.save();
        this.broadcast({ t: "state", now, data });
        return;
      }
      // define de uma vez as tags de um personagem (ou, com "tag" + "on", liga/desliga uma tag nele)
      case "char_tags_set": {
        if (!can("tags")) return deny();
        const cid = String(msg.char || "");
        if (!CHAR_RE.test(cid)) return;
        const ct = (data.charTags ||= { tags: [], map: {} });
        ct.tags ||= []; ct.map ||= {};
        const valid = new Set(ct.tags.map((t) => t.id));
        let list;
        if (typeof msg.tag === "string") {
          if (!valid.has(msg.tag)) return;
          const s = new Set(ct.map[cid] || []);
          if (msg.on) s.add(msg.tag); else s.delete(msg.tag);
          list = [...s];
        } else {
          list = [...new Set(Array.isArray(msg.tags) ? msg.tags.filter((x) => valid.has(x)) : [])];
        }
        if (list.length) ct.map[cid] = list; else delete ct.map[cid];
        await this.save();
        this.broadcast({ t: "state", now, data });
        return;
      }

      // regras de duplas para a sugestão de equipes: only = "só joga com", prefer = "prefere", avoid = "não fica com"
      case "pair_rules_set": {
        if (!can("equipes")) return deny();
        const roster = await this.getRoster();
        const canon = (n) => (roster.find((p) => p.nick.toLowerCase() === String(n || "").toLowerCase()) || {}).nick;
        const out = [], seen = new Set();
        for (const r of (Array.isArray(msg.rules) ? msg.rules : []).slice(0, PAIR_MAX * 2)) {
          const x = canon(r && r.a), y = canon(r && r.b), k = String((r && r.k) || "");
          if (!x || !y || x === y || !PAIR_KINDS.includes(k)) continue;
          const key = k === "only" ? `${k}|${x}|${y}` : `${k}|${[x, y].sort().join("|")}`;
          if (seen.has(key)) continue;
          seen.add(key); out.push({ a: x, b: y, k });
          if (out.length >= PAIR_MAX) break;
        }
        data.pairRules = out;
        await this.save();
        this.broadcast({ t: "state", now, data });
        return;
      }

      // ---------- notificações push ----------
      case "push_key_get": {
        const v = await this.getVapid();
        ws.send(JSON.stringify({ t: "push_key", key: v.pub }));
        return;
      }
      case "push_sub": {
        const nick = String(a.nick || "").toLowerCase();
        if (!nick || a.admin && !(await this.getRoster()).some((p) => p.nick.toLowerCase() === nick)) return;
        const s0 = msg.sub || {};
        const sub = { endpoint: String(s0.endpoint || ""), p256dh: String(s0.p256dh || ""), auth: String(s0.auth || ""), at: now };
        if (!endpointOk(sub.endpoint, this.env.PUSH_ALLOW_LOCAL === "1") || sub.p256dh.length < 80 || sub.p256dh.length > 100 || sub.auth.length < 20 || sub.auth.length > 30) {
          return ws.send(JSON.stringify({ t: "push_error", reason: "invalid" }));
        }
        const push = await this.getPush();
        for (const k of Object.keys(push.subs)) push.subs[k] = push.subs[k].filter((x) => x.endpoint !== sub.endpoint); // um aparelho = uma conta
        const list = (push.subs[nick] ||= []);
        list.push(sub);
        while (list.length > PUSH_MAX_DEVICES) list.shift();
        for (const k of Object.keys(push.subs)) if (!push.subs[k].length) delete push.subs[k];
        await this.savePushData();
        await this.ensureAlarm();
        ws.send(JSON.stringify({ t: "push_state", on: true, prefs: this.pushPrefs(push, nick), devices: list.length }));
        return;
      }
      case "push_unsub": {
        const nick = String(a.nick || "").toLowerCase();
        const push = await this.getPush();
        const ep = String(msg.endpoint || "");
        if (nick && push.subs[nick]) {
          push.subs[nick] = push.subs[nick].filter((x) => x.endpoint !== ep);
          if (!push.subs[nick].length) delete push.subs[nick];
          await this.savePushData();
        }
        ws.send(JSON.stringify({ t: "push_state", on: false, prefs: this.pushPrefs(push, nick), devices: (push.subs[nick] || []).length }));
        return;
      }
      case "push_state_get": {
        const nick = String(a.nick || "").toLowerCase();
        const push = await this.getPush();
        ws.send(JSON.stringify({ t: "push_state", on: null, prefs: this.pushPrefs(push, nick), devices: (push.subs[nick] || []).length }));
        return;
      }
      case "push_prefs_set": {
        const nick = String(a.nick || "").toLowerCase();
        if (!nick) return;
        const push = await this.getPush();
        const pr = {};
        for (const k of PUSH_KINDS) pr[k] = !(msg.prefs && msg.prefs[k] === false);
        push.prefs[nick] = pr;
        await this.savePushData();
        ws.send(JSON.stringify({ t: "push_state", on: null, prefs: pr, devices: (push.subs[nick] || []).length }));
        return;
      }
      case "push_test": {
        const nick = String(a.nick || "").toLowerCase();
        if (!nick) return;
        const r = await this.pushTo([nick], null, { title: "Teste do QG We Sink", body: "Se você leu isto, as notificações estão funcionando.", tag: "teste", url: "/" });
        ws.send(JSON.stringify({ t: "push_test_done", ...r }));
        return;
      }
      // aviso manual da liderança: para todos ou para uma equipe da escala
      case "push_send": {
        if (!can("avisos")) return deny();
        const text = cleanText(msg.text, 180);
        if (!text) return;
        const title = cleanText(msg.title, 40) || "Aviso da liderança";
        let nicks = null, label = "todos";
        if (TEAM_IDS.includes(String(msg.to))) {
          const t = (await this.getPlan()).teams[String(msg.to)];
          nicks = t ? [...t.slots, ...t.reserves].filter(Boolean) : [];
          label = "Equipe " + msg.to;
        }
        const r = await this.pushTo(nicks, "aviso", { title, body: text, tag: "aviso", url: "/" });
        ws.send(JSON.stringify({ t: "push_sent", to: label, ...r }));
        return;
      }

      case "cap_start": {
        if (!TEAM_IDS.includes(team)) return;
        (data.cap ||= {})[team] = { startedAt: now, by: a.nick, log: [] };
        await this.save();
        this.broadcast({ t: "state", now, data });
        return;
      }

      case "cap_cancel": {
        if (!TEAM_IDS.includes(team)) return;
        delete (data.cap ||= {})[team];
        await this.save();
        this.broadcast({ t: "state", now, data });
        return;
      }

      case "cap_finish": {
        if (!can("batalhas")) return deny();
        const fail = () => ws.send(JSON.stringify({ t: "cap_error" }));
        const cap = (data.cap || {})[team];
        if (!TEAM_IDS.includes(team) || !cap || !data.maps[team]) return fail();
        const plan = await this.getPlan();
        const tp = plan.teams[team];
        const log = cap.log || [];
        // composição = a do início da luta (o que estava no slot antes da primeira troca); as trocas vão registradas à parte
        const initial = (side, k, cur) => { const f = log.find((x) => x.s === side && x.k === k); return f ? f.from : cur || ""; };
        const our = [];
        for (let k = 0; k < 6; k++) {
          const p = (tp && tp.slots[k]) || "";
          const c = initial("our", k, ((data.ourc || {})[team] || {})[k]);
          if (p || c) our.push({ p, c });
        }
        const chars = data.chars[team] || {};
        const enemy = ENEMY_SLOTS.map((s, k) => initial("en", k, chars[s])).filter(Boolean);
        const clean = sanitizeBattle({
          date: new Date(now - 3 * 3600_000).toISOString().slice(0, 10), map: data.maps[team], team, alliance: msg.alliance, result: msg.result,
          our, enemy, trocas: log.map((x) => ({ ...x, at: Math.round((x.ts - cap.startedAt) / 1000) })), note: msg.note, phase: msg.phase, stage: msg.stage,
        });
        if (!clean) return fail();
        const count = (await this.ctx.storage.list({ prefix: "b:", limit: MAX_BATTLES + 1 })).size;
        if (count >= MAX_BATTLES) return fail();
        const id = now.toString(36) + Math.floor(Math.random() * 1296).toString(36).padStart(2, "0");
        await this.ctx.storage.put("b:" + id, { ...clean, id, ts: now, by: a.nick });
        delete data.cap[team];
        clearFaces(data, team);
        await this.save();
        ws.send(JSON.stringify({ t: "cap_done", id, trocas: (clean.trocas || []).length }));
        this.broadcast({ t: "state", now, data });
        this.broadcast({ t: "battles_dirty" });
        return;
      }

      case "echar_clear": {
        if (!TEAM_IDS.includes(team)) return;
        data.chars[team] = {};
        await this.save();
        this.broadcast({ t: "state", now, data });
        return;
      }

      // ---------- análise ----------
      case "get_battles": {
        ws.send(JSON.stringify({ t: "battles", list: await this.getBattles() }));
        return;
      }

      // cadastro da aliança: membros (nick, funções, cargo) e a lista de cargos
      case "alliance_set": {
        if (!can("alianca")) return deny();
        const cargos = sanitizeCargos(msg.cargos);
        if (!cargos) return;
        const players = sanitizePlayers(msg.players, cargos, await this.getRoster());
        if (!players) return;
        this.roster = players;
        this.cargos = cargos;
        await this.ctx.storage.put({ roster: players, cargos });
        this.broadcast({ t: "alliance", roster: players, cargos });
        // quem saiu da aliança perde a conta (senha e permissões)
        const accs = await this.getAccounts();
        const keep = new Set(players.map((p) => p.nick.toLowerCase()));
        let accChanged = false;
        for (const k of Object.keys(accs)) {
          if (!keep.has(k)) {
            delete accs[k];
            accChanged = true;
          }
        }
        if (accChanged) await this.ctx.storage.put("accounts", accs);
        await this.sendUsers();
        // quem saiu da aliança sai também das equipes
        const plan = await this.getPlan();
        let changed = false;
        for (const t of TEAM_IDS) {
          const clean = sanitizeTeamPlan(plan.teams[t], players);
          if (JSON.stringify(clean) !== JSON.stringify(plan.teams[t])) {
            plan.teams[t] = { ...clean, confirmed: false };
            changed = true;
          }
        }
        if (changed) {
          await this.ctx.storage.put("plan", plan);
          this.broadcast({ t: "plan", plan });
        }
        return;
      }

      // escala de uma equipe (admin). Quem for colocado aqui sai das outras equipes.
      case "plan_set": {
        if (!can("equipes")) return deny();
        if (!TEAM_IDS.includes(team)) return;
        const roster = await this.getRoster();
        const plan = await this.getPlan();
        const mine = sanitizeTeamPlan(msg.plan, roster);
        const prevT = (await this.getPlan()).teams[team];
        const wasOn = !!(prevT && prevT.confirmed && prevT.confirmedAt >= gvgWeekStart(Date.now()));
        const prevMap = prevT ? prevT.map : "";
        mine.confirmedAt = mine.confirmed ? Date.now() : 0;
        const taken = new Set([...mine.slots, ...mine.reserves].filter(Boolean));
        plan.teams[team] = mine;
        for (const t of TEAM_IDS) {
          if (t === team) continue;
          const o = plan.teams[t];
          const hit = [...o.slots, ...o.reserves].some((n) => taken.has(n));
          if (!hit) continue;
          const rm = (n) => (taken.has(n) ? "" : n);
          plan.teams[t] = sanitizeTeamPlan({ ...o, slots: o.slots.map(rm), reserves: o.reserves.map(rm), confirmed: false }, roster);
        }
        await this.ctx.storage.put("plan", plan);
        // ao confirmar (ou trocar o mapa de uma equipe já confirmada), o mapa já entra no marcador da equipe
        if (mine.confirmed && mine.map && (!wasOn || prevMap !== mine.map) && data.maps[team] !== mine.map) {
          data.maps[team] = mine.map;
          data.points[team] = {};
          data.enemies[team] = {};
          data.chars[team] = {};
          (data.ourc ||= {})[team] = {};
          delete (data.cap ||= {})[team];
          await this.save();
          this.broadcast({ t: "state", now: Date.now(), data });
        }
        this.broadcast({ t: "plan", plan });
        if (mine.confirmed && (!wasOn || prevMap !== mine.map)) {
          const who = [...mine.slots, ...mine.reserves].filter(Boolean);
          const mapName = MAP_NAMES[mine.map] || "";
          if (who.length) this.ctx.waitUntil(this.pushTo(who, "equipe", { title: `Equipe ${team} confirmada`, body: `Você está na Equipe ${team}${mapName ? ` — mapa ${mapName}` : ""}. Abra o QG para ver sua equipe.`, tag: "equipe" + team, url: "/" }).catch(() => {}));
        }
        return;
      }

      // ---------- perfil (cada um mexe só no seu: o nick vem da conexão, nunca da mensagem) ----------
      case "profile_set": {
        const roster = await this.getRoster();
        const me = roster.find((p) => p.nick.toLowerCase() === String(a.nick).toLowerCase());
        if (!me) return;
        const primary = String(msg.primary ?? "");
        if (!ROLE_IDS.includes(primary) || primary === "reserva") return; // a posição primária é obrigatória
        const secondary = cleanRoles(msg.secondary).filter((r) => r !== "reserva" && r !== primary);
        // "Reserva" é decisão da liderança: se já tinha, continua
        me.roles = cleanRoles([primary, ...secondary, ...(me.roles.includes("reserva") ? ["reserva"] : [])]);
        me.primary = primary;
        me.favs = cleanFavs(msg.favs);
        const accs = await this.getAccounts();
        const key = me.nick.toLowerCase();
        accs[key] = { ...(accs[key] || { perms: [...DEFAULT_PERMS] }), profileSet: true };
        await this.ctx.storage.put({ roster, accounts: accs });
        this.broadcast({ t: "alliance", roster, cargos: await this.getCargos() });
        ws.send(JSON.stringify({ t: "profile_ok" }));
        await this.sendUsers();
        return;
      }

      case "avatar_set": {
        const roster = await this.getRoster();
        const me = roster.find((p) => p.nick.toLowerCase() === String(a.nick).toLowerCase());
        if (!me) return;
        const av = String(msg.avatar ?? "");
        if (av && (av.length > MAX_AVATAR || !AVATAR_RE.test(av))) return ws.send(JSON.stringify({ t: "avatar_error" }));
        const accs = await this.getAccounts();
        const key = me.nick.toLowerCase();
        accs[key] = { ...(accs[key] || { perms: [...DEFAULT_PERMS] }) };
        if (av) accs[key].avatar = av;
        else delete accs[key].avatar;
        await this.ctx.storage.put("accounts", accs);
        this.broadcast({ t: "avatar", nick: me.nick, avatar: av });
        return;
      }

      // troca da própria senha (precisa da atual)
      case "pw_change": {
        const send = (o) => ws.send(JSON.stringify(o));
        if (this.isBlocked(a.ip)) return send({ t: "pwc_error", reason: "bloqueado" });
        const roster = await this.getRoster();
        const me = roster.find((p) => p.nick.toLowerCase() === String(a.nick).toLowerCase());
        const accs = await this.getAccounts();
        const acc = me && accs[me.nick.toLowerCase()];
        if (!acc || !acc.hash) return send({ t: "pwc_error", reason: "semsenha" });
        if (!(await same(await hashPw(msg.old, acc.salt), acc.hash))) {
          this.registerFail(a.ip);
          return send({ t: "pwc_error", reason: "atual" });
        }
        const np = String(msg.pass ?? "");
        if (np.length < PW_MIN || np.length > PW_MAX) return send({ t: "pwc_error", reason: "curta" });
        if (await same(np, this.env.GVG_PASSWORD || DEFAULT_PASSWORD)) return send({ t: "pwc_error", reason: "igual" });
        const salt = toB64(crypto.getRandomValues(new Uint8Array(16)));
        accs[me.nick.toLowerCase()] = { ...acc, salt, hash: await hashPw(np, salt) };
        await this.ctx.storage.put("accounts", accs);
        this.fails.delete(a.ip);
        send({ t: "pwc_ok" });
        return;
      }

      // admin define uma senha nova para qualquer membro (as senhas são guardadas só como hash: dá para trocar, não para ver)
      case "pw_admin_set": {
        if (!a.admin) return deny();
        const roster = await this.getRoster();
        const hit = roster.find((p) => p.nick.toLowerCase() === cleanNick(msg.nick).toLowerCase());
        const np = String(msg.pass ?? "");
        if (!hit) return;
        if (np.length < PW_MIN || np.length > PW_MAX) return ws.send(JSON.stringify({ t: "pwa_error", nick: hit.nick }));
        const accs = await this.getAccounts();
        const key = hit.nick.toLowerCase();
        const salt = toB64(crypto.getRandomValues(new Uint8Array(16)));
        accs[key] = { ...(accs[key] || { perms: [...DEFAULT_PERMS] }), salt, hash: await hashPw(np, salt) };
        await this.ctx.storage.put("accounts", accs);
        ws.send(JSON.stringify({ t: "pwa_ok", nick: hit.nick }));
        await this.sendUsers();
        return;
      }

      // ---------- usuários e permissões (só admin) ----------
      case "users_get": {
        if (!a.admin) return deny();
        await this.sendUsers(ws);
        return;
      }

      case "perms_set": {
        if (!a.admin) return deny();
        const roster = await this.getRoster();
        const hit = roster.find((p) => p.nick.toLowerCase() === cleanNick(msg.nick).toLowerCase());
        if (!hit) return;
        const perms = cleanPerms(msg.perms);
        const accs = await this.getAccounts();
        const key = hit.nick.toLowerCase();
        accs[key] = { ...(accs[key] || {}), perms };
        await this.ctx.storage.put("accounts", accs);
        // quem está conectado agora recebe as novas permissões na hora
        for (const w of this.ctx.getWebSockets()) {
          const at = w.deserializeAttachment();
          if (!at || !at.auth || at.admin || String(at.nick).toLowerCase() !== key) continue;
          at.perms = perms;
          w.serializeAttachment(at);
          try {
            w.send(JSON.stringify({ t: "perms", perms }));
          } catch (_) {}
        }
        await this.sendUsers();
        return;
      }

      // apaga a senha pessoal: no próximo acesso a pessoa entra com a senha padrão e cria outra
      case "pw_reset": {
        if (!a.admin) return deny();
        const roster = await this.getRoster();
        const hit = roster.find((p) => p.nick.toLowerCase() === cleanNick(msg.nick).toLowerCase());
        if (!hit) return;
        const accs = await this.getAccounts();
        const key = hit.nick.toLowerCase();
        if (accs[key]) {
          const { salt, hash, ...rest } = accs[key];
          accs[key] = { ...rest, perms: rest.perms || [...DEFAULT_PERMS] };
          await this.ctx.storage.put("accounts", accs);
        }
        await this.sendUsers();
        return;
      }

      case "battle_save": {
        if (!can("batalhas")) return deny();
        const clean = sanitizeBattle(msg.battle);
        if (!clean) return ws.send(JSON.stringify({ t: "battle_error" }));
        let id = String((msg.battle && msg.battle.id) ?? "");
        let rec;
        if (id && /^[a-z0-9]{4,20}$/.test(id)) {
          const prev = await this.ctx.storage.get("b:" + id);
          if (!prev) return ws.send(JSON.stringify({ t: "battle_error" }));
          rec = { ...prev, ...clean, id, edited: now, editedBy: a.nick };
        } else {
          const count = (await this.ctx.storage.list({ prefix: "b:", limit: MAX_BATTLES + 1 })).size;
          if (count >= MAX_BATTLES) return ws.send(JSON.stringify({ t: "battle_error" }));
          id = now.toString(36) + Math.floor(Math.random() * 1296).toString(36).padStart(2, "0");
          rec = { ...clean, id, ts: now, by: a.nick };
        }
        await this.ctx.storage.put("b:" + id, rec);
        // luta nova de uma equipe nossa no mapa que está no marcador: zera os personagens marcados dela
        if (!(msg.battle && msg.battle.id) && rec.team && TEAM_IDS.includes(rec.team) && data.maps[rec.team] === rec.map) {
          clearFaces(data, rec.team);
          await this.save();
          this.broadcast({ t: "state", now, data });
        }
        ws.send(JSON.stringify({ t: "battle_saved", id }));
        this.broadcast({ t: "battles_dirty" });
        return;
      }

      // ---------- PvP (qualquer membro lança; edita/apaga só o que lançou, a liderança com "batalhas" e o admin mexem em tudo) ----------
      case "pvp_get": {
        const map = await this.ctx.storage.list({ prefix: "p:", limit: MAX_PVP + 10 });
        const list = [...map.values()].sort((x, y) => (x.date === y.date ? x.ts - y.ts : x.date < y.date ? -1 : 1));
        ws.send(JSON.stringify({ t: "pvp", list }));
        return;
      }

      case "pvp_save": {
        const clean = sanitizePvp(msg.match);
        if (!clean) return ws.send(JSON.stringify({ t: "pvp_error" }));
        const id = String((msg.match && msg.match.id) ?? "");
        let rec;
        if (id && /^[a-z0-9]{4,20}$/.test(id)) {
          const prev = await this.ctx.storage.get("p:" + id);
          if (!prev) return ws.send(JSON.stringify({ t: "pvp_error" }));
          if (!(can("batalhas") || String(prev.by).toLowerCase() === String(a.nick).toLowerCase())) return deny();
          rec = { ...prev, ...clean, id, edited: now };
        } else {
          const count = (await this.ctx.storage.list({ prefix: "p:", limit: MAX_PVP + 1 })).size;
          if (count >= MAX_PVP) return ws.send(JSON.stringify({ t: "pvp_error" }));
          const nid = now.toString(36) + Math.floor(Math.random() * 1296).toString(36).padStart(2, "0");
          rec = { ...clean, id: nid, ts: now, by: a.nick };
        }
        await this.ctx.storage.put("p:" + rec.id, rec);
        ws.send(JSON.stringify({ t: "pvp_saved", id: rec.id }));
        this.broadcast({ t: "pvp_dirty" });
        return;
      }

      case "pvp_del": {
        const id = String(msg.id ?? "");
        if (!/^[a-z0-9]{4,20}$/.test(id)) return;
        const prev = await this.ctx.storage.get("p:" + id);
        if (!prev) return;
        if (!(can("batalhas") || String(prev.by).toLowerCase() === String(a.nick).toLowerCase())) return deny();
        await this.ctx.storage.delete("p:" + id);
        this.broadcast({ t: "pvp_dirty" });
        return;
      }

      // ---------- PvE (qualquer membro logado) ----------
      case "pve_get": {
        const p = await this.getPve();
        const me = a.nick || (a.admin ? "Admin" : "");
        const invites = p.invites.filter((i) => a.admin || sameNick(i.to, me) || sameNick(i.by, me));
        ws.send(JSON.stringify({ t: "pve", groups: p.groups, lfg: p.lfg, invites }));
        return;
      }

      case "pve_group_save": {
        const me = a.nick || (a.admin ? "Admin" : "");
        const err = (reason) => ws.send(JSON.stringify({ t: "pve_error", reason }));
        if (!me) return deny();
        const p = await this.getPve();
        const raw = msg.group && typeof msg.group === "object" ? msg.group : {};
        const id = String(raw.id ?? "");
        let g = id ? p.groups.find((x) => x.id === id) : null;
        if (id && !g) return err("sumiu");
        if (g) {
          if (!(a.admin || sameNick(g.owner, me))) return deny();
        } else {
          const C = PVE_CONTENTS[String(raw.content ?? "")];
          if (!C) return err("conteudo");
          const diff = String(raw.diff ?? "");
          const size = Number(raw.size);
          if (!C.diffs.includes(diff) || !C.sizes.includes(size)) return err("config");
          if (p.groups.length >= 100 || p.groups.filter((x) => sameNick(x.owner, me)).length >= 3) return err("limite");
          const roles = pveSlotRoles(String(raw.content), size);
          const idx = Number.isInteger(raw.mySlot) && raw.mySlot >= 0 && raw.mySlot < roles.length ? raw.mySlot : 0;
          g = { id: pveId(now), content: String(raw.content), diff, record: false, fixed: false, avail: pveAvail(raw.avail), size, bossesDone: [], note: "", owner: me, ts: now,
            slots: roles.map((role) => ({ role, nick: "", chars: [] })) };
          g.slots[idx] = { role: roles[idx], nick: me, chars: pveChars(raw.chars, pveMaxChars(g.content, diff)) };
          p.groups.push(g);
        }
        const C = PVE_CONTENTS[g.content];
        if (g.id !== id) { /* criação já preenchida */ } else {
          const diff = String(raw.diff ?? g.diff);
          if (C.diffs.includes(diff)) g.diff = diff;
          g.slots.forEach((sl) => { sl.chars = sl.chars.slice(0, pveMaxChars(g.content, g.diff)); });
        }
        g.record = !!(C.record && g.diff === "hard" && raw.record);
        g.bossesDone = C.bosses.filter((b) => (Array.isArray(raw.bossesDone) ? raw.bossesDone : []).includes(b));
        if (raw.avail !== undefined) g.avail = pveAvail(raw.avail);
        g.fixed = !!raw.fixed;
        g.note = cleanText(raw.note, 120);
        g.ts = now;
        await this.savePve();
        ws.send(JSON.stringify({ t: "pve_saved", id: g.id }));
        return;
      }

      case "pve_group_del": {
        const me = a.nick || (a.admin ? "Admin" : "");
        const p = await this.getPve();
        const g = p.groups.find((x) => x.id === String(msg.id ?? ""));
        if (!g) return;
        if (!(a.admin || sameNick(g.owner, me))) return deny();
        p.groups = p.groups.filter((x) => x !== g);
        p.invites = p.invites.filter((i) => i.group !== g.id);
        await this.savePve();
        return;
      }

      case "pve_join": {
        const me = a.nick || (a.admin ? "Admin" : "");
        const err = (reason) => ws.send(JSON.stringify({ t: "pve_error", reason }));
        if (!me) return deny();
        const p = await this.getPve();
        const g = p.groups.find((x) => x.id === String(msg.id ?? ""));
        if (!g) return err("sumiu");
        if (g.slots.some((sl) => sameNick(sl.nick, me))) return err("ja");
        const i = Number(msg.slot);
        if (!Number.isInteger(i) || i < 0 || i >= g.slots.length || g.slots[i].nick) return err("vaga");
        g.slots[i] = { role: g.slots[i].role, nick: me, chars: pveChars(msg.chars, pveMaxChars(g.content, g.diff)) };
        g.ts = now;
        p.invites = p.invites.filter((x) => !(x.group === g.id && sameNick(x.to, me)));
        await this.savePve();
        ws.send(JSON.stringify({ t: "pve_saved", id: g.id }));
        return;
      }

      case "pve_leave": {
        const me = a.nick || (a.admin ? "Admin" : "");
        const p = await this.getPve();
        const g = p.groups.find((x) => x.id === String(msg.id ?? ""));
        if (!g) return;
        const sl = g.slots.find((x) => sameNick(x.nick, me));
        if (!sl) return;
        sl.nick = "";
        sl.chars = [];
        if (sameNick(g.owner, me)) {
          const next = g.slots.find((x) => x.nick);
          if (next) g.owner = next.nick;
          else { p.groups = p.groups.filter((x) => x !== g); p.invites = p.invites.filter((i) => i.group !== g.id); }
        }
        g.ts = now;
        await this.savePve();
        return;
      }

      case "pve_kick": {
        const me = a.nick || (a.admin ? "Admin" : "");
        const p = await this.getPve();
        const g = p.groups.find((x) => x.id === String(msg.id ?? ""));
        if (!g) return;
        if (!(a.admin || sameNick(g.owner, me))) return deny();
        const sl = g.slots[Number(msg.slot)];
        if (!sl || !sl.nick || sameNick(sl.nick, g.owner)) return;
        sl.nick = "";
        sl.chars = [];
        g.ts = now;
        await this.savePve();
        return;
      }

      case "pve_lfg_save": {
        const me = a.nick || (a.admin ? "Admin" : "");
        const err = (reason) => ws.send(JSON.stringify({ t: "pve_error", reason }));
        if (!me) return deny();
        const p = await this.getPve();
        const raw = msg.lfg && typeof msg.lfg === "object" ? msg.lfg : {};
        const C = PVE_CONTENTS[String(raw.content ?? "")];
        const diff = String(raw.diff ?? "");
        if (!C || !C.diffs.includes(diff)) return err("config");
        const id = String(raw.id ?? "");
        let l = id ? p.lfg.find((x) => x.id === id) : null;
        if (id && !l) return err("sumiu");
        if (l) { if (!(a.admin || sameNick(l.nick, me))) return deny(); }
        else {
          if (p.lfg.length >= 200 || p.lfg.filter((x) => sameNick(x.nick, me)).length >= 5) return err("limite");
          l = { id: pveId(now), nick: me };
          p.lfg.push(l);
        }
        Object.assign(l, {
          content: String(raw.content), diff, record: !!(C.record && diff === "hard" && raw.record),
          roles: PVE_ROLES.filter((r) => (Array.isArray(raw.roles) ? raw.roles : []).includes(r)),
          chars: pveChars(raw.chars, 8), avail: pveAvail(raw.avail), note: cleanText(raw.note, 120), ts: now,
        });
        await this.savePve();
        ws.send(JSON.stringify({ t: "pve_saved", id: l.id }));
        return;
      }

      case "pve_lfg_del": {
        const me = a.nick || (a.admin ? "Admin" : "");
        const p = await this.getPve();
        const l = p.lfg.find((x) => x.id === String(msg.id ?? ""));
        if (!l) return;
        if (!(a.admin || sameNick(l.nick, me))) return deny();
        p.lfg = p.lfg.filter((x) => x !== l);
        await this.savePve();
        return;
      }

      // o dono da PT convida alguém (de "Procurando PT") para entrar
      case "pve_invite": {
        const me = a.nick || (a.admin ? "Admin" : "");
        const err = (reason) => ws.send(JSON.stringify({ t: "pve_error", reason }));
        if (!me) return deny();
        const p = await this.getPve();
        const g = p.groups.find((x) => x.id === String(msg.group ?? ""));
        if (!g) return err("sumiu");
        if (!(a.admin || sameNick(g.owner, me))) return deny();
        const to = cleanNick(msg.to);
        if (!to || g.slots.some((sl) => sameNick(sl.nick, to))) return err("ja");
        if (!g.slots.some((sl) => !sl.nick)) return err("cheia");
        if (p.invites.some((i) => i.group === g.id && sameNick(i.to, to))) return err("ja");
        if (p.invites.length >= 300) return err("limite");
        p.invites.push({ id: pveId(now), group: g.id, to, by: me, ts: now });
        await this.savePve();
        return;
      }

      case "pve_invite_reply": {
        const me = a.nick || (a.admin ? "Admin" : "");
        const err = (reason) => ws.send(JSON.stringify({ t: "pve_error", reason }));
        const p = await this.getPve();
        const inv = p.invites.find((x) => x.id === String(msg.id ?? ""));
        if (!inv || !sameNick(inv.to, me)) return err("sumiu");
        const g = p.groups.find((x) => x.id === inv.group);
        if (msg.accept && g) {
          if (g.slots.some((sl) => sameNick(sl.nick, me))) return err("ja");
          const i = Number(msg.slot);
          if (!Number.isInteger(i) || i < 0 || i >= g.slots.length || g.slots[i].nick) return err("vaga");
          g.slots[i] = { role: g.slots[i].role, nick: me, chars: pveChars(msg.chars, pveMaxChars(g.content, g.diff)) };
          g.ts = now;
        }
        p.invites = p.invites.filter((x) => x !== inv);
        await this.savePve();
        return;
      }

      case "pve_invite_del": {
        const me = a.nick || (a.admin ? "Admin" : "");
        const p = await this.getPve();
        const inv = p.invites.find((x) => x.id === String(msg.id ?? ""));
        if (!inv) return;
        if (!(a.admin || sameNick(inv.by, me))) return deny();
        p.invites = p.invites.filter((x) => x !== inv);
        await this.savePve();
        return;
      }

      case "battle_del": {
        if (!can("batalhas")) return deny();
        const id = String(msg.id ?? "");
        if (!/^[a-z0-9]{4,20}$/.test(id)) return;
        await this.ctx.storage.delete("b:" + id);
        this.broadcast({ t: "battles_dirty" });
        return;
      }
    }
  }

  async webSocketClose(ws) {
    try {
      // sempre responde com 1000: o navegador manda 1005 (sem código) e esse valor não pode ser devolvido
      ws.close(1000, "tchau");
    } catch (_) {
      /* já fechado */
    }
    this.broadcast({ t: "presence", presence: this.presence(ws), online: this.online(ws) }, ws);
  }

  async webSocketError(ws) {
    this.broadcast({ t: "presence", presence: this.presence(ws), online: this.online(ws) }, ws);
  }
}

function roomStub(env, url) {
  // sala única "gvg" (dá pra testar com ?room=teste sem mexer na sala real)
  const room =
    (url.searchParams.get("room") || "gvg").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32) || "gvg";
  return env.ROOM.get(env.ROOM.idFromName(room));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/ws") {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Use WebSocket", { status: 426 });
      }
      return roomStub(env, url).fetch(request);
    }

    // lista pública só com os nicks (para a tela de login mostrar as opções)
    if (url.pathname === "/api/roster") {
      return roomStub(env, url).fetch(new Request(new URL("/roster", url.origin)));
    }

    return new Response("Not found", { status: 404 });
  },
};
