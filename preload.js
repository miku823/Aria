/* ============================================================
   Aria · 预加载脚本
   通过 contextBridge 把主进程的第三方音乐 API 安全暴露给渲染进程。
   仅暴露白名单方法，不向渲染进程泄漏 Node 能力。
   ============================================================ */

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("ariaApi", {
  available: true,
  // 网易云音乐
  search: (keyword, limit) => ipcRenderer.invoke("aria:search", keyword, limit),
  getSongUrl: (rawId) => ipcRenderer.invoke("aria:getSongUrl", rawId),
  getLyrics: (rawId) => ipcRenderer.invoke("aria:getLyrics", rawId),
  getCovers: (rawIds) => ipcRenderer.invoke("aria:getCovers", rawIds),
  // QQ 音乐（搜索/歌词/公开歌单免登录；播放与我的歌单需扫码登录）
  qqSearch: (keyword, limit) => ipcRenderer.invoke("aria:qqSearch", keyword, limit),
  qqGetSongUrl: (songmid) => ipcRenderer.invoke("aria:qqGetSongUrl", songmid),
  qqGetLyrics: (songmid) => ipcRenderer.invoke("aria:qqGetLyrics", songmid),
  qqGetMyPlaylists: () => ipcRenderer.invoke("aria:qqGetMyPlaylists"),
  qqGetPlaylistSongs: (dissid, limit) => ipcRenderer.invoke("aria:qqGetPlaylistSongs", dissid, limit),
  qqLoginChannels: () => ipcRenderer.invoke("aria:qqLoginChannels"),
  qqQrCreate: (channel) => ipcRenderer.invoke("aria:qqQrCreate", channel),
  qqQrCheck: (key) => ipcRenderer.invoke("aria:qqQrCheck", key),
  qqLoginStatus: () => ipcRenderer.invoke("aria:qqLoginStatus"),
  qqLogout: () => ipcRenderer.invoke("aria:qqLogout")
});
