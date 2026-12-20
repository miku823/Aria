/* ============================================================
   Aria · 第三方音乐 API 适配层（主进程 / Node）
   ------------------------------------------------------------
   数据源：网易云音乐公开接口（搜索 / 封面 / 播放地址 / 歌词）
   设计原则：
     1. 所有外网请求都在主进程发起，避免渲染进程跨域与 CORS 限制；
     2. 用“适配层”把上游不稳定的返回结构转换成内部稳定 DTO；
     3. 播放地址解析到最终 CDN 地址（CDN 已返回 ACAO:* ，
        渲染进程可设置 crossOrigin 让 WebAudio 可视化正常工作）。
   ============================================================ */

const https = require("https");
const http = require("http");

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const REFERER = "https://music.163.com/";
const BASE_HEADERS = {
  "User-Agent": UA,
  Referer: REFERER,
  Cookie: "appver=2.0.2; os=pc",
  Accept: "*/*"
};

const REQ_TIMEOUT = 12000;

/**
 * 发起 GET 请求，自动跟随 3xx 重定向，返回最终响应。
 * @param {string} url
 * @param {object} [extraHeaders]
 * @param {boolean} [drainBody] 是否读取完整响应体（默认读取）
 */
function get(url, extraHeaders = {}, drainBody = true, redirects = 0) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === "https:" ? https : http;
    const req = lib.get(
      url,
      { headers: { ...BASE_HEADERS, ...extraHeaders } },
      (res) => {
        if (
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location &&
          redirects < 8
        ) {
          res.resume();
          const next = new URL(res.headers.location, url).href;
          return resolve(get(next, extraHeaders, drainBody, redirects + 1));
        }
        if (!drainBody) {
          res.resume();
          return resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.alloc(0),
            finalUrl: res.responseUrl || url
          });
        }
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks)
          })
        );
      }
    );
    req.on("error", reject);
    req.setTimeout(REQ_TIMEOUT, () => req.destroy(new Error("timeout")));
  });
}

function parseJson(buf) {
  try {
    return JSON.parse(buf.toString("utf8"));
  } catch (e) {
    return null;
  }
}

/* ------------------ 接口实现 ------------------ */

/**
 * 搜索歌曲，返回内部统一 DTO（已批量补齐封面）。
 */
async function search(keyword, limit = 30) {
  const kw = encodeURIComponent(String(keyword || "").trim());
  if (!kw) return [];

  const url =
    `https://music.163.com/api/search/get/web?s=${kw}` +
    `&type=1&offset=0&total=true&limit=${Math.min(60, Math.max(1, limit))}`;

  let res;
  try {
    res = await get(url);
  } catch (e) {
    throw new Error("搜索请求失败：" + (e.message || "网络错误"));
  }
  if (res.status !== 200) {
    throw new Error(`搜索接口返回 ${res.status}`);
  }
  const data = parseJson(res.body);
  if (!data || data.code !== 200 || !data.result) {
    throw new Error("搜索结果解析失败");
  }
  const songs = data.result.songs || [];

  // 归一化为内部 DTO
  const list = songs.map((s) => {
    const artists = Array.isArray(s.artists) ? s.artists : [];
    const artist = artists.map((a) => a.name).filter(Boolean).join(" / ") || "未知艺术家";
    const album = (s.album && s.album.name) || "未知专辑";
    const duration = typeof s.duration === "number" ? s.duration / 1000 : 0;
    return {
      rawId: String(s.id),
      id: "ne:" + s.id,
      kind: "online",
      source: "netease",
      title: s.name || "未知歌曲",
      artist,
      album,
      albumId: s.album ? String(s.album.id) : "",
      duration: Math.round(duration * 10) / 10,
      cover: null,
      src: null,
      lyrics: null
    };
  });

  // 批量补齐封面（一次 song/detail 请求）
  if (list.length) {
    try {
      const coverMap = await getCovers(list.map((t) => t.rawId));
      list.forEach((t) => {
        if (coverMap[t.rawId]) t.cover = coverMap[t.rawId];
      });
    } catch (e) {
      // 封面失败不阻塞搜索结果，渲染层会回退到生成封面
    }
  }

  return list;
}

/**
 * 批量获取封面：调用 song/detail ，返回 rawId -> 封面 URL 的映射。
 */
async function getCovers(rawIds) {
  const ids = [...new Set((rawIds || []).map(String).filter(Boolean))];
  if (!ids.length) return {};
  const param = encodeURIComponent("[" + ids.join(",") + "]");
  const url = `https://music.163.com/api/song/detail?ids=${param}`;
  const map = {};
  let res;
  try {
    res = await get(url);
  } catch (e) {
    return map;
  }
  const data = parseJson(res.body);
  if (!data || !Array.isArray(data.songs)) return map;
  data.songs.forEach((s) => {
    const pic = s && s.album && s.album.picUrl;
    if (pic) {
      // 服务端缩放为 300x300 ，减少加载体积
      map[String(s.id)] = pic + (pic.includes("?") ? "&" : "?") + "param=300y300";
    }
  });
  return map;
}

/**
 * 获取可播放的音频 URL ，跟随重定向到最终 CDN 地址。
 */
async function getSongUrl(rawId) {
  const id = String(rawId);
  if (!id) throw new Error("缺少歌曲 id");
  const url = `https://music.163.com/song/media/outer/url?id=${id}.mp3`;
  let res;
  try {
    // 不读取完整 body ，只解析重定向链得到最终地址
    res = await get(url, {}, false);
  } catch (e) {
    throw new Error("播放地址解析失败：" + (e.message || "网络错误"));
  }
  const ctype = (res.headers["content-type"] || "").toLowerCase();
  // 最终地址不是音频（可能是需要 VIP / 下架），返回空让上层提示
  if (
    res.status !== 200 ||
    (!ctype.includes("audio") && !ctype.includes("octet-stream") && !ctype.includes("mpeg"))
  ) {
    // 兜底：返回原始 outer 地址，交由渲染层尝试
    return url;
  }
  return res.finalUrl || url;
}

/**
 * 获取歌词（LRC 文本，UTF-8 字符串）。
 */
async function getLyrics(rawId) {
  const id = String(rawId);
  if (!id) return "";
  const url = `https://music.163.com/api/song/lyric?id=${id}&lv=1&kv=1&tv=-1`;
  let res;
  try {
    res = await get(url);
  } catch (e) {
    return "";
  }
  const data = parseJson(res.body);
  if (!data) return "";
  const lrc = (data.lrc && data.lrc.lyric) || "";
  // 部分歌曲纯音乐返回 "暂无歌词" 之类占位，统一清空
  if (/暂无歌词|纯音乐|no lyrics/i.test(lrc) && lrc.length < 40) return "";
  return lrc;
}

module.exports = { search, getCovers, getSongUrl, getLyrics };
