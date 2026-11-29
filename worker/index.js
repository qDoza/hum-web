// HUM web — the Cloudflare Worker behind the iPhone app.
//
// Browsers may not call the Yandex Music / SoundCloud APIs directly (no CORS), so the app talks to
// this Worker on its own origin and the Worker forwards each request. Tokens live only on the phone
// and arrive per request in headers; the Worker stores nothing and logs nothing.
//
//   /api/ya/<path>       → api.music.yandex.net/<path>      (x-ya-token)
//   /api/ya-stream?id=   → signed direct mp3 link for a Yandex track
//   /api/ya-lyrics?id=   → the track's lyrics text (LRC when synced)
//   /api/sc/<path>       → api-v2.soundcloud.com/<path>     (x-sc-token, client_id added here)
//   /api/sc-client-id    → SoundCloud's current public client_id
//   /api/pipe?u=         → streams audio from Yandex storage / SoundCloud CDN (fallback only)
//   /api/ya-device       → Yandex sign-in by code: start (ya.ru/device), then poll for the token
//   /api/vk/auth         → VK sign-in (experimental, see below)
//   /api/vk/<method>     → api.vk.com/method/<method>         (x-vk-token)
// Everything else is the static app in /public.

const YA = "https://api.music.yandex.net/";
const SC = "https://api-v2.soundcloud.com/";
const SIGN_SALT = "XGRlBW9FXlekgbPrRHuSiA";
const LYRICS_KEY = "p93jhgh689SBReK6ghtw62";
// the Yandex Music app's own OAuth client: only its tokens are accepted by the music API
const YA_CLIENT_ID = "23cabbbdc6cd418abb4b39c32c41195d";
const YA_CLIENT_SECRET = "53bc75238f0c4d08a118e51fe9203300";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

// Android app (Trusted Web Activity in D:\Claude\HumAndroid): lets Chrome open the site full-screen, without its URL bar
const ASSET_LINKS = [{
  relation: ["delegate_permission/common.handle_all_urls"],
  target: { namespace: "android_app", package_name: "ru.qdoza.hum",
    sha256_cert_fingerprints: ["BF:0C:DE:8E:C4:BE:52:7F:ED:17:98:1A:71:6D:E1:28:21:B6:E4:28:99:32:76:96:05:76:FC:57:EB:7C:83:FB"] },
}];

let scClientId = null;          // cached per isolate
let scClientIdAt = 0;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;
    try {
      if (p.startsWith("/api/ya/")) return await proxyYandex(request, p.slice(8) + url.search);
      if (p === "/api/ya-stream") return await yandexStream(request, url.searchParams.get("id"));
      if (p === "/api/ya-lyrics") return await yandexLyrics(request, url.searchParams.get("id"), url.searchParams.get("synced") === "1");
      if (p === "/api/sc-client-id") return json({ clientId: await clientId(url.searchParams.get("fresh") === "1") });
      if (p.startsWith("/api/sc/")) return await proxySoundCloud(request, p.slice(8) + url.search);
      if (p === "/api/pipe") return await pipe(request, url.searchParams.get("u"));
      if (p === "/api/img") return await img(url.searchParams.get("u"));
      if (p === "/api/ya-device" && request.method === "POST") return await yaDeviceStart();
      if (p === "/api/ya-device/token" && request.method === "POST") return await yaDeviceToken(request);
      if (p === "/api/vk/auth" && request.method === "POST") return await vkAuth(request);
      if (p.startsWith("/api/vk/")) return await vkMethod(request, p.slice(8), url.searchParams);
      if (p === "/api/pair" && request.method === "POST") return await pairPut(request, env);
      if (p.startsWith("/api/pair/")) return await pairTake(env, p.slice(10));
      if (p === "/.well-known/assetlinks.json") return json(ASSET_LINKS);
      if (p.startsWith("/api/")) return json({ error: "not found" }, 404);
    } catch (e) {
      return json({ error: String(e?.message || e) }, 502);
    }
    return env.ASSETS.fetch(request);
  },
};

// ------------------------------------------------------------------ helpers

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}

function yaHeaders(request, extra = {}) {
  const h = { "X-Yandex-Music-Client": "YandexMusicAndroid/24023621", "Accept-Language": "ru", ...extra };
  const t = request.headers.get("x-ya-token");
  if (t) h.Authorization = "OAuth " + t;
  return h;
}

async function passBody(request) {
  return request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();
}

function relay(r) {
  const h = new Headers();
  h.set("content-type", r.headers.get("content-type") || "application/json");
  h.set("cache-control", "no-store");
  return new Response(r.body, { status: r.status, headers: h });
}

// ------------------------------------------------------------------ Yandex

async function proxyYandex(request, path) {
  const extra = {};
  const ct = request.headers.get("content-type");
  if (ct) extra["Content-Type"] = ct;
  const r = await fetch(YA + path, { method: request.method, headers: yaHeaders(request, extra), body: await passBody(request) });
  return relay(r);
}

async function yaJson(request, path) {
  const r = await fetch(YA + path, { headers: yaHeaders(request) });
  const t = await r.text();
  if (!r.ok) throw new Error(`Яндекс ${r.status}: ${t.slice(0, 160)}`);
  return JSON.parse(t).result;
}

async function md5hex(s) {
  const d = await crypto.subtle.digest("MD5", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("");
}

async function yandexStream(request, id) {
  if (!id) return json({ error: "id required" }, 400);
  const infos = await yaJson(request, `tracks/${encodeURIComponent(id)}/download-info`);
  const best = infos.filter(i => i.codec === "mp3").sort((a, b) => (b.bitrateInKbps || 0) - (a.bitrateInKbps || 0))[0] || infos[0];
  if (!best) return json({ error: "трек недоступен" }, 404);
  const xml = await (await fetch(best.downloadInfoUrl)).text();
  const tag = n => (xml.match(new RegExp(`<${n}>([^<]*)</${n}>`)) || [])[1] || "";
  const path = tag("path");
  const sign = await md5hex(SIGN_SALT + path.slice(1) + tag("s"));
  return json({ url: `https://${tag("host")}/get-mp3/${sign}/${tag("ts")}${path}`, bitrate: best.bitrateInKbps });
}

async function yandexLyrics(request, id, synced) {
  if (!id) return json({ error: "id required" }, 400);
  const numeric = id.split(":")[0];
  const ts = Math.floor(Date.now() / 1000).toString();
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(LYRICS_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(numeric + ts));
  const sign = btoa(String.fromCharCode(...new Uint8Array(mac)));
  const get = async fmt => {
    try {
      const res = await yaJson(request, `tracks/${numeric}/lyrics?format=${fmt}&timeStamp=${ts}&sign=${encodeURIComponent(sign)}`);
      if (!res?.downloadUrl) return null;
      const t = await (await fetch(res.downloadUrl)).text();
      return t.trim() ? t : null;
    } catch { return null; }
  };
  // timed text when there is one, else the plain text (many tracks only have that)
  let text = synced ? await get("LRC") : null;
  const isLrc = !!text;
  text ||= await get("TEXT");
  return json({ synced: isLrc, text });
}

// ------------------------------------------------------------------ SoundCloud

async function clientId(fresh) {
  if (scClientId && !fresh && Date.now() - scClientIdAt < 6 * 3600_000) return scClientId;
  const html = await (await fetch("https://soundcloud.com/", { headers: { "User-Agent": UA } })).text();
  const scripts = [...html.matchAll(/<script crossorigin src="(https:\/\/[^"]+\.js)"/g)].map(m => m[1]).reverse();
  for (const src of scripts) {
    const js = await (await fetch(src, { headers: { "User-Agent": UA } })).text();
    const m = js.match(/client_id[:=]"?([A-Za-z0-9]{32})/);
    if (m) { scClientId = m[1]; scClientIdAt = Date.now(); return scClientId; }
  }
  throw new Error("не удалось получить client_id SoundCloud");
}

async function proxySoundCloud(request, pathAndQuery, retried = false) {
  const id = await clientId(retried);
  const target = new URL(SC + pathAndQuery);
  target.searchParams.set("client_id", id);
  const h = { "User-Agent": UA };
  const t = request.headers.get("x-sc-token");
  if (t) h.Authorization = "OAuth " + t;
  const r = await fetch(target, { method: request.method, headers: h, body: await passBody(request) });
  // a stale client_id answers 401/403 (with or without a user token): refresh it once
  if ((r.status === 401 || r.status === 403) && !retried) return proxySoundCloud(request, pathAndQuery, true);
  return relay(r);
}

// ------------------------------------------------------------------ pairing (desktop → iPhone)
// Desktop HUM encrypts the tokens (AES-GCM) and parks only the ciphertext here under a short id.
// The key stays in the QR link's #fragment, which never reaches this server, so the Worker cannot
// read the tokens. A code lives 15 minutes (or what the desktop asks, max 6 h) and is gone after one read.

// ------------------------------------------------------------------ Yandex sign-in by code
// The phone shows the user_code; the user opens ya.ru/device, signs in to Yandex there and types the code.
// Meanwhile the phone polls /api/ya-device/token with the device_code. Nothing is stored here.
async function yaDeviceStart() {
  const r = await fetch("https://oauth.yandex.ru/device/code", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: YA_CLIENT_ID, device_name: "HUM" }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.device_code) return json({ error: j.error_description || j.error || "Яндекс не ответил" }, 502);
  return json({ device: j.device_code, code: j.user_code, url: j.verification_url || "https://ya.ru/device", interval: j.interval || 5, expires: j.expires_in || 300 });
}
async function yaDeviceToken(request) {
  const { device } = await request.json().catch(() => ({}));
  if (!device) return json({ error: "нет кода" }, 400);
  const r = await fetch("https://oauth.yandex.ru/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "device_code", code: device, client_id: YA_CLIENT_ID, client_secret: YA_CLIENT_SECRET }),
  });
  const j = await r.json().catch(() => ({}));
  if (j.access_token) return json({ token: j.access_token });
  if (j.error === "authorization_pending" || j.error === "slow_down") return json({ pending: true });
  return json({ error: j.error === "expired_token" ? "код истёк" : j.error_description || j.error || "не получилось" }, 400);
}

async function pairPut(request, env) {
  const body = await request.json().catch(() => null);
  const blob = body?.blob;
  if (typeof blob !== "string" || blob.length > 8000 || !/^[A-Za-z0-9_-]+$/.test(blob)) return json({ error: "bad blob" }, 400);
  const ttl = Math.min(6 * 3600, Math.max(60, +body.ttl || 900));
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  const id = [...bytes].map(b => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
  await env.PAIR.put(id, blob, { expirationTtl: ttl });
  return json({ id, ttl });
}

async function pairTake(env, id) {
  if (!/^[a-z0-9]{6}$/.test(id)) return json({ error: "bad id" }, 400);
  const blob = await env.PAIR.get(id);
  if (!blob) return json({ error: "код истёк или уже использован" }, 404);
  await env.PAIR.delete(id);
  return json({ blob });
}

// ------------------------------------------------------------------ VK Music (experimental)
// VK has no public music API. Its own Android app can still read music, so the sign-in and the calls
// introduce themselves as that app. The login and password go straight through to oauth.vk.com and are
// not stored or logged here; the phone keeps only the resulting token. VK may close this at any time.

const VK_CLIENT = { id: "2274003", secret: "hHbZxrka2uZ6jB1inYsH" };
const VK_UA = "VKAndroidApp/8.52-15335 (Android 13; SDK 33; arm64-v8a; Pixel 7; ru; 2400x1080)";
const VK_V = "5.199";

async function vkAuth(request) {
  const b = await request.json().catch(() => null);
  if (!b?.username || !b?.password) return json({ error: "нужны логин и пароль" }, 400);
  const q = new URLSearchParams({
    grant_type: "password", client_id: VK_CLIENT.id, client_secret: VK_CLIENT.secret,
    username: b.username, password: b.password, v: VK_V, "2fa_supported": "1", scope: "all", lang: "ru",
  });
  if (b.code) q.set("code", b.code);
  if (b.captcha_sid) { q.set("captcha_sid", b.captcha_sid); q.set("captcha_key", b.captcha_key || ""); }
  const r = await fetch("https://oauth.vk.com/token?" + q, { headers: { "User-Agent": VK_UA } });
  const j = await r.json().catch(() => ({ error: "bad_response" }));
  // pass VK's answer on: a token, or what it wants next (2FA code, captcha) — never the password
  return json(j, j.access_token ? 200 : 400);
}

async function vkMethod(request, method, params) {
  if (!/^[a-zA-Z]+\.[a-zA-Z]+$/.test(method)) return json({ error: "bad method" }, 400);
  const t = request.headers.get("x-vk-token");
  if (!t) return json({ error: "нет токена ВК" }, 401);
  const q = new URLSearchParams(params);
  q.set("access_token", t);
  q.set("v", VK_V);
  q.set("lang", "ru");
  const r = await fetch(`https://api.vk.com/method/${method}`, { method: "POST", headers: { "User-Agent": VK_UA, "Content-Type": "application/x-www-form-urlencoded" }, body: q.toString() });
  return relay(r);
}

// ------------------------------------------------------------------ cover images (same origin, so the app can read their colours)

const IMG_HOSTS = [/^avatars\.yandex\.net$/, /\.sndcdn\.com$/, /\.userapi\.com$/, /\.vkuserphoto\.ru$/, /\.vk-portal\.net$/];

async function img(u) {
  if (!u) return json({ error: "u required" }, 400);
  const target = new URL(u);
  if (target.protocol !== "https:" || !IMG_HOSTS.some(rx => rx.test(target.hostname))) return json({ error: "host not allowed" }, 403);
  const r = await fetch(target, { cf: { cacheTtl: 86400, cacheEverything: true } });
  const out = new Headers({ "content-type": r.headers.get("content-type") || "image/jpeg", "cache-control": "public, max-age=604800" });
  return new Response(r.body, { status: r.status, headers: out });
}

// ------------------------------------------------------------------ audio pipe (fallback)

const PIPE_HOSTS = [/\.storage\.yandex\.net$/, /\.music\.yandex\.net$/, /\.yandex\.ru$/, /\.sndcdn\.com$/, /\.soundcloud\.cloud$/, /\.vkuseraudio\.net$/, /\.vk-cdn\.net$/];

async function pipe(request, u) {
  if (!u) return json({ error: "u required" }, 400);
  const target = new URL(u);
  if (target.protocol !== "https:" || !PIPE_HOSTS.some(rx => rx.test(target.hostname))) return json({ error: "host not allowed" }, 403);
  const h = {};
  const range = request.headers.get("range");
  if (range) h.Range = range;
  const r = await fetch(target, { headers: h });
  const out = new Headers();
  for (const k of ["content-type", "content-length", "content-range", "accept-ranges"]) {
    const v = r.headers.get(k);
    if (v) out.set(k, v);
  }
  return new Response(r.body, { status: r.status, headers: out });
}
