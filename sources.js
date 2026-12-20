/* ============================================================
   Aria · 音源注册表（Source Adapter Registry）
   ------------------------------------------------------------
   借鉴 Folia 的音源插件化思路：每个音源实现一个适配器（adapter），
   通过 register() 注册后即可被 UI 与播放层统一调度。
   渲染层只依赖适配器接口，不关心底层是哪个平台：

     {
       key, name, short, tag, description,
       crossOrigin: boolean,          // 音频节点是否需要 crossOrigin
       capabilities: { auth, playlists, likes },
       search(keyword, limit),
       getLyrics(rawId),
       getSongUrl(rawId),
       // 可选（需 capabilities.auth）
       auth: { status, qrCreate, qrCheck, logout },
       authChannels: [{ key, label }],
       getMyPlaylists(),
       getPlaylistSongs(id, limit)
     }

   新增音源只需：实现适配器 + 在主进程暴露对应 IPC，
   然后在本文件 register() 一次，UI 的音源切换会自动出现。
   ============================================================ */

const AriaSources = (() => {
  const adapters = new Map();

  function register(adapter) {
    if (!adapter || !adapter.key) throw new Error("音源适配器缺少 key");
    adapters.set(adapter.key, adapter);
    return adapter;
  }

  const get = (key) => adapters.get(key) || null;
  const has = (key) => adapters.has(key);
  const list = () => [...adapters.values()];

  // 统一调用主进程 IPC：环境不支持或异常时返回 { ok:false, error }
  function call(fnName, ...args) {
    const api = window.ariaApi;
    if (!api || !api.available || typeof api[fnName] !== "function") {
      return Promise.resolve({ ok: false, error: "当前环境不支持在线音乐" });
    }
    return Promise.resolve()
      .then(() => api[fnName](...args))
      .catch((err) => ({ ok: false, error: (err && err.message) || "网络错误" }));
  }

  /* ------------------ 网易云音乐 ------------------ */

  register({
    key: "netease",
    name: "网易云音乐",
    short: "网易云",
    tag: "网易云音乐",
    description: "搜索网易云音乐曲库 · 在线试听 · 自动加载歌词",
    crossOrigin: true,
    capabilities: { auth: false, playlists: false, likes: false },
    search: (keyword, limit) => call("search", keyword, limit),
    getLyrics: (rawId) => call("getLyrics", rawId),
    getSongUrl: (rawId) => call("getSongUrl", rawId)
  });

  /* ------------------ QQ 音乐 ------------------ */

  register({
    key: "qq",
    name: "QQ 音乐",
    short: "QQ",
    tag: "QQ 音乐",
    description: "搜索 QQ 音乐曲库 · 歌词自动加载 · 播放需登录",
    crossOrigin: false,
    capabilities: { auth: true, playlists: true, likes: true },
    search: (keyword, limit) => call("qqSearch", keyword, limit),
    getLyrics: (rawId) => call("qqGetLyrics", rawId),
    getSongUrl: (rawId) => call("qqGetSongUrl", rawId),
    auth: {
      channels: () => call("qqLoginChannels"),
      status: () => call("qqLoginStatus"),
      qrCreate: (channel) => call("qqQrCreate", channel),
      qrCheck: (key) => call("qqQrCheck", key),
      logout: () => call("qqLogout")
    },
    authChannels: [
      { key: "qqmusic", label: "QQ 音乐 App" },
      { key: "qq", label: "手机 QQ" },
      { key: "wechat", label: "微信" }
    ],
    getMyPlaylists: () => call("qqGetMyPlaylists"),
    getPlaylistSongs: (id, limit) => call("qqGetPlaylistSongs", id, limit)
  });

  return { register, get, has, list };
})();
