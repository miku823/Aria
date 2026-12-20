const { app, BrowserWindow, Menu, shell, ipcMain } = require("electron");
const path = require("path");
const fs = require("fs");
const musicApi = require("./musicApi");
const qqMusicApi = require("./qqMusicApi");

// 音乐播放器以界面与音频为主，禁用硬件加速可避免部分显卡/驱动导致的白屏或崩溃
app.disableHardwareAcceleration();

// 音乐播放器需要稳定的音频与动画表现
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.setAppUserModelId("com.aria.musicplayer");

// 某些受限环境无法写入默认配置目录，回退到临时目录，避免启动即崩溃
function ensureWritableUserData() {
  try {
    const dir = app.getPath("userData");
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
  } catch (err) {
    try {
      const fallback = path.join(app.getPath("temp"), "AriaUserData");
      fs.mkdirSync(fallback, { recursive: true });
      app.setPath("userData", fallback);
    } catch (e) { /* 忽略，交给 Electron 处理 */ }
  }
}

ensureWritableUserData();

let mainWindow = null;

function iconPath() {
  const p = path.join(__dirname, "assets", "icon.ico");
  return fs.existsSync(p) ? p : undefined;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: "#08080c",
    title: "Aria · 音乐播放器",
    icon: iconPath(),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
      preload: path.join(__dirname, "preload.js")
    }
  });

  mainWindow.loadFile(path.join(__dirname, "index.html"));

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  // 外部链接交给系统浏览器，避免在应用内导航
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://")) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });
}

function registerIpc() {
  // 统一包装：成功返回 { ok:true, data }，失败返回 { ok:false, error }
  ipcMain.handle("aria:search", async (_e, keyword, limit) => {
    try {
      const data = await musicApi.search(keyword, limit);
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "搜索失败" };
    }
  });

  ipcMain.handle("aria:getSongUrl", async (_e, rawId) => {
    try {
      const data = await musicApi.getSongUrl(rawId);
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "获取播放地址失败" };
    }
  });

  ipcMain.handle("aria:getLyrics", async (_e, rawId) => {
    try {
      const data = await musicApi.getLyrics(rawId);
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "" };
    }
  });

  ipcMain.handle("aria:getCovers", async (_e, rawIds) => {
    try {
      const data = await musicApi.getCovers(rawIds);
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "" };
    }
  });

  /* ------------------ QQ 音乐 ------------------ */
  // 搜索 / 歌词 / 封面免登录；播放地址需登录态 Cookie（qqmusic_key）。

  ipcMain.handle("aria:qqSearch", async (_e, keyword, limit) => {
    try {
      const data = await qqMusicApi.search(keyword, limit);
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "搜索失败" };
    }
  });

  ipcMain.handle("aria:qqGetSongUrl", async (_e, songmid) => {
    try {
      const data = await qqMusicApi.getSongUrl(songmid);
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "获取播放地址失败" };
    }
  });

  ipcMain.handle("aria:qqGetLyrics", async (_e, songmid) => {
    try {
      const data = await qqMusicApi.getLyrics(songmid);
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "" };
    }
  });

  // 我的歌单（收藏夹，需登录）
  ipcMain.handle("aria:qqGetMyPlaylists", async () => {
    try {
      const data = await qqMusicApi.getMyPlaylists();
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "获取我的歌单失败" };
    }
  });

  // 歌单歌曲列表（公开歌单免登录，私密/自己的带登录态）
  ipcMain.handle("aria:qqGetPlaylistSongs", async (_e, dissid, limit) => {
    try {
      const data = await qqMusicApi.getPlaylistSongs(dissid, limit);
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "歌单加载失败" };
    }
  });

  /* ------------------ QQ 扫码登录 ------------------ */

  ipcMain.handle("aria:qqLoginChannels", async () => {
    try {
      const data = await qqMusicApi.getLoginChannels();
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "" };
    }
  });

  ipcMain.handle("aria:qqQrCreate", async (_e, channel) => {
    try {
      const data = await qqMusicApi.qrCreate(channel);
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "生成二维码失败" };
    }
  });

  ipcMain.handle("aria:qqQrCheck", async (_e, key) => {
    try {
      const data = await qqMusicApi.qrCheck(key);
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "查询扫码状态失败" };
    }
  });

  ipcMain.handle("aria:qqLoginStatus", async () => {
    try {
      const data = await qqMusicApi.getLoginStatus();
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "" };
    }
  });

  ipcMain.handle("aria:qqLogout", async () => {
    try {
      await qqMusicApi.logout();
      return { ok: true, data: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "" };
    }
  });
}

app.whenReady().then(() => {
  // 内嵌启动 QQ 音乐服务（仅一次）；各 QQ IPC 处理器内部会 await 它就绪
  qqMusicApi.startServer(app.getPath("userData")).catch((err) => {
    console.error("QQ 音乐服务启动失败:", err && err.message);
  });
  Menu.setApplicationMenu(null);
  registerIpc();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("will-quit", () => {
  qqMusicApi.stopServer();
});
