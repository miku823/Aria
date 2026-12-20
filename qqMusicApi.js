// QQ 音乐适配层：内嵌 @yakult-green-tea/qq-music-api 服务于 Electron 主进程，
// 本模块负责服务的启动/停止，以及作为本地 HTTP 客户端调用它。
// 搜索/歌词/公开歌单可匿名；播放、我的歌单、我喜欢等需扫码登录后的会话 token。
// 会话 token（qqmusic_session）与加密密钥持久化到 userData/qq-api 下。

const path = require("path");
const fs = require("fs");
const net = require("net");
const crypto = require("crypto");

let port = 0;
let server = null;
let stateDir = "";
let sessionToken = "";
let secret = "";
let readyPromise = null;

/* ------------------ 服务生命周期 ------------------ */

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
  });
}

function loadOrCreateSecret() {
  const f = path.join(stateDir, "secret.txt");
  try {
    const s = fs.readFileSync(f, "utf8").trim();
    if (s) return s;
  } catch (e) { /* 不存在则新建 */ }
  const s = crypto.randomBytes(32).toString("hex");
  try { fs.writeFileSync(f, s); } catch (e) { /* 忽略 */ }
  return s;
}

function loadSession() {
  try { return fs.readFileSync(path.join(stateDir, "session.txt"), "utf8").trim(); }
  catch (e) { return ""; }
}
function saveSession(token) {
  try { fs.writeFileSync(path.join(stateDir, "session.txt"), token || ""); }
  catch (e) { /* 忽略 */ }
}

/**
 * 在主进程内嵌启动 QQ 音乐服务。只应调用一次（重复 require 会命中模块缓存）。
 * 返回一个 resolve 为端口的 Promise；后续所有请求都应 await 它。
 */
function startServer(userDataDir) {
  if (readyPromise) return readyPromise;
  stateDir = path.join(userDataDir, "qq-api");
  try { fs.mkdirSync(stateDir, { recursive: true }); } catch (e) { /* 忽略 */ }
  secret = loadOrCreateSecret();
  sessionToken = loadSession();

  readyPromise = (async () => {
    port = await getFreePort();
    // 该包在 require 时即读取环境变量并调用 listen
    process.env.PORT = String(port);
    process.env.AUTO_OPEN_EXPLORER = "false";
    process.env.QQ_DISABLE_UPDATE_CHECK = "true";
    process.env.QQ_AUTH_STATE_PATH = path.join(stateDir, "qq-device.json");
    process.env.QQ_AUTH_SESSION_PATH = path.join(stateDir, "qq-session.enc");
    process.env.QQ_SESSION_SECRET = secret;

    const qqApi = require("@yakult-green-tea/qq-music-api");
    server = qqApi.server || (qqApi.default && qqApi.default.server);
    if (!server) throw new Error("QQ 音乐服务启动失败：未暴露 HTTP server");

    await new Promise((resolve, reject) => {
      if (server.listening) return resolve();
      server.once("listening", resolve);
      server.once("error", reject);
    });
    // 绑定后屏蔽后续 socket 错误，避免未捕获异常拖垮主进程
    server.on("error", () => {});
    return port;
  })();

  return readyPromise;
}

async function stopServer() {
  try {
    if (server && server.listening) await new Promise((r) => server.close(r));
  } catch (e) { /* 忽略 */ }
}

/* ------------------ 本地服务请求 ------------------ */

async function api(p, opts = {}) {
  if (readyPromise) await readyPromise;
  if (!port) throw new Error("QQ 音乐服务未启动");
  const headers = {};
  if (opts.withSession !== false && sessionToken) headers["x-qq-session"] = sessionToken;
  const res = await fetch("http://127.0.0.1:" + port + p, {
    headers,
    signal: AbortSignal.timeout(35000)
  });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error("QQ 音乐服务返回解析失败");
  }
}

/* ------------------ 归一化 ------------------ */

function getCoverUrl(albummid) {
  return "https://y.gtimg.cn/music/photo_new/T002R300x300M000" + albummid + ".jpg?max_age=2592000";
}

// 兼容包内统一的歌曲模型（mid/name/title/album.mid）与上游原始字段（songmid/songname/albummid）
function normalizeSong(s) {
  if (!s) return null;
  const mid = s.songmid || s.mid || "";
  if (!mid) return null;
  const title = s.songname || s.title || s.name || "未知歌曲";
  const singers = Array.isArray(s.singer) ? s.singer : [];
  const artist =
    singers.map((a) => a && (a.name || a.title)).filter(Boolean).join(" / ") ||
    s.singername || "未知艺术家";
  const albumObj = s.album && typeof s.album === "object" ? s.album : {};
  const albummid = s.albummid || albumObj.mid || "";
  const album = s.albumname || albumObj.name || albumObj.title || "未知专辑";
  const duration = typeof s.interval === "number" ? s.interval : 0;
  return {
    rawId: String(mid),
    id: "qq:" + mid,
    kind: "online",
    source: "qq",
    title,
    artist,
    album,
    albumId: albummid,
    duration,
    cover: albummid ? getCoverUrl(albummid) : null,
    src: null,
    lyrics: null
  };
}

function normalizePlaylist(p) {
  if (!p) return null;
  const id = String(p.tid || p.dissid || p.id || p.dirid || "");
  if (!id) return null;
  let cover = p.picurl || p.diss_cover || p.logo || p.coverUrl || p.bigpicUrl || p.picUrl || null;
  if (cover && cover.startsWith("http://")) cover = "https://" + cover.slice(7);
  return {
    id,
    name: p.title || p.diss_name || p.dissname || p.name || "未命名歌单",
    cover,
    count: p.songnum || p.song_cnt || p.song_count || p.count || 0
  };
}

/* ------------------ 搜索 / 歌词 / 播放 ------------------ */

async function search(keyword, limit = 20) {
  const q = String(keyword || "").trim();
  if (!q) return [];
  const n = Math.min(20, Math.max(1, limit || 20)); // 包 /search 上限 20
  const r = await api("/search?keyword=" + encodeURIComponent(q) + "&type=song&limit=" + n, { withSession: false });
  const items = (r && r.items) || [];
  return items.map(normalizeSong).filter(Boolean);
}

async function getLyrics(songmid) {
  const mid = String(songmid || "").trim();
  if (!mid) return "";
  const r = await api("/getLyric?songmid=" + encodeURIComponent(mid) + "&isFormat=1", { withSession: false });
  const resp = r && r.response;
  if (!resp) return "";
  const lyric = resp.lyric;
  if (typeof lyric === "string") return lyric;
  if (lyric && typeof lyric.lyric === "string") return lyric.lyric;
  return "";
}

async function getSongUrl(songmid) {
  const mid = String(songmid || "").trim();
  if (!mid) throw new Error("缺少 songmid");
  const r = await api("/getMusicPlay?songmid=" + encodeURIComponent(mid) + "&quality=best");
  const info = r && r.data && r.data.playUrl && r.data.playUrl[mid];
  if (!info) throw new Error("未返回播放信息");
  if (info.url) return info.url; // 包已拼好 CDN，直接使用
  if (!sessionToken) throw new Error("该歌曲需登录 QQ 音乐后播放，请扫码登录");
  throw new Error(info.error || "无法获取播放地址（可能为 VIP 或无版权）");
}

/* ------------------ 我的歌单 / 歌单歌曲 ------------------ */

async function getMyPlaylists() {
  if (!sessionToken) throw new Error("请先扫码登录 QQ 音乐");
  const r = await api("/user/playlist");
  const list = (r && r.playlist) || (r && r.data && r.data.playlist) || [];
  return list.map(normalizePlaylist).filter(Boolean);
}

async function ownedPlaylistDetail(tid, limit) {
  const n = Math.min(100, Math.max(1, limit || 100));
  const r = await api("/user/playlist-detail?tid=" + encodeURIComponent(tid) + "&offset=0&limit=" + n);
  const songs = (r && r.songs) || [];
  const tracks = songs.map(normalizeSong).filter(Boolean);
  return { id: String(tid), name: "", total: (r && r.total) || tracks.length, cover: null, tracks };
}

async function publicPlaylistDetail(disstid, limit) {
  const r = await api("/getSongListDetail?disstid=" + encodeURIComponent(disstid), { withSession: false });
  const resp = r && r.response;
  if (resp && resp.subcode === 4000) throw new Error("该歌单为私密或需要登录后查看");
  const cd = resp && resp.cdlist && resp.cdlist[0];
  if (!cd) throw new Error((resp && (resp.msg || resp.message)) || "歌单加载失败");
  let tracks = (cd.songlist || []).map(normalizeSong).filter(Boolean);
  if (limit && tracks.length > limit) tracks = tracks.slice(0, limit);
  return {
    id: String(disstid),
    name: cd.dissname || "歌单",
    total: cd.total_song_num || tracks.length,
    cover: cd.logo || null,
    tracks
  };
}

async function getPlaylistSongs(dissid, limit = 200) {
  const id = String(dissid || "").trim();
  if (!id) throw new Error("缺少歌单 id");
  // 已登录时优先用户接口（可读私密/自己的/我喜欢），失败回退公开接口
  if (sessionToken) {
    try {
      return await ownedPlaylistDetail(id, limit);
    } catch (e) { /* 回退公开 */ }
  }
  return publicPlaylistDetail(id, limit);
}

/* ------------------ 扫码登录 ------------------ */

function extractToken(cookieStr) {
  const m = String(cookieStr || "").match(/qqmusic_session=([^;]+)/);
  return m ? m[1] : "";
}

async function getLoginChannels() {
  const r = await api("/login/channels", { withSession: false });
  return (r && r.data && r.data.channels) || ["qq", "wechat", "qqmusic"];
}

async function qrCreate(channel) {
  const ch = channel || "qqmusic";
  const k = await api("/login/qr/key?channel=" + ch, { withSession: false });
  const key = k && k.data && k.data.unikey;
  if (!key) throw new Error("获取二维码 key 失败");
  const c = await api("/login/qr/create?key=" + encodeURIComponent(key), { withSession: false });
  const qrimg = c && c.data && c.data.qrimg;
  if (!qrimg) throw new Error("生成二维码失败");
  return { key, qrimg, channel: ch };
}

async function qrCheck(key) {
  const r = await api("/login/qr/check?key=" + encodeURIComponent(key), { withSession: false });
  const code = r && r.code;
  let status = "wait";
  if (code === 802) status = "confirm";
  else if (code === 803) status = "success";
  else if (code === 800) status = "expired";
  if (code === 803 && r.cookie) {
    const token = extractToken(r.cookie);
    if (token) {
      sessionToken = token;
      saveSession(token);
    }
  }
  return { status, message: (r && (r.message || r.msg)) || "" };
}

async function getLoginStatus() {
  try {
    const r = await api("/login/status");
    const profile = r && r.data && r.data.profile;
    return { loggedIn: !!profile, profile: profile || null };
  } catch (e) {
    return { loggedIn: false, profile: null };
  }
}

async function logout() {
  try { await api("/logout"); } catch (e) { /* 忽略 */ }
  sessionToken = "";
  saveSession("");
}

function hasSession() {
  return !!sessionToken;
}

module.exports = {
  startServer,
  stopServer,
  search,
  getLyrics,
  getSongUrl,
  getCoverUrl,
  getMyPlaylists,
  getPlaylistSongs,
  getLoginChannels,
  qrCreate,
  qrCheck,
  getLoginStatus,
  logout,
  hasSession
};
