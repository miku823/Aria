/* ============================================================
   Aria · 应用层
   ============================================================ */

const Aria = (() => {
  const STORAGE_KEY = "aria-player-v1";

  const state = {
    tracks: [],
    currentId: null,
    playing: false,
    shuffle: false,
    repeat: "off",
    volume: 0.8,
    muted: false,
    favorites: new Set(),
    playlists: [],
    theme: "dark",
    view: { type: "home" },
    query: "",
    queue: [],
    online: {
      query: "",
      results: [],
      loading: false,
      error: "",
      hasApi: !!(window.ariaApi && window.ariaApi.available),
      source: "netease", // "netease" | "qq"
      qqLoggedIn: false,
      qqProfile: null,
      qqQr: null, // 扫码登录：{ img, key, status, channel, message }
      // 我的歌单（收藏夹）
      qqPlaylists: [],
      qqPlaylistsLoading: false,
      qqPlaylistsError: "",
      qqActiveList: null, // { id, name, total, tracks }
      qqListLoading: false
    }
  };

  const audio = new Audio();
  audio.preload = "metadata";

  let actx = null;
  let analyser = null;
  let freqData = null;
  let npOpen = false;
  let lyricLines = [];
  let lyricEls = [];
  let lyricTextEls = [];
  let activeLyric = -1;
  let lastFrame = 0;
  let toastTimer = 0;

  const $ = (sel) => document.querySelector(sel);

  const dom = {
    app: $("#app"),
    viewRoot: $("#viewRoot"),
    searchInput: $("#searchInput"),
    ambientImg: $("#ambientImg"),
    playlistNav: $("#playlistNav"),
    mainNav: $("#mainNav"),
    themeBtn: $("#themeBtn"),
    themeIcon: $("#themeIcon"),
    themeLabel: $("#themeLabel"),
    fileInput: $("#fileInput"),
    importBtn: $("#importBtn"),
    npBtn: $("#npBtn"),
    nowPlaying: $("#nowPlaying"),
    npBg: $("#npBg"),
    npArt: $("#npArt"),
    npTitle: $("#npTitle"),
    npArtist: $("#npArtist"),
    npAlbum: $("#npAlbum"),
    npTag: $("#npTag"),
    npLike: $("#npLike"),
    npLyrics: $("#npLyrics"),
    npClose: $("#npClose"),
    npQueueBtn: $("#npQueueBtn"),
    visCanvas: $("#visCanvas"),
    queuePanel: $("#queuePanel"),
    queueList: $("#queueList"),
    queueSub: $("#queueSub"),
    queueClose: $("#queueClose"),
    queueToggle: $("#queueToggle"),
    clearQueueBtn: $("#clearQueueBtn"),
    pCoverBtn: $("#pCoverBtn"),
    pCoverImg: $("#pCoverImg"),
    pTitle: $("#pTitle"),
    pArtist: $("#pArtist"),
    pLike: $("#pLike"),
    playBtn: $("#playBtn"),
    prevBtn: $("#prevBtn"),
    nextBtn: $("#nextBtn"),
    shuffleBtn: $("#shuffleBtn"),
    repeatBtn: $("#repeatBtn"),
    progress: $("#progress"),
    progressFill: $("#progressFill"),
    curTime: $("#curTime"),
    durTime: $("#durTime"),
    volumeBtn: $("#volumeBtn"),
    volumeSlider: $("#volumeSlider"),
    volumeFill: $("#volumeFill"),
    lyricsToggle: $("#lyricsToggle"),
    newPlaylistBtn: $("#newPlaylistBtn"),
    ctxMenu: $("#ctxMenu"),
    scrim: $("#scrim"),
    toast: $("#toast"),
    dropZone: $("#dropZone")
  };

  const icon = AriaUI.icon;

  /* ------------------ 基础 ------------------ */

  function getTrack(id) {
    return (
      state.tracks.find((t) => t.id === id) ||
      state.online.results.find((t) => t.id === id) ||
      null
    );
  }

  function current() {
    return getTrack(state.currentId);
  }

  function fmtTime(sec) {
    return AriaData.fmtTime(sec);
  }

  function toast(msg) {
    dom.toast.textContent = msg;
    dom.toast.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => dom.toast.classList.remove("is-on"), 2200);
  }

  /* ------------------ 初始化数据 ------------------ */

  function initTracks() {
    state.tracks = AriaData.DEMO_TRACKS.map((d) => {
      const duration = Math.round((8 * 4 * (60 / d.bpm) + 1.8) * 10) / 10;
      return {
        id: d.id,
        title: d.title,
        artist: d.artist,
        album: d.album,
        cover: AriaData.makeCover(d.id, d.hue),
        hue: d.hue,
        duration,
        kind: "demo",
        preset: d,
        src: null,
        lyrics: d.lyrics.map(([time, text]) => ({ time, text }))
      };
    });
  }

  /* ------------------ 持久化 ------------------ */

  function saveState() {
    try {
      // 持久化已导入的在线歌曲（不含临时播放地址 src，播放时按需重新解析）
      const onlineTracks = state.tracks
        .filter((t) => t.kind === "online")
        .map((t) => ({
          id: t.id, rawId: t.rawId, kind: t.kind, source: t.source,
          title: t.title, artist: t.artist, album: t.album,
          cover: t.cover, hue: t.hue, duration: t.duration
        }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        theme: state.theme,
        volume: state.volume,
        muted: state.muted,
        shuffle: state.shuffle,
        repeat: state.repeat,
        favorites: [...state.favorites],
        playlists: state.playlists,
        onlineTracks,
        lastId: state.currentId
      }));
    } catch (e) { /* 忽略存储异常 */ }
  }

  function loadState() {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    } catch (e) { saved = null; }

    if (saved) {
      // 先恢复已导入的在线歌曲，确保下面的收藏/播放列表过滤能找到对应曲目
      if (Array.isArray(saved.onlineTracks)) {
        saved.onlineTracks.forEach((t) => {
          if (t && t.id && t.kind === "online" && !state.tracks.some((x) => x.id === t.id)) {
            state.tracks.push({ ...t, src: null, lyrics: null });
          }
        });
      }
      if (saved.theme === "light" || saved.theme === "dark") state.theme = saved.theme;
      if (typeof saved.volume === "number") state.volume = Math.min(1, Math.max(0, saved.volume));
      state.muted = !!saved.muted;
      state.shuffle = !!saved.shuffle;
      if (["off", "all", "one"].includes(saved.repeat)) state.repeat = saved.repeat;
      if (Array.isArray(saved.favorites)) {
        saved.favorites.forEach((id) => {
          if (getTrack(id)) state.favorites.add(id);
        });
      }
      if (Array.isArray(saved.playlists)) {
        state.playlists = saved.playlists
          .filter((p) => p && p.id && p.name)
          .map((p) => ({
            id: p.id,
            name: p.name,
            trackIds: (p.trackIds || []).filter((id) => getTrack(id))
          }));
      }
      if (saved.lastId && getTrack(saved.lastId)) state.currentId = saved.lastId;
    }

    applyTheme(state.theme, false);
    audio.volume = state.volume;
    audio.muted = state.muted;
  }

  function applyTheme(theme, persist = true) {
    state.theme = theme;
    document.documentElement.dataset.theme = theme;
    dom.themeIcon.innerHTML = `<use href="#i-${theme === "dark" ? "sun" : "moon"}"/>`;
    dom.themeLabel.textContent = theme === "dark" ? "浅色模式" : "深色模式";
    if (persist) saveState();
  }

  function toggleTheme() {
    applyTheme(state.theme === "dark" ? "light" : "dark");
  }

  /* ------------------ 渲染 ------------------ */

  function visibleTracks() {
    let list = state.tracks;

    if (state.view.type === "favorites") {
      list = list.filter((t) => state.favorites.has(t.id));
    } else if (state.view.type === "playlist") {
      const pl = state.playlists.find((p) => p.id === state.view.id);
      list = pl
        ? pl.trackIds.map((id) => getTrack(id)).filter(Boolean)
        : [];
    } else if (state.view.type === "album") {
      list = list.filter((t) => (t.album || "未分类") === state.view.name);
    }

    const q = state.query.trim().toLowerCase();
    if (q) {
      list = list.filter((t) => {
        const hay = (t.title + " " + t.artist + " " + t.album).toLowerCase();
        return hay.includes(q);
      });
    }
    return list;
  }

  function ctx() {
    return {
      currentId: state.currentId,
      playing: state.playing,
      favorites: state.favorites,
      visibleTracks: visibleTracks()
    };
  }

  function renderView(resetScroll = true) {
    const c = ctx();
    let html = "";

    if (state.query.trim()) {
      html = AriaUI.searchView(state, c);
    } else {
      switch (state.view.type) {
        case "online":
          html = AriaUI.onlineView(state, c);
          break;
        case "songs":
          html = AriaUI.songsView(state, c);
          break;
        case "albums":
          html = AriaUI.albumsView(state, c);
          break;
        case "album":
          html = AriaUI.albumView(state, c, state.view.name);
          break;
        case "favorites":
          html = AriaUI.favoritesView(state, c);
          break;
        case "playlist":
          html = AriaUI.playlistView(state, c, state.view.id);
          break;
        default:
          html = AriaUI.homeView(state, c);
      }
    }

    dom.viewRoot.innerHTML = html;
    if (resetScroll) dom.viewRoot.scrollTop = 0;
    markNav();
  }

  function markNav() {
    const type = state.view.type;
    dom.mainNav.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("is-active", !state.query.trim() && btn.dataset.view === type);
    });
    dom.playlistNav.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("is-active", !state.query.trim() && type === "playlist" && btn.dataset.playlist === state.view.id);
    });
  }

  function renderSidebar() {
    if (!state.playlists.length) {
      dom.playlistNav.innerHTML = `<div class="empty-side">还没有播放列表<br>点击 + 新建一个</div>`;
      return;
    }
    dom.playlistNav.innerHTML = state.playlists.map((p) => `
      <button class="nav-item" data-playlist="${AriaUI.esc(p.id)}">
        ${icon("list")}<span>${AriaUI.esc(p.name)}</span>
      </button>`).join("");
  }

  function renderQueue() {
    const ids = state.queue.length ? state.queue : state.tracks.map((t) => t.id);
    dom.queueSub.textContent = `${ids.length} 首`;

    if (!ids.length) {
      dom.queueList.innerHTML = `<div class="queue-empty">队列是空的<br>播放一首歌开始吧</div>`;
      return;
    }

    dom.queueList.innerHTML = ids.map((id, i) => {
      const t = getTrack(id);
      if (!t) return "";
      return `
        <div class="queue-item${id === state.currentId ? " is-current" : ""}" data-play="${AriaUI.esc(t.id)}" role="button" tabindex="0">
          <div class="q-cover"><img src="${AriaUI.esc(t.cover)}" alt="" loading="lazy"></div>
          <div class="q-text">
            <div class="q-title">${i + 1}. ${AriaUI.esc(t.title)}</div>
            <div class="q-artist">${AriaUI.esc(t.artist || "未知艺术家")}</div>
          </div>
          <button class="icon-btn q-remove" data-remove="${AriaUI.esc(t.id)}" title="从队列移除">${icon("close")}</button>
        </div>`;
    }).join("");
  }

  /* ------------------ 同步播放器界面 ------------------ */

  function syncPlayerUI() {
    const t = current();
    const has = !!t;

    dom.pTitle.textContent = has ? t.title : "未在播放";
    dom.pArtist.textContent = has ? (t.artist || "未知艺术家") : "Aria 音乐播放器";
    dom.pCoverImg.src = has ? t.cover : AriaData.makeCover("aria-idle", 262);
    dom.pCoverImg.style.opacity = has ? "1" : "0.45";

    dom.npTitle.textContent = has ? t.title : "未在播放";
    dom.npArtist.textContent = has ? (t.artist || "未知艺术家") : "导入音乐或播放示例曲目";
    dom.npAlbum.textContent = has ? (t.album || "未分类") : "—";

    const sourceAdapter = has && t.kind === "online" ? AriaSources.get(t.source) : null;

    dom.npTag.textContent = has
      ? t.kind === "demo"
        ? "示例音轨"
        : t.kind === "online"
          ? (sourceAdapter ? sourceAdapter.tag : "在线音乐")
          : "本地音乐"
      : "本地音乐";
    dom.npArt.src = has ? t.cover : AriaData.makeCover("aria-idle", 262);

    const liked = has && state.favorites.has(t.id);
    dom.pLike.classList.toggle("is-liked", liked);
    dom.npLike.classList.toggle("is-liked", liked);
    dom.npLike.querySelector("span").textContent = liked ? "已喜欢" : "喜欢";

    if (has) {
      dom.ambientImg.style.backgroundImage = `url("${t.cover}")`;
      dom.npBg.style.backgroundImage = `url("${t.cover}")`;
      const hue = typeof t.hue === "number" ? t.hue : AriaData.hashString(t.id) % 360;
      const root = document.documentElement;
      root.style.setProperty("--accent", `hsl(${hue},78%,64%)`);
      root.style.setProperty("--accent-2", `hsl(${(hue + 145) % 360},68%,58%)`);
      root.style.setProperty("--accent-soft", `hsla(${hue},78%,64%,0.16)`);
    }

    document.title = has ? `${t.title} · ${t.artist || "Aria"}` : "Aria · 音乐播放器";

    updatePlayButton();
    updateModeButtons();
    updateVolumeUI();
    updateProgress();
  }

  function updatePlayButton() {
    const playingHere = state.playing;
    dom.playBtn.innerHTML = `<svg class="icon"><use href="#i-${playingHere ? "pause" : "play"}"/></svg>`;
    dom.playBtn.title = playingHere ? "暂停" : "播放";
    dom.nowPlaying.classList.toggle("is-paused", !state.playing);
    if (state.currentId) refreshRowStates();
  }

  function updateModeButtons() {
    dom.shuffleBtn.classList.toggle("is-on", state.shuffle);
    dom.repeatBtn.classList.toggle("is-on", state.repeat !== "off");
    dom.repeatBtn.innerHTML = `<svg class="icon"><use href="#i-${state.repeat === "one" ? "repeat1" : "repeat"}"/></svg>`;
    dom.repeatBtn.title = state.repeat === "off" ? "循环：关闭" : state.repeat === "all" ? "循环：列表" : "循环：单曲";
  }

  function updateVolumeUI() {
    const v = state.muted ? 0 : state.volume;
    dom.volumeFill.style.width = `${Math.round(v * 100)}%`;
    dom.volumeBtn.innerHTML = `<svg class="icon"><use href="#i-${v <= 0.001 ? "mute" : "volume"}"/></svg>`;
    dom.volumeBtn.classList.toggle("is-on", v <= 0.001);
  }

  function updateProgress() {
    const dur = audio.duration && isFinite(audio.duration) ? audio.duration : (current() ? current().duration || 0 : 0);
    const cur = audio.currentTime || 0;
    const ratio = dur ? Math.min(1, cur / dur) : 0;
    dom.progressFill.style.width = `${ratio * 100}%`;
    dom.curTime.textContent = fmtTime(cur);
    dom.durTime.textContent = fmtTime(dur);
  }

  function refreshRowStates() {
    dom.viewRoot.querySelectorAll(".track-row").forEach((row) => {
      const isCur = row.dataset.play === state.currentId;
      row.classList.toggle("is-current", isCur);
      row.classList.toggle("is-paused", isCur && !state.playing);
    });
    dom.viewRoot.querySelectorAll("[data-like]").forEach((btn) => {
      btn.classList.toggle("is-liked", state.favorites.has(btn.dataset.like));
    });
    dom.viewRoot.querySelectorAll(".album-card").forEach((card) => {
      const album = card.dataset.album;
      const t = current();
      card.classList.toggle("is-current", !!t && (t.album || "未分类") === album);
    });
    // 心脏按钮状态同步
    const t = current();
    if (t) {
      dom.pLike.classList.toggle("is-liked", state.favorites.has(t.id));
      dom.npLike.classList.toggle("is-liked", state.favorites.has(t.id));
      dom.npLike.querySelector("span").textContent = state.favorites.has(t.id) ? "已喜欢" : "喜欢";
    }
  }

  function syncAll(resetScroll = false) {
    syncPlayerUI();
    renderQueue();
    renderView(resetScroll);
  }

  /* ------------------ 音频引擎 ------------------ */

  function ensureDemo(t) {
    if (t.src) return t.src;
    if (t.kind !== "demo") return t.src;
    const { buffer, duration } = AriaData.synthTrack(t.preset);
    t.src = URL.createObjectURL(new Blob([buffer], { type: "audio/wav" }));
    t.duration = duration;
    return t.src;
  }

  /**
   * 解析曲目可播放地址：
   *  - demo / local 同步返回；
   *  - online 通过主进程 IPC 获取最终 CDN 地址（带缓存）。
   * 返回 Promise<string|null>。
   */
  function resolveTrackSrc(t) {
    if (t.kind !== "online") return Promise.resolve(ensureDemo(t));
    if (t.src) return Promise.resolve(t.src);
    if (!state.online.hasApi || !window.ariaApi) return Promise.resolve(null);
    const adapter = AriaSources.get(t.source);
    if (!adapter || typeof adapter.getSongUrl !== "function") return Promise.resolve(null);
    return Promise.resolve()
      .then(() => adapter.getSongUrl(t.rawId))
      .then((res) => {
        if (!res) return null;
        if (!res.ok) {
          // 把上游错误（如 QQ「需要登录」「登录失效」）抛给上层展示
          throw new Error(res.error || "无法获取播放地址");
        }
        if (!res.data) return null;
        t.src = res.data;
        return t.src;
      });
  }

  function ensureAudioGraph() {
    if (actx) {
      if (actx.state === "suspended") actx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      actx = new AC();
      const srcNode = actx.createMediaElementSource(audio);
      analyser = actx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.82;
      freqData = new Uint8Array(analyser.frequencyBinCount);
      srcNode.connect(analyser);
      analyser.connect(actx.destination);
      if (actx.state === "suspended") actx.resume().catch(() => {});
    } catch (e) {
      actx = null;
      analyser = null;
    }
  }

  function playTrack(id, opts = {}) {
    const t = getTrack(id);
    if (!t) return;
    const targetId = id;

    if (Array.isArray(opts.contextIds) && opts.contextIds.length) {
      state.queue = opts.contextIds.slice();
    } else if (!state.queue.includes(id)) {
      state.queue =
        state.view.type === "online" && state.online.results.length
          ? state.online.results.map((x) => x.id)
          : state.tracks.map((x) => x.id);
    }

    const changed = state.currentId !== id;
    state.currentId = id;
    if (changed) state.playing = false; // 等待音源就绪后再标记为播放

    if (changed) {
      activeLyric = -1;
      renderLyrics(t);
      refreshRowStates();
      saveState();
      if (npOpen) scrollLyricsTo(-1);
    }
    syncPlayerUI();
    renderQueue();

    // 异步解析音源（在线曲目走 IPC）
    resolveTrackSrc(t)
      .then((src) => {
        if (state.currentId !== targetId) return; // 已切到别的曲目，丢弃
        if (!src) {
          state.playing = false;
          updatePlayButton();
          toast("无法获取播放地址（可能为 VIP 曲目或已下架）");
          return;
        }
        // 网易云 CDN 返回 ACAO:* 可设 crossOrigin 让 WebAudio 可视化正常工作；
        // 部分音源（如 QQ）CDN 不带 ACAO，设了反而会污染/中断播放。
        const adapter = AriaSources.get(t.source);
        audio.crossOrigin =
          t.kind === "online" && adapter && adapter.crossOrigin ? "anonymous" : null;
        if (audio.src !== src) audio.src = src;

        ensureAudioGraph();
        const p = audio.play();
        if (p && typeof p.catch === "function") {
          p.catch((err) => {
            if (err && err.name === "AbortError") return;
            state.playing = false;
            updatePlayButton();
            toast("播放失败，请重试");
          });
        }
        state.playing = true;
        updatePlayButton();
      })
      .catch((err) => {
        if (state.currentId !== targetId) return;
        state.playing = false;
        updatePlayButton();
        toast((err && err.message) || "无法获取播放地址（可能为 VIP 曲目或已下架）");
      });

    // 在线曲目：懒加载歌词
    if (
      t.kind === "online" &&
      !t.lyrics &&
      state.online.hasApi &&
      window.ariaApi
    ) {
      const adapter = AriaSources.get(t.source);
      if (!adapter || typeof adapter.getLyrics !== "function") return;
      adapter.getLyrics(t.rawId)
        .then((res) => {
          if (state.currentId !== targetId) return;
          if (!t.lyrics && res && res.ok && res.data) {
            t.lyrics = AriaData.parseLRC(res.data);
            renderLyrics(t);
            if (npOpen) {
              scrollLyricsTo(-1);
              syncLyrics(audio.currentTime || 0);
            }
          }
        })
        .catch(() => {});
    }
  }

  function togglePlay() {
    if (!state.currentId) {
      const first = visibleTracks()[0] || state.tracks[0];
      if (first) playTrack(first.id);
      return;
    }
    if (!audio.src) {
      playTrack(state.currentId);
      return;
    }
    if (audio.paused) {
      ensureAudioGraph();
      audio.play().catch(() => toast("播放失败，请重试"));
    } else {
      audio.pause();
    }
  }

  function queueIds() {
    return state.queue.length ? state.queue : state.tracks.map((t) => t.id);
  }

  function next(auto = false) {
    const ids = queueIds();
    if (!ids.length) return;

    let idx = ids.indexOf(state.currentId);
    if (state.shuffle) {
      if (ids.length === 1) idx = 0;
      else {
        let r = idx;
        while (r === idx) r = Math.floor(Math.random() * ids.length);
        idx = r;
      }
    } else {
      if (idx === -1) idx = 0;
      else if (idx + 1 >= ids.length) {
        if (state.repeat === "all") idx = 0;
        else if (auto) {
          state.playing = false;
          audio.pause();
          syncPlayerUI();
          return;
        } else idx = 0;
      } else idx += 1;
    }

    playTrack(ids[idx]);
  }

  function prev() {
    if (audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    const ids = queueIds();
    if (!ids.length) return;
    let idx = ids.indexOf(state.currentId);
    idx = idx <= 0 ? ids.length - 1 : idx - 1;
    playTrack(ids[idx]);
  }

  function seekRatio(ratio) {
    const dur = audio.duration && isFinite(audio.duration) ? audio.duration : 0;
    if (!dur) return;
    audio.currentTime = Math.min(dur - 0.05, Math.max(0, ratio * dur));
    updateProgress();
    syncLyrics(audio.currentTime);
  }

  function setVolume(v, persist = true) {
    state.volume = Math.min(1, Math.max(0, v));
    state.muted = false;
    audio.muted = false;
    audio.volume = state.volume;
    updateVolumeUI();
    if (persist) saveState();
  }

  function toggleMute() {
    state.muted = !state.muted;
    audio.muted = state.muted;
    updateVolumeUI();
    saveState();
  }

  /* ------------------ 喜欢 ------------------ */

  function toggleLike(id) {
    if (!id || !getTrack(id)) return;
    if (state.favorites.has(id)) {
      state.favorites.delete(id);
      toast("已从喜欢的歌曲中移除");
    } else {
      state.favorites.add(id);
      toast("已添加到喜欢的歌曲");
    }
    refreshRowStates();
    saveState();
    if (state.view.type === "favorites" && !state.query.trim()) renderView();
    syncPlayerUI();
  }

  /* ------------------ 队列 ------------------ */

  function addToQueue(id, playNext = false) {
    const t = getTrack(id);
    if (!t) return;
    if (playNext) {
      const idx = state.queue.indexOf(state.currentId);
      state.queue.splice(idx === -1 ? state.queue.length : idx + 1, 0, id);
    } else {
      state.queue.push(id);
    }
    renderQueue();
    toast(`已加入队列：${t.title}`);
  }

  function removeFromQueue(id) {
    state.queue = state.queue.filter((x) => x !== id);
    renderQueue();
    if (state.currentId === id && state.playing) prev();
  }

  function clearQueue() {
    state.queue = [];
    renderQueue();
    toast("已清空队列");
  }

  /* ------------------ 在线音乐 ------------------ */

  async function searchOnline(query) {
    const q = String(query || "").trim();
    state.online.query = q;
    state.online.error = "";

    if (!state.online.hasApi || !window.ariaApi) {
      state.online.results = [];
      state.online.error = "当前环境不支持在线音乐（请在 Aria 应用内运行）";
      renderView(false);
      return;
    }
    if (!q) {
      state.online.results = [];
      renderView(false);
      return;
    }

    const adapter = AriaSources.get(state.online.source);
    if (!adapter || typeof adapter.search !== "function") {
      state.online.results = [];
      state.online.error = "当前音源不可用";
      renderView(false);
      return;
    }

    state.online.loading = true;
    state.online.results = [];
    renderView(false);

    try {
      const res = await adapter.search(q, 30);
      if (state.online.query !== q) return; // 用户已输入新关键词，丢弃旧结果
      if (!res || !res.ok) {
        state.online.error = (res && res.error) || "搜索失败";
        state.online.results = [];
      } else {
        // 缺失封面回退到生成封面，并计算主题色 hue；统一补 source
        const defaultSource = adapter.key;
        state.online.results = (res.data || []).map((t) => {
          const hue = AriaData.hashString(t.id) % 360;
          return {
            ...t,
            source: t.source || defaultSource,
            hue,
            cover: t.cover || AriaData.makeCover(t.id, hue)
          };
        });
      }
    } catch (e) {
      state.online.error = "网络错误，请稍后重试";
      state.online.results = [];
    } finally {
      state.online.loading = false;
      if (state.online.query === q) renderView(false);
    }
  }

  /* ------------------ 音源切换 / QQ 登录 ------------------ */

  function setOnlineSource(src) {
    if (!AriaSources.has(src) || state.online.source === src) return;
    state.online.source = src;
    state.online.results = [];
    state.online.error = "";
    state.online.query = "";
    renderView(false);
    const input = document.getElementById("onlineSearchInput");
    if (input) {
      input.value = "";
      input.focus();
    }
  }

  function qqAdapter() {
    return AriaSources.get("qq");
  }

  async function refreshQqLoginStatus() {
    const ad = qqAdapter();
    if (!ad || !ad.auth) return;
    try {
      const res = await ad.auth.status();
      state.online.qqLoggedIn = !!(res && res.ok && res.data && res.data.loggedIn);
      state.online.qqProfile = (res && res.ok && res.data && res.data.profile) || null;
    } catch (e) {
      state.online.qqLoggedIn = false;
    }
    if (state.view.type === "online") renderView(false);
  }

  // 扫码登录：创建二维码并开始轮询
  async function qqStartLogin(channel) {
    const o = state.online;
    const ad = qqAdapter();
    if (!ad || !ad.auth) {
      toast("当前环境不支持扫码登录");
      return;
    }
    o.qqQr = { img: "", key: "", status: "loading", channel: channel || "qqmusic", message: "" };
    if (state.view.type === "online") renderView(false);
    try {
      const res = await ad.auth.qrCreate(channel || "qqmusic");
      if (!res || !res.ok) {
        o.qqQr.status = "error";
        o.qqQr.message = (res && res.error) || "生成二维码失败";
      } else {
        o.qqQr.img = res.data.qrimg;
        o.qqQr.key = res.data.key;
        o.qqQr.status = "wait";
        qqPollQr(res.data.key);
      }
    } catch (e) {
      o.qqQr.status = "error";
      o.qqQr.message = "网络错误，生成二维码失败";
    }
    if (state.view.type === "online") renderView(false);
  }

  // 递归轮询扫码状态（等上一次返回再发起下一次，避免重叠）
  async function qqPollQr(key) {
    const o = state.online;
    const ad = qqAdapter();
    const tick = async () => {
      if (!o.qqQr || o.qqQr.key !== key) return; // 已取消或换了二维码
      try {
        const res = ad && ad.auth ? await ad.auth.qrCheck(key) : null;
        if (!o.qqQr || o.qqQr.key !== key) return;
        const st = res && res.ok && res.data ? res.data.status : "wait";
        o.qqQr.status = st;
        if (st === "success") {
          o.qqQr = null;
          await refreshQqLoginStatus();
          toast("QQ 音乐登录成功，可在线播放与导入收藏夹");
          if (o.qqLoggedIn) qqLoadMyPlaylists();
          if (state.view.type === "online") renderView(false);
          return;
        }
        if (st === "expired") {
          o.qqQr.message = "二维码已过期，请重新获取";
          if (state.view.type === "online") renderView(false);
          return;
        }
        if (state.view.type === "online") renderView(false);
        setTimeout(tick, 1500);
      } catch (e) {
        if (o.qqQr && o.qqQr.key === key) setTimeout(tick, 3000);
      }
    };
    setTimeout(tick, 1500);
  }

  function qqCancelLogin() {
    state.online.qqQr = null;
    if (state.view.type === "online") renderView(false);
  }

  async function qqLogout() {
    const ad = qqAdapter();
    if (ad && ad.auth) {
      try { await ad.auth.logout(); } catch (e) { /* 忽略 */ }
    }
    state.online.qqLoggedIn = false;
    state.online.qqProfile = null;
    state.online.qqPlaylists = [];
    state.online.qqActiveList = null;
    state.online.qqQr = null;
    toast("已退出 QQ 音乐登录");
    if (state.view.type === "online") renderView(false);
  }

  /* ------------------ 我的歌单（收藏夹导入） ------------------ */

  async function qqLoadMyPlaylists() {
    const o = state.online;
    const ad = qqAdapter();
    if (!ad || typeof ad.getMyPlaylists !== "function") return;
    if (!o.qqLoggedIn) {
      o.qqPlaylistsError = "请先登录 QQ 音乐";
      if (state.view.type === "online") renderView(false);
      return;
    }
    o.qqPlaylistsLoading = true;
    o.qqPlaylistsError = "";
    if (state.view.type === "online") renderView(false);
    try {
      const res = await ad.getMyPlaylists();
      if (res && res.ok) {
        o.qqPlaylists = (res.data || []).map((p) => {
          const hue = AriaData.hashString(p.id) % 360;
          return { ...p, cover: p.cover || AriaData.makeCover(p.id, hue), hue };
        });
      } else {
        o.qqPlaylistsError = (res && res.error) || "获取我的歌单失败";
      }
    } catch (e) {
      o.qqPlaylistsError = "网络错误，请稍后重试";
    } finally {
      o.qqPlaylistsLoading = false;
      if (state.view.type === "online") renderView(false);
    }
  }

  async function qqOpenPlaylist(id, name) {
    const o = state.online;
    const ad = qqAdapter();
    if (!ad || typeof ad.getPlaylistSongs !== "function") return;
    o.qqListLoading = true;
    o.qqPlaylistsError = "";
    if (state.view.type === "online") renderView(false);
    try {
      const res = await ad.getPlaylistSongs(id, 200);
      if (res && res.ok) {
        const d = res.data;
        const tracks = (d.tracks || []).map((t) => {
          const hue = AriaData.hashString(t.id) % 360;
          return { ...t, hue, cover: t.cover || AriaData.makeCover(t.id, hue) };
        });
        // 用户接口不返回歌单名，用卡片传入的名称兜底
        o.qqActiveList = { id: d.id, name: name || d.name || "我的歌单", total: d.total, tracks };
      } else {
        o.qqPlaylistsError = (res && res.error) || "歌单加载失败";
      }
    } catch (e) {
      o.qqPlaylistsError = "网络错误，请稍后重试";
    } finally {
      o.qqListLoading = false;
      if (state.view.type === "online") renderView(false);
    }
  }

  function qqClosePlaylist() {
    state.online.qqActiveList = null;
    renderView(false);
  }

  async function qqImportPlaylist(id, name) {
    const o = state.online;
    const ad = qqAdapter();
    if (!ad || typeof ad.getPlaylistSongs !== "function") return;
    const sid = String(id);
    let tracks = null;
    // 当前已展开且非空的歌单直接复用，否则重新拉取
    if (o.qqActiveList && o.qqActiveList.id === sid && o.qqActiveList.tracks.length) {
      tracks = o.qqActiveList.tracks;
      name = name || o.qqActiveList.name;
    } else {
      toast("正在读取歌单歌曲…");
      try {
        const res = await ad.getPlaylistSongs(sid, 200);
        if (!res || !res.ok) {
          toast((res && res.error) || "歌单读取失败");
          return;
        }
        tracks = (res.data.tracks || []).map((t) => {
          const hue = AriaData.hashString(t.id) % 360;
          return { ...t, hue, cover: t.cover || AriaData.makeCover(t.id, hue) };
        });
        name = name || res.data.name;
      } catch (e) {
        toast("网络错误，导入失败");
        return;
      }
    }
    if (!tracks || !tracks.length) {
      toast("该歌单没有可导入的歌曲");
      return;
    }

    // 合并进曲库（按 id 去重），并建立播放列表
    const trackIds = [];
    tracks.forEach((t) => {
      if (!state.tracks.some((x) => x.id === t.id)) state.tracks.push(t);
      trackIds.push(t.id);
    });
    const pl = {
      id: "pl-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      name: (name || "QQ 歌单").slice(0, 40),
      trackIds
    };
    state.playlists.push(pl);
    saveState();
    renderSidebar();
    toast(`已导入「${pl.name}」（${trackIds.length} 首）`);
    // 跳转到新建的播放列表
    state.view = { type: "playlist", id: pl.id };
    state.query = "";
    if (dom.searchInput) dom.searchInput.value = "";
    renderView();
  }

  /* ------------------ 正在播放面板 ------------------ */

  function openNowPlaying() {
    npOpen = true;
    dom.nowPlaying.classList.add("is-open");
    dom.nowPlaying.setAttribute("aria-hidden", "false");
    const t = current();
    renderLyrics(t);
    activeLyric = -1;
    syncLyrics(audio.currentTime || 0);
    scrollLyricsTo(activeLyric);
  }

  function closeNowPlaying() {
    npOpen = false;
    dom.nowPlaying.classList.remove("is-open");
    dom.nowPlaying.setAttribute("aria-hidden", "true");
  }

  function toggleNowPlaying() {
    npOpen ? closeNowPlaying() : openNowPlaying();
  }

  function renderLyrics(t) {
    lyricLines = t && Array.isArray(t.lyrics) ? t.lyrics : [];
    lyricEls = [];
    lyricTextEls = [];
    activeLyric = -1;

    if (!lyricLines.length) {
      dom.npLyrics.innerHTML = `
        <div class="lyrics-empty">
          <strong>${t ? "纯音乐，请欣赏" : "还没有正在播放的歌曲"}</strong>
          <span>${t ? "这首歌没有附带歌词" : "从曲库中选择一首开始播放"}</span>
        </div>`;
      return;
    }

    // 每行文本包一层 .lyric-text，用渐变裁剪实现卡拉 OK 逐字填充
    dom.npLyrics.innerHTML = lyricLines.map((line, i) =>
      `<button class="lyric-line" data-lyric="${i}"><span class="lyric-text" style="--p:0%">${AriaUI.esc(line.text)}</span></button>`
    ).join("");
    lyricEls = [...dom.npLyrics.querySelectorAll(".lyric-line")];
    lyricTextEls = lyricEls.map((el) => el.querySelector(".lyric-text"));
  }

  function setLyricFill(i, pct) {
    const el = lyricTextEls[i];
    if (!el) return;
    el.style.setProperty("--p", Math.max(0, Math.min(100, pct)).toFixed(2) + "%");
  }

  /**
   * 计算第 i 行在 time 时刻已唱出的比例（0~1）。
   * 有逐字时间时按词推进；否则按字符数在行时长内匀速推进。
   */
  function lyricProgress(i, time) {
    const line = lyricLines[i];
    if (!line) return 0;

    const words = Array.isArray(line.words) ? line.words : null;
    if (words && words.length) {
      const total = words.reduce((n, w) => n + (w.text || "").length, 0) || 1;
      let acc = 0;
      for (let j = 0; j < words.length; j++) {
        const len = (words[j].text || "").length;
        const t0 = words[j].t;
        const t1 = j + 1 < words.length
          ? words[j + 1].t
          : t0 + Math.max(0.35, len * 0.18);
        if (time < t0) return acc / total;
        if (time < t1) {
          const f = t1 > t0 ? (time - t0) / (t1 - t0) : 1;
          return (acc + len * Math.min(1, Math.max(0, f))) / total;
        }
        acc += len;
      }
      return 1;
    }

    const chars = (line.text || "").length || 1;
    const natural = Math.max(2.2, chars * 0.22);
    const next = lyricLines[i + 1];
    const end = next ? Math.min(next.time, line.time + natural) : line.time + natural;
    const dur = Math.max(0.4, end - line.time);
    return Math.min(1, Math.max(0, (time - line.time) / dur));
  }

  function syncLyrics(time) {
    if (!lyricEls.length) return;
    let idx = -1;
    for (let i = 0; i < lyricLines.length; i++) {
      if (time >= lyricLines[i].time - 0.05) idx = i;
      else break;
    }
    if (idx !== activeLyric) {
      lyricEls.forEach((el, i) => {
        el.classList.toggle("is-active", i === idx);
        // 已唱过的行保持填满，未到的行清空
        if (i < idx) setLyricFill(i, 100);
        else if (i > idx) setLyricFill(i, 0);
      });
      activeLyric = idx;
      scrollLyricsTo(idx);
    }
    if (idx >= 0) setLyricFill(idx, lyricProgress(idx, time) * 100);
  }

  function scrollLyricsTo(idx) {
    const el = lyricEls[idx];
    if (!el) return;
    const top = el.offsetTop - dom.npLyrics.clientHeight / 2 + el.offsetHeight / 2;
    dom.npLyrics.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }

  /* ------------------ 可视化 ------------------ */

  function drawVisualizer() {
    if (!npOpen) return;
    const canvas = dom.visCanvas;
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;

    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2d.clearRect(0, 0, w, h);

    const bars = 44;
    const gap = 3;
    const barW = (w - gap * (bars - 1)) / bars;
    const phase = performance.now() / 900;

    if (analyser && freqData && state.playing) {
      analyser.getByteFrequencyData(freqData);
    }

    const style = getComputedStyle(document.documentElement);
    const c1 = style.getPropertyValue("--accent").trim() || "#8b6cff";
    const c2 = style.getPropertyValue("--accent-2").trim() || "#46d5c6";
    const grad = ctx2d.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, c1);
    grad.addColorStop(1, c2);

    const useRealData = !!(analyser && freqData && state.playing);
    let energy = 0;
    if (useRealData) {
      for (let i = 0; i < freqData.length; i += 4) energy += freqData[i];
      energy = energy / (freqData.length / 4) / 255;
    }

    for (let i = 0; i < bars; i++) {
      let value = 0;
      if (useRealData && energy > 0.02) {
        const bin = Math.floor(Math.pow(i / bars, 1.35) * (freqData.length * 0.7));
        value = Math.pow(freqData[bin] / 255, 1.2);
      } else {
        // 静默时的呼吸波形，避免出现一条生硬的直线
        const wave = 0.5 + 0.5 * Math.sin(phase + i * 0.52);
        value = 0.16 + 0.34 * wave * (0.7 + 0.3 * Math.sin(phase * 0.6 + i * 0.21));
      }
      const barH = 4 + value * (h - 10);
      const x = i * (barW + gap);
      const y = h - barH;
      ctx2d.fillStyle = grad;
      ctx2d.globalAlpha = useRealData ? 0.5 + value * 0.5 : 0.4;
      const r = Math.min(barW / 2, 3);
      ctx2d.beginPath();
      ctx2d.roundRect ? ctx2d.roundRect(x, y, barW, barH, r) : ctx2d.rect(x, y, barW, barH);
      ctx2d.fill();
    }
    ctx2d.globalAlpha = 1;
  }

  /* ------------------ 主循环 ------------------ */

  function loop(ts) {
    requestAnimationFrame(loop);
    updateProgress();
    if (npOpen) {
      syncLyrics(audio.currentTime || 0);
      if (ts - lastFrame > 32) {
        lastFrame = ts;
        drawVisualizer();
      }
    }
  }

  /* ------------------ 音频事件 ------------------ */

  audio.addEventListener("play", () => {
    state.playing = true;
    updatePlayButton();
    if (npOpen) drawVisualizer();
  });

  audio.addEventListener("pause", () => {
    state.playing = false;
    updatePlayButton();
  });

  audio.addEventListener("ended", () => {
    if (state.repeat === "one") {
      audio.currentTime = 0;
      audio.play().catch(() => {});
      return;
    }
    next(true);
  });

  audio.addEventListener("loadedmetadata", () => {
    const t = current();
    if (t && isFinite(audio.duration) && audio.duration > 0) {
      t.duration = audio.duration;
      updateProgress();
      renderView(false);
    }
  });

  audio.addEventListener("error", () => {
    if (audio.src) toast("音频加载失败，请尝试重新导入");
  });

  /* ------------------ 启动 ------------------ */

  function init() {
    initTracks();
    loadState();
    renderSidebar();
    renderView();
    renderQueue();
    syncPlayerUI();

    // 读取已持久化的 QQ 登录态（不阻塞启动）
    refreshQqLoginStatus();

    if (!state.currentId && state.tracks[0]) {
      dom.ambientImg.style.backgroundImage = `url("${state.tracks[0].cover}")`;
    }

    requestAnimationFrame(loop);

    // 空闲时预生成示例音频，避免首次播放等待
    const pregen = () => {
      state.tracks.filter((t) => t.kind === "demo" && !t.src).forEach((t) => {
        try { ensureDemo(t); } catch (e) { /* 忽略 */ }
      });
    };
    if ("requestIdleCallback" in window) {
      requestIdleCallback(pregen, { timeout: 4000 });
    } else {
      setTimeout(pregen, 1200);
    }
  }

  return {
    state,
    audio,
    dom,
    init,
    getTrack,
    current,
    ctx,
    visibleTracks,
    renderView,
    renderSidebar,
    renderQueue,
    syncPlayerUI,
    syncAll,
    refreshRowStates,
    playTrack,
    togglePlay,
    next,
    prev,
    seekRatio,
    setVolume,
    toggleMute,
    toggleLike,
    addToQueue,
    removeFromQueue,
    clearQueue,
    searchOnline,
    setOnlineSource,
    qqStartLogin,
    qqCancelLogin,
    qqLogout,
    qqLoadMyPlaylists,
    qqOpenPlaylist,
    qqClosePlaylist,
    qqImportPlaylist,
    refreshQqLoginStatus,
    openNowPlaying,
    closeNowPlaying,
    toggleNowPlaying,
    openQueue: () => {},
    toast,
    applyTheme,
    toggleTheme,
    saveState,
    ensureDemo,
    fmtTime,
    icon
  };
})();
