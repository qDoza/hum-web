// HUM web — the iPhone version of the desktop tray player.
// Talks only to its own Worker (/api/*); tokens stay in this phone's storage.

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = ms => { const s = Math.max(0, Math.floor((ms || 0) / 1000)); return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const shuffle = a => a.map(v => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
const plural = n => n % 10 === 1 && n % 100 !== 11 ? "трек" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "трека" : "треков";
const VERSION = "55";

// ================================================================== storage
// Tokens are kept twice (localStorage and a first-party cookie), so a home-screen app that loses one
// of them on a cold start still finds the other. The account names are cached too: a slow or failed
// check on launch no longer looks like being logged out.

const store = {
  get(k, d) { try { const v = localStorage.getItem("hum." + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("hum." + k, JSON.stringify(v)); } catch {} },
};
const S = Object.assign({
  source: "ya", tab: "wave", diversity: "default", padX: 0.7, padY: 0.75,
  scBase: "likes", scGenre: null, scNoSets: true, scOnlyNew: false, scFresh: false,
}, store.get("settings", {}));
const saveS = () => store.set("settings", S);

// ================================================================== look («Оформление»)

const LOOK_DEFAULT = { accent: "mono", bg: "black", contrast: "normal", font: "system", shape: "soft", cover: "round", spin: true, plbg: "glass", vizStyle: "silk", vizAmt: 1, motion: "full", theme: "paper", glass: true, stars: true, skin: "hum" };
S.look = Object.assign({}, LOOK_DEFAULT, S.look || {});
// v48: the player theme («Тема плеера»): hum (ours), term (terminal), cover (colours of the cover), retro (an old desktop player)
const skin = () => S.look.skin || "hum";
const paperNow = () => skin() === "retro" || (skin() === "hum" && S.look.theme === "paper");
const squareNow = () => S.look.cover === "square" || skin() !== "hum";
// v24 (HUM 2.7 look): once, move everyone to the «Шёлк» visualizer and the «Бумага» theme like the Android app
if (!S.look.v24) { S.look.vizStyle = "silk"; S.look.theme = "paper"; S.look.glass = true; S.look.v24 = true; }

// ---- «Колода» data (declared early: the home is drawn while the app starts)
const STATIONS = [
  { id: "wave", t: "Мой эфир", d: "Бесконечный поток под твой вкус: знакомое вперемешку с новым.", k: "ЭФИР", tp: "ЯНДЕКС", mix: null, bg: "#2A1570", a: "#8F78FF", b: "#FF5FA2" },
  { id: "calm", t: "Спокойное", d: "Тихо, мягко, без резких поворотов. Подходит для вечера и работы.", k: "НАСТРОЕНИЕ", tp: "НЕСПЕШНО", mix: "calm", bg: "#0E3B57", a: "#5BD6FF", b: "#9C8CFF" },
  { id: "active", t: "Бодрое", d: "Разгон для утра, дороги и спорта. Громко и быстро.", k: "НАСТРОЕНИЕ", tp: "ДРАЙВ", mix: "active", bg: "#C2410C", a: "#FFB347", b: "#FF3D6E" },
  { id: "fun", t: "Весёлое", d: "Чтобы хотелось двигаться и подпевать.", k: "НАСТРОЕНИЕ", tp: "ЛЕГКО", mix: "fun", bg: "#9A6B00", a: "#FFE45C", b: "#FF8A3D" },
  { id: "sad", t: "Грустное", d: "Когда хочется помолчать и подумать.", k: "НАСТРОЕНИЕ", tp: "ТИХО", mix: "sad", bg: "#20286B", a: "#7C8CFF", b: "#4FB3FF" },
  { id: "fav", t: "Любимое", d: "Твои лайки и всё, что на них похоже.", k: "МИКС", tp: "ТВОЁ", mix: "favorite", bg: "#7A1235", a: "#FF5F8F", b: "#FFB86B" },
  { id: "new", t: "Новое", d: "То, чего ты ещё не слышал, но точно зайдёт.", k: "МИКС", tp: "ОТКРЫТИЯ", mix: "discover", bg: "#1F6B5A", a: "#45E0B0", b: "#C8F53C" },
  { id: "hits", t: "Хиты", d: "Самое популярное прямо сейчас.", k: "МИКС", tp: "ТОП", mix: "popular", bg: "#8E1F5C", a: "#FF5CA8", b: "#FFB43D" },
  { id: "focus", t: "Фокус", d: "Ровный фон без слов, чтобы не отвлекаться.", k: "МИКС", tp: "БЕЗ СЛОВ", mix: "focus", bg: "#08302C", a: "#2DE0C8", b: "#7CF5E0" },
  { id: "party", t: "Вечеринка", d: "Весело и громко, для компании.", k: "МИКС", tp: "ГРОМКО", mix: "party", bg: "#3D1A6E", a: "#FF3CAC", b: "#2B86C5" },
  { id: "road", t: "В дорогу", d: "Любимое с энергией — для машины и наушников.", k: "МИКС", tp: "ДРАЙВ", mix: "drive", bg: "#5A2A0C", a: "#FFB347", b: "#FF6A3D" },
  { id: "evening", t: "Тихий вечер", d: "Любимое, но спокойнее.", k: "МИКС", tp: "НЕСПЕШНО", mix: "evening", bg: "#4A2508", a: "#FFCF7A", b: "#B8661B" },
  { id: "rain", t: "Под дождь", d: "Грустное и новое, для серого дня.", k: "МИКС", tp: "ТИХО", mix: "rain", bg: "#0B1A33", a: "#9FD3FF", b: "#1D4E89" },
  { id: "ru", t: "Русское", d: "Только на русском.", k: "МИКС", tp: "ЯЗЫК", mix: "ru", bg: "#1D3F8F", a: "#E8ECF5", b: "#E5383B" },
  { id: "foreign", t: "Иностранное", d: "Всё, кроме русского.", k: "МИКС", tp: "ЯЗЫК", mix: "foreign", bg: "#0A2F5C", a: "#7FD1FF", b: "#1F5FA8" },
  { id: "dig", t: "Раскопки", d: "Редкое и иностранное для тех, кто ищет.", k: "МИКС", tp: "ОТКРЫТИЯ", mix: "dig", bg: "#12331C", a: "#C8F53C", b: "#1F6B3A" },
];
const DECK = Object.assign({ order: [], on: ["wave", "calm", "active", "fun", "sad", "fav", "new", "focus"], i: 0 }, store.get("deck", {}));
DECK.order = [...DECK.order.filter(id => STATIONS.some(s => s.id === id)), ...STATIONS.map(s => s.id).filter(id => !DECK.order.includes(id))];
const saveDeck = () => store.set("deck", DECK);
const deckList = () => DECK.order.filter(id => DECK.on.includes(id)).map(id => STATIONS.find(s => s.id === id)).filter(Boolean);
const stPlaying = s => s.mix ? P.ctx === "mix" && P.mix === s.mix : P.ctx === "mywave" && P.ctxSrc === "ya";
function playStation(s) {
  unlock();
  if (stPlaying(s) && cur()) toggle();
  else if (s.mix) playMix(s.mix); else playMyWave("ya");
}

// where a card sits at each depth of the stack (0 on top, 1 and 2 peeking out tilted, 3 hidden underneath)
const DK_ROT = [0, -4, 6, 0], DK_TX = [0, -14, 18, 0], DK_TY = [0, 2, 8, 12], DK_SC = [1, .92, .9, .86], DK_AL = [1, .75, .55, 0], DK_VEIL = [0, 1, 1, 1];
const dkTab = (t, d) => { d = Math.max(0, Math.min(3, d)); const i = Math.min(2, Math.floor(d)), f = d - i; return t[i] + (t[i + 1] - t[i]) * f; };
const DK = { dx: 0, dy: 0, w: 0, h: 0, W: 0, raf: 0, anim: null, cards: {} };

const easeLin = p => p;
const easeSpring = p => 1 - Math.exp(-6.5 * p) * Math.cos(9 * p);   // settles with a small, soft overshoot
const easeOut = p => 1 - Math.pow(1 - p, 3);

// v31: the accent is one of three — black/white (by the theme), the colour of the platform that plays
// (Яндекс yellow, SoundCloud orange, ВК blue) or the colour of the mood (the station on the deck / playing)
const ACCENTS = [["mono", "Ч/Б", null], ["platform", "Платформа", null], ["mood", "Настроение", null]];
const PLATFORM_C = { ya: "#FFCC00", sc: "#FF5500", vk: "#2787F5" };
if (!S.look.v31) { if (!ACCENTS.some(a => a[0] === S.look.accent)) S.look.accent = "mono"; S.look.v31 = true; }
const BGS = [["black", "Чёрный", "#000"], ["graphite", "Графит", "#1b1b1f"], ["midnight", "Полночь", "#0d1322"], ["warm", "Тёплый", "#19140f"], ["forest", "Лес", "#0e1812"], ["cover", "По обложке", null]];
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lum = ([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
// the colour the visualizer and the UI accent use right now
function accentNow() {
  const L = S.look;
  if (skin() === "term") return [61, 255, 138];
  if (skin() === "retro") return [36, 56, 107];
  try {
    if (L.accent === "platform") return hexRgb(PLATFORM_C[cur()?.src || S.source] || PLATFORM_C.ya);
    if (L.accent === "mood") { const s = (cur() && STATIONS.find(st => stPlaying(st))) || deckList()[DECK.i] || STATIONS[0]; return hexRgb(s.a); }
  } catch {}
  return paperNow() ? [23, 20, 31] : [242, 242, 242];
}
const accentRgb = () => S.look.accent === "mono" ? null : accentNow();
// repaints only the accent (cheap): the track or the top card changed
function paintAccent() {
  const root = document.documentElement, ac = accentNow(), k = ac.join(",");
  root.dataset.accent = S.look.accent;
  if (paintAccent.k === k) return;
  paintAccent.k = k;
  root.style.setProperty("--ac", `rgb(${k})`);
  root.style.setProperty("--on-ac", lum(ac) > 0.5 ? "#000" : "#fff");
}

function applyLook() {
  const L = S.look, root = document.documentElement;
  root.dataset.bg = L.bg; root.dataset.contrast = L.contrast; root.dataset.font = L.font; root.dataset.shape = L.shape;
  root.dataset.plbg = L.plbg; root.dataset.motion = L.motion;
  const sk = skin(); root.dataset.skin = sk;
  const paper = paperNow(), under = { term: "#020604", retro: "#a9adb5" }[sk] || (paper ? "#ECE8E1" : "#05040a");
  document.body.classList.toggle("paper", paper);
  // the page under the app shows through the home-indicator strip on iPhone: paint it in the theme too
  root.style.background = document.body.style.background = under; frame.under = null;
  document.body.classList.toggle("noglass", L.glass === false || sk === "term" || sk === "retro");
  if (window.HUM_GLASS) setTimeout(nativeTick, 0);
  document.body.classList.toggle("nostars", L.stars === false || sk !== "hum");
  const coverRgb = (typeof viz !== "undefined" ? viz.target : [200, 200, 200]).map(Math.round);
  // «По вайбу»: the light, pastel side of the nebula now on screen (deep space → lavender, aurora → mint…)
  const VIBE = { space: [196, 178, 255], aurora: [134, 236, 208], nova: [255, 176, 138], ice: [159, 208, 255] };
  paintAccent.k = null; paintAccent();
  root.style.setProperty("--cover-r", { term: "2px", retro: "6px", cover: "12px" }[sk] || (L.cover === "square" ? "18px" : "50%"));
  if (L.bg === "cover" || sk === "cover") {
    const m = (k, add) => `rgb(${coverRgb.map(v => Math.round(v * k + add)).join(",")})`;
    root.style.setProperty("--bg", m(0.055, 0)); root.style.setProperty("--panel", m(0.1, 8)); root.style.setProperty("--chip", m(0.13, 14));
    root.style.setProperty("--mode", m(0.19, 20)); root.style.setProperty("--line", m(0.15, 14));
  } else for (const k of ["--bg", "--panel", "--chip", "--mode", "--line"]) root.style.removeProperty(k);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = getComputedStyle(root).getPropertyValue("--bg").trim() || "#000";
  if (meta && (paper || sk === "term")) meta.content = under;
}

const b64url = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const toB64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function cookieTokens() {
  const m = document.cookie.match(/(?:^|;\s*)hum_t=([^;]+)/);
  if (!m) return null;
  try { return JSON.parse(new TextDecoder().decode(b64url(m[1]))); } catch { return null; }
}
function saveTokens() {
  store.set("tokens", tokens);
  const has = tokens.ya || tokens.sc;
  document.cookie = has
    ? `hum_t=${toB64url(new TextEncoder().encode(JSON.stringify(tokens)))}; Path=/; Max-Age=34560000; SameSite=Strict; Secure`
    : "hum_t=; Path=/; Max-Age=0; SameSite=Strict; Secure";
}
let tokens = store.get("tokens", null);
if (!tokens || (!tokens.ya && !tokens.sc)) tokens = cookieTokens() || tokens || {};
if (tokens.ya || tokens.sc) saveTokens();
navigator.storage?.persist?.().catch(() => {});

const isAndroid = /Android/i.test(navigator.userAgent);
// v46: inside Telegram (a Mini App): insets, colours and the back button come from Telegram
const TG = (() => { const w = window.Telegram?.WebApp; return w && w.platform && w.platform !== "unknown" ? w : null; })();
if (TG) document.documentElement.classList.add("tg");
const isStandalone = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;

// iPhone home-screen apps can get a viewport one status bar shorter than the screen that still starts at
// the very top, under the clock, while the strip at the bottom (home indicator) is not painted at all.
// So: pad the top by that difference, and don't reserve anything at the bottom; that strip is already spare.
const vp = { st: 0, sb: 0, H: 0, ih: 0, gap: 0 };
function fixViewport() {
  const root = document.documentElement;
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)";
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  vp.st = parseFloat(cs.paddingTop) || 0; vp.sb = parseFloat(cs.paddingBottom) || 0;
  probe.remove();
  const portrait = innerHeight >= innerWidth;
  vp.H = portrait ? Math.max(screen.height, screen.width) : Math.min(screen.height, screen.width);
  vp.ih = innerHeight;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  vp.gap = ios && isStandalone() ? Math.max(0, vp.H - innerHeight) : 0;
  for (const k of ["--app-h", "--gap", "--safe-t", "--safe-b"]) root.style.removeProperty(k);
  if (TG) {
    // Telegram's own bar (Close, ⋯) sits over the page in full screen: its height is the "content" inset
    vp.gap = 0;
    const s = TG.safeAreaInset, c = TG.contentSafeAreaInset || {};
    if (s) { root.style.setProperty("--safe-t", (s.top || 0) + (c.top || 0) + "px"); root.style.setProperty("--safe-b", (s.bottom || 0) + (c.bottom || 0) + "px"); }
    return;
  }
  // v29: a SOLID status bar. With the see-through one iOS puts the home-screen app's window at the very top but
  // a status bar too short, so the bottom was a dead strip and everything sat high. With a solid bar the window
  // starts under the clock and reaches the screen's bottom edge: nothing to pad at the top, only the home indicator.
  const solidMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.content !== "black-translucent";
  root.classList.toggle("solidbar", ios && isStandalone() && solidMeta && vp.st === 0);
  if (root.classList.contains("solidbar")) {
    root.style.setProperty("--safe-t", "4px");
    root.style.setProperty("--safe-b", Math.max(vp.sb, 18) + "px");
    return;
  }
  if (vp.gap > 8) {
    root.style.setProperty("--safe-t", Math.max(vp.st, vp.gap) + "px");
    root.style.setProperty("--safe-b", "0px");
  } else if (ios && isStandalone() && vp.st === 0 && screen.height >= 812) {
    root.style.setProperty("--safe-t", "50px");
    root.style.setProperty("--safe-b", Math.max(vp.sb, 21) + "px");
  }
}
fixViewport();
addEventListener("resize", () => requestAnimationFrame(fixViewport));
addEventListener("orientationchange", () => setTimeout(fixViewport, 300));
setTimeout(fixViewport, 600);

// ================================================================== pairing
// Desktop QR: https://…/#p=<id>.<key>. The Worker holds only the AES-GCM ciphertext under <id>
// (gone after one read); the key never leaves this #fragment.
// The camera opens such links in Safari, whose storage is separate from the home-screen app, so after
// a Safari pairing we park the tokens again under a short code the user types into the app.

const ALPH = "abcdefghjkmnpqrstuvwxyz23456789";
let pairing = null, handoffCode = null;
function takePairCode() { return pairing ??= takePairCodeOnce().finally(() => { pairing = null; }); }

async function fetchBlob(id) {
  let r, j;
  // a fresh code may take a few seconds to reach the nearest Cloudflare location
  for (let attempt = 0; attempt < 6; attempt++) {
    r = await fetch("/api/pair/" + id, { cache: "no-store" });
    j = await r.json();
    if (r.ok || r.status !== 404) break;
    await new Promise(res => setTimeout(res, 1800));
  }
  if (!r.ok) throw new Error(j.error || "код недействителен");
  return b64url(j.blob);
}
async function decryptTokens(raw, key) {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, key, raw.slice(12));
  const o = JSON.parse(new TextDecoder().decode(plain));
  tokens = { ...tokens, ...(o.ya ? { ya: o.ya } : {}), ...(o.sc ? { sc: o.sc } : {}) };
  saveTokens();
}
const codeKey = async secret => crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", new TextEncoder().encode("hum-handoff:" + secret)), "AES-GCM", false, ["encrypt", "decrypt"]);

async function takePairCodeOnce() {
  const m = location.hash.match(/^#p=([a-z0-9]{6})\.([A-Za-z0-9_-]{43})$/);
  if (!m) return;
  history.replaceState(null, "", "/");
  try {
    const key = await crypto.subtle.importKey("raw", b64url(m[2]), "AES-GCM", false, ["decrypt"]);
    await decryptTokens(await fetchBlob(m[1]), key);
    setTimeout(() => toast("Аккаунты перенесены с компьютера"), 400);
    if (!isStandalone() && !TG) makeHandoff().then(c => { handoffCode = c; openAccounts(); }).catch(() => {});
  } catch (e) { setTimeout(() => toast("Не удалось перенести: " + e.message), 400); }
}

async function makeHandoff() {
  const secret = [...crypto.getRandomValues(new Uint8Array(4))].map(b => ALPH[b % ALPH.length]).join("");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await codeKey(secret), new TextEncoder().encode(JSON.stringify(tokens))));
  const blob = new Uint8Array(12 + ct.length); blob.set(iv); blob.set(ct, 12);
  const r = await fetch("/api/pair", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ blob: toB64url(blob), ttl: 1800 }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return (j.id + secret).toUpperCase();
}

async function redeemCode(code) {
  const c = code.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (c.length !== 10) throw new Error("в коде 10 символов");
  await decryptTokens(await fetchBlob(c.slice(0, 6)), await codeKey(c.slice(6)));
}

// the older, long form: https://…/#pair=<base64url JSON> (still accepted)
if (location.hash.startsWith("#pair=")) {
  try {
    const o = JSON.parse(new TextDecoder().decode(b64url(location.hash.slice(6))));
    tokens = { ...tokens, ...(o.ya ? { ya: o.ya } : {}), ...(o.sc ? { sc: o.sc } : {}) };
    saveTokens();
    setTimeout(() => toast("Аккаунты перенесены с компьютера"), 400);
  } catch { setTimeout(() => toast("Ссылка для переноса повреждена"), 400); }
  history.replaceState(null, "", "/");
}

// ================================================================== API

async function api(path, { method = "GET", body, headers = {} } = {}) {
  const h = { ...headers };
  if (tokens.ya) h["x-ya-token"] = tokens.ya;
  if (tokens.sc) h["x-sc-token"] = tokens.sc;
  if (tokens.vk) h["x-vk-token"] = tokens.vk;
  const r = await fetch(path, { method, headers: h, body });
  const t = await r.text();
  let j = null;
  try { j = t ? JSON.parse(t) : null; } catch {}
  if (!r.ok) {
    const e = new Error(j?.error?.message || j?.error?.name || (typeof j?.error === "string" ? j.error : "") || `HTTP ${r.status}`);
    e.status = r.status;
    throw e;
  }
  return j;
}
const ya = (p, o) => api("/api/ya/" + p, o).then(j => j?.result);
const yaPost = (p, form) => ya(p, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form).toString() });
const yaJson = (p, obj) => ya(p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(obj) });
const sc = (p, o) => api("/api/sc/" + p.replace(/^https:\/\/api-v2\.soundcloud\.com\//, ""), o);
// VK answers 200 even for errors, with { error: { error_code, error_msg } }
async function vk(method, params = {}) {
  const j = await api(`/api/vk/${method}?` + new URLSearchParams(params));
  if (j?.error) { const e = new Error(j.error.error_msg || "ошибка ВК"); e.status = j.error.error_code === 5 ? 401 : 400; e.code = j.error.error_code; throw e; }
  return j?.response;
}

// names and short tags per service
const SRC_NAME = { ya: "Яндекс", sc: "SoundCloud", vk: "ВК Музыка" };
const SRC_TAG = { ya: "ЯМ", sc: "SC", vk: "ВК" };

// ================================================================== tracks

const YA_GENRES = { rusrap: "русский рэп", foreignrap: "рэп", rap: "рэп", rusrock: "русский рок", rock: "рок", ruspop: "русская поп", pop: "поп", electronics: "электроника", dance: "танцевальная", alternative: "альтернатива", indie: "инди", soundtrack: "саундтрек", relax: "релакс", estrada: "эстрада", metal: "метал", jazz: "джаз", rnb: "r&b", soul: "соул", folk: "фолк", classical: "классика", house: "house", techno: "techno", dnb: "drum & bass", lounge: "лаунж", local_indie: "инди" };

function yaTrack(n) {
  if (!n || n.available === false || n.id == null) return null;
  const al = (n.albums || [])[0];
  const id = String(n.id);
  const cv = n.coverUri || al?.coverUri;
  const li = n.lyricsInfo || {};
  return {
    src: "ya", id: al?.id ? `${id}:${al.id}` : id, key: "ya:" + id,
    title: (n.title || "Без названия") + (n.version ? ` (${n.version})` : ""),
    artist: (n.artists || []).map(a => a.name).filter(Boolean).join(", ") || "—",
    artists: (n.artists || []).filter(a => a.id && a.name && !a.various).map(a => ({ id: String(a.id), name: a.name })),
    album: al?.title, dur: n.durationMs || 0,
    cover: cv ? "https://" + cv.replace("%%", "200x200") : null,
    big: cv ? "https://" + cv.replace("%%", "600x600") : null,
    tiny: cv ? "https://" + cv.replace("%%", "50x50") : null,
    genre: al?.genre ? (YA_GENRES[al.genre] || al.genre) : null, year: al?.year || null,
    synced: n.lyricsInfo ? !!li.hasAvailableSyncLyrics : true,
    hasLyrics: n.lyricsInfo ? !!(li.hasAvailableSyncLyrics || li.hasAvailableTextLyrics) : true,
  };
}

function scTrack(n) {
  if (!n || (n.kind && n.kind !== "track") || n.policy === "BLOCK" || n.id == null) return null;
  const trans = (n.media?.transcodings || []).map(x => ({ url: x.url, protocol: x.format?.protocol || "", mime: x.format?.mime_type || "" }))
    .filter(x => x.url && !x.url.includes("/preview"));
  const art = n.artwork_url || n.user?.avatar_url;
  const released = Date.parse(n.release_date || n.created_at || "") || 0;
  return {
    src: "sc", id: String(n.id), key: "sc:" + n.id,
    title: n.title || "Без названия",
    artist: n.publisher_metadata?.artist || n.user?.username || "—",
    dur: n.full_duration || n.duration || 0,
    cover: art ? art.replace("-large.", "-t300x300.") : null,
    big: art ? art.replace("-large.", "-t500x500.") : null,
    tiny: art ? art.replace("-large.", "-t67x67.") : null,
    genre: (n.genre || "").trim().toLowerCase() || null, year: released ? new Date(released).getFullYear() : null,
    trans, auth: n.track_authorization, released,
    hasLyrics: false,
  };
}

function vkTrack(n) {
  if (!n || n.id == null || n.owner_id == null) return null;
  const th = n.album?.thumb || {};
  return {
    src: "vk", id: `${n.owner_id}_${n.id}`, key: `vk:${n.owner_id}_${n.id}`, owner: n.owner_id, aid: n.id, accessKey: n.access_key || "",
    title: (n.title || "Без названия") + (n.subtitle ? ` (${n.subtitle})` : ""),
    artist: n.artist || "—", album: n.album?.title, dur: (n.duration || 0) * 1000,
    cover: th.photo_300 || th.photo_270 || null, big: th.photo_600 || th.photo_1200 || th.photo_300 || null, tiny: th.photo_68 || th.photo_135 || null,
    genre: null, year: n.date ? new Date(n.date * 1000).getFullYear() : null,
    url: n.url || "", urlAt: Date.now(), likedAt: (n.date || 0) * 1000, hasLyrics: false,
  };
}

// ================================================================== library

const acc = { ya: null, sc: null };
const lib = { liked: [], keys: new Set(), loading: false, activities: [] };
const has = s => !!acc[s];

addEventListener("online", () => { if (lib.offline) { toast("Сеть появилась"); connect(); } });
addEventListener("offline", () => toast("Нет сети — играют треки, сохранённые на телефоне"));
async function connect() {
  const cached = store.get("acc", {});
  for (const s of ["ya", "sc", "vk"]) acc[s] = tokens[s] ? (acc[s] || cached[s] || null) : null;
  renderAll();
  const check = async (s, fn, name) => {
    if (!tokens[s]) return;
    try { acc[s] = await fn(); }
    catch (e) {
      if (e.status === 401 || e.status === 403) { acc[s] = null; toast(`${name}: вход устарел, подключите заново`); }
      else if (!acc[s] && navigator.onLine) toast(`${name}: нет связи, попробую позже`);
    }
  };
  await Promise.all([
    check("ya", async () => { const r = await ya("account/status"); return { uid: r.account.uid, name: r.account.displayName || r.account.login }; }, "Яндекс"),
    check("sc", async () => { const me = await sc("me"); return { id: me.id, name: me.username }; }, "SoundCloud"),
    check("vk", async () => { const [u] = await vk("users.get"); return { id: u.id, name: `${u.first_name} ${u.last_name}` }; }, "ВК"),
  ]);
  store.set("acc", { ya: acc.ya, sc: acc.sc, vk: acc.vk });
  renderAll();
  loadActivities();
  await loadLikes();
}

async function loadLikes() {
  lib.loading = true; renderLikesList();
  const all = [];
  const jobs = [];
  if (acc.ya) jobs.push((async () => {
    const r = await ya(`users/${acc.ya.uid}/likes/tracks`);
    const shorts = r?.library?.tracks || [];
    const stamps = new Map(shorts.map(s => [String(s.id), Date.parse(s.timestamp) || 0]));
    const ids = shorts.map(s => s.albumId ? `${s.id}:${s.albumId}` : String(s.id));
    for (let i = 0; i < ids.length; i += 250) {
      const res = await yaPost("tracks", { "track-ids": ids.slice(i, i + 250).join(","), "with-positions": "false" });
      for (const n of res || []) { const t = yaTrack(n); if (t) { t.likedAt = stamps.get(t.key.slice(3)) || 0; all.push(t); } }
    }
  })().catch(() => navigator.onLine && toast("Яндекс: лайки не загрузились")));
  if (acc.sc) jobs.push((async () => {
    let next = `users/${acc.sc.id}/track_likes?limit=200&linked_partitioning=1`;
    for (let page = 0; page < 15 && next; page++) {
      const r = await sc(next);
      for (const it of r.collection || []) { const t = scTrack(it.track); if (t) { t.likedAt = Date.parse(it.created_at) || 0; all.push(t); } }
      next = r.next_href || null;
    }
  })().catch(() => navigator.onLine && toast("SoundCloud: лайки не загрузились")));
  if (acc.vk) jobs.push((async () => {
    // «Моя музыка» is VK's likes; newest first, a few thousand at most
    for (let off = 0; off < 3000; off += 1000) {
      const r = await vk("audio.get", { owner_id: acc.vk.id, count: 1000, offset: off });
      const items = r?.items || [];
      items.forEach((n, i) => { const t = vkTrack(n); if (t) { t.likedAt = t.likedAt || Date.now() - (off + i) * 1000; all.push(t); } });
      if (items.length < 1000) break;
    }
  })().catch(e => toast("ВК: музыка не загрузилась — " + e.message)));
  await Promise.all(jobs);
  // nothing came back (no network): show what is saved on the phone
  if (!all.length && OFF.keys.size && (!navigator.onLine || jobs.length)) {
    lib.liked = await offTracks(); lib.keys = new Set(lib.liked.map(t => t.key)); lib.offline = true; lib.loading = false;
    renderLikesList(true); renderRecent();
    return;
  }
  lib.offline = false;
  all.sort((a, b) => b.likedAt - a.likedAt);
  lib.liked = []; lib.keys.clear();
  for (const t of all) if (!lib.keys.has(t.key)) { lib.keys.add(t.key); lib.liked.push(t); }
  lib.loading = false;
  renderLikesList(true);
  renderRecent();
}

async function loadActivities() {
  if (!acc.ya) return;
  try {
    const r = await ya("rotor/wave/settings?seeds=" + encodeURIComponent("user:onyourwave"));
    lib.activities = [];
    for (const b of r?.blocks || []) for (const st of b.items || [])
      if (st.id?.type && st.id?.tag && st.name) lib.activities.push({ name: st.name, seed: `${st.id.type}:${st.id.tag}` });
    if (S.source === "ya") renderHome();
  } catch {}
}

const isLiked = t => !!t && lib.keys.has(t.key);

async function toggleLike(t) {
  if (!t) return;
  const liked = !isLiked(t);
  applyLike(t, liked);
  try {
    if (t.src === "ya") await yaPost(`users/${acc.ya.uid}/likes/tracks/${liked ? "add-multiple" : "remove"}`, { "track-ids": t.id });
    else if (t.src === "vk") {
      if (liked) await vk("audio.add", { owner_id: t.owner, audio_id: t.aid, access_key: t.accessKey });
      else if (t.owner === acc.vk.id) await vk("audio.delete", { owner_id: t.owner, audio_id: t.aid });
      else throw new Error("not mine");
    }
    else await sc(`users/${acc.sc.id}/track_likes/${t.id}`, { method: liked ? "PUT" : "DELETE" });
  } catch { applyLike(t, !liked); toast("Не удалось изменить лайк"); }
}

// only the hearts change in place; the long likes list is redrawn later, not on every tap
function applyLike(t, liked) {
  if (liked) offQueue(t); else if (OFF.auto.has(t.key)) offRemove(t);
  if (liked && !lib.keys.has(t.key)) { lib.keys.add(t.key); t.likedAt = Date.now(); lib.liked.unshift(t); }
  if (!liked && lib.keys.has(t.key)) { lib.keys.delete(t.key); lib.liked = lib.liked.filter(x => x.key !== t.key); }
  document.querySelectorAll(`.heart[data-key="${CSS.escape(t.key)}"]`).forEach(b => {
    b.classList.toggle("on", liked);
    b.innerHTML = `<svg><use href="#i-heart${liked ? "-fill" : ""}"/></svg>`;
    if (liked) { b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop"); }
  });
  if (!liked && S.tab === "likes") document.querySelectorAll(`#likesRows .row[data-key="${CSS.escape(t.key)}"]`).forEach(r => r.classList.add("gone"));
  likesDirty = true;
  clearTimeout(likesTimer);
  likesTimer = setTimeout(() => { if (likesDirty) renderLikesList(); renderRecent(); }, 450);
  renderPlayer();
}

async function streamUrl(t, noOff) {
  const off = noOff ? null : await offUrl(t);
  if (off) return off;
  if (t.src === "ya") return (await api("/api/ya-stream?id=" + encodeURIComponent(t.id))).url;
  if (t.src === "vk") {
    // a link from the list lives a few hours; older ones are asked for again
    if (t.url && Date.now() - t.urlAt < 3 * 3600e3) return t.url;
    const [n] = await vk("audio.getById", { audios: `${t.owner}_${t.aid}${t.accessKey ? "_" + t.accessKey : ""}` }) || [];
    if (!n?.url) throw new Error("ВК не отдаёт этот трек");
    t.url = n.url; t.urlAt = Date.now();
    return t.url;
  }
  // SoundCloud retired most mp3 / adaptive streams; plain AAC HLS works (and Safari plays HLS natively)
  const rank = x => x.protocol === "hls" && x.mime.includes("mp4a") ? 0 : x.protocol === "progressive" ? 1 : x.protocol === "hls" && x.mime.includes("mpeg") && !x.mime.includes("mpegurl") ? 2 : x.protocol === "hls" ? 3 : 9;
  const list = t.trans.filter(x => !x.protocol.includes("encrypted")).sort((a, b) => rank(a) - rank(b));
  let last;
  for (const tc of list) {
    try {
      const r = await sc(tc.url + (t.auth ? "?track_authorization=" + encodeURIComponent(t.auth) : ""));
      if (r?.url) return r.url;
    } catch (e) { last = e; }
  }
  throw last || new Error("у трека нет открытого потока");
}

// ================================================================== offline: liked tracks saved on the phone, «Сохранить MP3»
// The audio itself sits in IndexedDB (blobs); which tracks are saved is mirrored in local storage so the UI knows at once.
const OFF = { keys: new Set(store.get("offKeys", [])), auto: new Set(store.get("offAuto", [])), urls: new Map(), busy: new Set(), queue: [] };
const offSaveKeys = () => { store.set("offKeys", [...OFF.keys]); store.set("offAuto", [...OFF.auto]); };
const offDb = new Promise(ok => {
  try {
    const r = indexedDB.open("hum-off", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("t");
    r.onsuccess = () => ok(r.result); r.onerror = () => ok(null);
  } catch { ok(null); }
});
async function offReq(mode, fn) {
  const db = await offDb; if (!db) return null;
  return new Promise(ok => { try { const q = fn(db.transaction("t", mode).objectStore("t")); q.onsuccess = () => ok(q.result ?? null); q.onerror = () => ok(null); } catch { ok(null); } });
}
const offGet = key => offReq("readonly", st => st.get(key));
const offPut = (key, v) => offReq("readwrite", st => st.put(v, key));
const offDel = key => offReq("readwrite", st => st.delete(key));
// a blob: link for a saved track (made once per track and kept while the app runs)
async function offUrl(t) {
  if (!OFF.keys.has(t.key)) return null;
  if (OFF.urls.has(t.key)) return OFF.urls.get(t.key);
  const rec = await offGet(t.key);
  if (!rec?.blob) { OFF.keys.delete(t.key); offSaveKeys(); return null; }
  const u = URL.createObjectURL(rec.blob);
  OFF.urls.set(t.key, u);
  return u;
}
// the plain file link of a track: Yandex and VK give mp3, SoundCloud only where it still has a progressive mp3
async function fileUrl(t) {
  if (t.src === "sc") {
    const p = (t.trans || []).find(x => x.protocol === "progressive");
    if (!p) throw new Error("SoundCloud отдаёт этот трек только потоком");
    const r = await sc(p.url + (t.auth ? "?track_authorization=" + encodeURIComponent(t.auth) : ""));
    if (!r?.url) throw new Error("нет файла");
    return r.url;
  }
  const u = t.src === "ya" ? (await api("/api/ya-stream?id=" + encodeURIComponent(t.id))).url : await streamUrl(t, true);
  if (/\.m3u8/.test(u)) throw new Error("ВК отдаёт этот трек только потоком");
  return u;
}
async function offFetch(t) {
  const r = await fetch("/api/pipe?u=" + encodeURIComponent(await fileUrl(t)));
  if (!r.ok) throw new Error("файл не скачался (" + r.status + ")");
  const blob = await r.blob();
  if (blob.size < 20000) throw new Error("файл пустой");
  return blob;
}
const cleanTrack = t => Object.fromEntries(Object.entries(t).filter(([k]) => !k.startsWith("_")));
async function offSave(t, auto) {
  if (!t || OFF.keys.has(t.key) || OFF.busy.has(t.key)) return OFF.keys.has(t.key);
  OFF.busy.add(t.key); renderSaveBtn();
  try {
    const blob = await offFetch(t);
    let cover = null;
    if (t.big || t.cover) try { const r = await fetch("/api/img?u=" + encodeURIComponent(t.big || t.cover)); if (r.ok) cover = await r.blob(); } catch {}
    await offPut(t.key, { blob, cover, track: cleanTrack(t), at: Date.now() });
    OFF.keys.add(t.key); if (auto) OFF.auto.add(t.key); else OFF.auto.delete(t.key);
    offSaveKeys();
    return true;
  } catch (e) { if (!auto) toast("Не сохранилось: " + e.message); return false; }
  finally { OFF.busy.delete(t.key); renderSaveBtn(); offProgress(); markSaved(t.key); }
}
async function offRemove(t) {
  if (!OFF.keys.has(t.key)) return;
  OFF.keys.delete(t.key); OFF.auto.delete(t.key); offSaveKeys();
  const u = OFF.urls.get(t.key); if (u && audio.src !== u) { URL.revokeObjectURL(u); OFF.urls.delete(t.key); }
  await offDel(t.key);
  renderSaveBtn();
}
// liked tracks are saved one by one in the background
function offQueue(t, force) {
  if ((S.autoSave === false && !force) || OFF.keys.has(t.key) || OFF.queue.some(x => x.key === t.key)) return;
  if (t.src === "vk" && /\.m3u8/.test(t.url || "")) return;
  OFF.queue.push(t);
  if (OFF.queue.length === 1) (async () => {
    while (OFF.queue.length) {
      if (!navigator.onLine) { await new Promise(ok => addEventListener("online", ok, { once: true })); continue; }
      await offSave(OFF.queue[0], true); OFF.queue.shift();
    }
    offProgress();
  })();
}
// «Загрузить всё» in «Любимое»: every liked track in the queue, the button shows how far it got
function offAll() {
  if (OFF.queue.length) { OFF.queue.splice(1); toast("Загрузка остановлена"); offProgress(); return; }
  const todo = lib.liked.filter(t => !OFF.keys.has(t.key));
  if (!todo.length) return toast("Всё «Любимое» уже на телефоне");
  if (!navigator.onLine) return toast("Нет сети — загрузка начнётся, когда она появится");
  OFF.total = todo.length; OFF.done0 = OFF.keys.size;
  todo.forEach(t => offQueue(t, true));
  toast(`Загружаю ${todo.length} ${plural(todo.length)} — можно слушать дальше`);
  offProgress();
}
function offProgress() {
  const b = $("#likesSave"); if (!b) return;
  const saved = lib.liked.filter(t => OFF.keys.has(t.key)).length;
  const run = OFF.queue.length > 0;
  b.classList.toggle("busy", run); b.classList.toggle("on", !run && saved && saved === lib.liked.length);
  const info = $("#likesOff");
  if (info) info.textContent = run ? `загружаю · ${saved} из ${lib.liked.length}` : saved ? `на телефоне ${saved}` : "";
  b.setAttribute("aria-label", run ? "Остановить загрузку" : "Загрузить всё на телефон");
}
// a row gets the small «saved» mark as soon as its file is in
function markSaved(key) {
  document.querySelectorAll(`.row[data-key="${CSS.escape(key)}"]`).forEach(r => r.classList.toggle("saved", OFF.keys.has(key)));
}
// the saved tracks themselves — what «Любимое» shows when there is no network
async function offTracks() {
  const db = await offDb; if (!db) return [];
  return new Promise(ok => {
    const out = [];
    try {
      const q = db.transaction("t").objectStore("t").openCursor();
      q.onsuccess = () => {
        const c = q.result; if (!c) return ok(out.sort((a, b) => (b.likedAt || 0) - (a.likedAt || 0)));
        const v = c.value;
        if (v?.track && v.blob) {
          const t = { ...v.track };
          if (v.cover) { const u = URL.createObjectURL(v.cover); t.cover = t.big = t.tiny = u; }
          out.push(t);
        }
        c.continue();
      };
      q.onerror = () => ok(out);
    } catch { ok(out); }
  });
}
async function offUsage() {
  const db = await offDb; if (!db) return { n: 0, bytes: 0 };
  return new Promise(ok => {
    let n = 0, bytes = 0;
    try {
      const q = db.transaction("t").objectStore("t").openCursor();
      q.onsuccess = () => { const c = q.result; if (!c) return ok({ n, bytes }); n++; bytes += c.value?.blob?.size || 0; c.continue(); };
      q.onerror = () => ok({ n, bytes });
    } catch { ok({ n, bytes }); }
  });
}
async function offClear() {
  const db = await offDb;
  if (db) await new Promise(ok => { const q = db.transaction("t", "readwrite").objectStore("t").clear(); q.onsuccess = q.onerror = () => ok(); });
  for (const [k, u] of OFF.urls) if (audio.src !== u) { URL.revokeObjectURL(u); OFF.urls.delete(k); }
  OFF.keys.clear(); OFF.auto.clear(); offSaveKeys(); renderSaveBtn();
}

// ---- «Сохранить MP3»: the file goes to the phone (Files, AirDrop, Telegram… via the share sheet)
const fileName = (t, ext) => `${t.artist} - ${t.title}`.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) + "." + ext;
const extOf = type => /mp4|aac|m4a/.test(type || "") ? "m4a" : "mp3";
function actToast(text, label, fn) {
  document.querySelector(".act-toast")?.remove();
  const el = document.createElement("div");
  el.className = "act-toast";
  el.innerHTML = `<span>${esc(text)}</span><button>${esc(label)}</button>`;
  el.querySelector("button").addEventListener("click", () => { el.remove(); fn(); });
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 12000);
}
async function shareFile(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if (e?.name === "AbortError") return true; if (e?.name !== "NotAllowedError") throw e; return false; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}
async function saveMp3(t) {
  if (!t) return;
  // the iPhone app (new builds) saves through iOS itself: the share sheet with «Сохранить в Файлы»
  if (window.HUM_SAVE && window.webkit?.messageHandlers?.hum) {
    try {
      toast("Готовлю файл…");
      const u = location.origin + "/api/pipe?u=" + encodeURIComponent(await fileUrl(t));
      window.webkit.messageHandlers.hum.postMessage({ saveFile: { url: u, name: fileName(t, "mp3") } });
    } catch (e) { toast("Не сохранилось: " + e.message); }
    return;
  }
  let blob = (await offGet(t.key))?.blob;
  if (!blob) {
    toast("Скачиваю «" + t.title + "»…");
    try { blob = await offFetch(t); } catch (e) { toast("Не сохранилось: " + e.message); return; }
    if (lib.keys.has(t.key) && S.autoSave !== false && !OFF.keys.has(t.key)) { offPut(t.key, { blob, track: cleanTrack(t), at: Date.now() }).then(() => { OFF.keys.add(t.key); OFF.auto.add(t.key); offSaveKeys(); renderSaveBtn(); }); }
  }
  const file = new File([blob], fileName(t, extOf(blob.type)), { type: blob.type || "audio/mpeg" });
  try {
    // the tap that started this may have expired while the file downloaded: then one more tap opens the sheet
    if (!(await shareFile(file))) actToast("Файл готов", "Сохранить", () => shareFile(file).catch(() => toast("Сохранение не поддерживается")));
  } catch { toast("Сохранение не поддерживается в этой версии приложения"); }
}
function renderSaveBtn() {
  const b = $("#plSave"), t = cur();
  if (!b) return;
  const on = !!t && OFF.keys.has(t.key), busy = !!t && OFF.busy.has(t.key);
  b.classList.toggle("on", on); b.classList.toggle("busy", busy);
  b.setAttribute("aria-label", on ? "Сохранить MP3 (трек уже есть офлайн)" : "Сохранить MP3");
}

// ================================================================== player

const audio = $("#audio");
const MIXES = [
  { id: "custom", title: "Свой", group: "Настроение", seeds: [] },
  { id: "active", title: "Бодрое", group: "Настроение", seeds: ["settingMoodEnergy:active"] },
  { id: "fun", title: "Весёлое", group: "Настроение", seeds: ["settingMoodEnergy:fun"] },
  { id: "calm", title: "Спокойное", group: "Настроение", seeds: ["settingMoodEnergy:calm"] },
  { id: "sad", title: "Грустное", group: "Настроение", seeds: ["settingMoodEnergy:sad"] },
  { id: "favorite", title: "Любимое", group: "Характер и язык", seeds: ["settingDiversity:favorite"] },
  { id: "discover", title: "Новое", group: "Характер и язык", seeds: ["settingDiversity:discover"] },
  { id: "popular", title: "Хиты", group: "Характер и язык", seeds: ["settingDiversity:popular"] },
  { id: "ru", title: "Русское", group: "Характер и язык", seeds: ["settingLanguage:russian"] },
  { id: "foreign", title: "Иностранное", group: "Характер и язык", seeds: ["settingLanguage:not-russian"] },
  { id: "instrumental", title: "Без слов", group: "Характер и язык", seeds: ["settingLanguage:without-words"] },
  { id: "focus", title: "Фокус", group: "Подборки", seeds: ["settingMoodEnergy:calm", "settingLanguage:without-words"] },
  { id: "party", title: "Вечеринка", group: "Подборки", seeds: ["settingMoodEnergy:fun", "settingDiversity:popular"] },
  { id: "drive", title: "В дорогу", group: "Подборки", seeds: ["settingMoodEnergy:active", "settingDiversity:favorite"] },
  { id: "dig", title: "Раскопки", group: "Подборки", seeds: ["settingDiversity:discover", "settingLanguage:not-russian"] },
  { id: "rusnew", title: "Новое русское", group: "Подборки", seeds: ["settingDiversity:discover", "settingLanguage:russian"] },
  { id: "evening", title: "Тихий вечер", group: "Подборки", seeds: ["settingMoodEnergy:calm", "settingDiversity:favorite"] },
  { id: "rain", title: "Под дождь", group: "Подборки", seeds: ["settingMoodEnergy:sad", "settingDiversity:discover"] },
];
const SC_BASES = [["likes", "Все лайки"], ["recent", "Свежие лайки"], ["old", "Давние лайки"], ["current", "От текущего"]];
const SC_GENRES = [[null, "Любой"], ["lofi", "Lo-fi"], ["phonk", "Phonk"], ["hip hop", "Hip-hop"], ["trap", "Trap"], ["electronic", "Electronic"],
  ["house", "House"], ["techno", "Techno"], ["drum and bass", "Drum & Bass"], ["ambient", "Ambient"], ["indie", "Indie"], ["rock", "Rock"],
  ["pop", "Pop"], ["r&b", "R&B"], ["jazz", "Jazz"], ["hyperpop", "Hyperpop"], ["русский рэп", "Русский рэп"]];

const P = { queue: [], i: -1, ctx: null, mix: null, ctxSrc: "ya", title: "", session: null, batch: null, seeds: [], waveSrc: "ya",
  gen: 0, busy: false, fetching: false, startedGen: -1, errors: 0, scOffset: 0, vibeKey: null, vibeSeed: null, repeat: false };
const cur = () => P.queue[P.i] || null;
const isWave = () => P.ctx === "mywave" || P.ctx === "mix" || P.ctx === "vibe";
const playing = () => !audio.paused && !audio.ended;

function setBusy(v) { P.busy = v; renderPlayer(); updateHome(); }
function setCtx(ctx, mix, src, title) { P.ctx = ctx; P.mix = mix; P.ctxSrc = src; P.title = title; updateHome(); }

// iOS only lets audio start from a tap; play a moment of silence on the first tap so later
// programmatic play() calls (after network requests, at track end) are allowed.
let unlocked = false;
function unlock() {
  if (unlocked) return;
  unlocked = true;
  const rate = 8000, n = 800, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
  if (!audio.src) { audio.src = URL.createObjectURL(new Blob([buf], { type: "audio/wav" })); audio.play().then(() => audio.pause()).catch(() => {}); }
}
document.addEventListener("touchend", unlock, { once: true, passive: true });
document.addEventListener("click", unlock, { once: true });

// ---------- gapless hand-over in the background
// iPhone lets a home-screen app start the next track while the screen is off only if it happens right
// away, in the same moment the old one ends: waiting for the network first gets the play() refused.
// So the next track's stream link is fetched ahead of time and swapped in without any await.

const pre = { key: null, url: null, at: 0, busy: false };
// Yandex links are signed with a timestamp and go stale after a while; SoundCloud HLS links live longer
const preFresh = t => pre.key === t.key && pre.url && Date.now() - pre.at < (t.src === "ya" ? 45000 : 300000);
const nextIndex = () => isWave() ? P.i + 1 : P.queue.length ? (P.i + 1) % P.queue.length : -1;

async function prefetchNext() {
  const t = P.queue[nextIndex()];
  if (!t || pre.busy || preFresh(t)) return;
  pre.busy = true;
  try { const url = await streamUrl(t); pre.key = t.key; pre.url = url; pre.at = Date.now(); }
  catch { pre.key = null; }
  pre.busy = false;
}

let handedOver = -1;
// near the end of a track: make sure the next link is ready, and switch a hair before the end so the
// audio session never goes idle (an idle session is what blocks the next play() with the screen off)
function watchEnd() {
  const c = cur();
  if (!c || !audio.duration || !isFinite(audio.duration) || audio.loop || P.repeat) return;
  const left = audio.duration - audio.currentTime;
  if (left < 40) prefetchNext();
  const n = P.queue[nextIndex()];
  if (left < 0.35 && !audio.paused && n && preFresh(n) && handedOver !== P.gen) {
    handedOver = P.gen;
    if (isWave()) fb("trackFinished", c, (c.dur || 0) / 1000);
    go(nextIndex());
  }
}

async function go(i) {
  if (!isWave() && P.queue.length) i = ((i % P.queue.length) + P.queue.length) % P.queue.length;
  if (i >= P.queue.length) { if (isWave()) await fetchMore(true); return; }
  if (i < 0) return;
  P.i = i;
  const t = P.queue[i];
  const g = ++P.gen;
  markCurrent();
  updateMediaSession();
  if (isWave() && i >= P.queue.length - 2) fetchMore(false);
  if (preFresh(t)) {
    // the link is already here: swap and play in this very moment, no network in between
    const url = pre.url;
    pre.key = null;
    t._direct = url; t._retried = false;
    audio.src = url;
    watchLoad(g);
    audio.play().catch(e => { if (g === P.gen && e?.name === "NotAllowedError") { setBusy(false); toast("Нажмите ▶, чтобы продолжить"); } });
    setBusy(true);
    if (!document.hidden) analyze(t);
    return;
  }
  // the old track is dropped right away: a ▶ tap while the new link loads must not bring it back under the new cover
  audio.pause();
  if (audio.getAttribute("src")) { audio.removeAttribute("src"); try { audio.load(); } catch {} }
  setBusy(true);
  try {
    const url = await withTimeout(streamUrl(t), 12000, "сервер долго не отвечает");
    if (g !== P.gen) return;
    t._direct = url; t._retried = false;
    audio.src = url;
    watchLoad(g);
    if (!document.hidden) analyze(t);
    await audio.play();
  } catch (e) {
    if (g !== P.gen) return;
    if (e?.name === "NotAllowedError") { setBusy(false); toast("Нажмите ▶, чтобы начать"); return; }
    if (e?.name === "AbortError") return;
    failed(e?.message || "ошибка");
  }
}

const withTimeout = (pr, ms, why) => Promise.race([pr, new Promise((_, no) => setTimeout(() => no(new Error(why)), ms))]);

// ---------- a track that hangs on «loading» (weak mobile network, a link the phone can't reach) is rescued step by step:
// a fresh link → the same file through our Worker → the next track. Nothing waits forever.
const LOAD = { gen: -1, timer: 0, step: 0, stall: 0 };
function watchLoad(g, step = 0) {
  clearTimeout(LOAD.timer);
  LOAD.gen = g; LOAD.step = step;
  LOAD.timer = setTimeout(() => rescue(g), step ? 9000 : 8000);
}
async function rescue(g, why = "трек не загружается") {
  const t = cur();
  if (g !== P.gen || !t || (!audio.paused && audio.readyState >= 3)) return;
  if (audio.src.startsWith("blob:")) return failed(why);
  const at = audio.currentTime || 0;
  const step = ++LOAD.step;
  try {
    let url;
    if (step === 1) { url = await withTimeout(streamUrl(t, true), 10000, why); t._direct = url; }
    else if (step === 2 && t.src === "ya" && t._direct) url = location.origin + "/api/pipe?u=" + encodeURIComponent(t._direct);
    else return failed(why);
    if (g !== P.gen) return;
    audio.src = url;
    if (at > 1) audio.addEventListener("loadedmetadata", () => { try { audio.currentTime = at; } catch {} }, { once: true });
    watchLoad(g, step);
    audio.play().catch(() => {});
  } catch { if (g === P.gen) failed(why); }
}
audio.addEventListener("playing", () => { clearTimeout(LOAD.timer); clearTimeout(LOAD.stall); });
// stuck in the middle of a track: give the network 12 s, then the same rescue
audio.addEventListener("waiting", () => {
  clearTimeout(LOAD.stall);
  const g = P.gen;
  LOAD.stall = setTimeout(() => { if (g === P.gen && !audio.paused && audio.readyState < 3) { LOAD.step = 0; rescue(g, "связь пропала"); } }, 12000);
});

function failed(why) {
  clearTimeout(LOAD.timer);
  setBusy(false);
  const t = cur();
  if (t) t._failed = true;
  // offline: jump straight to the next track that is saved on the phone
  if (!navigator.onLine && OFF.keys.size) {
    const k = P.queue.findIndex((x, j) => j > P.i && OFF.keys.has(x.key));
    if (k > 0) return go(k);
    return toast("Нет сети — этот трек не сохранён на телефоне");
  }
  if (++P.errors < 5) { toast(`«${t?.title || "Трек"}» не загрузился — дальше`); next(false); }
  else { P.errors = 0; toast("Не получается воспроизвести: " + why); }
}

async function fetchMore(playNext) {
  if (P.fetching) return;
  P.fetching = true;
  try {
    let more = [];
    if (P.waveSrc === "ya" && P.session) {
      try {
        const r = await yaJson(`rotor/session/${P.session}/tracks`, { queue: P.queue.slice(-10).map(t => t.id) });
        if (!r || r.unknownSession) throw new Error("session");
        P.batch = r.batchId || P.batch;
        more = (r.sequence || []).map(x => yaTrack(x.track)).filter(Boolean);
      } catch {
        const r = await yaJson("rotor/session/new", { seeds: P.seeds, includeTracksInResponse: true });
        P.session = r.radioSessionId; P.batch = r.batchId;
        more = (r.sequence || []).map(x => yaTrack(x.track)).filter(Boolean);
      }
    } else if (P.waveSrc === "vk" && acc.vk) {
      const seed = P.ctx === "vibe" && P.vibeSeed ? { target_audio: `${P.vibeSeed.owner}_${P.vibeSeed.aid}` } : {};
      const r = await vk("audio.getRecommendations", { count: 50, offset: P.vkOffset, shuffle: 1, ...seed });
      P.vkOffset += 50;
      more = (r?.items || []).map(vkTrack).filter(t => t?.url);
    } else if (P.waveSrc === "sc" && acc.sc) {
      const known = new Set(P.queue.map(t => t.key));
      for (let a = 0; a < 3 && scFilter(more, known).length < 4; a++) {
        if (P.ctx !== "vibe" && S.scGenre && a % 2 === 1) { const r = await sc(`search/tracks?q=${encodeURIComponent(S.scGenre)}&limit=40&offset=${P.scOffset}`); P.scOffset += 40; more.push(...(r.collection || []).map(scTrack).filter(Boolean)); }
        else {
          const c = cur();
          const seed = P.ctx === "vibe" ? (a === 0 ? P.vibeSeed : shuffle([P.vibeSeed, ...P.queue.slice(-4)])[0])
            : a === 0 && c?.src === "sc" ? c : S.scGenre ? P.queue[Math.floor(Math.random() * P.queue.length)] : pickScSeed();
          if (seed) { const r = await sc(`tracks/${seed.id}/related?limit=25`); more.push(...(r.collection || []).map(scTrack).filter(Boolean)); }
        }
      }
      more = scFilter(shuffle(more), known);
    }
    const known = new Set(P.queue.map(t => t.key));
    P.queue.push(...more.filter(t => !known.has(t.key) && known.add(t.key)));
  } catch {}
  P.fetching = false;
  if (playNext) await go(P.i + 1);
}

function fb(type, t, played) {
  if (!P.session || P.waveSrc !== "ya") return;
  const ev = { type, timestamp: new Date().toISOString() };
  if (t) ev.trackId = t.id;
  if (played != null) ev.totalPlayedSeconds = Math.round(played * 10) / 10;
  const body = { event: ev, batchId: P.batch || "" };
  if (type === "radioStarted") body.from = "desktop_win-home-playlist_of_the_day-playlist-default";
  yaJson(`rotor/session/${P.session}/feedback`, body).catch(() => {});
}
const skipFb = () => { const t = cur(); if (t && isWave()) fb("skip", t, audio.currentTime || 0); };

// ---------- starting things

async function playMyWave(src) {
  if (!navigator.onLine) {
    const saved = lib.offline ? lib.liked : (await offTracks());
    if (!saved.length) return toast("Нет сети. Поставь ♥ трекам — они сохранятся и будут играть без интернета");
    toast("Нет сети — играю сохранённое");
    return playList(shuffle(saved), 0, "likes", "Сохранённое");
  }
  if (src === "sc") return startScWave("mywave", "Мой эфир");
  if (src === "vk") return startVkWave();
  return startYaWave(["user:onyourwave"], "mywave", null, "Мой эфир");
}

const moodFromPad = (x, y) => y >= 0.5 ? (x >= 0.5 ? "fun" : "active") : (x >= 0.5 ? "calm" : "sad");

function playMix(id) {
  const m = MIXES.find(x => x.id === id);
  const seeds = ["user:onyourwave"];
  if (id === "custom") { seeds.push("settingMoodEnergy:" + moodFromPad(S.padX, S.padY)); if (S.diversity !== "default") seeds.push("settingDiversity:" + S.diversity); }
  else seeds.push(...m.seeds);
  return startYaWave(seeds, "mix", id, "Микс · " + m.title);
}

const playActivity = a => startYaWave([a.seed], "mix", "act:" + a.seed, "Занятие · " + a.name);

async function startYaWave(seeds, ctx, mix, title) {
  if (!acc.ya) return toast("Подключите Яндекс");
  skipFb();
  const g = ++P.gen;
  setCtx(ctx, mix, "ya", title);
  setBusy(true);
  try {
    const r = await yaJson("rotor/session/new", { seeds, includeTracksInResponse: true });
    if (g !== P.gen) return;
    P.waveSrc = "ya"; P.seeds = seeds; P.session = r.radioSessionId; P.batch = r.batchId;
    fb("radioStarted");
    P.queue = (r.sequence || []).map(x => yaTrack(x.track)).filter(Boolean);
    P.i = -1;
    await go(0);
  } catch (e) { toast("Эфир не запустился: " + e.message); setBusy(false); }
}

// VK: its own recommendations for you play as «Мой эфир»
async function startVkWave() {
  if (!acc.vk) return toast("Подключите ВК");
  skipFb();
  const g = ++P.gen;
  setCtx("mywave", null, "vk", "Мой эфир");
  setBusy(true);
  try {
    const r = await vk("audio.getRecommendations", { count: 50, shuffle: 1 });
    if (g !== P.gen) return;
    const q = (r?.items || []).map(vkTrack).filter(t => t?.url);
    if (!q.length) throw new Error("ВК не дал рекомендаций");
    P.waveSrc = "vk"; P.session = null; P.vkOffset = 50; P.vibeSeed = null;
    P.queue = q; P.i = -1;
    await go(0);
  } catch (e) { toast("Эфир ВК не запустился: " + e.message); setBusy(false); }
}

function scSeeds() {
  const likes = lib.liked.filter(t => t.src === "sc");
  return S.scBase === "recent" ? likes.slice(0, 15) : S.scBase === "old" ? likes.slice(-40) : likes;
}
function pickScSeed() {
  const c = cur();
  if (S.scBase === "current" && c?.src === "sc") return c;
  const s = scSeeds();
  return s.length ? s[Math.floor(Math.random() * s.length)] : (c?.src === "sc" ? c : null);
}
function scFilter(list, known) {
  const seen = new Set(known);
  const yearAgo = Date.now() - 365 * 864e5;
  return list.filter(t => t.src === "sc" && t.trans.some(x => !x.protocol.includes("encrypted"))
    && !(S.scNoSets && t.dur > 8 * 60000) && !(S.scOnlyNew && isLiked(t)) && !(S.scFresh && (t.released || 0) < yearAgo)
    && !seen.has(t.key) && seen.add(t.key));
}

async function startScWave(ctx, title) {
  if (!acc.sc) return toast("Подключите SoundCloud");
  if (!S.scGenre && !scSeeds().length) return toast("Лайкните пару треков в SoundCloud — эфир соберётся из них");
  skipFb();
  const g = ++P.gen;
  setBusy(true);
  try {
    let start = [];
    if (S.scGenre) {
      const r = await sc(`search/tracks?q=${encodeURIComponent(S.scGenre)}&limit=40&offset=${Math.floor(Math.random() * 3) * 40}`);
      start = shuffle((r.collection || []).map(scTrack).filter(Boolean)).slice(0, 12);
      P.scOffset = 40;
    } else {
      const seed = pickScSeed();
      if (!S.scOnlyNew) start.push(seed);
      const r = await sc(`tracks/${seed.id}/related?limit=25`);
      start.push(...(r.collection || []).map(scTrack).filter(Boolean));
    }
    if (g !== P.gen) return;
    const q = scFilter(start, new Set());
    if (!q.length) { setBusy(false); return toast("Под эти фильтры ничего не нашлось — ослабьте их"); }
    P.waveSrc = "sc"; P.session = null;
    const genre = SC_GENRES.find(x => x[0] === S.scGenre);
    setCtx(ctx, null, "sc", S.scGenre ? `${title} · ${genre?.[1] || S.scGenre}` : title);
    P.queue = q; P.i = -1;
    await go(0);
  } catch (e) { toast("Эфир SoundCloud не запустился"); setBusy(false); }
}

// «Эфир по вайбу»: the current track keeps playing and becomes the seed of a new wave
async function startVibe() {
  const t = cur();
  if (!t) return;
  if (P.ctx === "vibe" && P.vibeKey === t.key) return toast("Уже играет эфир по этому треку");
  setBusy(true);
  try {
    let list;
    if (t.src === "ya") {
      if (!acc.ya) throw new Error("подключите Яндекс");
      const seeds = ["track:" + t.id.split(":")[0]];
      const r = await yaJson("rotor/session/new", { seeds, includeTracksInResponse: true });
      list = (r.sequence || []).map(x => yaTrack(x.track)).filter(Boolean);
      P.waveSrc = "ya"; P.seeds = seeds; P.session = r.radioSessionId; P.batch = r.batchId;
      fb("radioStarted");
    } else if (t.src === "vk") {
      if (!acc.vk) throw new Error("подключите ВК");
      const r = await vk("audio.getRecommendations", { target_audio: `${t.owner}_${t.aid}`, count: 50 });
      list = (r?.items || []).map(vkTrack).filter(x => x?.url);
      P.waveSrc = "vk"; P.session = null; P.vibeSeed = t; P.vkOffset = 50;
    } else {
      if (!acc.sc) throw new Error("подключите SoundCloud");
      const r = await sc(`tracks/${t.id}/related?limit=30`);
      list = scFilter(shuffle((r.collection || []).map(scTrack).filter(Boolean)), new Set([t.key]));
      P.waveSrc = "sc"; P.session = null; P.vibeSeed = t;
    }
    list = list.filter(x => x.key !== t.key);
    if (!list.length) throw new Error("похожего не нашлось");
    P.vibeKey = t.key;
    setCtx("vibe", null, t.src, "Эфир по вайбу · " + t.title);
    P.queue = [t, ...list]; P.i = 0;
    setBusy(false);
    if (!playing() && audio.src && !audio.src.startsWith("blob:")) audio.play().catch(() => {});
    toast(`Дальше — похожее на «${t.title}»`);
  } catch (e) { setBusy(false); toast("Не получилось: " + e.message); }
}

function playList(list, start, ctx, title) {
  if (!list.length) return;
  skipFb();
  P.session = null;
  setCtx(ctx, null, list[start]?.src || "ya", title);
  P.queue = [...list]; P.i = -1;
  go(start);
}

// ---------- controls

function toggle() {
  unlock();
  if (!cur()) { const s = has(S.source) ? S.source : has("ya") ? "ya" : has("vk") ? "vk" : "sc"; return playMyWave(s); }
  if (playing()) audio.pause();
  else if (!audio.getAttribute("src") || cur()?._failed || audio.error) { cur()._failed = false; P.errors = 0; go(P.i); }
  else audio.play().catch(() => {});
}
function next(user = true) { if (!cur()) return; if (user) skipFb(); go(P.i + 1); }
function prev() { if (!cur()) return; if (audio.currentTime > 3 || P.i <= 0) { audio.currentTime = 0; return; } go(P.i - 1); }
async function dislike() {
  const t = cur(); if (!t || !isWave()) return;
  next();
  if (isLiked(t)) toggleLike(t);
  if (t.src === "ya" && acc.ya) yaPost(`users/${acc.ya.uid}/dislikes/tracks/add-multiple`, { "track-ids": t.id }).catch(() => {});
  toast("Больше не будет попадаться");
}
function shuffleRest() {
  if (P.queue.length - P.i < 3) return;
  P.queue = [...P.queue.slice(0, P.i + 1), ...shuffle(P.queue.slice(P.i + 1))];
  toast("Дальше — вперемешку");
}

audio.addEventListener("playing", () => {
  if (!cur()) return;
  P.errors = 0;
  setBusy(false);
  if (P.startedGen !== P.gen && isWave()) { P.startedGen = P.gen; fb("trackStarted", cur()); }
});
audio.addEventListener("pause", () => { renderPlayer(); updateHome(); });
audio.addEventListener("play", () => { renderPlayer(); updateHome(); });
audio.addEventListener("ended", () => {
  if (handedOver === P.gen) return;
  handedOver = P.gen;
  const t = cur(); if (t && isWave()) fb("trackFinished", t, (t.dur || 0) / 1000);
  next(false);
});
audio.addEventListener("timeupdate", watchEnd);
audio.addEventListener("error", () => {
  const t = cur();
  if (!t || !audio.getAttribute("src")) return;
  if (audio.src.startsWith("blob:")) {
    // a saved copy that won't play: forget it and try the network
    if (OFF.keys.has(t.key) && navigator.onLine) { offRemove(t); LOAD.step = 0; return rescue(P.gen, "поток недоступен"); }
    return failed("файл повреждён");
  }
  if (!audio.src.startsWith(location.origin + "/api/pipe") || LOAD.step < 2) { clearTimeout(LOAD.timer); rescue(P.gen, "поток недоступен"); return; }
  failed("поток недоступен");
});
audio.addEventListener("timeupdate", onTime);
audio.addEventListener("loadedmetadata", onTime);

// ---------- lock screen / Control Center

function updateMediaSession() {
  if (!("mediaSession" in navigator)) return;
  const t = cur();
  if (!t) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: t.title, artist: t.artist, album: t.album || P.title,
    artwork: t.big ? [{ src: t.big, sizes: t.src === "ya" ? "600x600" : "500x500", type: "image/jpeg" }] : [],
  });
}
// iPhone shows «−10 / +10 s» on the lock screen unless the seek actions are explicitly cleared;
// with them cleared it shows previous / next track. Re-applied on every track, since a new src can reset them.
function mediaHandlers() {
  if (!("mediaSession" in navigator)) return;
  const ms = navigator.mediaSession;
  const set = (a, fn) => { try { ms.setActionHandler(a, fn); } catch {} };
  set("play", () => audio.play());
  set("pause", () => audio.pause());
  set("nexttrack", () => next());
  set("previoustrack", () => prev());
  set("seekbackward", null);
  set("seekforward", null);
  set("seekto", d => { audio.currentTime = d.seekTime; });
}
mediaHandlers();
audio.addEventListener("loadedmetadata", mediaHandlers);

// ================================================================== UI: shell

let toastTimer;
function toast(text) {
  const el = $("#toast");
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
}

// restarts a one-shot CSS animation class on an element
function restart(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  cancelAnimationFrame(el["_r" + cls]);
  el["_r" + cls] = requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add(cls)));
}
// swaps an icon inside a button with a small morph, only when it really changes
function setIcon(btn, name) {
  if (!btn || btn._icon === name) return;
  const first = btn._icon === undefined;
  btn._icon = name; btn.dataset.icon = name;
  btn.innerHTML = `<svg><use href="#i-${name}"/></svg>`;
  if (!first) restart(btn, "morph");
}

const TABS = ["wave", "likes", "search"];
function showTab(tab) {
  const changed = S.tab !== tab;
  const dir = TABS.indexOf(tab) > TABS.indexOf(S.tab) ? "r" : "l";
  S.tab = tab; saveS();
  document.body.classList.remove("cap-min");
  for (const b of document.querySelectorAll(".tab")) {
    const on = b.dataset.tab === tab;
    b.classList.toggle("on", on);
    if (on && changed) restart(b, "bump");
  }
  // every page stays rendered and only changes class: the CSS transition then simply turns around when you
  // switch again mid-way, nothing restarts and nothing has to be laid out from scratch
  const at = TABS.indexOf(tab);
  TABS.forEach((p, i) => {
    const el = $("#page-" + p);
    el.hidden = false;
    el.classList.toggle("active", i === at);
    el.classList.toggle("before", i < at);
    el.classList.toggle("after", i > at);
    el.inert = i !== at;
  });
  // a long list that changed meanwhile is redrawn once the slide is over, not during it
  clearTimeout(showTab.t);
  if (tab === "likes" && likesDirty) showTab.t = setTimeout(() => { if (S.tab === "likes" && likesDirty) renderLikesList(); }, 480);
  placeBlob();
  document.body.classList.toggle("scrolled", tab !== "wave" && ($("#page-" + tab).scrollTop || 0) > 4);
  if (tab === "wave") requestAnimationFrame(() => { sizeDeck(); placeDeck(); });
}
// the three tabs are equal grid columns, so the blob is placed in percent: it stays under its tab while the
// capsule narrows (compact mode), on rotation and before the fonts load, with nothing to measure
function placeBlob() {
  const blob = $("#tabBlob"), i = Math.max(0, TABS.indexOf(S.tab));
  if (!blob) return;
  blob.style.width = (100 / TABS.length) + "%";
  blob.style.transform = `translateX(${i * 100}%)`;
}
$("#tabs").addEventListener("click", e => { const b = e.target.closest(".tab"); if (b) showTab(b.dataset.tab); });

const coverStyle = url => url ? `style="background-image:url('${esc(url)}')"` : "";

function renderAll() { renderTop(); renderHome(); buildLikes(); buildSearch(); renderPlayer(); }

// ---------- header: greeting, avatar with the connected services, «Где играть», settings
function renderTop() {
  const h = new Date().getHours();
  $("#helloT").textContent = h < 5 ? "Доброй ночи" : h < 12 ? "Доброе утро" : h < 18 ? "Добрый день" : "Добрый вечер";
  const names = [acc.ya && "Яндекс", acc.sc && "SoundCloud", acc.vk && "ВК"].filter(Boolean);
  $("#helloS").textContent = names.length ? names.join(" · ") : tokens.ya || tokens.sc || tokens.vk ? "проверяю вход…" : "Нажмите, чтобы войти";
  const who = acc.ya?.name || acc.sc?.name || acc.vk?.name || "";
  $("#avaL").textContent = who ? who.trim()[0].toUpperCase() : "";
  $("#avaYa").classList.toggle("off", !acc.ya);
  $("#avaSc").classList.toggle("off", !acc.sc);
  if (!who) $("#avaL").innerHTML = '<svg style="width:20px;height:20px"><use href="#i-user"/></svg>';
  paintAvatar();
}

// ---------- avatar: one of the built-in pictures or your own photo (kept on this phone only)
const AVATARS = {
  silk: ["Шёлк", '<rect width="100" height="100" fill="#1E2030"/><path d="M0 55C25 30 45 80 70 50S95 35 100 45" stroke="#9B8CFF" stroke-width="5" fill="none"/><path d="M0 68C25 45 45 92 70 64S95 50 100 60" stroke="#9B8CFF" stroke-width="3" opacity=".5" fill="none"/>'],
  vinyl: ["Пластинка", '<rect width="100" height="100" fill="#141210"/><circle cx="50" cy="50" r="38" stroke="#3A3530" stroke-width="2" fill="none"/><circle cx="50" cy="50" r="28" stroke="#3A3530" stroke-width="2" fill="none"/><circle cx="50" cy="50" r="15" fill="#E8603C"/>'],
  drop: ["Капля", '<rect width="100" height="100" fill="#D8CFC0"/><path d="M50 18C70 18 82 36 80 56C78 76 62 84 48 82C30 80 18 66 20 50C22 32 34 18 50 18z" fill="#2B2A28"/>'],
  sunset: ["Закат", '<rect width="100" height="100" fill="#F0C14B"/><circle cx="50" cy="64" r="26" fill="#E8603C"/><rect y="64" width="100" height="36" fill="#7A2E3A"/>'],
  deck: ["Колода", '<rect width="100" height="100" fill="#3A6B5A"/><rect x="32" y="24" width="36" height="52" rx="7" fill="#D9543A" transform="rotate(10 50 50)"/><rect x="32" y="24" width="36" height="52" rx="7" fill="#F2ECE2" transform="rotate(-10 50 50)"/>'],
  wave: ["Эфир", '<rect width="100" height="100" fill="#2A1570"/><circle cx="34" cy="38" r="30" fill="#8F78FF" opacity=".8"/><circle cx="70" cy="66" r="30" fill="#FF5FA2" opacity=".75"/>'],
};
const avaSvg = k => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${AVATARS[k][1]}</svg>`)}`;
// the picture for the avatar right now, or null for the letter
function avaUrl() {
  const a = S.avatar;
  if (a === "photo") return store.get("avatarImg", null);
  return AVATARS[a] ? avaSvg(a) : null;
}
function paintAvatar() {
  const u = avaUrl(), el = $("#ava");
  el.style.backgroundImage = u ? `url("${u}")` : "";
  el.classList.toggle("pic", !!u);
}
// your own photo: cut to a square, 256 px, JPEG — small enough for local storage
function pickPhoto() {
  const inp = document.createElement("input");
  inp.type = "file"; inp.accept = "image/*";
  inp.onchange = () => {
    const f = inp.files?.[0]; if (!f) return;
    const img = new Image(), url = URL.createObjectURL(f);
    img.onload = () => {
      const c = document.createElement("canvas"), n = 256, m = Math.min(img.width, img.height);
      c.width = c.height = n;
      c.getContext("2d").drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, n, n);
      URL.revokeObjectURL(url);
      try { store.set("avatarImg", c.toDataURL("image/jpeg", 0.85)); S.avatar = "photo"; saveS(); paintAvatar(); redrawProfile(); }
      catch { toast("Фото не сохранилось"); }
    };
    img.onerror = () => toast("Не удалось открыть фото");
    img.src = url;
  };
  inp.click();
}
function redrawProfile() { const el = $("#accountsBody .prof"); if (el) el.outerHTML = profileHtml(); }
let profPick = false;
function profileHtml() {
  const who = acc.ya?.name || acc.sc?.name || acc.vk?.name || "HUM", u = avaUrl();
  const own = store.get("avatarImg", null), w = weekStats();
  const top = w.moods[0]?.s || STATIONS[0];
  const arts = w.artists.length ? w.artists.map(a => ({ id: a.id, name: a.n, cover: a.c })) : myArtists().slice(0, 5);
  const card = w.moods.length
    ? `<span class="wk-k">Настроение недели</span><span class="wk-t">${esc(top.t)}</span>
       <div class="wk-bars">${w.moods.map(m => `<div class="wk-bar"><span>${esc(m.s.t)}</span><i><b style="width:${Math.max(4, Math.round(m.p * 100))}%"></b></i></div>`).join("")}</div>`
    : `<span class="wk-k">Настроение недели</span><span class="wk-t">Пока тихо</span>
       <span class="wk-empty">Включи эфир на главной — здесь появится, что ты слушал чаще всего за 7 дней.</span>`;
  return `<div class="prof wk">
    <div class="wk-top">
      <button class="prof-ava sm" data-ava="toggle" aria-label="Сменить аватар" ${u ? `style="background-image:url('${u}')"` : ""}>${u ? "" : esc(who.trim()[0].toUpperCase())}</button>
      <div class="wk-who"><div class="prof-name">${esc(who)}</div><div class="wk-sub">Твоя неделя в HUM${w.total ? " · " + fmtDur(w.total) : ""}</div></div>
    </div>
    <div class="prof-pick" ${profPick ? "" : "hidden"}>
      ${Object.entries(AVATARS).map(([k, [name]]) => `<button class="${S.avatar === k ? "on" : ""}" data-ava="${k}" aria-label="Аватар ${name}" style="background-image:url('${avaSvg(k)}')"></button>`).join("")}
      ${own ? `<button class="${S.avatar === "photo" ? "on" : ""}" data-ava="photo" aria-label="Своё фото" style="background-image:url('${own}')"></button>` : ""}
      <button class="add" data-ava="upload" aria-label="Загрузить своё фото"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg></button>
      ${S.avatar ? `<button class="none" data-ava="none" aria-label="Буква вместо картинки">Аа</button>` : ""}
    </div>
    <div class="wk-deck"><i class="wk-under" style="background:${STATIONS[(STATIONS.indexOf(top) + 3) % STATIONS.length].bg}"></i>
      <div class="wk-card" style="--bg-c:${top.bg};--a:${top.a};--b:${top.b}"><i class="dk-l1"></i><i class="dk-l2"></i>${card}</div></div>
    ${arts.length ? `<div class="sr-h"><span>Топ артистов</span></div>
      <div class="wk-ars">${arts.map((a, i) => `<button class="wk-ar" ${a.id ? `data-artist="${esc(String(a.id))}"` : ""} data-name="${esc(a.name)}"><b>${i + 1}</b>
        <span class="cv" ${a.cover ? `style="background-image:url('${esc(a.cover)}')"` : ""}></span><span class="t">${esc(a.name)}</span>${a.id ? "<em>›</em>" : ""}</button>`).join("")}</div>` : ""}
    <div class="wk-go"><button data-go="likes" class="on">Любимое · ${lib.liked.length}</button><button data-go="search">Плейлисты</button><button data-go="look">Настройки</button></div>
    <div class="sr-h"><span>Аккаунты</span></div>
  </div>`;
}

// ---------- listening time today (for the profile)
const listen = Object.assign({ day: "", sec: 0 }, store.get("listen", {}));
const today = () => new Date().toDateString();
setInterval(() => {
  if (!playing()) return;
  if (listen.day !== today()) { listen.day = today(); listen.sec = 0; }
  listen.sec++;
  if (listen.sec % 15 === 0) store.set("listen", listen);
  weekTick();
}, 1000);

// ---------- the week (for «Неделя» in the profile): seconds per station and per artist, last 7 days, this phone only
const week = store.get("week", {});
const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);
function weekTick() {
  const t = cur(); if (!t) return;
  const d = (week[dayKey()] ??= { st: {}, ar: {} });
  const st = P.ctx !== "vibe" && STATIONS.find(s => stPlaying(s));
  const sk = st ? st.id : "other";
  d.st[sk] = (d.st[sk] || 0) + 1;
  for (const a of (t.artists?.length ? t.artists : [{ name: t.artist }])) {
    if (!a.name || a.name === "—") continue;
    const k = a.id || a.name, o = (d.ar[k] ??= { n: a.name, id: a.id || null, c: t.tiny || t.cover || null, s: 0 });
    o.s++; if (!o.c) o.c = t.tiny || t.cover || null;
  }
  if (Date.now() % 15000 < 1000) {
    const keep = new Set(Array.from({ length: 7 }, (_, i) => dayKey(new Date(Date.now() - i * 864e5))));
    for (const k of Object.keys(week)) if (!keep.has(k)) delete week[k];
    store.set("week", week);
  }
}
function weekStats() {
  const st = {}, ar = {};
  let total = 0;
  for (const d of Object.values(week)) {
    for (const [k, v] of Object.entries(d.st || {})) { st[k] = (st[k] || 0) + v; total += v; }
    for (const [k, o] of Object.entries(d.ar || {})) { const x = (ar[k] ??= { ...o, s: 0 }); x.s += o.s; if (!x.c) x.c = o.c; }
  }
  const moods = Object.entries(st).filter(([k]) => k !== "other").sort((a, b) => b[1] - a[1]);
  const stTotal = moods.reduce((n, [, v]) => n + v, 0);
  return {
    total,
    moods: moods.slice(0, 3).map(([k, v]) => ({ s: STATIONS.find(x => x.id === k), p: stTotal ? v / stTotal : 0 })).filter(m => m.s),
    artists: Object.values(ar).sort((a, b) => b.s - a.s).slice(0, 5),
  };
}
const fmtDur = s => s >= 3600 ? `${Math.floor(s / 3600)} ч ${Math.floor(s / 60) % 60} мин` : `${Math.floor(s / 60)} мин`;
function listenStats() {
  const s = listen.day === today() ? listen.sec : 0;
  return { today: s >= 3600 ? `${Math.floor(s / 3600)} ч ${Math.floor(s / 60) % 60} м` : `${Math.floor(s / 60)} мин` };
}

// ---------- «Где играть»: this phone, the system picker (AirPlay / cast) where the browser has one, HUM on the PC later
function openDevices() {
  const t = cur();
  const airplay = typeof audio.webkitShowPlaybackTargetPicker === "function";
  const cast = !airplay && "remote" in audio;
  $("#devicesBody").innerHTML = `
    <div class="dev-row"><span class="ico"><svg><use href="#i-phone"/></svg></span><div><div class="t">Этот телефон</div><div class="s">${t ? esc(t.title) + " — " + esc(t.artist) : "ничего не играет"}</div></div>${t ? `<span class="now">${playing() ? "играет" : "пауза"}</span>` : ""}</div>
    ${airplay || cast ? `<button class="dev-row" data-act="pick" style="width:100%;text-align:left"><span class="ico"><svg><use href="#i-cast"/></svg></span><div><div class="t">${airplay ? "AirPlay" : "Трансляция"}</div><div class="s">колонки, телевизор, другие устройства рядом</div></div><svg style="width:18px;height:18px;color:var(--muted)"><use href="#i-chev"/></svg></button>` : ""}
    <div class="dev-row soon"><span class="ico"><svg><use href="#i-pc"/></svg></span><div><div class="t">HUM на компьютере</div><div class="s">управлять музыкой на ПК с телефона</div></div><span class="tag">скоро</span></div>
    <p class="note">Bluetooth-наушники и колонки выбираются в настройках телефона, HUM играет туда, куда идёт звук системы.</p>`;
  openSheet($("#devices"));
}
$("#devicesBody").addEventListener("click", async e => {
  if (!e.target.closest("[data-act=pick]")) return;
  try {
    if (typeof audio.webkitShowPlaybackTargetPicker === "function") audio.webkitShowPlaybackTargetPicker();
    else await audio.remote.prompt();
  } catch (err) { toast(err?.name === "NotSupportedError" ? "Рядом нет устройств для трансляции" : "Трансляция недоступна"); }
});
$("#devicesBtn").addEventListener("click", openDevices);

// ---------- the capsule folds its tabs (and the header slides away) while you scroll down a page
(() => {
  const last = {};
  for (const p of TABS) {
    const el = $("#page-" + p);
    el.addEventListener("scroll", () => {
      if (S.tab !== p) return;
      const y = el.scrollTop, d = y - (last[p] ?? 0);
      if (d > 6 && y > 60 && cur()) document.body.classList.add("cap-min");
      else if (d < -6 || y < 30) document.body.classList.remove("cap-min");
      document.body.classList.toggle("scrolled", y > 4);
      last[p] = y;
    }, { passive: true });
  }
})();

// ---------- bottom sheets

let openSheetEl = null;
function openSheet(el) {
  restart(el, "stagger");
  if (openSheetEl && openSheetEl !== el) openSheetEl.hidden = true;
  openSheetEl = el;
  $("#scrim").hidden = false; $("#scrim").classList.remove("out");
  el.hidden = false; el.classList.remove("out");
}
function closeSheet() {
  const el = openSheetEl;
  if (!el) return;
  openSheetEl = null;
  el.classList.add("out"); $("#scrim").classList.add("out");
  setTimeout(() => { if (openSheetEl !== el) { el.hidden = true; $("#scrim").hidden = true; } }, 280);
}
$("#scrim").addEventListener("click", closeSheet);
document.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", closeSheet));
document.querySelectorAll(".bsheet").forEach(sh => {
  let y0 = null;
  sh.addEventListener("touchstart", e => { if (e.target.closest(".grab, .bs-head")) y0 = e.touches[0].clientY; }, { passive: true });
  sh.addEventListener("touchend", e => { if (y0 != null && e.changedTouches[0].clientY - y0 > 60) closeSheet(); y0 = null; }, { passive: true });
});

// ================================================================== UI: «Эфир» (home)

const DIV_LABEL = { favorite: "Знакомое", default: "Любое", discover: "Новое" };
const discs = i => "k" + (i % 10);

// ---------- colour of «Мой эфир»
// Resting: each mood has its own colours («Любое» is a rainbow). Playing: the colours come from the cover.
// A fixed accent from «Оформление» wins over both.
const MOOD_PAL = {
  mywave: ["#ff5a2a", "#ffd23f", "#45e0b0", "#58b2ff", "#b38cff"],
  active: ["#ffd23f", "#ff8a2a", "#ff2e63"],
  fun: ["#ffe14d", "#ff7ab6", "#ff4d8d"],
  calm: ["#45e0b0", "#2bb3d4", "#3a6df0"],
  sad: ["#b38cff", "#7b6cf6", "#3a4a9f"],
};
// mixes get covers that look like their names
const MIX_ART = { rain: "m-rain", party: "m-party", focus: "m-focus", drive: "m-drive", evening: "m-evening", dig: "m-dig", ru: "m-ru", popular: "m-hits",
  favorite: "m-fav", discover: "m-new", foreign: "m-world", instrumental: "m-inst", rusnew: "m-rusnew" };
const hexRgb3 = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const toHex = rgb => "#" + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
// three related colours around one: lighter, itself, and a hue-shifted deeper one
function triad([r, g, b]) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 510;
  let h = 0; const d = mx - mn;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  const s = d ? d / 255 / (1 - Math.abs(2 * l - 1) || 1) : 0;
  const hsl = (H, S, L) => { const c = (1 - Math.abs(2 * L - 1)) * S, x = c * (1 - Math.abs((H / 60) % 2 - 1)), m = L - c / 2;
    const [a, bb, cc] = H < 60 ? [c, x, 0] : H < 120 ? [x, c, 0] : H < 180 ? [0, c, x] : H < 240 ? [0, x, c] : H < 300 ? [x, 0, c] : [c, 0, x];
    return toHex([(a + m) * 255, (bb + m) * 255, (cc + m) * 255]); };
  const S2 = Math.max(0.55, Math.min(1, s));
  return [hsl((h + 25) % 360, S2, 0.72), hsl(h, S2, 0.6), hsl((h + 320) % 360, S2, 0.45)];
}
let homeMood = "mywave";
function homePalette() {
  const fixed = accentRgb();
  if (fixed && S.look.accent !== "mono") return triad(fixed);
  const playingHere = isWave() && P.ctxSrc === S.source && cur() && playing();
  if (playingHere || S.look.accent === "cover") return triad(viz.target.map(Math.round));
  if (P.ctx === "mix" && MOOD_PAL[P.mix] && P.ctxSrc === S.source) return MOOD_PAL[P.mix];
  return MOOD_PAL[homeMood] || MOOD_PAL.mywave;
}
// paints the aurora, the play button and the chips; the ring reads the same palette every frame
let homePal = MOOD_PAL.mywave;
function paintHome() {
  const hero = $(".hero");
  if (!hero) return;
  homePal = homePalette();
  const p = homePal;
  hero.style.setProperty("--h1", p[0]);
  hero.style.setProperty("--h2", p[Math.floor(p.length / 2)]);
  hero.style.setProperty("--h3", p[p.length - 1]);
  const play = $("#heroPlay");
  if (play) play.style.background = "";
  // at rest the chosen mood stays underlined
  const restingHere = !(isWave() && P.ctxSrc === S.source && cur());
  if (restingHere) document.querySelectorAll("#page-wave .moodtabs .chip").forEach(c => c.classList.toggle("on", c.dataset.mood === homeMood));
  document.querySelectorAll("#page-wave .chips .chip[data-mood]").forEach(c => {
    const mp = MOOD_PAL[c.dataset.mood];
    c.style.background = c.classList.contains("on") ? `linear-gradient(135deg, ${mp[0]}, ${mp[mp.length - 1]})` : "";
    c.style.color = c.classList.contains("on") ? "#111" : "";
  });
}

function heroSub() {
  const src = S.source;
  const mine = isWave() && P.ctxSrc === src && cur();
  if (P.busy && P.ctxSrc === src && isWave()) return "Подбираю…";
  if (mine) return P.title;
  if (src === "ya") return `Яндекс · ${DIV_LABEL[S.diversity] || "Любое"}`;
  if (src === "vk") return "ВК Музыка · рекомендации для вас";
  const g = SC_GENRES.find(x => x[0] === S.scGenre)?.[1];
  return `SoundCloud · ${S.scGenre ? g : SC_BASES.find(x => x[0] === S.scBase)?.[1]}`;
}

function renderHome() {
  const el = $("#page-wave");
  const src = S.source;
  const connected = has(src);
  // v24: with Яндекс connected the home is the deck of stations
  if (src === "ya" && connected) { if (skin() === "term") renderTuner(el); else renderDeck(el); return; }
  el.classList.remove("deckmode");
  const moodTabs = src === "ya" && connected
    ? `<div class="moodtabs">${[["mywave", "Любое"], ...MIXES.filter(m => m.group === "Настроение" && m.id !== "custom").map(m => [m.id, m.title])]
        .map(([id, t]) => `<button class="chip" data-mood="${id}" data-act="${id === "mywave" ? "mywave" : "mix"}" data-v="${id}">${t}</button>`).join("")}</div>` : "";
  let h = `<div class="hero neb">
      <div class="srcs">${["ya", "sc", "vk"].map(v => `<button data-act="src" data-v="${v}" class="${src === v ? "on" : ""}">${{ ya: "Яндекс", sc: "SoundCloud", vk: "ВК" }[v]}</button>`).join("")}</div>
      <button class="ib tune" data-act="tune" aria-label="Настройки эфира"><svg><use href="#i-tune"/></svg></button>
      <div class="htext"><div class="kick">${SRC_NAME[src]} · эфир</div><div class="name">Мой эфир</div><div class="sub" id="heroSub"></div>${moodTabs}</div>
      <button class="hero-play" id="heroPlay" data-act="mywave" aria-label="Мой эфир"><svg><use href="#i-play"/></svg></button>
    </div>`;

  if (!connected) {
    h += src === "vk" ? `<div class="card"><div class="t">ВК Музыка не подключена</div>
      <div class="muted" style="margin-top:4px">Войдите в ВК в «Аккаунтах». Это экспериментально: ВК может в любой момент закрыть доступ.</div>
      <button class="btn" data-act="accounts">Войти в ВК</button></div>` : `<div class="card"><div class="t">${src === "ya" ? "Яндекс не подключён" : "SoundCloud не подключён"}</div>
      <div class="muted" style="margin-top:4px">${src === "ya" ? "Войдите в свой Яндекс прямо с телефона: HUM даст код для страницы ya.ru/device." : isAndroid ? "Войдите на сайте SoundCloud прямо в HUM — вход подхватится сам." : "Войдите через «Профиль»: там есть способ без компьютера."}</div>
      <button class="btn" data-act="login-${src}">Войти в ${src === "ya" ? "Яндекс" : "SoundCloud"}</button>
      <details style="margin-top:12px"><summary class="muted">Есть код с компьютера</summary>
      <div class="codebox"><input class="field" id="homeCode" placeholder="КОД" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="btn" data-act="code">Войти</button></div></details></div>`;
    el.innerHTML = h;
    updateHome();
    return;
  }

  if (src === "ya") {
    const moods = [["mywave", "Любое"], ...MIXES.filter(m => m.group === "Настроение" && m.id !== "custom").map(m => [m.id, m.title])];

    const mixes = [...MIXES.filter(m => m.group !== "Настроение").map(m => ({ act: "mix", v: m.id, t: m.title })),
      ...lib.activities.map((a, i) => ({ act: "activity", v: String(i), t: a.name }))];
    h += `<div class="h">Миксы <small>${mixes.length}</small></div><div class="mixes">${mixes.map((m, i) =>
      `<button class="mix" data-act="${m.act}" data-v="${esc(m.v)}"><span class="disc ${MIX_ART[m.v] || discs(i)}"></span><span>${esc(m.t)}</span></button>`).join("")}</div>`;
  } else if (src === "vk") {
    h += `<div class="chips row1"><button class="chip" data-act="mywave" data-v="mywave">Рекомендации</button></div>`;
  } else {
    h += `<div class="chips row1">${SC_GENRES.map(([v, t], i) => `<button class="chip" data-act="scgenre-go" data-v="${i}">${esc(t)}</button>`).join("")}</div>`;
    h += `<div class="h">Основа эфира</div><div class="mixes">${SC_BASES.map(([v, t], i) =>
      `<button class="mix" data-act="scbase-go" data-v="${v}"><span class="disc ${discs(i + 3)}"></span><span>${t}</span></button>`).join("")}</div>`;
  }
  h += `<div class="h">Недавние лайки <button class="more" data-act="alllikes">Все</button></div><div class="rows" id="recentRows"></div>`;
  el.innerHTML = h;
  renderRecent();
  updateHome();
}

// cheap: only flips classes and text, so the hero canvas and scroll position survive
function updateHome() {
  if ($("#dkStage")) updateDeck();
  if ($("#tnName")) updateTuner();
  const sub = $("#heroSub");
  if (!sub) return;
  queueMicrotask(paintHome);
  const src = S.source;
  const mine = isWave() && P.ctxSrc === src && cur();
  sub.textContent = heroSub();
  const play = $("#heroPlay");
  setIcon(play, mine && playing() ? "pause" : "play");
  play.classList.toggle("busy", P.busy && isWave() && P.ctxSrc === src);
  document.querySelectorAll("#page-wave [data-act]").forEach(b => {
    const a = b.dataset.act, v = b.dataset.v;
    const on = a === "mywave" && b.classList.contains("chip") ? P.ctx === "mywave" && P.ctxSrc === "ya"
      : a === "mix" ? P.ctx === "mix" && P.mix === v
      : a === "activity" ? P.ctx === "mix" && P.mix === "act:" + lib.activities[+v]?.seed
      : a === "scgenre-go" ? (SC_GENRES[+v][0] === S.scGenre)
      : a === "scbase-go" ? S.scBase === v && !S.scGenre : null;
    if (on !== null) b.classList.toggle("on", !!on);
  });
}

function renderRecent() {
  // the deck cards show the latest liked covers: fill them in once the likes arrive
  const covers = lib.liked.slice(0, 3).map(t => t.cover ? `<b style="background-image:url('${esc(t.cover)}')"></b>` : "").join("");
  document.querySelectorAll("#dkStage .dk-covers").forEach(c => { if (c.innerHTML !== covers) c.innerHTML = covers; });
  const box = $("#recentRows");
  if (!box) return;
  lists.recent = lib.liked.slice(0, 6);
  box.innerHTML = lib.loading && !lib.liked.length ? skeleton(4)
    : !lists.recent.length ? `<div class="empty">Лайков пока нет</div>`
    : lists.recent.map(t => rowHtml(t, "recent")).join("");
}

$("#page-wave").addEventListener("click", e => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const v = b.dataset.v;
  switch (b.dataset.act) {
    case "src": if (S.source !== v) { S.source = v; saveS(); renderHome(); buildSearch(); } break;
    case "tune": openTune(); break;
    case "accounts": openAccounts(); break;
    case "login-ya": openAccounts(); yaLogin(); break;
    case "login-sc": if (isAndroid) scLogin(); else { scHelp = true; openAccounts(); } break;
    case "mywave": if (b.classList.contains("chip")) homeMood = "mywave"; restart($(".hero"), "burst"); unlock(); if (P.ctx === "mywave" && P.ctxSrc === S.source && cur()) toggle(); else if (isWave() && P.ctxSrc === S.source && cur() && b.id === "heroPlay") toggle(); else playMyWave(S.source); break;
    case "mix": if (MOOD_PAL[v]) homeMood = v; unlock(); playMix(v); break;
    case "activity": unlock(); playActivity(lib.activities[+v]); break;
    case "scgenre-go": unlock(); S.scGenre = SC_GENRES[+v][0]; saveS(); startScWave("mywave", "Мой эфир"); updateHome(); break;
    case "scbase-go": unlock(); S.scBase = v; S.scGenre = null; saveS(); startScWave("mywave", "Мой эфир"); updateHome(); break;
    case "alllikes": showTab("likes"); break;
    case "code": submitCode($("#homeCode")); break;
  }
});
$("#page-wave").addEventListener("click", e => { if (e.target.closest("#recentRows")) onRowsClick(e); });

// ---------- wave settings sheet

function openTune() { renderTune(); openSheet($("#tune")); }

function renderTune() {
  const el = $("#tuneBody");
  if (S.source === "vk") { el.innerHTML = `<p class="note">У ВК Музыки нет настроек эфира: он играет рекомендации ВК для вас. «Эфир по вайбу» в плеере подбирает похожее на конкретный трек.</p>`; return; }
  if (S.source === "ya") {
    const active = P.ctx === "mix" && P.mix === "custom";
    el.innerHTML = `<div class="cap">Своё настроение <span style="text-transform:none;letter-spacing:0;font-weight:400">— тяните точку</span></div>
      <div class="pad" id="pad">${padSvg(active)}</div>
      <div class="cap">Характер</div>
      <div class="seg">${[["favorite", "Знакомое"], ["default", "Любое"], ["discover", "Новое"]].map(([v, t]) =>
        `<button data-act="div" data-v="${v}" class="${S.diversity === v ? "on" : ""}">${t}</button>`).join("")}</div>
      <p class="note">Отпустите точку — заиграет микс «Свой» с этим настроением и характером. Характер применяется и к нему.</p>`;
    wirePad();
  } else {
    el.innerHTML = `<div class="cap">Основа</div><div class="chips">${SC_BASES.map(([v, t]) =>
        `<button class="chip ${S.scBase === v ? "on" : ""}" data-act="scbase" data-v="${v}">${t}</button>`).join("")}</div>
      <div class="cap">Жанр и вайб</div><div class="chips">${SC_GENRES.map(([v, t], i) =>
        `<button class="chip ${S.scGenre === v ? "on" : ""}" data-act="scgenre" data-v="${i}">${esc(t)}</button>`).join("")}</div>
      <div class="cap">Ещё</div><div class="chips">${[["scNoSets", "Без длинных сетов"], ["scOnlyNew", "Только незнакомое"], ["scFresh", "Свежее, за год"]].map(([k, t]) =>
        `<button class="chip check ${S[k] ? "on" : ""}" data-act="scflag" data-v="${k}">${t}</button>`).join("")}</div>
      <p class="note">Если эфир SoundCloud уже играет, фильтры применяются сразу.</p>`;
  }
}

$("#tuneBody").addEventListener("click", e => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const v = b.dataset.v;
  switch (b.dataset.act) {
    case "div": S.diversity = v; saveS(); if (P.ctx === "mix" && P.mix === "custom") playMix("custom"); break;
    case "scbase": S.scBase = v; scChanged(); break;
    case "scgenre": S.scGenre = SC_GENRES[+v][0]; scChanged(); break;
    case "scflag": S[v] = !S[v]; scChanged(); break;
  }
  renderTune(); updateHome();
});
function scChanged() {
  saveS();
  if (P.ctx === "mywave" && P.ctxSrc === "sc") startScWave("mywave", "Мой эфир");
}

// mood pad: drag the point; x = sad → happy, y = quiet → energetic
function padSvg(active) {
  const W = 340, H = 150, L = 36, B = 22, T = 6;
  const aw = W - L - 2, ah = H - T - B - 4;
  const px = L + aw * S.padX, py = T + ah * (1 - S.padY);
  const sx = L, sy = T + ah * 0.78, ex = L + aw, ey = T + ah * (1 - (0.35 + S.padY * 0.3));
  const c = `M${sx},${sy} C${sx + (px - sx) * .55},${sy} ${px - (px - sx) * .45},${py} ${px},${py} C${px + (ex - px) * .45},${py} ${ex - (ex - px) * .55},${ey} ${ex},${ey}`;
  const col = active ? "#f2f2f2" : "#8a8a8a";
  let grid = "";
  for (let i = 0; i <= 4; i++) { const x = L + aw * i / 4; grid += `<line x1="${x}" y1="${T}" x2="${x}" y2="${T + ah}"/>`; }
  for (let i = 0; i <= 2; i++) { const y = T + ah * i / 2; grid += `<line x1="${L}" y1="${y}" x2="${L + aw}" y2="${y}"/>`; }
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <g stroke="#2a2a2a" stroke-dasharray="3 4" vector-effect="non-scaling-stroke">${grid}</g>
    <path d="${c} L${ex},${T + ah} L${sx},${T + ah} Z" fill="rgba(242,242,242,${active ? .1 : .05})"/>
    <path d="${c}" fill="none" stroke="${col}" stroke-width="2" vector-effect="non-scaling-stroke"/>
    ${active ? `<circle cx="${px}" cy="${py}" r="14" fill="none" stroke="rgba(242,242,242,.25)" vector-effect="non-scaling-stroke"/>` : ""}
    <circle cx="${px}" cy="${py}" r="7.5" fill="${col}"/>
    <g fill="#8a8a8a" font-size="10.5" font-family="-apple-system,system-ui">
      <text x="0" y="${T + 9}">бодро</text><text x="0" y="${T + ah}">тихо</text>
      <text x="${L}" y="${H - 2}">грустно</text><text x="${L + aw / 2}" y="${H - 2}" text-anchor="middle">спокойно</text><text x="${L + aw}" y="${H - 2}" text-anchor="end">весело</text>
    </g></svg>`;
}

function wirePad() {
  const pad = $("#pad");
  if (!pad) return;
  const W = 340, H = 150, L = 36, B = 22, T = 6, aw = W - L - 2, ah = H - T - B - 4;
  let dragging = false;
  const move = e => {
    const r = pad.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * W, y = (e.clientY - r.top) / r.height * H;
    S.padX = Math.min(1, Math.max(0, (x - L) / aw));
    S.padY = Math.min(1, Math.max(0, 1 - (y - T) / ah));
    pad.innerHTML = padSvg(true);
  };
  pad.addEventListener("pointerdown", e => { dragging = true; pad.setPointerCapture(e.pointerId); move(e); });
  pad.addEventListener("pointermove", e => { if (dragging) move(e); });
  pad.addEventListener("pointerup", () => { if (!dragging) return; dragging = false; saveS(); unlock(); playMix("custom"); });
  pad.addEventListener("pointercancel", () => { dragging = false; renderTune(); });
}

// ================================================================== UI: track rows (likes + search)

const lists = { likes: [], search: [], recent: [], arpop: [], arall: [] };

function rowHtml(t, list, i = -1) {
  const liked = isLiked(t), c = cur();
  return `<div class="row ${c && c.key === t.key ? "cur" : ""}${OFF.keys.has(t.key) ? " saved" : ""}${i >= 0 && i < 14 ? " in" : ""}" ${i >= 0 && i < 14 ? `style="animation-delay:${i * 28}ms"` : ""} data-act="play" data-list="${list}" data-key="${esc(t.key)}">
    <div class="cover row-c" ${coverStyle(t.cover)}>${c && c.key === t.key ? '<span class="eq"><i></i><i></i><i></i></span>' : ""}</div>
    <div class="meta"><div class="t">${esc(t.title)}</div><div class="s"><span class="tag">${SRC_TAG[t.src]}</span><span>${esc(t.artist)}</span></div></div>
    <div class="d">${fmt(t.dur)}</div>
    <button class="heart ${liked ? "on" : ""}" data-act="like" data-key="${esc(t.key)}" aria-label="Нравится"><svg><use href="#i-heart${liked ? "-fill" : ""}"/></svg></button></div>`;
}

function onRowsClick(e) {
  const b = e.target.closest("[data-act]");
  if (!b || (b.dataset.act !== "like" && b.dataset.act !== "play")) return;
  const all = [...lists.likes, ...lists.search, ...lists.recent, ...lists.arpop, ...lists.arall, ...P.queue, ...lib.liked];
  const t = all.find(x => x.key === b.dataset.key);
  if (!t) return;
  if (b.dataset.act === "like") { e.stopPropagation(); toggleLike(t); return; }
  unlock();
  if (cur()?.key === t.key) return toggle();
  const name = b.dataset.list;
  if (name === "arpop" || name === "arall") { const l = [...lists.arpop, ...lists.arall]; return playList(l, l.indexOf(t), AR.pl ? "playlist" : "artist", AR.name); }
  const list = name === "recent" ? lib.liked : lists[name];
  playList(list, list.indexOf(t), name === "search" ? "search" : "likes", name === "search" ? "Поиск" : "Любимое");
}

function markCurrent() {
  const c = cur();
  document.querySelectorAll(".row.cur").forEach(r => { r.classList.remove("cur"); r.querySelector(".eq")?.remove(); });
  if (!c) return;
  document.querySelectorAll(`.row[data-key="${CSS.escape(c.key)}"]`).forEach(r => {
    r.classList.add("cur");
    r.querySelector(".cover")?.insertAdjacentHTML("beforeend", '<span class="eq"><i></i><i></i><i></i></span>');
  });
}

// ================================================================== UI: «Любимое»

let likesFilter = null, likesQuery = "", likesDirty = true, likesTimer;

function buildLikes() {
  const el = $("#page-likes");
  el.innerHTML = `<div class="phead"><div class="kick">Ваша музыка</div><div class="ptitle">Любимое</div><div class="psub" id="likesCount"></div>
      <div class="psub off" id="likesOff"></div>
      <div class="pacts"><button class="glassbtn" id="likesSave" aria-label="Загрузить всё на телефон"><svg viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <button class="glassbtn" id="likesShuffle" aria-label="Перемешать"><svg><use href="#i-shuffle"/></svg></button>
      <button class="glassbtn big" id="likesPlay" aria-label="Слушать"><svg><use href="#i-play"/></svg></button></div></div>
    <div class="moodtabs" id="likesFilters"></div>
    <div class="search glass"><svg><use href="#i-search"/></svg><input id="likesQ" type="search" placeholder="Поиск в любимом" autocomplete="off"></div>
    <div class="rows" id="likesRows"></div>`;
  $("#likesQ").addEventListener("input", e => { likesQuery = e.target.value.trim().toLowerCase(); renderLikesList(); });
  $("#likesFilters").addEventListener("click", e => { const b = e.target.closest("[data-v]"); if (!b) return; likesFilter = b.dataset.v || null; renderLikesList(true); });
  $("#likesRows").addEventListener("click", onRowsClick);
  $("#likesPlay").addEventListener("click", () => { unlock(); playList(lists.likes, 0, "likes", "Любимое"); });
  $("#likesSave").addEventListener("click", offAll);
  $("#likesShuffle").addEventListener("click", () => { unlock(); playList(shuffle(lists.likes), 0, "likes", "Любимое · вперемешку"); });
  renderLikesList();
}

function renderLikesList(animate = false) {
  const rows = $("#likesRows");
  if (!rows) return;
  likesDirty = false;
  const n = s => lib.liked.filter(t => t.src === s).length;
  $("#likesCount").textContent = `${lib.liked.length} ${plural(lib.liked.length)}${lib.offline ? " · без сети" : ""}`;
  offProgress();
  $("#likesFilters").innerHTML = [["", "Все"], ...["ya", "sc", "vk"].filter(has).map(x => [x, `${SRC_NAME[x]} · ${n(x)}`])]
    .map(([v, t]) => `<button class="chip ${(likesFilter || "") === v ? "on" : ""}" data-v="${v}">${t}</button>`).join("");
  lists.likes = lib.liked.filter(t => (!likesFilter || t.src === likesFilter) &&
    (!likesQuery || t.title.toLowerCase().includes(likesQuery) || t.artist.toLowerCase().includes(likesQuery)));
  rows.innerHTML = !has("ya") && !has("sc") && !has("vk") ? `<div class="empty">Подключите Яндекс или SoundCloud — лайки из обоих сервисов соберутся здесь.</div>`
    : lib.loading && !lib.liked.length ? skeleton(8)
    : !lists.likes.length ? `<div class="empty">${likesQuery ? "Ничего не нашлось" : "Пока пусто"}</div>`
    : null;
  // null above = there are rows to show: the first screen now, the rest in small chunks
  if (!rows.innerHTML) chunked(rows, lists.likes, (t, i) => rowHtml(t, "likes", animate ? i : -1));
}

const skeleton = n => Array.from({ length: n }, (_, i) => `<div class="row skel" style="animation-delay:${i * 60}ms"><div class="cover row-c"></div><div class="meta"><div class="sk w1"></div><div class="sk w2"></div></div></div>`).join("");

let chunkJob = 0;
function chunked(el, list, html) {
  const job = ++chunkJob;
  el.innerHTML = list.slice(0, 40).map(html).join("");
  let i = 40;
  const step = () => {
    if (job !== chunkJob || i >= list.length) return;
    el.insertAdjacentHTML("beforeend", list.slice(i, i + 120).map((t, k) => html(t, -1 - k)).join(""));
    i += 120;
    setTimeout(step, 30);
  };
  setTimeout(step, 60);
}

// ================================================================== UI: «Поиск»

let searchTimer, searchReq = 0;

// ---- what the empty search screen shows (like the Android app): recent searches, your artists,
// your Yandex playlists and genre tiles that start an endless stream of that genre
const GENRES = [
  ["Русский рэп", "genre:rusrap", "#E5383B", "#3A0B12"], ["Рэп", "genre:foreignrap", "#FFB43D", "#4A2508"],
  ["Электроника", "genre:electronics", "#45E0B0", "#08302C"], ["Поп", "genre:pop", "#FF5CA8", "#4A0E30"],
  ["Рок", "genre:rock", "#9FB4C8", "#1B2430"], ["Инди", "genre:indie", "#C8F53C", "#1F3A0C"],
  ["Альтернатива", "genre:alternative", "#8F78FF", "#1C1250"], ["Танцевальная", "genre:dance", "#5BD6FF", "#0B2A52"],
  ["R&B", "genre:rnb", "#FF8A5B", "#4A1A14"], ["Метал", "genre:metal", "#B0B0B8", "#141418"],
  ["Джаз", "genre:jazz", "#FFCF7A", "#3A2208"], ["Саундтреки", "genre:soundtrack", "#7FD1FF", "#102A44"],
];
const SR = { genres: null, playlists: null, artists: [], pls: [] };
const shist = () => store.get("shist", []);
function saveQuery(q) { q = (q || "").trim(); if (q.length < 2) return; store.set("shist", [q, ...shist().filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 10)); }
const yaImg = (uri, size = 200) => uri ? "https://" + uri.replace("%%", `${size}x${size}`) : null;
const plCover = p => yaImg(p?.cover?.uri || p?.cover?.itemsUri?.[0] || p?.ogImage);

async function loadGenres() {
  if (SR.genres || !acc.ya) return;
  try {
    const arr = await ya("rotor/stations/list?language=ru");
    const l = (arr || []).map(x => x.station).filter(st => st?.id?.type === "genre" && !st.parentId).slice(0, 16).map((st, i) => {
      const seed = "genre:" + st.id.tag, look = GENRES.find(g => g[1] === seed) || GENRES[i % GENRES.length];
      const name = (st.name || st.id.tag); return [name[0].toUpperCase() + name.slice(1), seed, look[2], look[3]];
    });
    if (l.length) { SR.genres = l; if (!$("#searchQ")?.value.trim()) renderSearchHome(); }
  } catch {}
}
async function loadMyPlaylists() {
  if (SR.playlists || !acc.ya?.uid) return;
  try {
    const l = await ya(`users/${acc.ya.uid}/playlists/list`);
    SR.playlists = (l || []).filter(p => p.kind != null);
    if (!$("#searchQ")?.value.trim()) renderSearchHome();
  } catch {}
}
function myArtists() {
  const m = new Map();
  for (const t of lib.liked) for (const a of (t.artists?.length ? t.artists : (t.artist || "").split(", ").filter(x => x && x !== "—").map(name => ({ name })))) {
    const k = a.id || a.name, o = m.get(k) || { ...a, n: 0, cover: t.tiny || t.cover };
    o.n++; m.set(k, o);
  }
  return [...m.values()].sort((x, y) => y.n - x.n).slice(0, 14);
}
const plCard = p => `<button class="sr-pl" data-pl="${esc(String(p.owner?.uid ?? p.uid))}:${esc(String(p.kind))}" data-title="${esc(p.title || "")}">
  <span class="cv" ${plCover(p) ? `style="background-image:url('${esc(plCover(p))}')"` : ""}></span><span class="t">${esc(p.title || "Плейлист")}</span><span class="s">${p.trackCount ?? 0} ${plural(p.trackCount ?? 0)}</span></button>`;
const arCirc = a => `<button class="sr-ar" ${a.id ? `data-artist="${esc(String(a.id))}"` : `data-q="${esc(a.name)}"`} data-name="${esc(a.name)}">
  <span class="cv" ${a.cover ? `style="background-image:url('${esc(a.cover)}')"` : ""}>${a.cover ? "" : esc((a.name || "?").trim()[0].toUpperCase())}</span><span class="t">${esc(a.name)}</span></button>`;

function renderSearchHome() {
  const el = $("#searchHome");
  if (!el) return;
  const h = shist(), ars = myArtists(), ya = S.source === "ya";
  const genres = SR.genres || GENRES;
  el.innerHTML = `
    ${h.length ? `<div class="sr-h"><span>Недавно искали</span><button data-act="clear-h">Очистить</button></div>
      <div class="sr-chips">${h.map(q => `<span class="sr-chip"><button data-q="${esc(q)}">${esc(q)}</button><button class="x" data-rmq="${esc(q)}" aria-label="Убрать">×</button></span>`).join("")}</div>` : ""}
    ${ars.length ? `<div class="sr-h"><span>Твои артисты</span></div><div class="sr-row">${ars.map(arCirc).join("")}</div>` : ""}
    ${ya && SR.playlists?.length ? `<div class="sr-h"><span>Твои плейлисты</span></div><div class="sr-row">${SR.playlists.map(plCard).join("")}</div>` : ""}
    ${ya ? `<div class="sr-h"><span>Жанры · эфир по жанру</span></div>
      <div class="sr-genres">${genres.map(([t, seed, a, b]) => `<button class="sr-g" data-genre="${seed}" data-title="${esc(t)}" style="--a:${a};--b:${b}"><i></i><span>${esc(t)}</span></button>`).join("")}</div>` : ""}`;
}

function buildSearch() {
  const el = $("#page-search");
  const q = $("#searchQ")?.value || "";
  el.innerHTML = `<div class="phead"><div class="kick">Яндекс · SoundCloud · ВК</div><div class="ptitle">Поиск</div><div class="psub">Песни, исполнители и плейлисты</div></div>
    <div class="seg moodtabs">${["ya", "sc", "vk"].map(v => `<button data-v="${v}" class="${S.source === v ? "on" : ""}">${{ ya: "Яндекс", sc: "SoundCloud", vk: "ВК" }[v]}</button>`).join("")}</div>
    <div class="search glass"><svg><use href="#i-search"/></svg><input id="searchQ" type="search" placeholder="Трек, артист, плейлист…" autocomplete="off" enterkeyhint="search"></div>
    <div id="searchHome"></div>
    <div class="muted" id="searchStatus" style="margin:12px 2px 0"></div>
    <div id="srArtists"></div><div id="srPlaylists"></div>
    <div class="rows" id="searchRows"></div>`;
  const input = $("#searchQ");
  input.value = q;
  input.addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 420); if (!input.value.trim()) runSearch(); });
  input.addEventListener("keydown", e => { if (e.key === "Enter") { input.blur(); saveQuery(input.value); runSearch(); } });
  el.querySelector(".seg").addEventListener("click", e => { const b = e.target.closest("[data-v]"); if (!b) return; S.source = b.dataset.v; saveS(); buildSearch(); renderHome(); runSearch(); });
  $("#searchRows").addEventListener("click", e => { if (e.target.closest('[data-act="play"]')) saveQuery($("#searchQ").value); onRowsClick(e); });
  el.addEventListener("click", onSearchClick);
  if (!has(S.source)) $("#searchStatus").textContent = SRC_NAME[S.source] + " — не подключено, откройте «Аккаунты»";
  else if (lists.search.length && q) $("#searchRows").innerHTML = lists.search.map(t => rowHtml(t, "search")).join("");
  $("#searchHome").hidden = !!q.trim();
  renderSearchHome();
  if (S.source === "ya") { loadGenres(); loadMyPlaylists(); }
}

function onSearchClick(e) {
  const q = e.target.closest("[data-q]"), rm = e.target.closest("[data-rmq]"), ar = e.target.closest("[data-artist]");
  const pl = e.target.closest("[data-pl]"), g = e.target.closest("[data-genre]");
  if (e.target.closest('[data-act="clear-h"]')) { store.set("shist", []); renderSearchHome(); return; }
  if (rm) { store.set("shist", shist().filter(x => x !== rm.dataset.rmq)); renderSearchHome(); return; }
  if (ar) { saveQuery($("#searchQ").value); openArtist(ar.dataset.artist, ar.dataset.name || ar.textContent.trim()); return; }
  if (pl) { saveQuery($("#searchQ").value); const [uid, kind] = pl.dataset.pl.split(":"); openPlaylist(uid, kind, pl.dataset.title); return; }
  if (g) { if (!acc.ya) { openAccounts(); return; } unlock(); startYaWave([g.dataset.genre], "mix", g.dataset.genre, "Жанр · " + g.dataset.title); return; }
  if (q && !q.closest("#searchRows")) { $("#searchQ").value = q.dataset.q; runSearch(); }
}

async function runSearch() {
  const q = $("#searchQ").value.trim(), src = S.source, req = ++searchReq;
  const status = $("#searchStatus"), rows = $("#searchRows");
  $("#searchHome").hidden = !!q;
  if (!q) { rows.innerHTML = ""; status.textContent = ""; $("#srArtists").innerHTML = ""; $("#srPlaylists").innerHTML = ""; renderSearchHome(); return; }
  if (q.length < 2 || !has(src)) return;
  status.textContent = "Ищу…";
  try {
    let list, artists = [], pls = [];
    if (src === "vk") list = ((await vk("audio.search", { q, count: 60, auto_complete: 1 }))?.items || []).map(vkTrack).filter(Boolean);
    else if (src === "ya") {
      const r = await ya(`search?text=${encodeURIComponent(q)}&type=all&page=0&nocorrect=false`);
      list = (r?.tracks?.results || []).map(yaTrack).filter(Boolean);
      artists = (r?.artists?.results || []).slice(0, 12).map(a => ({ id: String(a.id), name: a.name, cover: yaImg(a.cover?.uri) }));
      pls = (r?.playlists?.results || []).slice(0, 12);
    }
    else list = ((await sc(`search/tracks?q=${encodeURIComponent(q)}&limit=40`)).collection || []).map(scTrack).filter(Boolean);
    if (req !== searchReq) return;
    lists.search = list;
    status.textContent = list.length || artists.length ? `${SRC_NAME[src]} · ${list.length} ${plural(list.length)}` : "Ничего не нашлось";
    $("#srArtists").innerHTML = artists.length ? `<div class="sr-h"><span>Артисты</span></div><div class="sr-row">${artists.map(arCirc).join("")}</div>` : "";
    $("#srPlaylists").innerHTML = pls.length ? `<div class="sr-h"><span>Плейлисты</span></div><div class="sr-row">${pls.map(plCard).join("")}</div>` : "";
    rows.innerHTML = (list.length && (artists.length || pls.length) ? `<div class="sr-h"><span>Треки</span></div>` : "") + list.map((t, i) => rowHtml(t, "search", i)).join("");
  } catch (e) { if (req === searchReq) status.textContent = "Поиск не удался: " + e.message; }
}

// ================================================================== UI: player (mini + full screen)

const pl = $("#player");
let shownKey = null, coverFront = "A";

// the card is the colour of the station that plays, else of the cover
function paintCard() {
  const card = $("#plCard"), t = cur();
  if (!card || !t) return;
  const st = P.ctx !== "vibe" && STATIONS.find(s => stPlaying(s));
  let bg, a, b;
  if (st) { bg = st.bg; a = st.a; b = st.b; }
  else {
    const c = viz.target;
    bg = toHex(c.map(v => v * 0.45)); a = toHex(c.map(v => Math.min(255, v * 1.1 + 20))); b = toHex([c[2] * 0.8 + 30, c[0] * 0.5, c[1] * 0.7 + 20]);
  }
  const k = bg + a + b;
  if (card._k === k) return;
  card._k = k;
  for (const el of [card, $("#plDeck")]) { el.style.setProperty("--pc-bg", bg); el.style.setProperty("--pc-a", a); el.style.setProperty("--pc-b", b); }
}
function renderPlayer() {
  paintAccent();
  document.body.classList.toggle("is-playing", playing());
  const t = cur();
  $("#mini").hidden = !t;
  if (!t) return;
  const icon = playing() ? "pause" : "play";
  $("#miniCover").style.backgroundImage = t.cover ? `url('${t.cover}')` : "";
  $("#miniTitle").textContent = t.title;
  $("#miniSub").textContent = P.busy && !playing() ? "Загружаю…" : t.artist;
  setIcon($("#miniPlay"), icon);

  if (shownKey !== t.key) {
    shownKey = t.key;
    // crossfade the cover, the glow behind the glass and the titles
    const front = coverFront === "A" ? $("#cvA") : $("#cvB"), back = coverFront === "A" ? $("#cvB") : $("#cvA");
    back.style.backgroundImage = t.big ? `url('${t.big}')` : "";
    back.classList.remove("hide"); front.classList.add("hide");
    coverFront = coverFront === "A" ? "B" : "A";
    for (const g of [$("#glow1"), $("#glow2")]) g.style.backgroundImage = t.cover ? `url('${t.cover}')` : "";
    const ti = $("#plTitles"); ti.classList.remove("swap"); void ti.offsetWidth; ti.classList.add("swap");
    restart($("#miniOpen"), "slide");
    $("#plTitle").textContent = t.title;
    // Yandex artists are links to their page
    const who = t.src === "ya" && t.artists?.length ? t.artists.map(a => `<button class="ar-link" data-artist="${esc(a.id)}">${esc(a.name)}</button>`).join(", ") : esc(t.artist);
    $("#plArtist").innerHTML = t.album ? `${who} · ${esc(t.album)}` : who;
    tintFrom(t);
    viz.bpm = 84 + (hash(t.key) % 48);
    if (lyricsOpen) loadLyrics();
  }
  const tags = [`<span class="pill">${SRC_NAME[t.src]}</span>`];
  if (t.genre) tags.push(`<span class="pill">${esc(t.genre)}</span>`);
  if (t.year) tags.push(`<span class="pill">${t.year}</span>`);
  if (t.hasLyrics) tags.push(`<button class="pill ${lyricsOpen ? "on" : ""}" data-act="lyrics"><svg><use href="#i-lyrics"/></svg>Текст</button>`);
  $("#plTags").innerHTML = tags.join("");
  $("#lyricsBtn").classList.toggle("on", lyricsOpen);
  $("#lyricsBtn").style.opacity = t.hasLyrics ? "1" : ".35";
  $("#plCtx").textContent = P.title;
  setIcon($("#plPlay"), icon);
  $("#plCover").classList.toggle("paused", !playing() && !P.busy);
  const liked = isLiked(t);
  setIcon($("#plLike"), liked ? "heart-fill" : "heart");
  const left = $("#plLeft");
  left.innerHTML = `<svg><use href="#i-${isWave() ? "dislike" : "shuffle"}"/></svg>`;
  left.setAttribute("aria-label", isWave() ? "Не нравится" : "Перемешать");
  $("#plRepeat").classList.toggle("on", P.repeat);
  const vibeOn = P.ctx === "vibe" && P.vibeKey === t.key;
  $("#plVibe").classList.toggle("on", vibeOn);
  $("#vibeSub").textContent = vibeOn ? "Играет: похожее на этот трек" : `Похожее по звучанию на «${t.title}»`;
  $("#plVibe .vibe-go").textContent = vibeOn ? "Играет" : "Запустить";
  $("#plVibe").setAttribute("aria-label", vibeOn ? "Играет эфир по вайбу" : "Эфир по вайбу");
  paintCard();
  renderSaveBtn();
  updateHome();
}

let lastPosState = 0;
function onTime() {
  const d = audio.duration > 1 && isFinite(audio.duration) ? audio.duration * 1000 : cur()?.dur || 0;
  const pos = audio.currentTime * 1000;
  const f = d ? Math.min(1, pos / d) : 0;
  $("#miniBar").style.transform = `scaleX(${f.toFixed(4)})`;
  if (!seeking) {
    $("#seek").value = Math.round(f * 1000);
    $("#seek").style.setProperty("--p", (f * 100).toFixed(2) + "%");
    $("#tPos").textContent = fmt(pos);
  }
  $("#tDur").textContent = fmt(d);
  followLyrics(pos);
  if ("mediaSession" in navigator && navigator.mediaSession.setPositionState && Date.now() - lastPosState > 4000 && d > 0) {
    lastPosState = Date.now();
    try { navigator.mediaSession.setPositionState({ duration: d / 1000, position: Math.min(d / 1000, audio.currentTime), playbackRate: 1 }); } catch {}
  }
}

let seeking = false;
const seek = $("#seek");
seek.addEventListener("input", () => {
  seeking = true;
  const d = audio.duration > 1 && isFinite(audio.duration) ? audio.duration * 1000 : cur()?.dur || 0;
  seek.style.setProperty("--p", seek.value / 10 + "%");
  $("#tPos").textContent = fmt(d * seek.value / 1000);
});
seek.addEventListener("change", () => {
  const d = audio.duration > 1 && isFinite(audio.duration) ? audio.duration : (cur()?.dur || 0) / 1000;
  if (d) audio.currentTime = d * seek.value / 1000;
  seeking = false;
});

$("#miniPlay").addEventListener("click", toggle);
// the capsule: tap or pull up the track to open the player, swipe it sideways for next / previous
(() => {
  const top = $("#mini"), text = () => $("#miniOpen .mini-text"), capsule = $("#capsule");
  let x0 = null, y0 = 0, dx = 0, dy = 0, mode = null;
  top.addEventListener("pointerdown", e => {
    if (e.target.closest("#miniPlay")) return;
    x0 = e.clientX; y0 = e.clientY; dx = dy = 0; mode = null;
    try { top.setPointerCapture(e.pointerId); } catch {}
  });
  top.addEventListener("pointermove", e => {
    if (x0 == null) return;
    dx = e.clientX - x0; dy = e.clientY - y0;
    if (!mode && Math.hypot(dx, dy) > 8) mode = Math.abs(dx) > Math.abs(dy) ? "side" : dy < 0 ? "up" : "none";
    const tx = text();
    if (mode === "side") { tx.style.transition = "none"; tx.style.transform = `translateX(${dx * 0.8}px)`; tx.style.opacity = String(1 - Math.min(0.8, Math.abs(dx) / 140)); }
    if (mode === "up") { capsule.classList.add("lift"); capsule.style.transform = `translateY(${Math.max(-60, dy * 0.35)}px)`; }
  });
  const end = () => {
    if (x0 == null) return;
    x0 = null;
    const tx = text();
    capsule.classList.remove("lift"); capsule.style.transform = "";
    if (!mode) { openPlayer(); return; }
    if (mode === "up") { if (dy < -40) openPlayer(); return; }
    if (mode !== "side") return;
    tx.style.transition = "";
    if (Math.abs(dx) > 50 && cur()) {
      const fwd = dx < 0;
      tx.style.transform = `translateX(${fwd ? -160 : 160}px)`; tx.style.opacity = "0";
      setTimeout(() => { tx.style.transition = "none"; tx.style.transform = ""; tx.style.opacity = ""; requestAnimationFrame(() => { tx.style.transition = ""; }); fwd ? next() : prev(); }, 200);
    } else { tx.style.transform = ""; tx.style.opacity = ""; }
  };
  top.addEventListener("pointerup", end);
  top.addEventListener("pointercancel", () => { x0 = null; const tx = text(); tx.style.transition = ""; tx.style.transform = ""; tx.style.opacity = ""; capsule.classList.remove("lift"); capsule.style.transform = ""; });
})();
$("#plPlay").addEventListener("click", toggle);
$("#plNext").addEventListener("click", () => next());
$("#plPrev").addEventListener("click", prev);
$("#plLeft").addEventListener("click", () => isWave() ? dislike() : shuffleRest());
$("#plRepeat").addEventListener("click", () => { P.repeat = !P.repeat; audio.loop = P.repeat; renderPlayer(); toast(P.repeat ? "Повтор трека включён" : "Повтор выключен"); });
$("#plLike").addEventListener("click", () => { toggleLike(cur()); const b = $("#plLike"); b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop"); });
$("#plClose").addEventListener("click", closePlayer);
$("#plVibe").addEventListener("click", startVibe);
$("#plSave").addEventListener("click", () => saveMp3(cur()));
$("#lyricsBtn").addEventListener("click", () => setLyrics(!lyricsOpen));
$("#plTags").addEventListener("click", e => { if (e.target.closest("[data-act=lyrics]")) setLyrics(!lyricsOpen); });

let playerOpen = false, swiping = false;
// the player grows out of the capsule: its clip starts as the capsule's pill and opens to the whole screen;
// closing shrinks it back into the capsule. Closed, it is display:none, so nothing can peek out below
// dy: how far the player is dragged down — the clip is in the player's own coordinates, so the capsule
// sits dy higher there; the player then shrinks into the capsule from where the finger left it, no jump back up
function capClip(dy = 0) {
  const c = $("#capsule").getBoundingClientRect(), W = innerWidth, H = pl.offsetHeight || innerHeight;
  if (!c.width) return `inset(${H}px 0px 0px 0px)`;
  const top = Math.max(0, c.top - dy), bot = Math.max(0, H - (c.bottom - dy));
  return `inset(${top}px ${Math.max(0, W - c.right)}px ${bot}px ${c.left}px round ${Math.min(c.height / 2, 30)}px)`;
}
const PL_EASE = "cubic-bezier(.2,.9,.25,1)";
const plInStop = () => $("#plIn").getAnimations().forEach(a => a.cancel());
// where the capsule's middle is, seen from the middle of the player (dy: how far the player is dragged down)
function capOffset(dy = 0) {
  const c = $("#capsule").getBoundingClientRect(), H = pl.offsetHeight || innerHeight;
  return c.width ? (c.top + c.height / 2) - dy - H / 2 : H / 2;
}
// the cover flies between the capsule and the player: a copy on top of everything moves from one place to the
// other, the real covers hide while it is in the air
function flyCover(from, to, fromR, toR, ms) {
  const t = cur(), img = t?.big || t?.cover;
  if (!img || !from?.width || !to?.width) return null;
  const el = document.createElement("div");
  el.className = "cover-fly";
  el.style.cssText = `left:${to.left}px;top:${to.top}px;width:${to.width}px;height:${to.height}px;background-image:url('${img}')`;
  document.body.appendChild(el);
  const k = from.width / to.width;
  const a = el.animate([
    { transform: `translate(${from.left - to.left}px,${from.top - to.top}px) scale(${k})`, borderRadius: `${fromR / k}px` },
    { transform: "none", borderRadius: `${toR}px` },
  ], { duration: ms, easing: PL_EASE, fill: "forwards" });
  a.finished.catch(() => {}).then(() => el.remove());
  return a;
}
const coverR = r => squareNow() ? ({ term: 2, retro: 6, cover: 12 }[skin()] ?? 18) : r.width / 2;
// v43 «Волна»: the capsule and the player are one object. Every piece of the player is a piece of the capsule that
// moved: the capsule's pill grows into the player and into the card, the small cover into the big one, the capsule's
// line of text into the title, ▶ into the big button (back / forward slide out from under it), the thin line into the
// seek bar; the tabs leave down past the edge and the tools come up from there. The pieces start one after another,
// a wave rolling up from the capsule (and back down when closing). While it runs the real pieces hide and copies on
// one layer above everything do the moving; at the end the copies sit exactly on the real ones and are dropped.
const PL_MS = 560;
const plEase = (() => {
  const x1 = .32, y1 = .72, x2 = 0, y2 = 1, f = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return x => { if (x <= 0) return 0; if (x >= 1) return 1; let lo = 0, hi = 1, t = x; for (let i = 0; i < 24; i++) { t = (lo + hi) / 2; if (f(x1, x2, t) < x) lo = t; else hi = t; } return f(y1, y2, t); };
})();
// when each piece moves, as parts of the whole time; closing has its own order (what led on the way up trails down)
// the card carries the cover, the text and the seek bar (they are laid out inside it all the way), so those
// three only add a small lag of their own inside the card
const WAVE_OPEN = { bg: [0, .74], card: [.04, .82], coverY: [.06, .86], coverS: [.1, .9], text: [.08, .9], ctrl: [.16, 1] };
const WAVE_CLOSE = { ctrl: [0, .6], text: [0, .7], coverS: [.1, .9], coverY: [.14, .94], card: [.18, .96], bg: [.26, 1] };
const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = x => Math.min(1, Math.max(0, x));
const sstep = (a, b, t) => { const x = clamp01((t - a) / (b - a)); return x * x * (3 - 2 * x); };
const boxOf = el => { const r = el?.getBoundingClientRect(); return r && r.width && r.height ? r : null; };
// a copy that looks the same outside its usual place: every computed style that matters is written inline
const SNAP = ["display", "flexDirection", "alignItems", "justifyContent", "gap", "padding", "boxSizing", "borderRadius", "backgroundColor", "backgroundImage",
  "backgroundSize", "backgroundPosition", "backgroundRepeat", "color", "fill", "stroke", "fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing", "lineHeight",
  "textAlign", "textTransform", "whiteSpace", "overflow", "textOverflow", "boxShadow", "opacity", "borderWidth", "borderStyle", "borderColor", "position", "left", "top",
  "right", "bottom", "width", "height", "transform", "filter", "visibility", "flex"];
const kebab = k => k.replace(/[A-Z]/g, m => "-" + m.toLowerCase());
function snap(src) {
  const el = src.cloneNode(true);
  const walk = (s, d) => {
    if (!d || d.nodeType !== 1) return;
    const cs = getComputedStyle(s);
    let css = "";
    for (const k of SNAP) { const v = cs[k]; if (v) css += `${kebab(k)}:${v};`; }
    d.removeAttribute("id"); d.removeAttribute("class");
    d.style.cssText = css + "animation:none;transition:none;";
    for (let i = 0; i < s.children.length; i++) walk(s.children[i], d.children[i]);
  };
  walk(src, el);
  el.style.position = "absolute"; el.style.left = "0"; el.style.top = "0"; el.style.margin = "0";
  el.style.right = "auto"; el.style.bottom = "auto"; el.style.transformOrigin = "0 0"; el.style.transform = "none";
  return el;
}
let plMorphing = null;
// the page under the player keeps its place: whatever scrolls it while the player is up (or right after it
// closes, without a finger on it) is put back
const plScroll = (() => {
  let page = null, y = 0, until = 0, touched = false;
  for (const ev of ["touchstart", "pointerdown", "wheel"]) addEventListener(ev, e => { if (page?.contains(e.target)) touched = true; }, { passive: true, capture: true });
  addEventListener("keydown", () => { touched = true; }, { capture: true });
  addEventListener("scroll", e => {
    if (e.target !== page || touched) return;
    if (playerOpen || performance.now() < until) page.scrollTop = y;
  }, { passive: true, capture: true });
  return {
    get state() { return { page: page?.id, y, until, touched }; },
    save() { page = $("#page-" + S.tab); y = page?.scrollTop || 0; touched = false; until = 0; },
    closed() { if (!page) return; if (page.scrollTop !== y) page.scrollTop = y; touched = false; until = performance.now() + 4000; },
  };
})();
function morphStop() { const m = plMorphing; if (!m) return; plMorphing = null; cancelAnimationFrame(m.raf); m.end(); }
// open: true = capsule → player. dy: how far the player was dragged down before closing
function plMorph(open, dy = 0, fromGlass = false) {
  morphStop();
  const capEl = $("#capsule"), plIn = $("#plIn");
  // measure the real places, not a moment of some small animation of their own (a new title sliding in, say)
  for (const a of pl.getAnimations({ subtree: true })) { try { if (a.effect?.getTiming().iterations !== Infinity) a.finish(); } catch {} }
  const cap = boxOf(capEl), P = pl.getBoundingClientRect();
  const R = {
    cv0: boxOf($("#miniCover")), cv1: boxOf(coverEl),
    t0: boxOf($("#miniTitle")), t1: boxOf($("#plTitle")), a0: boxOf($("#miniSub")), a1: boxOf($("#plArtist")),
    bar1: boxOf($("#seek")), times1: boxOf(pl.querySelector(".times")),
    play0: boxOf($("#miniPlay")), play1: boxOf($("#plPlay")), prev1: boxOf($("#plPrev")), next1: boxOf($("#plNext")),
    card1: boxOf($("#plCard")), tags1: boxOf($("#plTags")), tools1: boxOf(pl.querySelector(".pl-tools")), top1: boxOf(pl.querySelector(".pl-top")),
    tabs0: boxOf($("#tabs")),
  };
  const tabsEl = $("#tabs");
  const finish = () => {
    plIn.style.visibility = ""; capEl.classList.remove("morphing"); tabsEl.style.transform = "";
    pl.style.clipPath = ""; pl.style.opacity = "";
    if (open) {
      // the decorations that have no partner in the capsule settle in softly
      for (const el of [$("#plRings"), pl.querySelector(".pl-under"), lyricsOpen ? $("#lyrics") : null]) el?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
    } else {
      pl.hidden = true; pl.classList.remove("drag"); pl.style.transform = ""; pl.style.transition = "";
      plScroll.closed();
      window.HUM_GLASS && nativeTick();
    }
  };
  if (S.look.motion === "reduced" || !cap || !R.card1) { finish(); return; }
  const H = innerHeight, CR = Math.min(cap.height / 2, 30);
  const lay = document.createElement("div");
  lay.className = "pl-morph";
  document.body.appendChild(lay);
  const add = (el, r) => { el.style.width = r.width + "px"; el.style.height = r.height + "px"; lay.appendChild(el); return el; };
  const at = (el, x, y, k = 1) => { el.style.transform = `translate(${x}px,${y}px) scale(${k})`; };
  // the card: its colour and its glows, without its content
  const cardEl = $("#plCard"), card = snap(cardEl);
  [...card.children].forEach((c, i) => { if (cardEl.children[i]?.tagName !== "I") c.remove(); });
  card.style.overflow = "hidden"; lay.appendChild(card);
  const cardR = parseFloat(getComputedStyle(cardEl).borderTopLeftRadius) || 34;
  const tags = R.tags1 && add(snap($("#plTags")), R.tags1);
  // the progress line → the seek bar (and the times under it)
  const bar = document.createElement("div");
  bar.style.cssText = "position:absolute;left:0;top:0;overflow:hidden;background:rgba(255,255,255,.2)";
  const fill = document.createElement("i");
  fill.style.cssText = `position:absolute;left:0;top:0;bottom:0;width:${(audio.duration ? audio.currentTime / audio.duration : 0) * 100}%;background:var(--ac)`;
  bar.appendChild(fill); lay.appendChild(bar);
  const times = R.times1 && add(snap(pl.querySelector(".times")), R.times1);
  // the cover
  const t = cur(), img = t?.big || t?.cover;
  const cv = document.createElement("div");
  cv.className = "cover-fly"; cv.style.cssText = `position:absolute;left:0;top:0;width:100px;height:100px;z-index:auto;${img ? `background-image:url('${img}')` : ""}`;
  lay.appendChild(cv);
  // the text: the player's title and artist, started at the size and place of the capsule's line
  const tt = R.t1 && add(snap($("#plTitle")), R.t1), ta = R.a1 && add(snap($("#plArtist")), R.a1);
  const fs = el => parseFloat(getComputedStyle(el).fontSize) || 14;
  const kt = fs($("#miniTitle")) / fs($("#plTitle")), ka = fs($("#miniSub")) / fs($("#plArtist"));
  // the player's artist line also names the album; near the capsule the capsule's own line takes over, so the
  // morph ends on exactly what the capsule shows (no swap of text on the last frame)
  const ma = R.a0 && ta && add(snap($("#miniSub")), R.a0);
  // the buttons: ▶ of the capsule turns into the big one (both copies ride the same path, one gives way to the other)
  const pBig = R.play1 && add(snap($("#plPlay")), R.play1), pMini = R.play0 && R.play1 && add(snap($("#miniPlay")), R.play0);
  const prev = R.prev1 && add(snap($("#plPrev")), R.prev1), next = R.next1 && add(snap($("#plNext")), R.next1);
  const tools = R.tools1 && add(snap(pl.querySelector(".pl-tools")), R.tools1);
  const top = R.top1 && add(snap(pl.querySelector(".pl-top")), R.top1);

  const W = open ? WAVE_OPEN : WAVE_CLOSE;
  // progress of each piece at time f (0..1), 0 = capsule, 1 = player
  const prog = (k, f) => { const [a, b] = W[k]; const e = plEase(clamp01((f - a) / (b - a))); return open ? e : 1 - e; };
  const lerpR = (a, b, p) => ({ left: mix(a.left, b.left, p), top: mix(a.top, b.top, p), width: mix(a.width, b.width, p), height: mix(a.height, b.height, p) });
  const draw = f => {
    const pb = prog("bg", f), pc = prog("card", f), py = prog("coverY", f), ps = prog("coverS", f), pt = prog("text", f), pk = prog("ctrl", f);
    // the player itself is the capsule's pill, growing; it starts see-through over the capsule's glass
    const bg = lerpR(cap, P, pb);
    pl.style.clipPath = `inset(${bg.top - P.top}px ${P.right - bg.left - bg.width}px ${P.bottom - bg.top - bg.height}px ${bg.left - P.left}px round ${mix(CR, 40, pb)}px)`;
    pl.style.opacity = sstep(0, .35, pb);
    if (top) { const y = bg.top + (R.top1.top - P.top) * pb; at(top, R.top1.left, y); top.style.opacity = sstep(.6, 1, pb); }
    // the real tabs leave down out of the capsule (they are the capsule's own, no copy)
    tabsEl.style.transform = `translateY(${(H + 20 - (R.tabs0?.top ?? H)) * pb}px)`;
    // the card grows out of the capsule and takes its colour on the way
    const cd = lerpR(cap, R.card1, pc);
    Object.assign(card.style, { transform: `translate(${cd.left}px,${cd.top}px)`, width: cd.width + "px", height: cd.height + "px", borderRadius: mix(CR, cardR, pc) + "px", opacity: sstep(0, .75, pc) });
    if (tags) at(tags, cd.left + (R.tags1.left - R.card1.left) * pc, cd.top + (R.tags1.top - R.card1.top) * pc, Math.max(.01, pc));
    // the cover: rises with one timing, grows with another, so it clears the text on the way
    if (R.cv0 && R.cv1) {
      const s = mix(R.cv0.width, R.cv1.width, ps);
      const x = cd.left + mix(R.cv0.left - cap.left, R.cv1.left - R.card1.left, ps), y = cd.top + mix(R.cv0.top - cap.top, R.cv1.top - R.card1.top, py);
      Object.assign(cv.style, { transform: `translate(${x}px,${y}px)`, width: s + "px", height: s + "px", borderRadius: mix(coverR(R.cv0) / R.cv0.width, coverR(R.cv1) / R.cv1.width, ps) * s + "px" });
    }
    // the line of text, one object all the way
    // (x from the card's left edge, y from its bottom edge: the text sits low in the card both in the capsule and in the player)
    const inX = (a, b) => cd.left + mix(a - cap.left, b - R.card1.left, pt), inY = (a, b) => cd.top + cd.height - mix(cap.bottom - a, R.card1.bottom - b, pt);
    if (tt && R.t0) { const k = mix(kt, 1, pt); at(tt, inX(R.t0.left, R.t1.left), inY(R.t0.top, R.t1.top), k); tt.style.width = mix(R.t0.width / kt, R.t1.width, pt) + "px"; }
    if (ta && R.a0) { const k = mix(ka, 1, pt); at(ta, inX(R.a0.left, R.a1.left), inY(R.a0.top, R.a1.top), k); ta.style.width = mix(R.a0.width / ka, R.a1.width, pt) + "px";
      if (ma) { const o = sstep(.08, .4, pt); ta.style.opacity = o; ma.style.opacity = 1 - o; at(ma, inX(R.a0.left, R.a1.left), inY(R.a0.top, R.a1.top), k / ka); ma.style.width = mix(R.a0.width / ka, R.a1.width, pt) * ka + "px"; } }
    // the seek bar grows out from under the line of text and rides with it, so the two never cross
    if (R.a0 && R.bar1) {
      const y1 = R.bar1.top + R.bar1.height / 2 - 2, y0 = R.a0.bottom + 6;
      const b = { left: inX(R.a0.left, R.bar1.left), top: inY(y0, y1), width: R.bar1.width * pt, height: mix(2, 4, pt) };
      Object.assign(bar.style, { transform: `translate(${b.left}px,${b.top}px)`, width: b.width + "px", height: b.height + "px", borderRadius: b.height / 2 + "px" });
      if (times) { at(times, R.times1.left, b.top + (R.times1.top - y1)); times.style.opacity = sstep(.55, 1, pt); }
    } else bar.style.display = "none";
    // ▶ grows into the big button; back / forward come out from under it
    if (pBig && R.play0) {
      const s = mix(R.play0.width, R.play1.width, pk), x = mix(R.play0.left, R.play1.left, pk), y = mix(R.play0.top, R.play1.top, pk);
      at(pBig, x, y, s / R.play1.width); pBig.style.opacity = sstep(0, .45, pk);
      at(pMini, x, y, s / R.play0.width); pMini.style.opacity = 1 - sstep(0, .45, pk);
      const cx = x + s / 2, cy = y + s / 2;
      for (const [el, r] of [[prev, R.prev1], [next, R.next1]]) {
        if (!el) continue;
        const k = mix(.3, 1, pk);
        at(el, mix(cx - r.width * k / 2, r.left, pk), mix(cy - r.height * k / 2, r.top, pk), k);
        el.style.opacity = sstep(0, .3, pk);
      }
    }
    if (tools) at(tools, R.tools1.left, R.tools1.top + (H + 20 - R.tools1.top) * (1 - pk));
  };
  plIn.style.visibility = "hidden";
  capEl.classList.add("morphing");
  const m = { raf: 0, end: () => { lay.remove(); finish(); } };
  plMorphing = m;
  draw(0);
  if (fromGlass) lay.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "linear" });
  // the clock starts at the first frame that is actually drawn (the setup above can take a frame or two)
  let t0 = 0;
  const dur = PL_MS;
  const tick = now => {
    if (plMorphing !== m) return;
    if (!t0) t0 = now;
    const f = Math.min(1, (now - t0) / dur);
    draw(f);
    if (f < 1) m.raf = requestAnimationFrame(tick);
    else { plMorphing = null; m.end(); }
  };
  m.raf = requestAnimationFrame(tick);
  window.__morphDraw = location.hostname === "localhost" || location.hostname === "127.0.0.1" ? draw : undefined;
}
function openPlayer() {
  if (playerOpen) return;
  playerOpen = true;
  morphStop();
  const fromGlass = document.documentElement.classList.contains("nglass-on");
  plScroll.save();
  if (window.HUM_GLASS) nativeTick();
  clearTimeout(closePlayer.t);
  plInStop();
  pl.hidden = false;
  pl.classList.remove("drag");
  pl.getAnimations().forEach(a => a.cancel());
  pl.style.transition = "none";
  pl.style.transform = "";
  pl.style.opacity = "0";
  pl.style.clipPath = "";
  renderPlayer(); onTime();
  pl.classList.add("open");
  void pl.offsetWidth;
  if (skin() === "term") { pl.style.opacity = ""; pl.style.transition = ""; pl.animate([{ transform: "translateY(100%)" }, { transform: "none" }], { duration: 420, easing: "steps(24, end)" }); return; }
  plMorph(true, 0, fromGlass);
}
function closePlayer() {
  if (!playerOpen) return;
  playerOpen = false;
  const m = /translateY\((-?[\d.]+)px\)/.exec(pl.style.transform || ""), dy = m ? +m[1] : 0;
  clearTimeout(openPlayer.t);
  morphStop();
  plInStop();
  pl.style.transition = "none";
  pl.classList.remove("open");
  if (skin() === "term") {
    const a = pl.animate([{ transform: `translateY(${dy}px)` }, { transform: "translateY(100%)" }], { duration: 340, easing: "steps(20, end)", fill: "forwards" });
    a.onfinish = () => { if (playerOpen) return; a.cancel(); pl.hidden = true; pl.classList.remove("drag"); pl.style.transform = ""; pl.style.transition = ""; plScroll.closed(); };
    return;
  }
  plMorph(false, dy);
}

// gestures: drag the player down to close it; swipe the cover sideways for next / previous; double-tap it to like
(() => {
  let x0 = 0, y0 = 0, t0 = 0, mode = null, lastTap = 0;
  pl.addEventListener("touchstart", e => {
    if (e.target.closest(".seek, .lyrics, .pl-tags, .controls")) { mode = "none"; return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); mode = null;
  }, { passive: true });
  pl.addEventListener("touchmove", e => {
    if (mode === "none") return;
    const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
    if (!mode && Math.hypot(dx, dy) > 8) mode = Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? "down" : "none") : e.target.closest("#plCard") ? "side" : "none";
    if (mode === "down") { pl.classList.add("drag"); pl.style.transform = `translateY(${Math.max(0, dy)}px)`; }
    if (mode === "side") { swiping = true; const c = $("#plCard"); c.style.transition = "none"; c.style.transform = `translateX(${dx}px) rotate(${dx / 24}deg)`; }
  }, { passive: true });
  pl.addEventListener("touchend", e => {
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0, v = dy / Math.max(1, Date.now() - t0);
    if (mode === "down") {
      if (dy > 120 || v > 0.6) closePlayer();
      else { pl.classList.remove("drag"); pl.style.transform = ""; }
    } else if (mode === "side") {
      swiping = false;
      const c = $("#plCard"), go = dx < -70 ? -1 : dx > 70 ? 1 : 0;
      if (!go) { c.style.transition = ""; c.style.transform = ""; }
      else {
        // the card flies off like on the deck, the next one rises from underneath
        c.style.transition = "transform .22s ease-in, opacity .22s"; c.style.transform = `translateX(${go * innerWidth * 1.2}px) rotate(${go * 18}deg)`;
        setTimeout(() => {
          if (go < 0) next(); else prev();
          c.style.transition = "none"; c.style.transform = "translateY(26px) scale(.92)"; c.style.opacity = "0";
          void c.offsetWidth;
          c.style.transition = ""; c.style.transform = ""; c.style.opacity = "";
        }, 220);
      }
    } else if (!mode && e.target.closest("#plCover")) {
      if (Date.now() - lastTap < 320) { const t = cur(); if (t && !isLiked(t)) toggleLike(t); heartBurst(); lastTap = 0; }
      else lastTap = Date.now();
    }
    mode = null;
  }, { passive: true });
})();

function heartBurst() {
  const b = $("#plLike"); b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop");
  viz.kick = 1;
}

// ================================================================== visuals: cover light + rings

const viz = { color: [200, 200, 200], target: [200, 200, 200], level: 0, low: 0, mid: 0, high: 0, hit: 0, bpm: 110, kick: 0 };
const hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// the dominant vivid colour of the cover tints the rings, the play-button glow and the lyrics
function tintFrom(t) {
  const url = t.tiny || t.cover;
  if (!url) { viz.target = [200, 200, 200]; return; }
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    try {
      const c = document.createElement("canvas"); c.width = c.height = 16;
      const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0, 16, 16);
      const d = x.getImageData(0, 0, 16, 16).data;
      let r = 0, g = 0, b = 0, w = 0;
      for (let i = 0; i < d.length; i += 4) {
        const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
        const sat = mx ? (mx - mn) / mx : 0, wt = 0.05 + sat * sat * (mx / 255);
        r += d[i] * wt; g += d[i + 1] * wt; b += d[i + 2] * wt; w += wt;
      }
      viz.target = lift([r / w, g / w, b / w]);
      if (cur()?.key === t.key) { document.documentElement.style.setProperty("--accent", viz.target.map(Math.round).join(", ")); if (S.look.accent === "cover" || S.look.bg === "cover") applyLook(); paintHome(); paintCard(); }
    } catch {}
  };
  img.src = "/api/img?u=" + encodeURIComponent(url);
}
// keep the hue, make it bright enough to glow on black
function lift([r, g, b]) {
  const mx = Math.max(r, g, b, 1), k = 235 / mx;
  const out = [r * k, g * k, b * k];
  const avg = (out[0] + out[1] + out[2]) / 3;
  return out.map(v => Math.min(255, avg + (v - avg) * 1.25));
}

// ---------- beat analysis
// Tapping the playing <audio> with Web Audio would mute it in the background on iPhone, so the track is
// fetched a second time (same origin, through the Worker), decoded at 16 kHz and boiled down to four
// curves at 50 frames/s: bass, mids, highs and onsets. The visuals then follow the real music by time.
// SoundCloud streams are HLS segments, which can't be decoded this way: they get a synthetic pulse.

const ana = { key: null, low: null, mid: null, high: null, hit: null };
globalThis.humViz = () => ({ track: ana.key, frames: ana.low?.length || 0, viz: { ...viz } });

// the number crunching runs in a Web Worker, so the interface never stalls while a track is analysed
function bandsJob(c0, c1, sr) {
  const hop = Math.round(sr / 50), n = Math.floor(c0.length / hop);
  const low = new Float32Array(n), mid = new Float32Array(n), high = new Float32Array(n), hit = new Float32Array(n);
  const k = f => Math.exp(-2 * Math.PI * f / sr);
  const aL = k(140), aM1 = k(350), aM2 = k(2500), aH = k(5000);
  let l = 0, m1 = 0, m2 = 0, h = 0;
  for (let i = 0, s = 0; i < n; i++) {
    let el = 0, em = 0, eh = 0;
    for (let j = 0; j < hop; j++, s++) {
      const x = c1 ? (c0[s] + c1[s]) * 0.5 : c0[s];
      l = l * aL + x * (1 - aL); m1 = m1 * aM1 + x * (1 - aM1); m2 = m2 * aM2 + x * (1 - aM2); h = h * aH + x * (1 - aH);
      el += l * l; em += (m2 - m1) * (m2 - m1); eh += (x - h) * (x - h);
    }
    low[i] = Math.sqrt(el / hop); mid[i] = Math.sqrt(em / hop); high[i] = Math.sqrt(eh / hop);
  }
  for (let i = 1; i < n; i++) hit[i] = Math.max(0, low[i] - low[i - 1]) * 2 + Math.max(0, mid[i] - mid[i - 1]);
  // stretch each curve between its quiet (4th) and loud (97th) percentile, so every track fills the range
  const norm = a => { const s = Float32Array.from(a).sort(), lo = s[Math.floor(s.length * 0.04)], hi = s[Math.floor(s.length * 0.97)] || 1, span = Math.max(1e-6, hi - lo); for (let i = 0; i < a.length; i++) a[i] = Math.min(1.3, Math.max(0, (a[i] - lo) / span)); };
  // mids and highs barely change in level; what the eye wants is their attacks, so mix those in
  const punch = a => { const tr = new Float32Array(a.length); let avg = a[0] || 0; for (let i = 0; i < a.length; i++) { tr[i] = Math.max(0, a[i] - avg); avg += (a[i] - avg) * 0.08; } norm(tr); for (let i = 0; i < a.length; i++) a[i] = a[i] * 0.7 + tr[i] * 0.55; };
  [low, mid, high, hit].forEach(norm);
  punch(mid); punch(high);
  return { low, mid, high, hit };
}
let anaWorker = null;
function crunch(c0, c1, sr) {
  try {
    anaWorker ??= new Worker(URL.createObjectURL(new Blob([`onmessage = e => { const r = (${bandsJob})(e.data.c0, e.data.c1, e.data.sr); postMessage(r, [r.low.buffer, r.mid.buffer, r.high.buffer, r.hit.buffer]); };`], { type: "text/javascript" })));
  } catch { return Promise.resolve(bandsJob(c0, c1, sr)); }
  return new Promise(ok => {
    anaWorker.onmessage = e => ok(e.data);
    const a = c0.slice(), b = c1 ? c1.slice() : null;
    anaWorker.postMessage({ c0: a, c1: b, sr }, b ? [a.buffer, b.buffer] : [a.buffer]);
  });
}

async function analyze(t) {
  if (!t || t.src !== "ya" || !t._direct || t._direct.startsWith("blob:") || S.viz !== true || ana.key === t.key) return;
  ana.key = t.key; ana.low = null;
  try {
    const r = await fetch("/api/pipe?u=" + encodeURIComponent(t._direct));
    if (!r.ok || ana.key !== t.key) return;
    const data = await r.arrayBuffer();
    if (ana.key !== t.key) return;
    const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const ab = await new Promise((ok, no) => { const p = new AC(1, 16000, 16000).decodeAudioData(data, ok, no); p?.catch?.(no); });
    if (ana.key !== t.key) return;
    const sr = ab.sampleRate, c0 = ab.getChannelData(0), c1 = ab.numberOfChannels > 1 ? ab.getChannelData(1) : null;
    const { low, mid, high, hit } = await crunch(c0, c1, sr);
    if (ana.key !== t.key) return;
    Object.assign(ana, { low, mid, high, hit });
  } catch { if (ana.key === t.key) ana.key = null; }
}

// a steady per-track pulse for whatever couldn't be analysed
function pulseAt(sec) {
  const bp = 60 / viz.bpm, ph = (sec % bp) / bp, beat = Math.floor(sec / bp) % 4;
  const kick = Math.exp(-ph * 7) * (beat === 0 ? 1 : beat === 2 ? 0.85 : 0.6);
  const snare = beat % 2 ? Math.exp(-ph * 9) * 0.7 : 0;
  const hat = Math.exp(-(((ph * 2) % 1)) * 10) * 0.5;
  return [kick, 0.35 + snare + 0.15 * Math.sin(sec * 1.7), 0.25 + hat, ph < 0.08 ? kick : 0];
}

function bandsAt(sec) {
  const c = cur();
  if (ana.low && c && ana.key === c.key) {
    const i = Math.min(ana.low.length - 1, Math.max(0, Math.round(sec * 50) + 1));
    return [ana.low[i], ana.mid[i], ana.high[i], ana.hit[i]];
  }
  return pulseAt(sec);
}

// Sizes are learnt from ResizeObserver, never measured inside the frame loop: reading layout right after
// writing styles each frame forces the browser to redo layout 60 times a second, which is what made things stutter.
const DPR = Math.min(devicePixelRatio || 1, 2);
const box = new WeakMap();          // element -> { w, h } in CSS pixels
const ro = new ResizeObserver(entries => {
  for (const e of entries) {
    const { width, height } = e.contentRect;
    box.set(e.target, { w: width, h: height });
    if (e.target instanceof HTMLCanvasElement) { e.target.width = Math.round(width * DPR); e.target.height = Math.round(height * DPR); }
  }
});
function fitCanvas(c) {
  if (!box.has(c)) { ro.observe(c); box.set(c, { w: 0, h: 0 }); }
  return DPR;
}

function ring(x, cx, cy, r, t, k, amp) {
  x.beginPath();
  for (let a = 0; a <= Math.PI * 2 + 0.001; a += Math.PI / 90) {
    const n = Math.sin(a * 3 + t * 0.8 + k * 1.3) * 0.5 + Math.sin(a * 5 - t * 1.2 + k * 2.1) * 0.32 + Math.sin(a * 2 + t * 0.45 + k) * 0.42;
    const rr = r + n * amp;
    a ? x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : x.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  x.closePath();
  x.stroke();
}

// 64 bars per half, mirrored left/right: bass at the top, highs at the bottom, like the music channels
const BARS = 64;
const barVals = new Float32Array(BARS);
const barSeed = Float32Array.from({ length: BARS }, (_, i) => Math.sin(i * 12.9898) * 43758.5453 % 1);

function updateBars(t) {
  const [lo, mi, hi] = [viz.low, viz.mid, viz.high];
  for (let i = 0; i < BARS; i++) {
    const f = i / (BARS - 1);
    const band = f < 0.28 ? lo * (1.1 - f) + mi * f : f < 0.7 ? mi * (0.85 + 0.3 * Math.sin(f * 9 + t * 1.3)) + lo * 0.15 : hi * (0.75 + 0.35 * Math.sin(f * 17 - t * 2.1)) + mi * 0.12;
    const wob = 0.65 + 0.35 * Math.sin(t * (3 + barSeed[i] * 4) + i * 0.8) * Math.sin(t * 1.3 + i * 0.37);
    const target = Math.max(0, band * wob) * viz.level;
    barVals[i] += (target - barVals[i]) * (target > barVals[i] ? 0.55 : 0.14);
  }
}

// dust that flies out of the cover; bass pushes it faster
const dust = Array.from({ length: 70 }, () => ({ a: Math.random() * Math.PI * 2, r: Math.random(), v: 0.2 + Math.random() * 0.8, s: 0.6 + Math.random() * 1.6 }));

// «Мой эфир» is a living nebula. Four colour schemes, picked by what plays: calm mixes are icy blue,
// energetic ones a red supernova, fresh ones an aurora, the rest deep space. Three layers of ragged gas
// drift and turn on their own; every star has its own orbit, wobble and twinkle, some drift with the gas,
// now and then one flares. On the beat a ripple runs out and reaches each star with its own delay.
const NEB = {
  space: { fog: ["#1b1464", "#5b2a9c", "#b8327e", "#2a6fd6"], stars: ["#9fd0ff", "#e7c6ff", "#ff8cc6", "#ffffff"] },
  aurora: { fog: ["#0b3d3a", "#11a37f", "#2bc4d4", "#6a3fc8"], stars: ["#a8ffe6", "#7fe3ff", "#d6b8ff", "#ffffff"] },
  nova: { fog: ["#3a0f1f", "#c2412d", "#ff8a3d", "#d43b7a"], stars: ["#ffe2a8", "#ffb38a", "#ff9ad0", "#ffffff"] },
  ice: { fog: ["#071a3a", "#1f4fb8", "#3aa0ff", "#7fd8ff"], stars: ["#bfe3ff", "#7fb8ff", "#e6f4ff", "#ffffff"] },
};
const MIX_SCHEME = {
  mywave: "space", favorite: "space", foreign: "space", sad: "space", evening: "space",
  active: "nova", party: "nova", popular: "nova", drive: "nova",
  fun: "aurora", discover: "aurora", dig: "aurora", rusnew: "aurora", ru: "aurora",
  calm: "ice", focus: "ice", instrumental: "ice", rain: "ice",
};
const SC_SCHEME = { lofi: "ice", ambient: "ice", jazz: "ice", phonk: "nova", trap: "nova", techno: "nova", "drum and bass": "nova", "hip hop": "nova", "русский рэп": "nova", house: "aurora", electronic: "aurora", indie: "aurora", pop: "aurora", hyperpop: "aurora" };
function heroScheme() {
  const here = P.ctxSrc === S.source;
  if (S.source === "sc") return SC_SCHEME[S.scGenre] || "space";
  if (S.source === "vk") return "space";
  if (here && P.ctx === "mix" && P.mix && MIX_SCHEME[P.mix]) return MIX_SCHEME[P.mix];
  if (here && (P.ctx === "mywave" || P.ctx === "vibe") && cur()) return "space";
  return MIX_SCHEME[homeMood] || "space";
}

function nebNoise(seed) {
  const P2 = new Uint8Array(512); let q = seed;
  const r = () => (q = (q * 16807) % 2147483647) / 2147483647;
  const p = Array.from({ length: 256 }, (_, i) => i).sort(() => r() - 0.5);
  for (let i = 0; i < 512; i++) P2[i] = p[i & 255];
  const g = new Float32Array(256).map(() => r()), f = t => t * t * (3 - 2 * t), v = (x, y) => g[P2[(P2[x & 255] + y) & 255]];
  return (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = f(x - xi), yf = f(y - yi), A = v(xi, yi), B = v(xi + 1, yi), C = v(xi, yi + 1), D = v(xi + 1, yi + 1); return A + (B - A) * xf + (C - A) * yf + (A - B - C + D) * xf * yf; };
}
const nebFbm = (n, x, y) => { let s2 = 0, a2 = 0.5, f = 1; for (let o = 0; o < 4; o++) { s2 += n(x * f, y * f) * a2; f *= 2.03; a2 *= 0.5; } return s2; };
// one ragged patch of gas, coloured along the scheme (built once per scheme, then only moved)
function nebCloud(seed, cols, size = 120) {
  const n = nebNoise(seed), m = nebNoise(seed * 7 + 3), c = document.createElement("canvas");
  c.width = c.height = size;
  const x = c.getContext("2d"), img = x.createImageData(size, size), C = cols.map(hexRgb3);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size, rr = Math.hypot(u - 0.5, v - 0.5) * 2;
    const wx = nebFbm(n, u * 3 + 5, v * 3) * 2, wy = nebFbm(n, u * 3, v * 3 + 9) * 2, dens = nebFbm(n, u * 3 + wx, v * 3 + wy), edge = Math.max(0, 1 - rr);
    const al = Math.max(0, dens - 0.38) * 3.4 * edge * edge;
    const hue = Math.min(0.999, Math.max(0, nebFbm(m, u * 2 + wx * 0.5, v * 2) * 1.6 - 0.3)) * (C.length - 1), i0 = Math.floor(hue), fr = hue - i0, a0 = C[i0], a1 = C[Math.min(C.length - 1, i0 + 1)], k = (j * size + i) * 4;
    img.data[k] = a0[0] + (a1[0] - a0[0]) * fr; img.data[k + 1] = a0[1] + (a1[1] - a0[1]) * fr; img.data[k + 2] = a0[2] + (a1[2] - a0[2]) * fr; img.data[k + 3] = Math.min(255, al * 255);
  }
  x.putImageData(img, 0, 0);
  return c;
}
const nebCache = {};
function nebLayers(key) {
  if (!nebCache[key]) { const f = NEB[key].fog, sd = { space: 11, aurora: 42, nova: 73, ice: 104 }[key]; nebCache[key] = [nebCloud(sd, f), nebCloud(sd + 46, f.slice().reverse()), nebCloud(sd + 80, [f[0], f[3], f[2]])]; }
  return nebCache[key];
}
const rnd2 = (a2, b2) => a2 + Math.random() * (b2 - a2);
const nebStars = Array.from({ length: 520 }, () => {
  const arm = Math.floor(Math.random() * 3), rr = Math.pow(Math.random(), 0.75);
  return { a: arm * 2.09 + rr * 5 + rnd2(-0.6, 0.6), r: rr, spd: rnd2(0.4, 1.8) * (Math.random() < 0.15 ? -0.6 : 1), wa: rnd2(0.005, 0.035), wf: rnd2(0.2, 1.4), wp: rnd2(0, 6.28),
    tf: rnd2(0.4, 3.2), tp: rnd2(0, 6.28), tpow: rnd2(1, 6), s: Math.pow(Math.random(), 2.2) * 2.2 + 0.35, c: Math.floor(Math.random() * 4), drift: Math.random() < 0.33,
    dx: rnd2(-1, 1), dy: rnd2(-1, 1), lag: rnd2(0, 0.18), gain: rnd2(0.3, 1.3), flash: 0 };
});
const neb = { key: null, prev: null, mix: 1, waves: [], flares: [], armed: true, lastHigh: 0, last: 0, starRgb: NEB.space.stars.map(hexRgb3),
  rot: 0, lv: 0, spread: 0.45 };

// the backdrop drifts up slower than the page, fades as you scroll, and sits back on the other tabs
function placeNebula() {
  const c = $("#heroRings"), page = $("#page-" + S.tab);
  if (!c || !page) return;
  const y = page.scrollTop, base = S.tab === "wave" ? 1 : 0.5;
  put(c, "transform", `translate3d(0, ${(-y * 0.5).toFixed(1)}px, 0)`);
  put(c, "opacity", (base * Math.max(0, Math.min(1, 1 - y / 460))).toFixed(3));
}

function drawHero(t) {
  const c = $("#heroRings");
  if (!c) return;
  const d = fitCanvas(c), x = c.getContext("2d"), w = c.width, h = c.height;
  if (!w || !h) return;
  const dt = Math.min(0.05, t - neb.last || 0.016);
  neb.last = t;
  const key = heroScheme();
  if (key !== neb.key) { neb.prev = neb.key; neb.key = key; neb.mix = neb.prev ? 0 : 1; if (S.look.accent === "vibe") applyLook(); }
  neb.mix = Math.min(1, neb.mix + dt / 1.4);                         // schemes cross-fade
  const target = NEB[key].stars.map(hexRgb3);
  neb.starRgb.forEach((p, i) => { for (let k = 0; k < 3; k++) p[k] += (target[i][k] - p[k]) * 0.05; });
  const mine = isWave() && P.ctxSrc === S.source && cur();
  // everything that depends on «is it playing» eases over seconds, so a skip or a pause never jerks:
  // the speed of the swirl, and the spread — at rest the stars gather into a loose cluster, with music they open up
  const on = mine && playing() ? 1 : 0;
  neb.lv += (on - neb.lv) * Math.min(1, dt / 2.2);
  neb.spread += ((on ? 1 : 0.42) - neb.spread) * Math.min(1, dt / 3.2);
  neb.rot += dt * (0.55 + neb.lv * 0.45);
  const Lv = neb.lv, spread = neb.spread, cx = w * 0.5, cy = h * 0.42, R = Math.hypot(w, h) * 0.6;

  // ripples on kicks, random star flicks on hats (from the live beat)
  const hit = mine ? viz.hit : 0, hi = mine ? viz.high : 0;
  if (hit > 0.45 && neb.armed) { neb.armed = false; neb.waves.push({ t0: t, k: Math.min(1, hit) }); }
  if (hit < 0.25) neb.armed = true;
  if (hi - neb.lastHigh > 0.08) for (let i = 0; i < 22; i++) nebStars[Math.floor(Math.random() * nebStars.length)].flash = rnd2(0.6, 1);
  neb.lastHigh = hi;
  neb.waves = neb.waves.filter(q => t - q.t0 < 2.8);
  if (S.look.motion !== "reduced" && Math.random() < dt * (0.5 + Lv * 1.5)) neb.flares.push({ s: nebStars[Math.floor(Math.random() * nebStars.length)], t0: t, life: rnd2(0.6, 1.4) });
  neb.flares = neb.flares.filter(f => t - f.t0 < f.life);

  x.globalCompositeOperation = "source-over";
  x.clearRect(0, 0, w, h);
  x.globalCompositeOperation = "lighter";
  const pulse = neb.waves.reduce((m2, q) => m2 + Math.max(0, 1 - (t - q.t0) * 1.6) * q.k, 0);
  const specs = [
    { rot: t * 0.012, sx: 1.25, ox: Math.sin(t * 0.07) * 0.08, oy: Math.cos(t * 0.05) * 0.06, a: 1 },
    { rot: -t * 0.018 + 1.7, sx: 1.05, ox: Math.cos(t * 0.09 + 1) * 0.12, oy: Math.sin(t * 0.06 + 2) * 0.1, a: 0.85 },
    { rot: t * 0.007 + 3.1, sx: 1.55, ox: Math.sin(t * 0.04 + 4) * 0.1, oy: Math.sin(t * 0.08) * 0.08, a: 0.7 },
  ];
  const drawGas = (layers, alpha) => layers.forEach((img, i) => {
    const sp = specs[i], size = R * 2 * sp.sx * (0.5 + spread * 0.5) * (1 + Math.sin(t * (0.11 + i * 0.05) + i) * 0.06 + pulse * 0.03);
    x.save(); x.translate(cx + sp.ox * w, cy + sp.oy * h); x.rotate(sp.rot); x.scale(1, 0.78);
    x.globalAlpha = Math.min(1, sp.a * alpha * (0.85 + pulse * 0.25)); x.drawImage(img, -size / 2, -size / 2, size, size); x.restore();
  });
  if (neb.prev && neb.mix < 1) drawGas(nebLayers(neb.prev), 1 - neb.mix);
  drawGas(nebLayers(key), neb.mix);
  x.globalAlpha = 1;

  for (const p of nebStars) {
    let px, py, rr;
    const own = Math.pow(spread, 0.6 + (p.tpow - 1) / 5 * 0.9);     // each star gathers in by its own amount
    const churn = (1 - spread) * R * 0.05;                            // and the cluster slowly churns
    if (p.drift) {
      p.dx += Math.sin(p.dy * 3 + t * 0.12) * dt * 0.012; p.dy += Math.cos(p.dx * 3 - t * 0.09) * dt * 0.012;
      const fx = (p.a * 0.15 + t * 0.005 * p.spd + p.dx * 0.05) % 1, fy = (p.r + t * 0.0025 * p.spd + p.dy * 0.05) % 1;
      px = ((fx + 1) % 1) * w; py = ((fy + 1) % 1) * h;
      px = cx + (px - cx) * (0.25 + own * 0.75); py = cy + (py - cy) * (0.25 + own * 0.75);
    } else {
      const ang = p.a + neb.rot * 0.012 * p.spd * (1.7 - p.r);
      rr = p.r * R * 0.9 * (0.3 + own * 0.7) * (1 + Math.sin(t * p.wf * 0.6 + p.wp) * p.wa * 3);
      px = cx + Math.cos(ang) * rr + Math.sin(t * p.wf * 0.8 + p.wp) * p.wa * w * (0.4 + own * 0.6);
      py = cy + Math.sin(ang) * rr * 0.75 + Math.cos(t * p.wf * 0.6 + p.wp) * p.wa * h * 0.5 * (0.4 + own * 0.6);
    }
    px += Math.sin(t * 0.21 + p.wp * 3) * churn; py += Math.cos(t * 0.17 + p.tp * 2) * churn * 0.8;
    rr = Math.hypot(px - cx, py - cy);
    let bright = 0.25 + 0.75 * Math.pow((Math.sin(t * p.tf + p.tp) + 1) / 2, p.tpow);
    for (const q of neb.waves) {
      const age = t - q.t0 - p.lag; if (age < 0) continue;
      const dd = rr - age * R * 0.55, g2 = Math.exp(-(dd * dd) / (2 * (R * 0.045) ** 2)) * q.k * p.gain * Math.max(0, 1 - age / 2.6) * 0.8;
      bright += g2; px += (px - cx) / (rr + 1) * g2 * R * 0.02; py += (py - cy) / (rr + 1) * g2 * R * 0.02;
    }
    bright += p.flash; p.flash *= 0.88;
    const col = neb.starRgb[p.c], al = Math.min(1, bright);
    x.fillStyle = "rgba(" + (col[0] | 0) + "," + (col[1] | 0) + "," + (col[2] | 0) + "," + al.toFixed(3) + ")";
    x.beginPath(); x.arc(px, py, p.s * d * (0.6 + al * 0.7), 0, 6.283); x.fill();
    p._x = px; p._y = py;
  }
  for (const f of neb.flares) {
    if (f.s._x === undefined) continue;
    const k = Math.sin(Math.PI * (t - f.t0) / f.life), col = neb.starRgb[f.s.c], len = (12 + 16 * k) * d;
    const g = x.createRadialGradient(f.s._x, f.s._y, 0, f.s._x, f.s._y, len * 0.6);
    g.addColorStop(0, "rgba(255,255,255," + (0.9 * k).toFixed(3) + ")"); g.addColorStop(1, "rgba(" + (col[0] | 0) + "," + (col[1] | 0) + "," + (col[2] | 0) + ",0)");
    x.fillStyle = g; x.beginPath(); x.arc(f.s._x, f.s._y, len * 0.6, 0, 6.283); x.fill();
    x.strokeStyle = "rgba(" + (col[0] | 0) + "," + (col[1] | 0) + "," + (col[2] | 0) + "," + (0.6 * k).toFixed(3) + ")"; x.lineWidth = d;
    x.beginPath(); x.moveTo(f.s._x - len, f.s._y); x.lineTo(f.s._x + len, f.s._y); x.moveTo(f.s._x, f.s._y - len); x.lineTo(f.s._x, f.s._y + len); x.stroke();
  }
  x.globalCompositeOperation = "source-over";
}

function drawPlayer(t, dt) {
  const c = $("#plRings");
  const d = fitCanvas(c), x = c.getContext("2d"), w = c.width, h = c.height, cx = w / 2, cy = h / 2;
  x.clearRect(0, 0, w, h);
  if (lyricsOpen) return;
  if (skin() === "term" || skin() === "retro") { updateBars(t); drawPixelEq(x, c, d); return; }
  const style = S.look.vizStyle;
  if (style === "off") return;
  // drawn on the coloured card: a pale tint of the colour reads better than the colour itself
  const [r, g, b] = (accentRgb() && S.look.accent !== "mono" ? accentRgb() : viz.color).map(v => Math.round(255 - (255 - v) * 0.4));
  const lo = viz.low, mi = viz.mid, hi = viz.high, hit = viz.hit;
  const cr = (coverBox().w || 200) / 2 * d * (1 + lo * 0.11 + hit * 0.06) * (squareNow() ? 1.13 : 1);
  const room = Math.min(w / 2, h / 2) - cr;
  if (style === "silk") { drawSilk(x, cx, cy, (coverBox().w || 200) / 2 * d, t, d, r, g, b); return; }
  if (style === "minimal") {
    x.strokeStyle = `rgba(${r},${g},${b},${(0.55 + hit * 0.4).toFixed(3)})`;
    x.lineWidth = d * (1.5 + lo * 2.5);
    ring(x, cx, cy, cr + (14 + lo * 16) * d, t, 1, d * (1 + mi * 5));
    return;
  }
  if (style === "waves") {
    for (let k = 0; k < 6; k++) {
      const f = k / 6;
      x.strokeStyle = `rgba(${Math.round(r + (255 - r) * f)},${Math.round(g + (255 - g) * f)},${Math.round(b + (255 - b) * f)},${(0.75 - k * 0.1).toFixed(3)})`;
      x.lineWidth = d * (k ? 1.3 : 2.4);
      ring(x, cx, cy, cr + (12 + k * 12) * d + lo * (8 + k * 6) * d, t * (1 + mi), k, d * (3 + lo * 14 + mi * 10 + hi * 4) * (1 + k * 0.35));
    }
    return;
  }
  updateBars(t);

  // dust
  x.fillStyle = `rgba(${r},${g},${b},0.75)`;
  x.beginPath();
  if (S.look.motion !== "reduced") for (const p of dust) {
    p.r += dt * p.v * (0.04 + viz.level * 0.1 + lo * 0.5 + hit * 0.8);
    if (p.r > 1) { p.r = 0; p.a = Math.random() * Math.PI * 2; }
    const rr = cr + p.r * (room + 40 * d) * 1.1, sz = p.s * d * (1 + lo);
    const px = cx + Math.cos(p.a) * rr, py = cy + Math.sin(p.a) * rr;
    x.globalAlpha = Math.min(1, (1 - p.r) * 1.4);
    x.moveTo(px + sz, py); x.arc(px, py, sz, 0, Math.PI * 2);
  }
  x.fill();
  x.globalAlpha = 1;

  // mirrored spectrum bars with a glow
  const r0 = cr + 7 * d, maxLen = Math.max(18 * d, room - 14 * d);
  const bars = (scale, width, alpha, glow) => {
    x.beginPath();
    for (let side = -1; side <= 1; side += 2)
      for (let i = 0; i < BARS; i++) {
        const a = -Math.PI / 2 + side * (i + 0.5) / BARS * Math.PI;
        const len = (2.5 * d + barVals[i] * maxLen * scale);
        x.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        x.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len));
      }
    x.lineWidth = width * d; x.lineCap = "round";
    x.strokeStyle = `rgba(${r},${g},${b},${alpha})`;
    x.stroke();
    // fake glow: the same bars again, wide and faint (canvas shadows are slow on iPhone)
    if (glow) { x.lineWidth = (width + glow) * d; x.strokeStyle = `rgba(${r},${g},${b},0.16)`; x.stroke(); }
  };
  bars(1, 3.2, 0.9, 5 + lo * 7);
  bars(0.55, 1.4, 0.95, 0);

  // two thin waves riding just outside the bars
  for (let k = 0; k < 2; k++) {
    x.strokeStyle = `rgba(255,255,255,${(0.35 - k * 0.15 + hit * 0.3).toFixed(3)})`;
    x.lineWidth = d * (1.2 - k * 0.4);
    ring(x, cx, cy, r0 + maxLen * (0.55 + k * 0.25) + lo * 10 * d, t * (1 + mi * 1.5), k + 3, d * (2 + mi * 9 + hi * 5) * (1 + k));
  }
}

// v51: an 8-bit equalizer for «Терминал» and «Старый плеер»: square blocks under the cover, unlit cells faintly visible,
// a peak block that falls back slowly. Terminal is all green; the old player goes green → yellow → red like a hi-fi
const PEQ = { peaks: new Float32Array(64) };
function drawPixelEq(x, c, d) {
  const cr = c.getBoundingClientRect(), vr = coverEl.getBoundingClientRect();
  if (!cr.height || !vr.height) return;
  const cell = Math.round(9 * d), gap = Math.max(1, Math.round(2 * d)), s = cell - gap;
  const top = (vr.bottom - cr.top + 16) * d, bot = c.height - 4 * d;
  const rows = Math.min(14, Math.floor((bot - top) / cell));
  if (rows < 3) return;
  const cols = Math.min(64, Math.floor((c.width - 28 * d) / cell)), x0 = Math.round((c.width - cols * cell) / 2), y0 = Math.round(bot);
  const term = skin() === "term";
  const off = term ? "rgba(61,255,138,.08)" : "rgba(125,255,106,.09)";
  const tone = r => term ? (r >= rows - 2 ? "#e6fff0" : r >= rows * 0.6 ? "#9dffc4" : "#3dff8a") : (r >= rows - 2 ? "#ff5a3c" : r >= rows * 0.6 ? "#ffd84a" : "#7dff6a");
  for (let i = 0; i < cols; i++) {
    const a = Math.floor(i / cols * BARS * 0.8), b = Math.max(a + 1, Math.floor((i + 1) / cols * BARS * 0.8));
    let v = 0; for (let k = a; k < b; k++) v = Math.max(v, barVals[k]);
    const lv = Math.min(rows, Math.round(Math.min(1, v * 1.35) * rows));
    PEQ.peaks[i] = Math.max(lv, PEQ.peaks[i] - 0.12);
    const px = x0 + i * cell;
    for (let r = 0; r < rows; r++) { x.fillStyle = r < lv ? tone(r) : off; x.fillRect(px, y0 - (r + 1) * cell, s, s); }
    const pk = Math.ceil(PEQ.peaks[i]);
    if (pk > lv && pk <= rows) { x.fillStyle = tone(pk - 1); x.fillRect(px, y0 - pk * cell, s, s); }
  }
}

const coverEl = $("#plCover"), glow1El = $("#glow1"), glow2El = $("#glow2");
ro.observe(coverEl);
const coverBox = () => box.get(coverEl) || { w: 0, h: 0 };
// write a style only when it really changes (every write invalidates styles)
const put = (el, prop, v) => { if (el["_" + prop] !== v) { el["_" + prop] = v; el.style[prop] = v; } };

let lastFrame = 0, spin = 0, odd = false;
function frame(ms) {
  requestAnimationFrame(frame);
  if (document.hidden) return;
  // iOS leaves the home-indicator strip to the page under the app: keep it the colour of what is on screen
  const paperOn = document.body.classList.contains("paper");
  const under = { term: "#020604", retro: "#a9adb5" }[skin()] || (playerOpen ? (paperOn ? "#ECE8E1" : skin() === "cover" ? "#000000" : "#0D0E12") : paperOn ? "#ECE8E1" : "#05040a");
  if (under !== frame.under) { frame.under = under; const r = document.documentElement; r.style.background = document.body.style.background = under; r.style.setProperty("--under", under); nativeBar(paperOn, under); }
  // nothing animated on screen: skip the frame entirely; idle home ring: 30 fps is plenty

  if (lyricsOpen && playerOpen && timed.length && !audio.paused) followLyrics(audio.currentTime * 1000);
  if (ms - lastFrame < 30) return;
  odd = !odd;
  const still = !playing() && viz.level < 0.02;
  if (still && (playerOpen ? ms - (frame.stillAt || 0) < 400 : odd)) return;
  if (still) frame.stillAt = ms;
  const t = ms / 1000, dt = Math.min(0.07, (ms - lastFrame) / 1000 || 0.033);
  lastFrame = ms;
  viz.level += ((playing() ? 1 : 0) - viz.level) * 0.05;
  for (let i = 0; i < 3; i++) viz.color[i] += (viz.target[i] - viz.color[i]) * 0.05;
  const [lo, mi, hi, hit] = bandsAt(audio.currentTime || 0).map(v => v * viz.level * S.look.vizAmt);
  const ease = (k, v, up, down) => { viz[k] += (v - viz[k]) * (v > viz[k] ? up : down); };
  ease("low", lo, 0.6, 0.15); ease("mid", mi, 0.5, 0.15); ease("high", hi, 0.6, 0.2); ease("hit", Math.min(1, hit + viz.kick), 0.8, 0.12);
  viz.kick *= 0.92;
  if (playerOpen) {
    drawPlayer(t, dt);
    const cv = coverEl;
    spin = S.look.spin && !squareNow() ? (spin + dt * 9 * viz.level) % 360 : spin * 0.9;
    put(cv, "scale", lyricsOpen ? "1" : (1 + viz.low * 0.11 + viz.hit * 0.06).toFixed(3));
    put(cv, "rotate", (spin + Math.sin(t * 1.7) * viz.mid * 2).toFixed(1) + "deg");
    if (lyricsOpen) put(cv, "translate", "");
    else if (!swiping && S.look.motion !== "reduced") {
      const sh = viz.hit > 0.55 ? (viz.hit - 0.55) * 9 : 0;
      put(cv, "translate", sh ? `${((Math.random() - 0.5) * sh).toFixed(1)}px ${((Math.random() - 0.5) * sh).toFixed(1)}px` : "");
    }
    const gk = S.look.plbg === "vivid" ? 1.5 : 1;
    put(glow1El, "opacity", ((0.35 + viz.low * 0.4 + viz.hit * 0.15) * gk).toFixed(2));
    put(glow1El, "scale", (1 + viz.low * 0.08).toFixed(3));
    put(glow2El, "opacity", (0.25 + viz.high * 0.35).toFixed(2));
  } else if (!document.body.classList.contains("paper") && S.look.stars !== false) { drawHero(t); placeNebula(); }
}
requestAnimationFrame(frame);

// ================================================================== lyrics

let lyricsOpen = false, lyricsKey = null, lyricsReq = 0, timed = [], activeLine = -1;

function setLyrics(open) {
  const t = cur();
  if (open && t && !t.hasLyrics) return toast(t.src === "sc" ? "SoundCloud не отдаёт тексты песен" : "Для этого трека текста нет");
  if (open === lyricsOpen) return;
  lyricsOpen = open;
  lyrFlip(open);
  if (open) loadLyrics();
  renderPlayer();
}

// The text opens like a page turning in place: the cover and the title fly into the top-left corner of the card and
// shrink there, the lines rise in under them; closing flies them back. FLIP: measure, switch the layout, measure again,
// then animate each piece from where it was to where it now is — only transforms and opacity, so it stays smooth.
const LYR_EASE = "cubic-bezier(.22, 1, .36, 1)";
let lyrAnims = [];
function lyrFlip(open) {
  const card = $("#plCard"), cover = $("#plCover"), titles = $("#plTitles"), meta = card.querySelector(".pl-meta"), ly = $("#lyrics"), tags = $("#plTags");
  lyrAnims.forEach(a => a.finish()); lyrAnims = [];
  const reduced = S.look.motion === "reduced" || !playerOpen;
  const first = [cover, titles].map(el => el.getBoundingClientRect());
  if (open) ly.hidden = false;
  card.classList.toggle("lyr", open);
  $("#plStage").classList.toggle("lyr", open);
  if (reduced) { if (!open) ly.hidden = true; return; }
  const last = [cover, titles].map(el => el.getBoundingClientRect());
  const dur = 560;
  [cover, titles].forEach((el, i) => {
    const f = first[i], l = last[i];
    if (!l.width || !l.height) return;
    const k = i === 0 ? f.width / l.width : f.height / l.height;
    lyrAnims.push(el.animate([
      { transformOrigin: "0 0", transform: `translate(${f.left - l.left}px, ${f.top - l.top}px) scale(${k})` },
      { transformOrigin: "0 0", transform: "none" },
    ], { duration: dur, easing: LYR_EASE }));
  });
  if (open) {
    lyrAnims.push(ly.animate([{ opacity: 0, transform: "translateY(28px)" }, { opacity: 1, transform: "none" }], { duration: 520, delay: 120, easing: LYR_EASE, fill: "backwards" }));
    lyrAnims.push(tags.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 }));
  } else {
    // the text is lifted off first, then the stage below gets its cover back
    const fade = ly.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(18px)" }], { duration: 200, easing: "ease-in", fill: "forwards" });
    fade.onfinish = () => { if (!lyricsOpen) ly.hidden = true; fade.cancel(); };
    lyrAnims.push(fade);
    lyrAnims.push(tags.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, delay: 220, easing: "ease-out", fill: "backwards" }));
    lyrAnims.push($("#plRings").animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: 260, fill: "backwards" }));
  }
  lyrAnims.push(meta.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: 300 }));
}
// the small cover / title in the corner bring the big cover back
$("#plCover").addEventListener("click", () => { if (lyricsOpen) setLyrics(false); });
$("#plTitles").addEventListener("click", e => { if (lyricsOpen && !e.target.closest(".ar-link")) setLyrics(false); });

async function loadLyrics() {
  const t = cur(), box = $("#lyricsIn"), wrap = $("#lyrics");
  lyricsKey = t?.key; timed = []; activeLine = -1;
  wrap.classList.remove("plain");
  const none = msg => { box.innerHTML = `<div class="none">${msg}</div>`; };
  if (!t) return none("Включите что-нибудь");
  if (t.src === "sc") return none("SoundCloud не отдаёт тексты песен");
  if (!t.hasLyrics) return none("Для этого трека текста нет");
  none("Загружаю текст…");
  const req = ++lyricsReq;
  try {
    const r = await withTimeout(api(`/api/ya-lyrics?id=${encodeURIComponent(t.id)}&synced=1`), 12000, "timeout");
    if (req !== lyricsReq) return;
    if (!r?.text) { t.hasLyrics = false; renderPlayer(); return none("Для этого трека текста нет"); }
    const text = r.text.replace(/\r/g, "");
    const isLrc = /^\s*\[\d+:\d+/m.test(text);
    const lines = [];
    for (const raw of text.split("\n")) {
      if (!isLrc) { lines.push([null, raw]); continue; }
      const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:[.,]\d+)?)\]/g)];
      if (!stamps.length) continue;
      const words = raw.replace(/\[[^\]]*\]/g, "").trim();
      for (const m of stamps) lines.push([+m[1] * 60000 + parseFloat(m[2].replace(",", ".")) * 1000, words]);
    }
    if (isLrc) lines.sort((a, b) => a[0] - b[0]);
    const html = lines.map(([ms, w]) => {
      if (ms == null) return `<div class="ln">${esc(w || " ")}</div>`;
      timed.push(ms);
      return `<div class="ln" data-ms="${ms}">${esc(w || "•")}</div>`;
    });
    wrap.classList.toggle("plain", !isLrc);
    box.innerHTML = html.join("");
    wrap.scrollTop = 0;
    followLyrics(audio.currentTime * 1000, true);
  } catch { if (req === lyricsReq) none("Не удалось загрузить текст"); }
}

$("#lyricsIn").addEventListener("click", e => {
  const ln = e.target.closest(".ln[data-ms]");
  if (ln && audio.duration) audio.currentTime = +ln.dataset.ms / 1000;
});

// a finger scrolling the text pauses the following for a few seconds
let lyricsHand = 0;
for (const ev of ["touchstart", "wheel"]) $("#lyrics").addEventListener(ev, () => { lyricsHand = Date.now(); }, { passive: true });
function followLyrics(pos, force = false) {
  if (!lyricsOpen || !timed.length) return;
  if (!force && Date.now() - lyricsHand < 3500) return;
  let idx = -1;
  for (let i = 0; i < timed.length; i++) if (timed[i] <= pos + 250) idx = i; else break;
  if (idx === activeLine && !force) return;
  activeLine = idx;
  const lines = $("#lyricsIn").children;
  for (let i = 0; i < lines.length; i++) { lines[i].classList.toggle("cur", i === idx); lines[i].classList.toggle("past", i < idx); }
  const el = lines[Math.max(0, idx)], wrap = $("#lyrics");
  if (el) wrap.scrollTo({ top: el.offsetTop + el.offsetHeight / 2 - wrap.clientHeight / 2, behavior: force ? "auto" : "smooth" });
}

// ================================================================== accounts

async function submitCode(input) {
  const v = input?.value || "";
  try {
    await redeemCode(v);
    toast("Аккаунты подключены");
    if (openSheetEl) closeSheet();
    connect();
  } catch (e) { toast("Код не подошёл: " + e.message); }
}

// ================================================================== sign-in on the phone itself
// Yandex: sign-in by code. HUM gets a short code from Yandex, you open ya.ru/device, sign in there and type it;
// HUM keeps asking the Worker until Yandex hands over the token (also when you come back to the app).
const yaDev = { code: null, url: null, device: null, until: 0, interval: 5, timer: 0, msg: "" };
async function yaLogin() {
  try {
    const r = await fetch("/api/ya-device", { method: "POST" }), j = await r.json();
    if (!r.ok) throw new Error(j.error);
    Object.assign(yaDev, { code: j.code, url: j.url, device: j.device, until: Date.now() + j.expires * 1000, interval: j.interval, msg: "" });
    openAccounts();
    yaPoll();
  } catch (e) { toast("Яндекс: " + e.message); }
}
async function yaPoll() {
  clearTimeout(yaDev.timer);
  if (!yaDev.device) return;
  if (Date.now() > yaDev.until) { yaDev.device = null; yaDev.msg = "Код истёк, нажмите «Войти» ещё раз"; refreshAccounts(); return; }
  try {
    const r = await fetch("/api/ya-device/token", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ device: yaDev.device }) });
    const j = await r.json();
    if (j.token) {
      Object.assign(yaDev, { code: null, device: null, msg: "" });
      tokens.ya = j.token; saveTokens();
      toast("Яндекс подключён");
      refreshAccounts();
      connect();
      return;
    }
    if (j.error) { yaDev.device = null; yaDev.msg = "Не получилось: " + j.error; refreshAccounts(); return; }
  } catch {}
  yaDev.timer = setTimeout(yaPoll, yaDev.interval * 1000);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && yaDev.device) yaPoll(); });
function yaLoginBox() {
  if (yaDev.device && yaDev.code) return `<div class="login-box">
      <div class="s">1. Откройте страницу Яндекса и войдите в свой аккаунт.<br>2. Введите там этот код:</div>
      <div class="bigcode" data-act="yacopy">${esc(yaDev.code)}</div>
      <div class="row2"><a class="btn" href="${esc(yaDev.url)}" target="_blank" rel="noopener">Открыть ya.ru/device</a><button class="btn sec" data-act="yacopy">Скопировать код</button></div>
      <div class="s wait"><span class="spin"></span>Жду подтверждения от Яндекса… потом просто вернитесь в HUM</div></div>`;
  return yaDev.msg ? `<div class="s" style="margin-top:8px">${esc(yaDev.msg)}</div>` : "";
}

// SoundCloud has no sign-in for other apps. In the Android app HUM opens soundcloud.com in its own window and picks up
// the sign-in key after you log in. Elsewhere a bookmark run on soundcloud.com sends the key back to HUM (#sc=…).
const SC_BOOKMARK = `javascript:(()=>{const m=document.cookie.match(/(?:^|; )oauth_token=([^;]+)/);if(!m){alert('Сначала войдите в SoundCloud');return}location.href='${location.origin}/#sc='+encodeURIComponent(m[1])})()`;
let scHelp = false;
function scLogin() {
  if (isAndroid) {
    const back = encodeURIComponent(location.origin + "/#sc-help");
    location.href = `intent://sc#Intent;scheme=humlogin;package=ru.qdoza.hum;S.browser_fallback_url=${back};end`;
    return;
  }
  scHelp = !scHelp; openAccounts();
}
function scLoginBox() {
  if (!scHelp || acc.sc) return "";
  return `<div class="login-box">
    <div class="s">SoundCloud не даёт приложениям свой вход, поэтому ключ входа забирается с их сайта «закладкой»:</div>
    <div class="s">1. Скопируйте закладку и сохраните её в браузере как новую закладку (в поле адреса вставьте скопированное).<br>
      2. Откройте <a href="https://soundcloud.com/signin" target="_blank" rel="noopener">soundcloud.com</a> и войдите.<br>
      3. На сайте SoundCloud откройте эту закладку — HUM откроется уже со входом.</div>
    <div class="row2"><button class="btn" data-act="scmark">Скопировать закладку</button><a class="btn sec" href="https://soundcloud.com/signin" target="_blank" rel="noopener">Открыть SoundCloud</a></div>
    <div class="s">На Android проще: в приложении HUM вход в SoundCloud открывается прямо внутри.</div></div>`;
}
// a key that came back from the Android sign-in window or the bookmark
function takeScKey() {
  const m = location.hash.match(/^#sc=([^&]+)$/);
  if (location.hash === "#sc-help") { history.replaceState(null, "", "/"); scHelp = true; setTimeout(openAccounts, 300); return false; }
  if (!m) return false;
  history.replaceState(null, "", "/");
  const v = decodeURIComponent(m[1]).trim();
  if (!/^[\w.-]{10,}$/.test(v)) { toast("SoundCloud: ключ не подошёл"); return false; }
  tokens.sc = v; saveTokens(); scHelp = false;
  setTimeout(() => toast("SoundCloud подключён"), 400);
  // Safari and the home-screen app keep separate storage: offer the transfer code like the desktop QR does
  if (!isStandalone() && !isAndroid && !TG) makeHandoff().then(c => { handoffCode = c; openAccounts(); }).catch(() => {});
  return true;
}
function copyText(t, done) {
  const ok = () => toast(done);
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(t).then(ok, () => toast("Не удалось скопировать"));
  else toast("Не удалось скопировать");
}
// re-draws the profile sheet only while it is open
function refreshAccounts() { if (openSheetEl === $("#accounts")) openAccounts(); }

// v55: the separate «HUM Хром» app takes the accounts by the same one-time code
const CHROME_URL = "https://hum-chrome.qdoza.workers.dev";
let chromeCode = null;
function openAccounts() {
  const row = (src, name, title) => {
    const a = acc[src];
    return `<div class="acc"><div class="row1"><div><div class="t">${title}</div><div class="s">${a ? esc(a.name) : tokens[src] ? "проверяю вход…" : "не подключён"}</div></div>
      ${a || tokens[src] ? `<button class="btn sec" data-act="logout" data-v="${src}">Выйти</button>` : `<button class="btn" data-act="login" data-v="${src}">Войти</button>`}</div>
      ${src === "ya" ? yaLoginBox() : src === "sc" ? scLoginBox() : ""}
      <details><summary>Ввести токен вручную</summary><input class="field" data-token="${src}" placeholder="${name}" autocomplete="off" autocapitalize="off" spellcheck="false">
      <button class="btn" data-act="save" data-v="${src}">Сохранить</button></details></div>`;
  };
  const code = handoffCode ? `<div class="acc"><div class="t">Код для HUM на экране «Домой»</div>
      <div class="bigcode">${handoffCode.slice(0, 5)} ${handoffCode.slice(5)}</div>
      <div class="s">Эта страница открыта в Safari, а у приложения на экране «Домой» своё хранилище. Откройте HUM с экрана «Домой» и введите этот код в «Аккаунтах». Код действует 30 минут, один раз.</div></div>` : "";
  const vkRow = acc.vk || tokens.vk
    ? `<div class="acc"><div class="row1"><div><div class="t">ВК Музыка <span class="tag">beta</span></div><div class="s">${acc.vk ? esc(acc.vk.name) : "проверяю вход…"}</div></div><button class="btn sec" data-act="logout" data-v="vk">Выйти</button></div></div>`
    : `<div class="acc"><div class="t">ВК Музыка <span class="tag">beta</span></div>
      <div class="s">Экспериментально: у ВК нет открытого доступа к музыке, HUM входит как приложение ВК. Логин и пароль уходят прямо в ВК и нигде не хранятся, на телефоне остаётся только токен. ВК может в любой момент закрыть такой доступ.</div>
      <input class="field" id="vkUser" placeholder="Телефон или почта" autocomplete="username" autocapitalize="off" spellcheck="false" style="margin-top:10px">
      <input class="field" id="vkPass" type="password" placeholder="Пароль" autocomplete="current-password" style="margin-top:8px">
      <input class="field" id="vkCode" placeholder="Код подтверждения" inputmode="numeric" autocomplete="one-time-code" style="margin-top:8px" ${vkAuthState.needCode ? "" : "hidden"}>
      ${vkAuthState.captcha ? `<img src="${esc(vkAuthState.captcha.img)}" alt="Капча" style="margin-top:8px;border-radius:8px"><input class="field" id="vkCaptcha" placeholder="Символы с картинки" style="margin-top:8px">` : ""}
      <div class="s" id="vkMsg" style="margin-top:6px">${esc(vkAuthState.msg || "")}</div>
      <button class="btn" data-act="vklogin">Войти в ВК</button></div>`;
  const st = listenStats();
  const stats = `<div class="stats"><div><b>${st.today}</b><small>сегодня</small></div><div><b>${lib.liked.length}</b><small>в «Любимом»</small></div><div><b>${[acc.ya, acc.sc, acc.vk].filter(Boolean).length}</b><small>сервиса</small></div></div>`;
  $("#accountsBody").innerHTML = profileHtml() + code + row("ya", "OAuth-токен Яндекса", "Яндекс") + row("sc", "oauth_token SoundCloud", "SoundCloud") + vkRow +
    ((tokens.ya || tokens.sc) ? `<div class="acc"><div class="t">Перенести в HUM Хром</div><div class="s">Отдельное приложение в дизайне «Хром». Код переносит туда вход в Яндекс и SoundCloud — заново входить не нужно.</div>
      ${chromeCode ? `<div class="bigcode">${chromeCode.slice(0, 5)} ${chromeCode.slice(5)}</div><div class="row2"><a class="btn" href="${CHROME_URL}/#c=${chromeCode}" target="_blank" rel="noopener">Открыть HUM Хром</a><button class="btn sec" data-act="chromecopy">Скопировать код</button></div><div class="s">Код действует 30 минут и срабатывает один раз. В HUM Хром: Настройки → «Код из HUM».</div>`
        : `<button class="btn" data-act="tochrome">Получить код</button>`}</div>` : "") +
    `<div class="acc"><div class="t">Войти по коду</div><div class="s">Код из 10 символов появляется после сканирования QR в Safari.</div>
      <div class="codebox"><input class="field" id="accCode" placeholder="КОД" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="btn" data-act="code">Войти</button></div></div>
     <p class="note">Проще всего перенести аккаунты с компьютера: в HUM на ПК откройте «Аккаунты» → «Подключить iPhone» и наведите камеру на QR-код.</p>
     <p class="note">Чтобы HUM открывался как приложение: Safari → «Поделиться» → «На экран „Домой“».</p>
     <p class="note">Токены хранятся только на этом телефоне и уходят лишь в ваш собственный сервер HUM, который передаёт запросы сервисам.</p>
     <div class="acc toggle"><div><div class="t">Живой визуализатор</div><div class="s">Узор двигается по настоящему звуку трека Яндекса. Трек скачивается и разбирается ещё раз — вдвое больше трафика, телефон греется сильнее. Без него узор идёт по ритму.</div></div><button class="switch ${S.viz === true ? "on" : ""}" data-act="viz" aria-label="Живой визуализатор"></button></div>
     <p class="note" style="opacity:.6">HUM web · версия ${VERSION}${TG ? " · Telegram " + TG.platform : isStandalone() ? " · приложение" : " · Safari"} · экран ${vp.H}/${vp.ih}, отступы ${Math.round(vp.st)}/${Math.round(vp.sb)}${vp.gap ? ", поправка " + vp.gap : ""}</p>`;
  openSheet($("#accounts"));
}
$("#profileBtn").addEventListener("click", openAccounts);

const vkAuthState = { needCode: false, captcha: null, msg: "" };
async function vkLogin() {
  const username = $("#vkUser")?.value.trim(), password = $("#vkPass")?.value;
  if (!username || !password) { $("#vkMsg").textContent = "Введите логин и пароль"; return; }
  const body = { username, password };
  if ($("#vkCode")?.value) body.code = $("#vkCode").value.trim();
  if (vkAuthState.captcha) { body.captcha_sid = vkAuthState.captcha.sid; body.captcha_key = $("#vkCaptcha")?.value.trim(); }
  $("#vkMsg").textContent = "Вхожу…";
  try {
    const r = await fetch("/api/vk/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json();
    if (j.access_token) {
      tokens.vk = j.access_token; saveTokens();
      Object.assign(vkAuthState, { needCode: false, captcha: null, msg: "" });
      toast("ВК подключён");
      closeSheet();
      connect();
      return;
    }
    vkAuthState.captcha = j.error === "need_captcha" ? { sid: j.captcha_sid, img: j.captcha_img } : null;
    if (j.error === "need_validation") vkAuthState.needCode = true;
    vkAuthState.msg = j.error === "need_validation" ? "Введите код из СМС или приложения для подтверждения входа"
      : j.error === "need_captcha" ? "ВК просит ввести символы с картинки"
      : j.error === "invalid_client" || j.error === "invalid_request" ? (j.error_description || "Неверный логин или пароль")
      : (j.error_description || j.error || "Не получилось войти");
    const user = username, pass = password;
    openAccounts();
    $("#vkUser").value = user; $("#vkPass").value = pass;
  } catch (e) { $("#vkMsg").textContent = "Нет связи: " + e.message; }
}
$("#accountsBody").addEventListener("click", e => {
  const go = e.target.closest("[data-go]"), wa = e.target.closest(".wk-ar[data-artist]");
  if (go) { const g = go.dataset.go; closeSheet(); setTimeout(() => { if (g === "look") { renderLook(); openSheet($("#look")); } else showTab(g); }, 300); return; }
  if (wa) { closeSheet(); openArtist(wa.dataset.artist, wa.dataset.name); return; }
  const av = e.target.closest("[data-ava]");
  if (av) {
    const v = av.dataset.ava;
    if (v === "toggle") { profPick = !profPick; redrawProfile(); return; }
    if (v === "upload") { pickPhoto(); return; }
    S.avatar = v === "none" ? null : v; saveS(); paintAvatar();
    redrawProfile();
    return;
  }
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const src = b.dataset.v;
  if (b.dataset.act === "logout") { delete tokens[src]; acc[src] = null; saveTokens(); store.set("acc", { ya: acc.ya, sc: acc.sc, vk: acc.vk }); lib.liked = lib.liked.filter(t => t.src !== src); lib.keys = new Set(lib.liked.map(t => t.key)); openAccounts(); renderAll(); }
  if (b.dataset.act === "code") submitCode($("#accCode"));
  if (b.dataset.act === "tochrome") makeHandoff().then(c => { chromeCode = c; openAccounts(); }).catch(e => toast("Код не создался: " + e.message));
  if (b.dataset.act === "chromecopy") copyText(chromeCode, "Код скопирован");
  if (b.dataset.act === "login") { if (src === "ya") yaLogin(); else scLogin(); }
  if (b.dataset.act === "yacopy") copyText(yaDev.code, "Код скопирован");
  if (b.dataset.act === "scmark") copyText(SC_BOOKMARK, "Закладка скопирована");
  if (b.dataset.act === "vklogin") vkLogin();
  if (b.dataset.act === "viz") { S.viz = S.viz !== true; saveS(); b.classList.toggle("on", S.viz); if (S.viz) analyze(cur()); else { ana.key = null; ana.low = null; } }
  if (b.dataset.act === "save") {
    let v = $(`[data-token="${src}"]`).value.trim();
    const m = v.match(/access_token=([^&#\s]+)/); if (m) v = decodeURIComponent(m[1]);
    if (!v) return;
    tokens[src] = v; saveTokens();
    closeSheet();
    connect();
  }
});

// ================================================================== «Оформление» sheet

function lookOpts(key, items) {
  return `<div class="opts">${items.map(([v, label, pv]) => `<button class="opt ${S.look[key] === v ? "on" : ""}" data-look="${key}" data-v="${v}"><span class="pv" ${pv?.style ? `style="${pv.style}"` : ""}>${pv?.html ?? ""}</span>${label}</button>`).join("")}</div>`;
}

function renderLook() {
  const L = S.look;
  const SWP = { mono: "linear-gradient(135deg,#f2f2f2 50%,#17141f 50%)", platform: "linear-gradient(135deg,#FFCC00 0 33%,#FF5500 33% 66%,#2787F5 66%)",
    mood: "conic-gradient(#8F78FF,#5BD6FF,#45E0B0,#FFE45C,#FFB347,#FF5F8F,#8F78FF)" };
  const sw = ACCENTS.map(([v, name]) => `<button class="accp ${L.accent === v ? "on" : ""}" data-look="accent" data-v="${v}"><span class="sw" style="background:${SWP[v]}"></span>${name}</button>`).join("");
  const bgs = BGS.map(([v, name, hex]) => [v, name, { style: `background:${hex || "linear-gradient(135deg,#3a1d14,#0d1322 55%,#0e1812)"};box-shadow:inset 0 0 0 1px rgba(255,255,255,.1)` }]);
  const sk = skin();
  const SKINS = [["hum", "Эфир", "Наш HUM: карта колоды, свечение обложки, жидкое стекло."], ["term", "Терминал", "Чёрный экран, зелёный моноширинный шрифт и строки развёртки."],
    ["cover", "Жидкий неон", "Неон из цветов обложки под живым жидким стеклом: капли сливаются, перетекают и тянутся за пальцем."], ["retro", "Старый плеер", "Металлический корпус, ЖК-экран и выпуклые кнопки."]];
  $("#lookBody").innerHTML = `
    <div class="ap-sec"><div class="cap">Тема</div>
      <div class="skins">${SKINS.map(([v, name]) => `<button class="skn ${sk === v ? "on" : ""}" data-look="skin" data-v="${v}"><span class="skp skp-${v}"><i></i><b></b><em></em><u></u></span>${name}</button>`).join("")}</div>
      <div class="s" style="margin-top:8px;color:var(--muted);font-size:12.5px">${SKINS.find(s => s[0] === sk)[2]}</div>
    </div>
    <div class="ap-sec"><div class="cap">Внешний вид</div>
      ${sk === "hum" ? `<div class="seg2"><button data-dk="theme" data-v="paper" class="${L.theme === "paper" ? "on" : ""}">Бумага</button><button data-dk="theme" data-v="night" class="${L.theme !== "paper" ? "on" : ""}">Ночь</button></div>` : ""}
      ${sk === "hum" || sk === "cover" ? `<div class="ap-row"><div><div class="t">Жидкое стекло</div><div class="s">Размытие и блики на доке и шторках. Выключите, если телефон тормозит</div></div><button class="switch ${L.glass !== false ? "on" : ""}" data-look="glass" aria-label="Жидкое стекло"></button></div>` : ""}
      ${sk === "hum" ? `<div class="ap-row"><div><div class="t">Звёздное небо</div><div class="s">Живая туманность со звёздами за главной в теме «Ночь»${L.theme === "paper" ? " (на «Бумаге» её нет)" : ""}</div></div><button class="switch ${L.stars !== false ? "on" : ""}" data-look="stars" aria-label="Звёздное небо"></button></div>` : ""}
    </div>
    <div class="ap-sec" ${sk === "term" || sk === "retro" ? "hidden" : ""}><div class="cap">Акцент</div><div class="accs">${sw}</div>
      <div class="s" style="margin-top:8px;color:var(--muted);font-size:12.5px">${{ mono: "Чёрный на бумаге, белый ночью.", platform: "Цвет сервиса, который сейчас играет: Яндекс, SoundCloud или ВК.", mood: "Цвет эфира: карты на главной или того, что играет." }[L.accent] || ""}</div></div>
    <div id="lookDeck">${deckHtml()}</div>
    <div class="ap-sec"><div class="cap">Память</div>
      <div class="ap-row"><div><div class="t">Сохранять лайки на устройство</div><div class="s">Трек с ♥ скачивается и играет без интернета</div></div><button class="switch ${S.autoSave !== false ? "on" : ""}" data-look="autosave" aria-label="Сохранять лайки на устройство"></button></div>
      <div class="ap-row"><div><div class="t">Сохранено</div><div class="s" id="offInfo">считаю…</div></div><button class="btn sec" data-look="offclear" style="margin:0">Очистить</button></div>
      <button class="btn sec" data-look="offall" style="width:100%;margin-top:6px">Скачать всё «Любимое»</button></div>
    <div class="ap-sec"><div class="cap">Фон</div>${lookOpts("bg", bgs)}</div>
    <div class="ap-sec"><div class="cap">Контраст</div>${lookOpts("contrast", [["normal", "Обычный", { html: "Аа", style: "color:#8a8a8a" }], ["high", "Высокий", { html: "Аа", style: "color:#fff;box-shadow:inset 0 0 0 1px #777" }]])}</div>
    <div class="ap-sec"><div class="cap">Шрифт</div>${lookOpts("font", [["system", "Обычный", { html: "Аа", style: "font-family:-apple-system,system-ui" }], ["rounded", "Округлый", { html: "Аа", style: "font-family:ui-rounded,'SF Pro Rounded',system-ui" }], ["serif", "С засечками", { html: "Аа", style: "font-family:ui-serif,'New York',Georgia,serif" }], ["mono", "Моно", { html: "Аа", style: "font-family:ui-monospace,'SF Mono',Menlo,monospace" }]])}</div>
    <div class="ap-sec"><div class="cap">Форма кнопок</div>${lookOpts("shape", [["soft", "Мягкая", { html: '<span style="width:44px;height:20px;border-radius:7px;background:var(--mode)"></span>' }], ["pill", "Капсулы", { html: '<span style="width:44px;height:20px;border-radius:10px;background:var(--mode)"></span>' }], ["sharp", "Острая", { html: '<span style="width:44px;height:20px;border-radius:2px;background:var(--mode)"></span>' }]])}</div>
    <div class="ap-sec"><div class="cap">Плеер</div>
      ${lookOpts("cover", [["round", "Пластинка", { html: '<span style="width:26px;height:26px;border-radius:50%;background:var(--mode)"></span>' }], ["square", "Квадрат", { html: '<span style="width:26px;height:26px;border-radius:6px;background:var(--mode)"></span>' }]])}
      <div style="height:8px"></div>
      ${lookOpts("plbg", [["glass", "Стекло", { style: "background:linear-gradient(135deg,#3a2a24,#141414)" }], ["vivid", "Ярко", { style: "background:linear-gradient(135deg,#b4553a,#3a1d60)" }], ["black", "Чёрный", { style: "background:#050505;box-shadow:inset 0 0 0 1px #2a2a2a" }]])}
      <div class="ap-row"><div><div class="t">Вращать обложку</div><div class="s">Крутится как пластинка, пока играет (только круглая)</div></div><button class="switch ${L.spin ? "on" : ""}" data-look="spin" aria-label="Вращать обложку"></button></div>
    </div>
    <div class="ap-sec"><div class="cap">Визуализатор</div>
      ${lookOpts("vizStyle", [["silk", "Шёлк", { html: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="1"/><circle cx="12" cy="12" r="7.6" fill="none" stroke="currentColor" stroke-width=".8" opacity=".7"/><circle cx="12" cy="12" r="9.2" fill="none" stroke="currentColor" stroke-width=".6" opacity=".45"/></svg>' }], ["bars", "Полосы", { html: '<svg viewBox="0 0 24 24"><path d="M5 15v-4M9 17V7M13 19V5M17 16V8M21 14v-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' }], ["waves", "Волны", { html: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".6"/></svg>' }], ["minimal", "Минимум", { html: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>' }], ["off", "Выкл", { html: "—" }]])}
      <div style="height:8px"></div>
      ${lookOpts("vizAmt", [["0.6", "Спокойно", { html: "∿" }], ["1", "Обычно", { html: "〰" }], ["1.5", "Мощно", { html: "≋" }]])}
    </div>
    <div class="ap-sec"><div class="ap-row"><div><div class="t">Меньше движения</div><div class="s">Без дрожи, частиц и плавающего света</div></div><button class="switch ${L.motion === "reduced" ? "on" : ""}" data-look="motion" aria-label="Меньше движения"></button></div></div>
    <button class="btn sec ap-reset" data-look="reset">Вернуть как было</button>`;
  // the intensity buttons store numbers: mark the active one by value
  offUsage().then(u => { const el = $("#offInfo"); if (el) el.textContent = u.n ? `${u.n} ${plural(u.n)} · ${(u.bytes / 1048576).toFixed(0)} МБ` : "пока ничего"; });
  $("#lookBody").querySelectorAll('[data-look="vizAmt"]').forEach(b => b.classList.toggle("on", +b.dataset.v === +L.vizAmt));
}

$("#lookBody").addEventListener("click", e => {
  const d = e.target.closest("[data-dk]");
  if (d) { deckClick(d); return; }
  const b = e.target.closest("[data-look]");
  if (!b) return;
  const k = b.dataset.look, v = b.dataset.v;
  if (k === "reset") S.look = { ...LOOK_DEFAULT };
  else if (k === "glass") S.look.glass = S.look.glass === false;
  else if (k === "stars") S.look.stars = S.look.stars === false;
  else if (k === "autosave") { S.autoSave = S.autoSave === false; saveS(); renderLook(); return; }
  else if (k === "offclear") { if (b.dataset.sure) offClear().then(renderLook); else { b.dataset.sure = "1"; b.textContent = "Точно удалить?"; } return; }
  else if (k === "offall") { offAll(); return; }
  else if (k === "spin") S.look.spin = !S.look.spin;
  else if (k === "motion") S.look.motion = S.look.motion === "reduced" ? "full" : "reduced";
  else if (k === "vizAmt") S.look.vizAmt = +v;
  else if (k === "skin") { if (S.look.skin === v) return; S.look.skin = v; setTimeout(renderHome, 0); if (isStandalone() && !window.HUM_APP) toast("Полоса с часами сменит цвет, когда HUM перезапустится"); }
  else S.look[k] = v;
  saveS(); applyLook(); renderLook(); placeBlob();
});
$("#lookBtn").addEventListener("click", () => { renderLook(); openSheet($("#look")); });

// ================================================================== artist page (Yandex)

const AR = { id: null, name: "", req: 0 };
const nf = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace(".0", "") + " млн" : n >= 1e3 ? Math.round(n / 1e3) + " тыс" : String(n);

async function openArtist(id, name) {
  const page = $("#artist");
  page.hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => page.classList.add("open")));
  AR.id = id; AR.name = name; AR.pl = false;
  const req = ++AR.req;
  $("#arWave").hidden = false; $("#arPopH").textContent = "Популярные треки";
  $("#arName").textContent = name;
  $("#arSub").textContent = "";
  const bg = $("#arBg"); bg.style.backgroundImage = ""; bg.style.transform = "";
  $("#arPopular").innerHTML = `<div class="empty">Загружаю…</div>`;
  $("#arAll").innerHTML = ""; $("#arAllH").hidden = true;
  $("#arScroll").scrollTop = 0;
  lists.arpop = []; lists.arall = [];
  try {
    const r = await ya(`artists/${id}/brief-info`);
    if (req !== AR.req) return;
    const a = r?.artist || {};
    const img = a.cover?.uri || a.ogImage;
    if (img) { bg.style.animation = "none"; bg.style.backgroundImage = `url('https://${img.replace("%%", "1000x1000")}')`; void bg.offsetWidth; bg.style.animation = ""; }
    const bits = [];
    if (a.genres?.length) bits.push(a.genres.slice(0, 2).map(g => YA_GENRES[g] || g).join(", "));
    if (r.stats?.lastMonthListeners) bits.push(nf(r.stats.lastMonthListeners) + " слушателей за месяц");
    else if (a.counts?.tracks) bits.push(a.counts.tracks + " " + plural(a.counts.tracks));
    $("#arSub").textContent = bits.join(" · ");
    lists.arpop = (r.popularTracks || []).map(yaTrack).filter(Boolean);
    $("#arPopular").innerHTML = lists.arpop.length ? lists.arpop.map((t, i) => rowHtml(t, "arpop", i)).join("") : `<div class="empty">Треков нет</div>`;
    const all = await ya(`artists/${id}/tracks?page=0&page-size=100`);
    if (req !== AR.req) return;
    const seen = new Set(lists.arpop.map(t => t.key));
    lists.arall = (all?.tracks || []).map(yaTrack).filter(t => t && !seen.has(t.key));
    $("#arAllH").hidden = !lists.arall.length;
    $("#arAll").innerHTML = lists.arall.map(t => rowHtml(t, "arall")).join("");
  } catch (e) { if (req === AR.req) $("#arPopular").innerHTML = `<div class="empty">Не загрузилось: ${esc(e.message)}</div>`; }
}
// a Yandex playlist opens on the same page as an artist: cover on top, «Слушать», the tracks
async function openPlaylist(uid, kind, title) {
  const page = $("#artist");
  page.hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => page.classList.add("open")));
  AR.id = null; AR.name = title || "Плейлист"; AR.pl = true;
  const req = ++AR.req;
  $("#arWave").hidden = true;
  $("#arName").textContent = AR.name;
  $("#arSub").textContent = "";
  const bg = $("#arBg"); bg.style.backgroundImage = ""; bg.style.transform = "";
  $("#arPopular").innerHTML = `<div class="empty">Загружаю…</div>`;
  $("#arPopH").textContent = "Треки";
  $("#arAll").innerHTML = ""; $("#arAllH").hidden = true;
  $("#arScroll").scrollTop = 0;
  lists.arpop = []; lists.arall = [];
  try {
    const r = await ya(`users/${encodeURIComponent(uid)}/playlists/${encodeURIComponent(kind)}?rich-tracks=true`);
    if (req !== AR.req) return;
    AR.name = r?.title || AR.name; $("#arName").textContent = AR.name;
    const img = r?.cover?.uri || r?.cover?.itemsUri?.[0] || r?.ogImage;
    if (img) { bg.style.animation = "none"; bg.style.backgroundImage = `url('${yaImg(img, 1000)}')`; void bg.offsetWidth; bg.style.animation = ""; }
    lists.arpop = (r?.tracks || []).map(x => yaTrack(x.track || x)).filter(Boolean);
    const bits = [`${lists.arpop.length} ${plural(lists.arpop.length)}`];
    if (r?.owner?.name || r?.owner?.login) bits.push(r.owner.name || r.owner.login);
    $("#arSub").textContent = bits.join(" · ");
    $("#arPopular").innerHTML = lists.arpop.length ? lists.arpop.map((t, i) => rowHtml(t, "arpop", i)).join("") : `<div class="empty">Плейлист пуст</div>`;
  } catch (e) { if (req === AR.req) $("#arPopular").innerHTML = `<div class="empty">Не загрузилось: ${esc(e.message)}</div>`; }
}
function closeArtist() {
  const page = $("#artist");
  page.classList.remove("open");
  setTimeout(() => { if (!page.classList.contains("open")) page.hidden = true; }, 520);
}
$("#plArtist").addEventListener("click", e => { const b = e.target.closest("[data-artist]"); if (b) openArtist(b.dataset.artist, b.textContent); });
$("#arBack").addEventListener("click", closeArtist);
$("#arPopular").addEventListener("click", onRowsClick);
$("#arAll").addEventListener("click", onRowsClick);
$("#arPlay").addEventListener("click", () => { unlock(); const l = [...lists.arpop, ...lists.arall]; if (l.length) playList(l, 0, AR.pl ? "playlist" : "artist", AR.name); });
$("#arWave").addEventListener("click", () => { unlock(); startYaWave(["artist:" + AR.id], "mix", "artist:" + AR.id, "Эфир · " + AR.name); });
// the photo stretches when pulled down and drifts up slower than the list
$("#arScroll").addEventListener("scroll", e => {
  const y = e.target.scrollTop;
  $("#arBg").style.transform = y < 0 ? `scale(${(1 - y / 400).toFixed(3)})` : `translateY(${(y * 0.4).toFixed(1)}px)`;
}, { passive: true });
// swipe right to go back, like a native page
(() => {
  let x0 = null, y0 = 0;
  const page = $("#artist");
  page.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  page.addEventListener("touchend", e => { if (x0 != null && e.changedTouches[0].clientX - x0 > 90 && Math.abs(e.changedTouches[0].clientY - y0) < 60) closeArtist(); x0 = null; }, { passive: true });
})();

// ================================================================== native feel
// no pinch / double-tap zoom, no text selection or long-press menus outside input fields
document.addEventListener("gesturestart", e => e.preventDefault(), { passive: false });
document.addEventListener("dblclick", e => e.preventDefault(), { passive: false });
document.addEventListener("touchmove", e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
document.addEventListener("contextmenu", e => { if (!e.target.closest("input, textarea")) e.preventDefault(); });

// ================================================================== start

applyLook();
if ("serviceWorker" in navigator) {
  const hadSw = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("/sw.js").then(r => r.update()).catch(() => {});
  // a new version took over: reload once so it shows now, unless music is playing (then it waits for the next launch)
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadSw && !playing() && !sessionStorage.getItem("hum.swr")) { sessionStorage.setItem("hum.swr", "1"); location.reload(); } });
}
renderAll();
showTab(S.tab || "wave");
requestAnimationFrame(placeBlob);
requestAnimationFrame(() => { const sp = $("#splash"); if (sp) { sp.classList.add("gone"); setTimeout(() => sp.remove(), 600); } });
takeScKey();
takePairCode().then(connect);
// home-screen apps resume from memory: pick up a new pairing link or a check that failed offline
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  if (lyricsOpen) followLyrics(audio.currentTime * 1000, true);
  if (cur()?._direct) analyze(cur());
  if (location.hash.startsWith("#p=")) takePairCode().then(connect);
  else if ((tokens.ya && !acc.ya) || (tokens.sc && !acc.sc)) connect();
});
addEventListener("hashchange", () => { if (location.hash.startsWith("#p=")) takePairCode().then(connect); else if (location.hash.startsWith("#sc")) { if (takeScKey()) connect(); } });

// ================================================================== v24 «Колода» — the home screen of HUM 2.7, a deck of station cards
// Swipe left: next station; right: the previous one slides back in; up (or «Слушать»): play it.
// The cards waiting underneath are real cards, only veiled in their colour — the next one is already there when the top one leaves.

function renderDeck(el) {
  el.classList.add("deckmode");
  el.innerHTML = `<div class="deck">
    <div class="dk-head"><div class="dk-tt"><div class="kick">Эфиры для тебя</div><div class="dk-title">Листай</div></div>
      <span class="dk-count" id="dkCount"></span>
      <button class="dk-tune" data-act="deck-tune"><svg><use href="#i-tune"/></svg>Настроить</button></div>
    <div class="dk-stage" id="dkStage"></div>
    <div class="dk-dots" id="dkDots"></div>
    <div class="dk-hint">Свайп влево — следующий эфир, вверх — запустить</div>
  </div>`;
  buildDeck();
}

function cardHtml(s, key) {
  const covers = lib.liked.slice(0, 3).map(t => t.cover ? `<b style="background-image:url('${esc(t.cover)}')"></b>` : "").join("");
  return `<div class="dk-card${key === 0 ? " live" : ""}" data-key="${key}" style="--bg-c:${s.bg};--a:${s.a};--b:${s.b}">
    <i class="dk-l1"></i><i class="dk-l2"></i><i class="dk-shade"></i>
    <div class="dk-chips"><span>${s.k}</span><span>${s.tp}</span></div>
    <div class="dk-bot"><div class="dk-name">${esc(s.t)}</div><div class="dk-desc">${esc(s.d)}</div>
      <div class="dk-row"><button class="dk-play" data-st="${s.id}"><svg><use href="#i-play"/></svg><span>Слушать</span></button><span class="dk-covers">${covers}</span></div></div>
    <i class="dk-veil"></i></div>`;
}

function buildDeck() {
  const stage = $("#dkStage");
  if (!stage) return;
  const list = deckList(), n = list.length;
  if (!n) { stage.innerHTML = ""; return; }
  DECK.i = ((DECK.i % n) + n) % n;
  const i = DECK.i, keys = n > 1 ? [3, 2, 1, 0, -1].filter(k => k <= 0 || k < n) : [0];
  stage.innerHTML = keys.map(k => cardHtml(list[((i + k) % n + n) % n], k)).join("");
  DK.cards = {};
  stage.querySelectorAll(".dk-card").forEach(c => { DK.cards[c.dataset.key] = c; });
  sizeDeck(); placeDeck(); updateDeck();
}

// the card keeps its 330×500 shape and fits the room left between the header and the dock
function sizeDeck() {
  const stage = $("#dkStage");
  if (!stage) return;
  const dock = $("#capsule").getBoundingClientRect();
  document.documentElement.style.setProperty("--dock-h", Math.max(110, innerHeight - dock.top + 12) + "px");
  const r = stage.getBoundingClientRect();
  DK.W = r.width;
  DK.w = Math.max(160, Math.min(r.width * 0.846, (r.height - 4) * 0.66));
  DK.h = DK.w / 0.66;
  for (const c of Object.values(DK.cards)) { c.style.width = DK.w + "px"; c.style.height = DK.h + "px"; c.style.left = (DK.W - DK.w) / 2 + "px"; }
}
addEventListener("resize", () => { sizeDeck(); placeDeck(); });

function placeDeck(pulse = 0) {
  const w = DK.w, fly = w * 1.2, lift = 70;
  const q = Math.max(-1, Math.min(1, DK.dx < 0 ? DK.dx / w : DK.dx / fly));
  const at = (c, d) => {
    c.style.transform = `translate(${dkTab(DK_TX, d)}px,${dkTab(DK_TY, d)}px) rotate(${dkTab(DK_ROT, d)}deg) scale(${dkTab(DK_SC, d)})`;
    c.style.opacity = dkTab(DK_AL, d);
    c.lastElementChild.style.opacity = dkTab(DK_VEIL, d);
  };
  for (const [key, c] of Object.entries(DK.cards)) {
    const k = +key;
    if (k === 0) {
      if (q > 0) at(c, q);
      else {
        const ty = -lift * (1 - Math.exp(DK.dy / lift));
        c.style.transform = `translate(${DK.dx}px,${ty}px) rotate(${DK.dx / 26}deg)`;
        c.style.opacity = 1; c.lastElementChild.style.opacity = 0;
      }
    } else if (k === -1) {
      if (q <= 0) { c.style.opacity = 0; c.style.transform = `translate(${-fly * 2}px,0)`; }
      else { c.style.opacity = 1; c.style.transform = `translate(${DK.dx - fly}px,0) rotate(${(DK.dx - fly) / 26}deg)`; c.lastElementChild.style.opacity = 0; }
    } else at(c, k + q);
  }
}

// a tiny tween: [dx, dy] → target over ms with an easing; a new touch cancels it
function deckTo(tx, ty, ms, ease, then) {
  cancelAnimationFrame(DK.raf);
  const sx = DK.dx, sy = DK.dy, t0 = performance.now();
  DK.pending = then || null;
  const step = now => {
    const p = Math.min(1, (now - t0) / ms), e = ease(p);
    DK.dx = sx + (tx - sx) * e; DK.dy = sy + (ty - sy) * e; placeDeck();
    if (p < 1) DK.raf = requestAnimationFrame(step); else { const f = DK.pending; DK.pending = null; f?.(); }
  };
  DK.raf = requestAnimationFrame(step);
}
// a touch that lands while a card is still flying away finishes that swap at once — the next swipe starts
// from a settled deck instead of a card frozen half-way off the screen
function deckSettle() {
  cancelAnimationFrame(DK.raf);
  const f = DK.pending; DK.pending = null;
  if (f) f();
}
// after a swipe the same card nodes move one slot: nothing is re-parsed or repainted from scratch, only the
// card that enters at the back is new (and the one that left the front for good is dropped)
function shiftDeck(dir) {
  const stage = $("#dkStage"), list = deckList(), n = list.length;
  DECK.i = (DECK.i + dir + n) % n; saveDeck();
  DK.dx = 0; DK.dy = 0;
  if (!stage || n < 5) { buildDeck(); return; }
  const keys = [3, 2, 1, 0, -1], next = {};
  for (const [k, c] of Object.entries(DK.cards)) {
    const nk = +k - dir;
    if (keys.includes(nk)) { next[nk] = c; c.dataset.key = nk; } else c.remove();
  }
  const tpl = document.createElement("template");
  for (const k of keys) {
    if (!next[k]) {
      tpl.innerHTML = cardHtml(list[((DECK.i + k) % n + n) % n], k);
      const c = tpl.content.firstElementChild;
      c.style.width = DK.w + "px"; c.style.height = DK.h + "px"; c.style.left = (DK.W - DK.w) / 2 + "px";
      next[k] = c;
    }
    next[k].classList.toggle("live", k === 0);
    stage.appendChild(next[k]);           // back to front: 3, 2, 1, 0, then the previous card on top
  }
  DK.cards = next;
  placeDeck(); updateDeck();
}
function updateDeck() {
  if (S.look.accent === "mood") paintAccent();
  const list = deckList(), n = list.length;
  const cnt = $("#dkCount"); if (cnt) cnt.textContent = n ? `${DECK.i + 1} / ${n}` : "";
  const dots = $("#dkDots");
  if (dots) {
    const shown = Math.min(n, 5), start = Math.max(0, Math.min(n - shown, DECK.i - 2));
    dots.innerHTML = Array.from({ length: shown }, (_, j) => `<i class="${start + j === DECK.i ? "on" : ""}"></i>`).join("");
  }
  document.querySelectorAll("#dkStage .dk-play").forEach(b => {
    const s = STATIONS.find(x => x.id === b.dataset.st);
    const on = s && stPlaying(s) && playing();
    b.querySelector("use").setAttribute("href", on ? "#i-pause" : "#i-play");
    b.querySelector("span").textContent = on ? "Пауза" : "Слушать";
  });
}

// the finger is read by the still stage, not by the moving card: positions stay true, the card keeps up
(() => {
  let id = null, x0 = 0, y0 = 0, axis = 0, moved = false, samples = [];
  const stageOf = e => e.target.closest?.("#dkStage");
  document.addEventListener("pointerdown", e => {
    if (!stageOf(e) || id !== null) return;
    id = e.pointerId; x0 = e.clientX; y0 = e.clientY; axis = 0; moved = false; samples = [[e.timeStamp, e.clientX, e.clientY]];
    deckSettle();
  });
  document.addEventListener("pointermove", e => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    if (!axis && Math.hypot(dx, dy) > 8) { axis = Math.abs(dx) >= Math.abs(dy) ? 1 : 2; moved = true; try { $("#dkStage").setPointerCapture(id); } catch {} }
    if (!axis) return;
    samples.push([e.timeStamp, e.clientX, e.clientY]); if (samples.length > 6) samples.shift();
    if (axis === 1) DK.dx = dx; else DK.dy = Math.min(0, dy);
    placeDeck();
  });
  const end = e => {
    if (e.pointerId !== id) return;
    id = null;
    if (!moved) return;                       // a tap: let the button underneath get its click
    const a = samples[0], b = samples[samples.length - 1], dt = Math.max(1, b[0] - a[0]);
    const vx = (b[1] - a[1]) / dt * 1000, vy = (b[2] - a[2]) / dt * 1000;
    const list = deckList(), n = list.length, far = 96, w = DK.w;
    if (axis === 1 && n > 1 && (DK.dx < -far || vx < -900)) {
      const gone = -w * 1.55, ms = Math.max(110, Math.min(260, Math.abs(gone - DK.dx) / Math.max(Math.abs(vx), 2600) * 1000));
      deckTo(gone, 0, ms, easeLin, () => shiftDeck(1));
    } else if (axis === 1 && n > 1 && (DK.dx > far || vx > 900)) {
      deckTo(w * 1.2, 0, 320, easeOut, () => shiftDeck(-1));
    } else if (axis === 2 && (DK.dy < -far || vy < -900)) {
      const s = list[DECK.i];
      if (s) { if (has("ya")) playStation(s); else { openAccounts(); } restart(DK.cards[0], "pulse"); }
      deckTo(0, 0, 520, easeSpring);
    } else deckTo(0, 0, 480, easeSpring);
    swallowClick = true; setTimeout(() => { swallowClick = false; }, 60);
  };
  let swallowClick = false;
  document.addEventListener("pointerup", end);
  document.addEventListener("pointercancel", end);
  document.addEventListener("click", e => { if (swallowClick && stageOf(e)) { e.stopPropagation(); e.preventDefault(); } }, true);
})();

$("#page-wave").addEventListener("click", e => {
  const p = e.target.closest(".dk-play");
  if (p) { const s = STATIONS.find(x => x.id === p.dataset.st); if (s) { if (has("ya")) playStation(s); else openAccounts(); } return; }
  if (e.target.closest('[data-act="deck-tune"]')) openDeckSheet();
});

// ---------- «Колода» sheet: theme, which stations, their order
// one settings sheet: «Настроить» on the deck opens it at «Главный экран»
function openDeckSheet() {
  renderLook(); openSheet($("#look"));
  requestAnimationFrame(() => { const d = $("#lookDeck"), body = $("#lookBody"); if (d && body) body.scrollTop = d.offsetTop - 8; });
}
function renderDeckSheet() { if (openSheetEl === $("#look")) { const b = $("#lookBody"), y = b.scrollTop; renderLook(); b.scrollTop = y; } }
function deckHtml() {
  const srcs = ["ya", "sc", "vk"].filter(v => v === "ya" || has(v));
  return `<div class="ap-sec"><div class="cap">Главный экран</div></div>
    ${srcs.length > 1 ? `<div class="ap-sec"><div class="cap">Источник главной</div><div class="seg2" style="grid-template-columns:repeat(${srcs.length},1fr)">${srcs.map(v => `<button data-dk="src" data-v="${v}" class="${S.source === v ? "on" : ""}">${{ ya: "Яндекс", sc: "SoundCloud", vk: "ВК" }[v]}</button>`).join("")}</div></div>` : ""}
    <div class="ap-sec"><div class="cap">Эфиры в колоде</div>
      <div class="s" style="color:var(--muted);font-size:12.5px;margin-bottom:6px">Включи нужные и расставь стрелками. Верхний — первая карта.</div>
      <div class="dk-list">${DECK.order.map(id => {
        const s = STATIONS.find(x => x.id === id), on = DECK.on.includes(id);
        return `<div class="dk-it ${on ? "" : "off"}"><span class="sw2" style="background:radial-gradient(circle at 35% 30%, ${s.a}, ${s.bg})"></span>
          <div><div class="t">${esc(s.t)}</div><div class="s">${s.k.toLowerCase()}</div></div>
          <button class="mv" data-dk="down" data-v="${id}" aria-label="Ниже"><svg><use href="#i-down"/></svg></button>
          <button class="mv up" data-dk="up" data-v="${id}" aria-label="Выше"><svg><use href="#i-down"/></svg></button>
          <button class="switch ${on ? "on" : ""}" data-dk="on" data-v="${id}" aria-label="${esc(s.t)}"></button></div>`;
      }).join("")}</div></div>`;
}
function deckClick(b) {
  const k = b.dataset.dk, v = b.dataset.v;
  if (k === "theme") { S.look.theme = v; saveS(); applyLook(); if (isStandalone()) toast("Полоса с часами сменит цвет, когда HUM перезапустится"); }
  else if (k === "src") { if (S.source !== v) { S.source = v; saveS(); renderHome(); buildSearch(); } }
  else if (k === "on") { if (DECK.on.includes(v)) { if (DECK.on.length > 1) DECK.on = DECK.on.filter(x => x !== v); } else DECK.on.push(v); saveDeck(); buildDeck(); }
  else if (k === "up" || k === "down") {
    const i = DECK.order.indexOf(v), j = Math.max(0, Math.min(DECK.order.length - 1, i + (k === "up" ? -1 : 1)));
    if (i !== j) { DECK.order.splice(i, 1); DECK.order.splice(j, 0, v); saveDeck(); buildDeck(); }
  }
  paintAccent();
  renderDeckSheet();
}

// ---------- «Шёлк»: dozens of thin glowing rings rippling around the cover with the music
function drawSilk(x, cx, cy, cr, t, d, r, g, b) {
  const lo = viz.low, mi = viz.mid, hi = viz.high;
  // calmer than before, and it always fits the stage: everything is scaled down to the room left around the cover
  const r0 = cr - 2 * d, lines = 22, steps = 72;
  const room = Math.max(8 * d, Math.min(cx, cy) - r0 - 6 * d);
  const want = 24 * d + (4 + 13 * lo + 5 * mi) * d * 1.25;
  const fit = Math.min(1, room / want);
  const amp = (4 + 13 * lo + 5 * mi) * d * fit;
  const glowR = Math.min(r0 * (1.6 + 0.15 * lo), Math.min(cx, cy));
  const gr = x.createRadialGradient(cx, cy, 0, cx, cy, glowR);
  gr.addColorStop(0, `rgba(${r},${g},${b},${(0.3 + 0.3 * lo).toFixed(3)})`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = gr; x.beginPath(); x.arc(cx, cy, glowR, 0, Math.PI * 2); x.fill();
  x.globalCompositeOperation = "lighter";
  const tt = t * (0.45 + 0.9 * mi);
  for (let i = 0; i < lines; i++) {
    const f = i / (lines - 1), spread = 24 * d * fit * f * (0.6 + 0.4 * lo);
    x.beginPath();
    for (let k = 0; k <= steps; k++) {
      const th = k / steps * Math.PI * 2;
      const wv = Math.sin(3 * th + tt * 1.3 + f * 2.4) * 0.62 + Math.sin(5 * th - tt * 0.95 + f * 1.6) * (0.22 + 0.35 * mi) + Math.sin(9 * th + tt * 2.2 - f * 3) * 0.16 * hi;
      const rr = r0 + spread + amp * (0.35 + 0.9 * f) * (0.5 + 0.5 * wv);
      const px = cx + rr * Math.cos(th), py = cy + rr * Math.sin(th);
      if (k) x.lineTo(px, py); else x.moveTo(px, py);
    }
    const a = Math.min(0.6, 0.07 + 0.26 * (1 - f) * (1 - f) + 0.12 * lo);
    x.strokeStyle = i % 5 === 0 ? `rgba(255,255,255,${a.toFixed(3)})` : `rgba(${r},${g},${b},${a.toFixed(3)})`;
    x.lineWidth = (0.8 + 0.9 * (1 - f)) * d;
    x.stroke();
  }
  x.globalCompositeOperation = "source-over";
}

// ================================================================== inside the iPhone app (the native HUM shell)
// The shell sets window.HUM_APP; the page tells it which colour the clock should be and what to paint behind.
if (window.HUM_APP) document.documentElement.classList.add("app");
function nativeBar(darkClock, bg) {
  if (TG && bg.startsWith("#")) try { TG.setHeaderColor(bg); TG.setBackgroundColor(bg); TG.setBottomBarColor?.(bg); } catch {}
  if (!window.HUM_APP) return;
  try { window.webkit.messageHandlers.hum.postMessage({ statusBar: darkClock ? "dark" : "light", bg: bg.startsWith("#") ? bg : "#05040a" }); } catch {}
}

// ================================================================== v39: the iPhone app's own pieces (shell 1.2)
// Real Liquid Glass can't be drawn by a web page, so on iOS 26 the shell lays a native glass capsule over ours.
// Ours stays where it is (invisible, still taking every touch); the shell only shows the picture. Ten times a second
// the page tells it where the capsule is, what it shows, and whether anything covers it (a sheet, the player).
const NATIVE = { last: "", tick: 0 };
const rectOf = el => { const r = el.getBoundingClientRect(); return [Math.round(r.left * 2) / 2, Math.round(r.top * 2) / 2, Math.round(r.width * 2) / 2, Math.round(r.height * 2) / 2]; };
function glassState() {
  const cap = $("#capsule"); if (!cap) return null;
  const r = cap.getBoundingClientRect();
  // the glass is drawn only while the capsule is what you actually see there
  const hit = r.width > 0 && document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height - 4, 30));
  const show = S.look.glass !== false && skin() !== "term" && skin() !== "retro" && !!hit && cap.contains(hit) && !playerOpen && !plMorphing && !document.hidden;
  const t = cur(), miniOn = !$("#mini").hidden && !!t;
  const tabs = [...document.querySelectorAll("#tabs .tab")];
  return {
    show, paper: document.body.classList.contains("paper"),
    rect: rectOf(cap), r: parseFloat(getComputedStyle(cap).borderTopLeftRadius) || 28,
    tabs: tabs.map(b => ({ id: b.dataset.tab, label: b.textContent.trim(), rect: rectOf(b), on: b.classList.contains("on") })),
    mini: miniOn ? {
      cover: t.cover && !t.cover.startsWith("blob:") ? t.cover : null, title: $("#miniTitle").textContent, sub: $("#miniSub").textContent,
      playing: playing(), coverRect: rectOf($("#miniCover")), textRect: rectOf($("#miniOpen .mini-text")), playRect: rectOf($("#miniPlay")),
    } : null,
  };
}
function nativeTick() {
  if (!window.HUM_GLASS) return;
  const s = glassState(); if (!s) return;
  const j = JSON.stringify(s);
  if (j === NATIVE.last) return;
  NATIVE.last = j;
  const root = document.documentElement;
  if (!s.show) { clearTimeout(NATIVE.swap); root.classList.remove("nglass-on", "nglass-fade"); }
  else root.classList.add("nglass-fade");
  try { window.webkit.messageHandlers.hum.postMessage({ glass: s }); } catch {}
  if (s.show && !root.classList.contains("nglass-on")) { clearTimeout(NATIVE.swap); NATIVE.swap = setTimeout(() => { if (glassState()?.show) root.classList.add("nglass-on"); }, 200); }
}
if (window.HUM_GLASS) {
  document.documentElement.classList.add("nglass");
  setInterval(nativeTick, 100);
  for (const ev of ["play", "pause", "playing"]) audio.addEventListener(ev, () => setTimeout(nativeTick, 0));
}

// ================================================================== v46: Telegram Mini App
if (TG) {
  TG.ready(); TG.expand();
  try { if (TG.isVersionAtLeast("7.7")) TG.disableVerticalSwipes(); } catch {}   // a swipe down is ours (the player), not "close the app"
  if (/^(ios|android)$/.test(TG.platform) && TG.isVersionAtLeast("8.0")) try { TG.requestFullscreen(); } catch {}
  for (const ev of ["safeAreaChanged", "contentSafeAreaChanged", "fullscreenChanged", "viewportChanged"]) TG.onEvent(ev, () => requestAnimationFrame(fixViewport));
  fixViewport();
  // Telegram's ← closes what is on top: a sheet, the lyrics, an artist, the player
  const topLayer = () => openSheetEl ? closeSheet : lyricsOpen ? () => setLyrics(false) : $("#artist").classList.contains("open") ? closeArtist : playerOpen ? closePlayer : null;
  TG.BackButton.onClick(() => topLayer()?.());
  setInterval(() => { const on = !!topLayer(); if (on !== TG.BackButton.isVisible) on ? TG.BackButton.show() : TG.BackButton.hide(); }, 200);
  // links out open in the browser, not inside the mini app
  document.addEventListener("click", e => { const a = e.target.closest('a[target="_blank"]'); if (a?.href) { e.preventDefault(); TG.openLink(a.href); } }, true);
  const bg = document.documentElement.style.getPropertyValue("--under") || getComputedStyle(document.body).backgroundColor;
  if (bg.startsWith("#")) nativeBar(false, bg);
}

// the heart on the lock screen / Control Center (shell 1.2): the shell asks, the page answers what is liked now
window.HUM_NATIVE = {
  like() { const t = cur(); if (t) { toggleLike(t); if (isLiked(t)) heartBurst?.(); } nativeLike(); },
  online() { if (lib.offline) connect(); },
};
function nativeLike() {
  if (!window.HUM_APP) return;
  const t = cur();
  try { window.webkit.messageHandlers.hum.postMessage({ nowLiked: !!t && isLiked(t), hasTrack: !!t }); } catch {}
}

// local testing only (wrangler dev): lets the dev tools drive the player without an account
if (location.hostname === "localhost" || location.hostname === "127.0.0.1") window.__hum = { P, setLyrics, openPlayer, closePlayer, renderPlayer, go, get morphing() { return plMorphing; }, get open() { return playerOpen; }, WAVE_OPEN, WAVE_CLOSE, plScroll, get tab() { return S.tab; }, barVals, renderTuner };

// ================================================================== v52: «Терминал» home — the stations are an FM radio
// A dial with ticks and a needle, the station name in big pixel type, an 8-bit level meter and one button.
// < > (or a swipe across the dial) tunes to the next station; the needle jumps in steps.
function renderTuner(el) {
  el.classList.add("deckmode");
  el.innerHTML = `<div class="deck tuner">
    <div class="dk-head"><div class="dk-tt"><div class="kick">~/эфир</div><div class="dk-title">Радио</div></div>
      <span class="dk-count" id="dkCount"></span>
      <button class="dk-tune" data-act="deck-tune">tune</button></div>
    <div class="tn-box">
      <div class="tn-top"><span>HUM-FM</span><span id="tnBand">ЯНДЕКС · STEREO</span></div>
      <div class="tn-dial" id="tnDial"><div class="tn-ticks" aria-hidden="true"></div><div class="tn-needle" id="tnNeedle"></div></div>
      <div class="tn-row">
        <button class="tn-k" data-tn="-1" aria-label="Предыдущий эфир">&lt;</button>
        <div class="tn-mid"><div class="tn-name" id="tnName"></div><div class="tn-sub" id="tnSub"></div></div>
        <button class="tn-k" data-tn="1" aria-label="Следующий эфир">&gt;</button>
      </div>
      <div class="tn-eq" id="tnEq" aria-hidden="true">${Array.from({ length: 24 }, (_, k) => `<i style="animation-delay:${(-((k * 37) % 120) / 100).toFixed(2)}s"></i>`).join("")}</div>
      <button class="tn-go" data-tn="go" id="tnGo">[ ВКЛЮЧИТЬ ]</button>
    </div>
    <div class="tn-desc" id="tnDesc"></div>
    <div class="dk-hint">листай &lt; &gt; или смахни шкалу, как ручку настройки</div>
  </div>`;
  updateTuner();
}
function updateTuner() {
  const list = deckList(), n = list.length;
  if (!n) return;
  DECK.i = ((DECK.i % n) + n) % n;
  const s = list[DECK.i], on = stPlaying(s) && playing();
  $("#tnName").textContent = s.t.toUpperCase();
  $("#tnSub").textContent = `${(88 + (DECK.i + 0.5) * 20 / n).toFixed(1)} FM · ${s.tp.toLowerCase()}`;
  $("#tnDesc").textContent = s.d;
  $("#tnNeedle").style.left = ((DECK.i + 0.5) / n * 100).toFixed(2) + "%";
  $("#tnGo").textContent = on ? "[ ПАУЗА ]" : stPlaying(s) && cur() ? "[ ПРОДОЛЖИТЬ ]" : "[ ВКЛЮЧИТЬ ]";
  $("#tnEq").classList.toggle("on", on);
  const cnt = $("#dkCount"); if (cnt) cnt.textContent = `${DECK.i + 1} / ${n}`;
  if (S.look.accent === "mood") paintAccent();
}
function tuneBy(d) { DECK.i += d; saveDeck(); updateTuner(); }
$("#page-wave").addEventListener("click", e => {
  const b = e.target.closest("[data-tn]");
  if (!b) return;
  if (b.dataset.tn === "go") { const s = deckList()[DECK.i]; if (s) playStation(s); setTimeout(updateTuner, 60); }
  else tuneBy(+b.dataset.tn);
});
// a swipe across the dial turns the knob: one station per 44px
{
  let x0 = null, moved = 0;
  $("#page-wave").addEventListener("pointerdown", e => { if (e.target.closest("#tnDial, .tn-mid")) { x0 = e.clientX; moved = 0; } });
  window.addEventListener("pointermove", e => {
    if (x0 == null) return;
    const steps = Math.trunc((e.clientX - x0) / 44);
    if (steps !== moved) { tuneBy(steps - moved); moved = steps; }
  });
  window.addEventListener("pointerup", () => { x0 = null; });
  window.addEventListener("pointercancel", () => { x0 = null; });
}

// ── «Жидкий неон» (skin "cover"): a WebGL layer under the full-screen player. Neon from the cover colours,
// and real liquid glass under the actual buttons / cover / seek bar: it refracts the neon, splits colours at
// the rim, drops wander between the controls and merge, and a drop follows the finger. ──
const liq = (() => {
  const cv = document.createElement("canvas");
  cv.className = "liq"; cv.setAttribute("aria-hidden", "true");
  pl.prepend(cv);
  const gl = cv.getContext("webgl", { antialias: false, premultipliedAlpha: false, powerPreference: "high-performance" });
  if (!gl) { cv.remove(); return null; }
  const MAX = 16;
  const FS = `precision highp float;
uniform vec2 uR; uniform float uK, uT, uBT, uLvl, uKick;
uniform vec4 uS[${MAX}]; uniform float uSr[${MAX}]; uniform int uN;
uniform vec4 uPlay; uniform vec4 uTool; uniform vec4 uCov;
uniform vec3 uPtr; uniform vec4 uRip; uniform vec3 c1, c2, c3;
float smin(float a, float b, float k){ float h = clamp(.5 + .5*(b-a)/k, 0., 1.); return mix(b, a, h) - k*h*(1.-h); }
float sdC(vec2 p, vec2 c, float r){ return length(p-c) - r; }
float sdR(vec2 p, vec2 c, vec2 b, float r){ vec2 q = abs(p-c) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float scene(vec2 p){
  float t = uT;
  vec2 w = p + vec2(sin(p.y*.034 + t*1.6), cos(p.x*.03 + t*1.3))*2.2;
  float d = 1e4;
  for (int i = 0; i < ${MAX}; i++){ if (i >= uN) break; vec4 s = uS[i]; d = smin(d, sdR(w, s.xy, s.zw, uSr[i]), 13.); }
  if (uPlay.w > 0.){
    float a = .5 + .5*sin(t*.9);
    d = smin(d, sdC(w, vec2(mix(uPlay.x - uPlay.w*2.1, uPlay.x + uPlay.w*2.1, a), uPlay.y + uPlay.z*.6*sin(t*1.7)), 8.), 17.);
    d = smin(d, sdC(w, vec2(uPlay.x + uPlay.w*1.5*cos(t*.6), uPlay.y - uPlay.z*1.35 + 6.*sin(t*1.3)), 6.5), 15.);
  }
  if (uTool.w > 0.) d = smin(d, sdC(w, vec2(mix(uTool.x, uTool.y, .5 + .5*sin(t*.8)), uTool.z + 5.*cos(t*2.)), 9.), 15.);
  if (uCov.w > 0.){
    float f = fract(t*.16);
    d = smin(d, sdC(w, vec2(uCov.x + 3.*sin(t*3.), uCov.y + uCov.z*smoothstep(.05, .85, f)), 7. + 3.*sin(f*3.14)), 15.);
  }
  if (uPtr.z > .5) d = smin(d, sdC(w, uPtr.xy, uPtr.z), 30.);
  return d;
}
vec3 bg(vec2 p){
  float t = uBT;
  vec2 S = uR/uK;
  vec3 col = mix(vec3(.03, .0, .06), vec3(.0, .01, .035), p.y/S.y);
  vec2 b1 = vec2(S.x*(.5 + .38*sin(t*.31)), S.y*(.3 + .2*cos(t*.27)));
  vec2 b2 = vec2(S.x*(.5 + .4*cos(t*.23 + 1.)), S.y*(.72 + .18*sin(t*.29)));
  vec2 b3 = vec2(S.x*(.5 + .42*sin(t*.19 + 3.)), S.y*(.5 + .34*sin(t*.21 + 1.)));
  col += c1*(.36 + .2*uKick)*exp(-dot(p-b1, p-b1)/26000.);
  col += c2*.3*exp(-dot(p-b2, p-b2)/24000.);
  col += c3*.34*exp(-dot(p-b3, p-b3)/30000.);
  float amp = 30. + 22.*uLvl + 18.*uKick;
  for (int i = 0; i < 4; i++){
    float fi = float(i);
    float y = S.y*(.16 + fi*.235) + amp*sin(p.x*.014 + t*(.6 + fi*.13) + fi*1.7) + 16.*sin(p.x*.031 - t*.9 + fi);
    float dd = abs(p.y - y);
    vec3 nc = i == 0 ? c1 : (i == 1 ? c2 : (i == 2 ? c3 : c2));
    col += nc*(1.4/(dd*.3 + 1.))*.26 + nc*smoothstep(2.6, 0., dd)*.8 + vec3(smoothstep(1.1, 0., dd)*.5);
  }
  vec2 g = abs(fract(p/44.) - .5)*44.;
  col += c3*smoothstep(1., 0., min(g.x, g.y))*.06;
  return col;
}
void main(){
  vec2 p = vec2(gl_FragCoord.x, uR.y - gl_FragCoord.y)/uK;
  if (uRip.w > 0.){
    vec2 v = p - uRip.xy; float dl = length(v) + .001; float age = uRip.z;
    p += v/dl*sin(dl*.11 - age*16.)*exp(-pow((dl - age*320.)/50., 2.))*exp(-age*1.4)*12.;
  }
  float d = scene(p);
  vec3 tint = mix(c1, c2, .5 + .5*sin(p.y*.01 + uT));
  vec3 col = bg(p) + tint*exp(-max(d, 0.)/10.)*.16;
  if (d < 1.5){
    vec2 gr = vec2(scene(p + vec2(1., 0.)) - scene(p - vec2(1., 0.)), scene(p + vec2(0., 1.)) - scene(p - vec2(0., 1.)));
    vec2 n = normalize(gr + 1e-5);
    float edge = 1. - clamp(-d/20., 0., 1.);
    vec2 off = -n*pow(edge, 2.2)*38.;
    vec3 rc = vec3(bg(p + off).r, bg(p + off*1.14).g, bg(p + off*1.3).b)*1.08 + .025;
    vec2 Ld = normalize(vec2(-.55, -.85));
    float sp = pow(max(dot(n, Ld), 0.), 2.)*pow(edge, 5.);
    float sp2 = pow(max(dot(n, -Ld), 0.), 2.)*pow(edge, 7.);
    rc += vec3(1.)*sp*.95 + tint*sp2*.8 + vec3(smoothstep(1.8, 0., abs(d + 1.2))*.35);
    rc *= 1. - .14*smoothstep(.3, .9, edge)*(1. - sp);
    col = mix(col, rc, smoothstep(.75, -.75, d));
  }
  gl_FragColor = vec4(1. - exp(-col*1.35), 1.);
}`;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn("liq", gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { cv.remove(); return null; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const al = gl.getAttribLocation(prog, "a"); gl.enableVertexAttribArray(al); gl.vertexAttribPointer(al, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  for (const n of ["uR", "uK", "uT", "uBT", "uLvl", "uKick", "uS", "uSr", "uN", "uPlay", "uTool", "uCov", "uPtr", "uRip", "c1", "c2", "c3"]) U[n] = gl.getUniformLocation(prog, n);

  // three neon hues from the cover colour: the cover's own hue, and two far around the wheel
  const neon = rgb => {
    const [r, g, b] = rgb.map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = d < 0.04 ? 290 : mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
    const f = H => { H = ((H % 360) + 360) % 360; const k = n => (n + H / 30) % 12, a = 1 * Math.min(.55, .45);
      return [0, 8, 4].map(n => .55 - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))); };
    return [f(h), f(h + 150), f(h + 250)];
  };
  const st = { t: 0, bt: 0, k: 1, ptr: { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, r: 0, on: false }, rip: { x: 0, y: 0, age: 9 }, cols: null };
  const loc = e => { const r = pl.getBoundingClientRect(), sx = r.width / (pl.offsetWidth || 1); return [(e.clientX - r.left) / sx, (e.clientY - r.top) / sx]; };
  pl.addEventListener("pointerdown", e => { if (!on()) return; const [x, y] = loc(e); Object.assign(st.ptr, { x, y, tx: x, ty: y, vx: 0, vy: 0, on: true }); }, { passive: true });
  addEventListener("pointermove", e => { if (!st.ptr.on) return; const [x, y] = loc(e); st.ptr.tx = x; st.ptr.ty = y; }, { passive: true });
  const up = e => { if (!st.ptr.on) return; st.ptr.on = false; const [x, y] = loc(e); Object.assign(st.rip, { x, y, age: 0 }); };
  addEventListener("pointerup", up, { passive: true }); addEventListener("pointercancel", up, { passive: true });

  const on = () => skin() === "cover" && S.look.glass !== false && playerOpen && !pl.hidden && !document.hidden;
  const S4 = new Float32Array(MAX * 4), SR = new Float32Array(MAX);
  let last = performance.now();
  function tick(now){
    requestAnimationFrame(tick);
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (!on()) return;
    const W = pl.offsetWidth, H = pl.offsetHeight;
    const k = Math.min(devicePixelRatio || 1, 1.6);
    if (cv.width !== Math.round(W * k) || cv.height !== Math.round(H * k)) { cv.width = Math.round(W * k); cv.height = Math.round(H * k); }
    const slow = S.look.motion === "reduced" || matchMedia("(prefers-reduced-motion: reduce)").matches ? .3 : 1;
    const play = typeof playing === "function" && playing();
    st.t += dt * slow; st.bt += dt * slow * (play ? 1 : .25);
    let kick = 0;
    try { kick = typeof bandsAt === "function" ? bandsAt(audio.currentTime || 0)[3] * viz.level : 0; } catch {}
    // where the real controls are, in the player's own pixels
    const pr = pl.getBoundingClientRect(), sx = pr.width / (W || 1);
    let n = 0;
    const box = el => { if (!el || el.hidden || !el.offsetParent) return null; const r = el.getBoundingClientRect(); if (!r.width) return null;
      return { x: (r.left - pr.left + r.width / 2) / sx, y: (r.top - pr.top + r.height / 2) / sx, w: r.width / sx, h: r.height / sx }; };
    const add = (x, y, hw, hh, rad) => { if (n >= MAX) return; S4.set([x, y, hw, hh], n * 4); SR[n] = Math.min(rad, hw, hh); n++; };
    const circ = (el, rr) => { const b = box(el); if (b) add(b.x, b.y, rr ?? Math.min(b.w, b.h) / 2, rr ?? Math.min(b.w, b.h) / 2, rr ?? Math.min(b.w, b.h) / 2); return b; };
    circ($("#plClose"), 20);
    const cov = box($("#plCover")), lyr = box($("#lyrics"));
    const big = lyr || cov;
    if (big) add(big.x, big.y, big.w / 2 + 9, big.h / 2 + 9, lyr ? 26 : 21);
    const sk = box($("#seek"));
    if (sk) { add(sk.x, sk.y, sk.w / 2 + 6, 6, 6); const f = (+$("#seek").value || 0) / 1000; add(sk.x - sk.w / 2 + sk.w * f, sk.y, 11, 11, 11); }
    circ($("#plPrev"), 29); const pb = circ($("#plPlay"), 42); circ($("#plNext"), 29);
    const tools = [...pl.querySelectorAll(".pl-tools .cb")].map(el => circ(el, 20)).filter(Boolean);
    gl.viewport(0, 0, cv.width, cv.height);
    gl.uniform2f(U.uR, cv.width, cv.height); gl.uniform1f(U.uK, cv.width / W);
    gl.uniform1f(U.uT, st.t); gl.uniform1f(U.uBT, st.bt); gl.uniform1f(U.uLvl, viz.level); gl.uniform1f(U.uKick, Math.min(1, kick || 0));
    gl.uniform4fv(U.uS, S4); gl.uniform1fv(U.uSr, SR); gl.uniform1i(U.uN, n);
    gl.uniform4f(U.uPlay, pb ? pb.x : 0, pb ? pb.y : 0, 42, pb ? 42 : 0);
    gl.uniform4f(U.uTool, tools.length > 1 ? tools[0].x : 0, tools.length > 1 ? tools[tools.length - 1].x : 0, tools.length ? tools[0].y : 0, tools.length > 1 ? 1 : 0);
    gl.uniform4f(U.uCov, cov && !lyr ? cov.x + cov.w / 2 - 22 : 0, cov ? cov.y + cov.h / 2 + 6 : 0, 52, cov && !lyr ? 1 : 0);
    const p = st.ptr;
    p.vx = (p.vx + (p.tx - p.x) * .09) * .8; p.vy = (p.vy + (p.ty - p.y) * .09) * .8; p.x += p.vx; p.y += p.vy;
    p.r += ((p.on ? 28 - Math.min(10, Math.hypot(p.vx, p.vy) * .5) : 0) - p.r) * (p.on ? .15 : .08);
    gl.uniform3f(U.uPtr, p.x, p.y, p.r > 1 ? p.r : 0);
    st.rip.age += dt; gl.uniform4f(U.uRip, st.rip.x, st.rip.y, st.rip.age, st.rip.age < 3 ? 1 : 0);
    // colours follow the cover smoothly
    const want = neon(viz.color || viz.target);
    st.cols = st.cols ? st.cols.map((c, i) => c.map((v, j) => v + (want[i][j] - v) * .05)) : want;
    gl.uniform3fv(U.c1, st.cols[0]); gl.uniform3fv(U.c2, st.cols[1]); gl.uniform3fv(U.c3, st.cols[2]);
    const css = c => `rgb(${c.map(v => Math.round(v * 255)).join(",")})`;
    pl.style.setProperty("--neon1", css(st.cols[0])); pl.style.setProperty("--neon2", css(st.cols[1]));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  requestAnimationFrame(tick);
  return { cv };
})();
