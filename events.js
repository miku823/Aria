/* ============================================================
   Aria · 交互与本地导入
   ============================================================ */

(() => {
  const A = Aria;
  const state = A.state;
  const dom = A.dom;
  const esc = AriaUI.esc;

  const isAudio = (file) =>
    file.type.startsWith("audio/") || /\.(mp3|flac|wav|m4a|ogg|aac|opus|wma|aiff)$/i.test(file.name);

  const baseName = (name) => name.replace(/\.[^.]+$/, "").toLowerCase();

  const clamp01 = (v) => Math.min(1, Math.max(0, v));

  /* ------------------ 导航 ------------------ */

  function go(view) {
    state.view = view;
    state.query = "";
    dom.searchInput.value = "";
    A.renderView();
    if (view.type === "online") {
      const input = document.getElementById("onlineSearchInput");
      if (input) input.focus();
    }
  }

  dom.mainNav.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-view]");
    if (!btn) return;
    go({ type: btn.dataset.view });
  });

  dom.playlistNav.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-playlist]");
    if (!btn) return;
    go({ type: "playlist", id: btn.dataset.playlist });
  });

  /* ------------------ 视图内交互 ------------------ */

  dom.viewRoot.addEventListener("click", (e) => {
    const like = e.target.closest("[data-like]");
    if (like) {
      e.stopPropagation();
      A.toggleLike(like.dataset.like);
      return;
    }

    const more = e.target.closest("[data-more]");
    if (more) {
      e.stopPropagation();
      const r = more.getBoundingClientRect();
      openMenu(more.dataset.more, r.left - 170, r.bottom + 6);
      return;
    }

    const album = e.target.closest("[data-album]");
    if (album) {
      go({ type: "album", name: album.dataset.album });
      return;
    }

    const linkView = e.target.closest("[data-view]");
    if (linkView) {
      go({ type: linkView.dataset.view });
      return;
    }

    const action = e.target.closest("[data-action]");
    if (action) {
      handleAction(action);
      return;
    }

    const play = e.target.closest("[data-play]");
    if (play) {
      if (play.dataset.play === state.currentId) {
        A.togglePlay();
      } else {
        let list;
        if (state.view.type === "online") {
          list = state.online.results;
        } else {
          list = A.visibleTracks();
        }
        A.playTrack(play.dataset.play, { contextIds: list.length ? list.map((t) => t.id) : null });
      }
    }
  });

  dom.viewRoot.addEventListener("contextmenu", (e) => {
    const row = e.target.closest("[data-play]");
    if (!row) return;
    e.preventDefault();
    openMenu(row.dataset.play, e.clientX, e.clientY);
  });

  function handleAction(el) {
    const action = el.dataset.action;

    if (action === "open-import") {
      dom.fileInput.click();
      return;
    }

    if (action === "play-online") {
      const list = state.online.results;
      if (list.length) A.playTrack(list[0].id, { contextIds: list.map((t) => t.id) });
      return;
    }

    if (action === "set-source") {
      A.setOnlineSource(el.dataset.source);
      return;
    }

    if (action === "qq-start-login") {
      A.qqStartLogin(el.dataset.channel);
      return;
    }

    if (action === "qq-cancel-login") {
      A.qqCancelLogin();
      return;
    }

    if (action === "qq-logout") {
      A.qqLogout();
      return;
    }

    if (action === "qq-load-playlists") {
      A.qqLoadMyPlaylists();
      return;
    }

    if (action === "qq-open-playlist") {
      A.qqOpenPlaylist(el.dataset.id, el.dataset.name);
      return;
    }

    if (action === "qq-close-playlist") {
      A.qqClosePlaylist();
      return;
    }

    if (action === "qq-import-playlist") {
      A.qqImportPlaylist(el.dataset.id, el.dataset.name);
      return;
    }

    if (action === "shuffle-play") {
      const list = A.visibleTracks();
      if (!list.length) return;
      state.shuffle = true;
      A.syncPlayerUI();
      const idx = Math.floor(Math.random() * list.length);
      A.playTrack(list[idx].id, { contextIds: list.map((t) => t.id) });
      state.shuffle = true;
      A.syncPlayerUI();
      A.saveState();
      return;
    }

    if (action === "play-all") {
      const list = A.visibleTracks();
      if (list.length) A.playTrack(list[0].id, { contextIds: list.map((t) => t.id) });
      return;
    }

    if (action === "play-favorites") {
      const list = state.tracks.filter((t) => state.favorites.has(t.id));
      if (list.length) A.playTrack(list[0].id, { contextIds: list.map((t) => t.id) });
      return;
    }

    if (action === "play-album") {
      const name = el.dataset.id;
      const list = state.tracks.filter((t) => (t.album || "未分类") === name);
      if (list.length) A.playTrack(list[0].id, { contextIds: list.map((t) => t.id) });
      return;
    }

    if (action === "play-playlist") {
      const pl = state.playlists.find((p) => p.id === el.dataset.id);
      if (!pl) return;
      const list = pl.trackIds.map((id) => A.getTrack(id)).filter(Boolean);
      if (list.length) A.playTrack(list[0].id, { contextIds: list.map((t) => t.id) });
      return;
    }

    if (action === "delete-playlist") {
      const pl = state.playlists.find((p) => p.id === el.dataset.id);
      if (!pl) return;
      if (confirm(`确定删除播放列表「${pl.name}」吗？`)) {
        state.playlists = state.playlists.filter((p) => p.id !== pl.id);
        A.renderSidebar();
        A.saveState();
        go({ type: "home" });
        A.toast("播放列表已删除");
      }
    }
  }

  /* ------------------ 搜索 ------------------ */

  dom.searchInput.addEventListener("input", () => {
    state.query = dom.searchInput.value;
    A.renderView();
  });

  dom.searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      dom.searchInput.value = "";
      state.query = "";
      A.renderView();
      dom.searchInput.blur();
    }
  });

  /* ------------------ 在线搜索 ------------------ */

  let onlineSearchTimer = 0;

  // 在线搜索框位于 #viewRoot 内，会随视图重渲染，使用事件委托
  dom.viewRoot.addEventListener("input", (e) => {
    if (!e.target || e.target.id !== "onlineSearchInput") return;
    const val = e.target.value;
    clearTimeout(onlineSearchTimer);
    if (!val.trim()) {
      A.searchOnline("");
      return;
    }
    onlineSearchTimer = setTimeout(() => A.searchOnline(val), 380);
  });

  dom.viewRoot.addEventListener("keydown", (e) => {
    if (!e.target || e.target.id !== "onlineSearchInput") return;
    if (e.key === "Enter") {
      clearTimeout(onlineSearchTimer);
      A.searchOnline(e.target.value);
    }
  });

  dom.viewRoot.addEventListener("click", (e) => {
    const btn = e.target.closest("#onlineSearchBtn");
    if (!btn) return;
    const input = dom.viewRoot.querySelector("#onlineSearchInput");
    clearTimeout(onlineSearchTimer);
    A.searchOnline(input ? input.value : "");
  });

  /* ------------------ 播放控制 ------------------ */

  dom.playBtn.addEventListener("click", () => A.togglePlay());
  dom.prevBtn.addEventListener("click", () => A.prev());
  dom.nextBtn.addEventListener("click", () => A.next());

  dom.shuffleBtn.addEventListener("click", () => {
    state.shuffle = !state.shuffle;
    A.syncPlayerUI();
    A.saveState();
    A.toast(state.shuffle ? "随机播放已开启" : "随机播放已关闭");
  });

  dom.repeatBtn.addEventListener("click", () => {
    const order = ["off", "all", "one"];
    state.repeat = order[(order.indexOf(state.repeat) + 1) % order.length];
    A.syncPlayerUI();
    A.saveState();
    A.toast(state.repeat === "off" ? "循环已关闭" : state.repeat === "all" ? "列表循环" : "单曲循环");
  });

  dom.pLike.addEventListener("click", () => A.toggleLike(state.currentId));
  dom.npLike.addEventListener("click", () => A.toggleLike(state.currentId));

  dom.pCoverBtn.addEventListener("click", () => A.openNowPlaying());
  dom.lyricsToggle.addEventListener("click", () => A.toggleNowPlaying());
  dom.npBtn.addEventListener("click", () => A.toggleNowPlaying());
  dom.npClose.addEventListener("click", () => A.closeNowPlaying());
  dom.npQueueBtn.addEventListener("click", () => setQueue(true));

  /* ------------------ 进度条 ------------------ */

  let progressDragging = false;

  function progressRatio(clientX) {
    const rect = dom.progress.getBoundingClientRect();
    return clamp01((clientX - rect.left) / rect.width);
  }

  dom.progress.addEventListener("pointerdown", (e) => {
    progressDragging = true;
    dom.progress.classList.add("is-dragging");
    dom.progress.setPointerCapture(e.pointerId);
    A.seekRatio(progressRatio(e.clientX));
  });

  dom.progress.addEventListener("pointermove", (e) => {
    if (progressDragging) A.seekRatio(progressRatio(e.clientX));
  });

  const endProgressDrag = () => {
    progressDragging = false;
    dom.progress.classList.remove("is-dragging");
  };

  dom.progress.addEventListener("pointerup", endProgressDrag);
  dom.progress.addEventListener("pointercancel", endProgressDrag);

  /* ------------------ 音量 ------------------ */

  let volumeDragging = false;

  function volumeRatio(clientX) {
    const rect = dom.volumeSlider.getBoundingClientRect();
    return clamp01((clientX - rect.left) / rect.width);
  }

  dom.volumeSlider.addEventListener("pointerdown", (e) => {
    volumeDragging = true;
    dom.volumeSlider.setPointerCapture(e.pointerId);
    A.setVolume(volumeRatio(e.clientX));
  });

  dom.volumeSlider.addEventListener("pointermove", (e) => {
    if (volumeDragging) A.setVolume(volumeRatio(e.clientX));
  });

  dom.volumeSlider.addEventListener("pointerup", () => { volumeDragging = false; });
  dom.volumeSlider.addEventListener("pointercancel", () => { volumeDragging = false; });

  dom.volumeBtn.addEventListener("click", () => A.toggleMute());

  /* ------------------ 主题 ------------------ */

  dom.themeBtn.addEventListener("click", () => A.toggleTheme());

  /* ------------------ 队列 ------------------ */

  function setQueue(open) {
    dom.queuePanel.classList.toggle("is-open", open);
    dom.queuePanel.setAttribute("aria-hidden", String(!open));
    dom.scrim.classList.toggle("is-on", open);
  }

  dom.queueToggle.addEventListener("click", () => {
    setQueue(!dom.queuePanel.classList.contains("is-open"));
  });

  dom.queueClose.addEventListener("click", () => setQueue(false));
  dom.scrim.addEventListener("click", () => {
    setQueue(false);
    closeMenu();
  });

  dom.clearQueueBtn.addEventListener("click", () => A.clearQueue());

  dom.queueList.addEventListener("click", (e) => {
    const remove = e.target.closest("[data-remove]");
    if (remove) {
      e.stopPropagation();
      A.removeFromQueue(remove.dataset.remove);
      return;
    }
    const item = e.target.closest("[data-play]");
    if (item) A.playTrack(item.dataset.play);
  });

  /* ------------------ 新建播放列表 ------------------ */

  dom.newPlaylistBtn.addEventListener("click", () => createPlaylist(null));

  function createPlaylist(withTrackId) {
    const input = prompt("播放列表名称", "我的播放列表");
    if (input === null) return null;
    const name = input.trim().slice(0, 40) || "未命名播放列表";
    const pl = {
      id: "pl-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      name,
      trackIds: withTrackId ? [withTrackId] : []
    };
    state.playlists.push(pl);
    A.renderSidebar();
    A.saveState();
    A.toast(`已创建播放列表：${name}`);
    if (withTrackId) closeMenu();
    else go({ type: "playlist", id: pl.id });
    return pl;
  }

  /* ------------------ 右键菜单 ------------------ */

  function openMenu(trackId, x, y) {
    const t = A.getTrack(trackId);
    if (!t) return;
    const liked = state.favorites.has(trackId);
    const pls = state.playlists;

    dom.ctxMenu.innerHTML = `
      <button class="ctx-item" data-menu="play">${A.icon("play")}播放</button>
      <button class="ctx-item" data-menu="next">${A.icon("next")}下一首播放</button>
      <button class="ctx-item" data-menu="queue">${A.icon("queue")}加入队列</button>
      <button class="ctx-item" data-menu="like">${A.icon("heart")}${liked ? "取消喜欢" : "添加到喜欢"}</button>
      <div class="ctx-sep"></div>
      <div class="ctx-label">添加到播放列表</div>
      <div class="ctx-scroll">
        ${pls.map((p) => `<button class="ctx-item" data-menu="addpl" data-pl="${esc(p.id)}">${A.icon("list")}${esc(p.name)}</button>`).join("")}
        <button class="ctx-item" data-menu="newpl">${A.icon("plus")}新建播放列表…</button>
      </div>
      ${state.view.type === "playlist" ? `<div class="ctx-sep"></div><button class="ctx-item is-danger" data-menu="unpl">${A.icon("trash")}从当前列表移除</button>` : ""}
    `;

    dom.ctxMenu.hidden = false;
    dom.ctxMenu.dataset.track = trackId;

    const rect = dom.ctxMenu.getBoundingClientRect();
    const left = Math.min(x, window.innerWidth - rect.width - 10);
    const top = Math.min(y, window.innerHeight - rect.height - 10);
    dom.ctxMenu.style.left = Math.max(10, left) + "px";
    dom.ctxMenu.style.top = Math.max(10, top) + "px";
  }

  function closeMenu() {
    dom.ctxMenu.hidden = true;
  }

  dom.ctxMenu.addEventListener("click", (e) => {
    const item = e.target.closest("[data-menu]");
    if (!item) return;
    const trackId = dom.ctxMenu.dataset.track;
    const t = A.getTrack(trackId);
    if (!t) return;
    const menu = item.dataset.menu;

    if (menu === "play") {
      A.playTrack(trackId);
      closeMenu();
    } else if (menu === "next") {
      A.addToQueue(trackId, true);
      closeMenu();
    } else if (menu === "queue") {
      A.addToQueue(trackId, false);
      closeMenu();
    } else if (menu === "like") {
      A.toggleLike(trackId);
      closeMenu();
    } else if (menu === "addpl") {
      const pl = state.playlists.find((p) => p.id === item.dataset.pl);
      if (pl && !pl.trackIds.includes(trackId)) {
        pl.trackIds.push(trackId);
        A.saveState();
        A.toast(`已添加到「${pl.name}」`);
        if (state.view.type === "playlist" && state.view.id === pl.id) A.renderView(false);
      } else {
        A.toast("这首歌已经在列表里了");
      }
      closeMenu();
    } else if (menu === "newpl") {
      createPlaylist(trackId);
    } else if (menu === "unpl") {
      const pl = state.playlists.find((p) => p.id === state.view.id);
      if (pl) {
        pl.trackIds = pl.trackIds.filter((id) => id !== trackId);
        A.saveState();
        A.renderView(false);
        A.toast("已从播放列表移除");
      }
      closeMenu();
    }
  });

  document.addEventListener("click", (e) => {
    if (!dom.ctxMenu.hidden && !e.target.closest("#ctxMenu") && !e.target.closest("[data-more]")) {
      closeMenu();
    }
  });

  window.addEventListener("resize", closeMenu);

  /* ------------------ 文件导入 ------------------ */

  dom.importBtn.addEventListener("click", () => dom.fileInput.click());
  dom.fileInput.addEventListener("change", () => {
    const files = [...dom.fileInput.files];
    dom.fileInput.value = "";
    if (files.length) importFiles(files);
  });

  async function importFiles(files) {
    const audioFiles = files.filter(isAudio);
    const lrcFiles = files.filter((f) => /\.lrc$/i.test(f.name));

    if (!audioFiles.length) {
      A.toast("没有找到音频文件（支持 MP3 / FLAC / WAV / M4A / OGG）");
      return;
    }

    const lrcMap = new Map();
    for (const f of lrcFiles) {
      try {
        lrcMap.set(baseName(f.name), await f.text());
      } catch (e) { /* 忽略 */ }
    }

    A.toast(`正在导入 ${audioFiles.length} 个文件…`);
    let added = 0;

    for (let i = 0; i < audioFiles.length; i++) {
      const file = audioFiles[i];
      try {
        const tags = await AriaData.readAudioTags(file);
        const title = tags.title || AriaData.fileNameToTitle(file.name);
        const artist = tags.artist || "未知艺术家";
        const album = tags.album || "本地音乐";
        const lrcText = lrcMap.get(baseName(file.name)) || "";
        const lyrics = tags.lyrics ? AriaData.parseLRC(tags.lyrics) : (lrcText ? AriaData.parseLRC(lrcText) : []);

        const track = {
          id: "local-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
          title,
          artist,
          album,
          cover: tags.cover || AriaData.makeCover(title + artist, AriaData.hashString(title + artist) % 360),
          hue: (AriaData.hashString(title + artist) + 40) % 360,
          duration: 0,
          kind: "local",
          src: URL.createObjectURL(file),
          lyrics
        };

        state.tracks.push(track);
        added += 1;

        // 时长异步补齐
        AriaData.getAudioDuration(file).then((d) => {
          if (d > 0) {
            track.duration = d;
            A.renderView(false);
          }
        });
      } catch (err) {
        console.warn("导入失败", file.name, err);
      }

      if (i % 6 === 5) await new Promise((r) => setTimeout(r, 0));
    }

    if (!added) {
      A.toast("导入失败，请检查文件格式");
      return;
    }

    if (state.queue.length) state.queue.push(...state.tracks.slice(-added).map((t) => t.id));

    if (!state.currentId) state.currentId = state.tracks[state.tracks.length - added].id;

    A.renderView(false);
    A.renderQueue();
    A.syncPlayerUI();
    A.toast(`已导入 ${added} 首音乐`);
  }

  /* ------------------ 拖拽导入 ------------------ */

  let dragDepth = 0;

  function hasFiles(e) {
    return e.dataTransfer && [...(e.dataTransfer.types || [])].includes("Files");
  }

  window.addEventListener("dragenter", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth += 1;
    document.body.classList.add("is-dragging");
  });

  window.addEventListener("dragover", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  });

  window.addEventListener("dragleave", (e) => {
    if (!hasFiles(e)) return;
    dragDepth -= 1;
    if (dragDepth <= 0) {
      dragDepth = 0;
      document.body.classList.remove("is-dragging");
    }
  });

  window.addEventListener("drop", async (e) => {
    e.preventDefault();
    dragDepth = 0;
    document.body.classList.remove("is-dragging");

    const dt = e.dataTransfer;
    if (!dt) return;

    const items = dt.items ? [...dt.items] : [];
    const canTraverse = items.some((it) => it.webkitGetAsEntry && it.webkitGetAsEntry());

    if (canTraverse) {
      const out = [];
      const entries = items
        .map((it) => (it.webkitGetAsEntry ? it.webkitGetAsEntry() : null))
        .filter(Boolean);
      for (const entry of entries) await readEntry(entry, out);
      if (out.length) importFiles(out);
      else A.toast("没有找到可导入的文件");
    } else if (dt.files && dt.files.length) {
      importFiles([...dt.files]);
    }
  });

  async function readEntry(entry, out) {
    if (!entry || out.length > 800) return;

    if (entry.isFile) {
      await new Promise((resolve) => {
        entry.file((f) => { out.push(f); resolve(); }, () => resolve());
      });
      return;
    }

    if (entry.isDirectory) {
      const reader = entry.createReader();
      const readBatch = () => new Promise((resolve) => {
        try {
          reader.readEntries((res) => resolve(res), () => resolve([]));
        } catch (e) {
          resolve([]);
        }
      });

      let batch = await readBatch();
      while (batch.length) {
        for (const child of batch) await readEntry(child, out);
        batch = await readBatch();
      }
    }
  }

  /* ------------------ 歌词点击 ------------------ */

  dom.npLyrics.addEventListener("click", (e) => {
    const line = e.target.closest("[data-lyric]");
    if (!line) return;
    const idx = parseInt(line.dataset.lyric, 10);
    const l = lyricLinesAt(idx);
    if (!l) return;

    if (!A.audio.src && state.currentId) {
      A.playTrack(state.currentId);
      A.audio.addEventListener("loadedmetadata", () => {
        A.audio.currentTime = Math.min(l.time, Math.max(0, (A.audio.duration || l.time) - 0.1));
      }, { once: true });
      return;
    }

    A.audio.currentTime = l.time;
    if (A.audio.paused) A.audio.play().catch(() => {});
  });

  function lyricLinesAt(idx) {
    const t = A.current();
    return t && t.lyrics ? t.lyrics[idx] : null;
  }

  /* ------------------ 快捷键 ------------------ */

  document.addEventListener("keydown", (e) => {
    const tag = (e.target.tagName || "").toLowerCase();
    const typing = tag === "input" || tag === "textarea" || e.target.isContentEditable;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      dom.searchInput.focus();
      dom.searchInput.select();
      return;
    }

    if (e.key === "Escape") {
      if (!dom.ctxMenu.hidden) closeMenu();
      else if (dom.queuePanel.classList.contains("is-open")) setQueue(false);
      else if (dom.nowPlaying.classList.contains("is-open")) A.closeNowPlaying();
      return;
    }

    if (typing) return;

    if (e.code === "Space") {
      e.preventDefault();
      A.togglePlay();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      A.seekRatio(clamp01(((A.audio.currentTime || 0) + 5) / (A.audio.duration || 1)));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      A.seekRatio(clamp01(((A.audio.currentTime || 0) - 5) / (A.audio.duration || 1)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      A.setVolume(state.volume + 0.05);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      A.setVolume(state.volume - 0.05);
    } else if (e.key.toLowerCase() === "m") {
      A.toggleMute();
    } else if (e.key.toLowerCase() === "l") {
      if (state.currentId) A.toggleLike(state.currentId);
    } else if (e.key.toLowerCase() === "n") {
      A.next();
    } else if (e.key.toLowerCase() === "p") {
      A.prev();
    } else if (e.key.toLowerCase() === "q") {
      setQueue(!dom.queuePanel.classList.contains("is-open"));
    }
  });

  /* ------------------ 启动 ------------------ */

  A.init();
})();
