/* ============================================================
   Aria · 视图渲染
   ============================================================ */

const AriaUI = (() => {
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));

  const fmtTime = AriaData.fmtTime;

  function icon(name, cls) {
    return `<svg class="icon${cls ? " " + cls : ""}"><use href="#i-${name}"/></svg>`;
  }

  function trackRow(t, index, ctx) {
    const isCurrent = t.id === ctx.currentId;
    const liked = ctx.favorites.has(t.id);
    const cls = ["track-row"];
    if (isCurrent) cls.push("is-current");
    if (isCurrent && !ctx.playing) cls.push("is-paused");

    return `
      <div class="${cls.join(" ")}" data-play="${esc(t.id)}" role="button" tabindex="0">
        <div class="track-index">
          <span>${index + 1}</span>
          ${icon("play")}
          <div class="eq"><i></i><i></i><i></i><i></i></div>
        </div>
        <div class="track-main">
          <div class="t-cover"><img src="${esc(t.cover)}" alt="" loading="lazy"></div>
          <div class="t-text">
            <div class="t-title">${esc(t.title)}</div>
            <div class="t-artist">${esc(t.artist || "未知艺术家")}</div>
          </div>
        </div>
        <div class="t-album">${esc(t.album || "—")}</div>
        <div class="t-dur">${t.duration ? fmtTime(t.duration) : "--:--"}</div>
        <div class="t-actions">
          <button class="icon-btn like-btn${liked ? " is-liked" : ""}" data-like="${esc(t.id)}" title="喜欢">${icon("heart")}</button>
          <button class="icon-btn" data-more="${esc(t.id)}" title="更多">${icon("more")}</button>
        </div>
      </div>`;
  }

  function trackTable(tracks, ctx) {
    if (!tracks.length) return "";
    return `
      <div class="track-table">
        <div class="track-head">
          <div>#</div>
          <div>标题</div>
          <div>专辑</div>
          <div class="col-dur">时长</div>
          <div class="col-end"></div>
        </div>
        <div class="track-rows">
          ${tracks.map((t, i) => trackRow(t, i, ctx)).join("")}
        </div>
      </div>`;
  }

  function albumCard(album, ctx) {
    const first = album.tracks[0];
    return `
      <button class="album-card" data-album="${esc(album.name)}">
        <div class="album-art">
          <img src="${esc(album.cover)}" alt="" loading="lazy">
          <span class="album-play">${icon("play")}</span>
        </div>
        <div class="album-name">${esc(album.name)}</div>
        <div class="album-meta">${album.tracks.length} 首 · ${esc(first.artist || "未知艺术家")}</div>
      </button>`;
  }

  function emptyState(iconName, title, text, action) {
    return `
      <div class="empty-state fade-up">
        <div class="big-icon">${icon(iconName)}</div>
        <h3>${esc(title)}</h3>
        <p>${esc(text)}</p>
        ${action || ""}
      </div>`;
  }

  function greeting() {
    const h = new Date().getHours();
    if (h < 6) return "夜深了";
    if (h < 12) return "早上好";
    if (h < 14) return "中午好";
    if (h < 18) return "下午好";
    return "晚上好";
  }

  function homeView(state, ctx) {
    const tracks = state.tracks;
    const cur = tracks.find((t) => t.id === state.currentId) || tracks[0];
    const albums = uniqueAlbums(tracks).slice(0, 6);

    const hero = cur
      ? `
      <div class="hero fade-up">
        <div class="hero-copy">
          <div class="eyebrow">${state.currentId ? "继续聆听" : "为你推荐"}</div>
          <h2>${esc(cur.title)}</h2>
          <div class="hero-sub">${esc(cur.artist || "未知艺术家")} · ${esc(cur.album || "未分类")}</div>
          <div class="hero-actions">
            <button class="primary-btn" data-play="${esc(cur.id)}">
              ${icon(state.playing && state.currentId === cur.id ? "pause" : "play")}
              <span>${state.playing && state.currentId === cur.id ? "暂停" : "播放"}</span>
            </button>
            <button class="ghost-btn" data-action="shuffle-play">${icon("shuffle")}随机播放</button>
            <button class="ghost-btn" data-action="open-import">${icon("folder-plus")}导入音乐</button>
          </div>
        </div>
        <div class="hero-art"><img src="${esc(cur.cover)}" alt=""></div>
      </div>`
      : "";

    const recent = albums.length
      ? `
      <div class="section-head">
        <h3>最近添加</h3>
        <button class="link-btn" data-view="albums">全部专辑</button>
      </div>
      <div class="card-grid fade-up-1">${albums.map((a) => albumCard(a, ctx)).join("")}</div>`
      : "";

    const quick = tracks.length
      ? `
      <div class="section-head">
        <h3>歌曲</h3>
        <button class="link-btn" data-view="songs">查看全部</button>
      </div>
      <div class="fade-up-2">${trackTable(tracks.slice(0, 6), ctx)}</div>`
      : "";

    return `
      <div class="greeting fade-up">
        <h1>${greeting()}</h1>
        <p>${tracks.length} 首音乐 · ${uniqueAlbums(tracks).length} 张专辑 · 拖入文件即可加入曲库</p>
      </div>
      ${hero}
      ${recent}
      ${quick}`;
  }

  function songsView(state, ctx) {
    const list = ctx.visibleTracks;
    return `
      <div class="detail-head">
        <div class="detail-info">
          <div class="detail-kind">曲库</div>
          <h1 class="detail-title">所有歌曲</h1>
          <div class="detail-sub">
            <span>${list.length} 首</span>
            <span class="dot-sep"></span>
            <span>${uniqueAlbums(list).length} 张专辑</span>
          </div>
          <div class="detail-actions">
            <button class="primary-btn" data-action="play-all">${icon("play")}<span>播放全部</span></button>
            <button class="ghost-btn" data-action="shuffle-play">${icon("shuffle")}随机</button>
          </div>
        </div>
      </div>
      ${trackTable(list, ctx)}`;
  }

  function albumsView(state, ctx) {
    const albums = uniqueAlbums(state.tracks);
    if (!albums.length) {
      return emptyState("disc", "还没有专辑", "导入本地音乐后，专辑会自动归类在这里。", importBtn());
    }
    return `
      <div class="detail-head">
        <div class="detail-info">
          <div class="detail-kind">浏览</div>
          <h1 class="detail-title">专辑</h1>
          <div class="detail-sub"><span>${albums.length} 张专辑</span></div>
        </div>
      </div>
      <div class="card-grid">${albums.map((a) => albumCard(a, ctx)).join("")}</div>`;
  }

  function albumView(state, ctx, name) {
    const album = uniqueAlbums(state.tracks).find((a) => a.name === name);
    if (!album) return emptyState("disc", "找不到这张专辑", "它可能已经被移除。", "");
    const first = album.tracks[0];

    return `
      <div class="detail-head">
        <div class="detail-art"><img src="${esc(album.cover)}" alt=""></div>
        <div class="detail-info">
          <div class="detail-kind">专辑</div>
          <h1 class="detail-title">${esc(album.name)}</h1>
          <div class="detail-sub">
            <span>${esc(first.artist || "未知艺术家")}</span>
            <span class="dot-sep"></span>
            <span>${album.tracks.length} 首</span>
            <span class="dot-sep"></span>
            <span>${fmtTime(album.tracks.reduce((s, t) => s + (t.duration || 0), 0))}</span>
          </div>
          <div class="detail-actions">
            <button class="primary-btn" data-action="play-album" data-id="${esc(album.name)}">${icon("play")}<span>播放专辑</span></button>
          </div>
        </div>
      </div>
      ${trackTable(album.tracks, ctx)}`;
  }

  function favoritesView(state, ctx) {
    const list = ctx.visibleTracks;
    if (!list.length) {
      return emptyState("heart", "还没有喜欢的歌曲", "在歌曲右侧点击心形按钮，喜欢的音乐就会出现在这里。", "");
    }
    return `
      <div class="detail-head">
        <div class="detail-info">
          <div class="detail-kind">收藏</div>
          <h1 class="detail-title">我喜欢的音乐</h1>
          <div class="detail-sub"><span>${list.length} 首</span></div>
          <div class="detail-actions">
            <button class="primary-btn" data-action="play-favorites">${icon("play")}<span>播放全部</span></button>
          </div>
        </div>
      </div>
      ${trackTable(list, ctx)}`;
  }

  function playlistView(state, ctx, id) {
    const pl = state.playlists.find((p) => p.id === id);
    if (!pl) return emptyState("list", "找不到这个播放列表", "它可能已经被删除。", "");

    const list = ctx.visibleTracks;
    const tracks = pl.trackIds.map((tid) => state.tracks.find((t) => t.id === tid)).filter(Boolean);
    const cover = tracks.length ? tracks[0].cover : AriaData.makeCover(pl.name, 262);

    return `
      <div class="detail-head">
        <div class="detail-art"><img src="${esc(cover)}" alt=""></div>
        <div class="detail-info">
          <div class="detail-kind">播放列表</div>
          <h1 class="detail-title">${esc(pl.name)}</h1>
          <div class="detail-sub">
            <span>${tracks.length} 首</span>
            <span class="dot-sep"></span>
            <span>${fmtTime(tracks.reduce((s, t) => s + (t.duration || 0), 0))}</span>
          </div>
          <div class="detail-actions">
            ${tracks.length ? `<button class="primary-btn" data-action="play-playlist" data-id="${esc(pl.id)}">${icon("play")}<span>播放</span></button>` : ""}
            <button class="ghost-btn" data-action="delete-playlist" data-id="${esc(pl.id)}">${icon("trash")}删除列表</button>
          </div>
        </div>
      </div>
      ${list.length ? trackTable(list, ctx) : emptyState("music", "列表还是空的", "在任意歌曲上点击「…」，选择「添加到播放列表」。", "")}`;
  }

  function searchView(state, ctx) {
    const q = state.query;
    const list = ctx.visibleTracks;
    return `
      <div class="detail-head">
        <div class="detail-info">
          <div class="detail-kind">搜索</div>
          <h1 class="detail-title">“${esc(q)}”</h1>
          <div class="detail-sub"><span>${list.length} 个结果</span></div>
        </div>
      </div>
      ${list.length ? trackTable(list, ctx) : emptyState("search", "没有找到相关内容", "换个关键词试试，或者导入更多本地音乐。", "")}`;
  }

  function onlineView(state, ctx) {
    const o = state.online;
    const adapter = AriaSources.get(o.source) || AriaSources.list()[0];
    const hasAuth = !!(adapter && adapter.capabilities && adapter.capabilities.auth);
    const authChannels = (adapter && adapter.authChannels) || [];
    const subText = (adapter && adapter.description) || "在线音乐";

    let body;
    if (o.loading) {
      body = `<div class="online-hint"><span class="spinner"></span>正在搜索 “${esc(o.query)}”…</div>`;
    } else if (o.error) {
      body = `<div class="online-hint is-error">${esc(o.error)}</div>`;
    } else if (o.results.length) {
      body = `
        <div class="online-actions">
          <button class="primary-btn" data-action="play-online">${icon("play")}<span>播放全部（${o.results.length}）</span></button>
        </div>
        ${trackTable(o.results, ctx)}`;
    } else if (o.query) {
      body = emptyState("search", "没有找到相关歌曲", "换个关键词试试，或检查网络连接。", "");
    } else {
      body = emptyState("sparkle", "在线音乐", "在上方搜索框输入歌名或歌手，即可在线试听并加入播放队列。", "");
    }

    const sourceSwitch = `
      <div class="source-switch" role="tablist" aria-label="音源切换">
        ${AriaSources.list().map((a) => `<button class="source-pill${a.key === o.source ? " is-active" : ""}" data-action="set-source" data-source="${esc(a.key)}" role="tab">${esc(a.name)}</button>`).join("")}
      </div>`;

    const channelLabel = (key) => {
      const c = authChannels.find((x) => x.key === key);
      return c ? c.label : "手机";
    };
    const qrStatusText = (qr) => {
      switch (qr.status) {
        case "loading": return "正在生成二维码…";
        case "wait": return `请使用${channelLabel(qr.channel)}扫码`;
        case "confirm": return "已扫码，请在手机上确认登录";
        case "expired": return "二维码已过期，请重新获取";
        case "error": return qr.message || "出错了，请重试";
        default: return "";
      }
    };

    let qqBanner = "";
    if (hasAuth) {
      if (o.qqLoggedIn) {
        const nick = (o.qqProfile && (o.qqProfile.nickname || o.qqProfile.nick)) || "";
        qqBanner = `<div class="qq-login-banner is-ok">
             <span class="qq-login-dot"></span>
             <span class="qq-login-text">${esc(adapter.name)}已登录${nick ? "：" + esc(nick) : ""}，可在线播放与导入收藏夹</span>
             <button class="ghost-btn qq-login-act" data-action="qq-logout">退出登录</button>
           </div>`;
      } else if (o.qqQr) {
        const qr = o.qqQr;
        qqBanner = `<div class="qq-qr-card">
             <div class="qq-qr-img">${qr.img ? `<img src="${esc(qr.img)}" alt="登录二维码">` : `<span class="spinner"></span>`}</div>
             <div class="qq-qr-info">
               <div class="qq-qr-status">${esc(qrStatusText(qr))}</div>
               <div class="qq-qr-tip">支持 ${authChannels.map((c) => esc(c.label)).join(" / ")}扫码，登录态保存在本机</div>
               <div class="qq-qr-actions">
                 ${qr.status === "expired" || qr.status === "error" ? `<button class="primary-btn qq-login-act" data-action="qq-start-login" data-channel="${esc(qr.channel)}">重新获取</button>` : ""}
                 <button class="ghost-btn qq-login-act" data-action="qq-cancel-login">取消</button>
               </div>
             </div>
           </div>`;
      } else {
        const channelBtns = authChannels.map((c, i) =>
          `<button class="${i === 0 ? "primary-btn" : "ghost-btn"} qq-login-act" data-action="qq-start-login" data-channel="${esc(c.key)}">${esc(c.label)}扫码</button>`
        ).join("");
        qqBanner = `<div class="qq-login-banner">
             <span class="qq-login-text">搜索与歌词免登录；<strong>播放与导入收藏夹需扫码登录</strong></span>
             ${channelBtns}
           </div>`;
      }
    }

    // 我的歌单（收藏夹）：音源支持授权且已登录时显示
    let myBlock = "";
    if (hasAuth && adapter.getMyPlaylists && o.qqLoggedIn) {
      if (o.qqActiveList) {
        const al = o.qqActiveList;
        const cnt = al.total > al.tracks.length ? `${al.tracks.length} / ${al.total}` : `${al.tracks.length}`;
        myBlock = `
          <div class="qq-my">
            <div class="qq-my-head">
              <button class="ghost-btn" data-action="qq-close-playlist">返回</button>
              <h3 class="qq-my-title">${esc(al.name)}<span class="qq-my-count">${cnt} 首</span></h3>
              <button class="primary-btn" data-action="qq-import-playlist" data-id="${esc(al.id)}" data-name="${esc(al.name)}">导入为播放列表</button>
            </div>
            ${trackTable(al.tracks, ctx)}
          </div>`;
      } else {
        let inner;
        if (o.qqListLoading || o.qqPlaylistsLoading) {
          inner = `<div class="online-hint"><span class="spinner"></span>正在加载…</div>`;
        } else if (o.qqPlaylistsError) {
          inner = `<div class="online-hint is-error">${esc(o.qqPlaylistsError)} <button class="ghost-btn" data-action="qq-load-playlists">重试</button></div>`;
        } else if (o.qqPlaylists.length) {
          inner = `<div class="qq-pl-grid">${o.qqPlaylists.map((p) => `
            <div class="qq-pl-card" data-action="qq-open-playlist" data-id="${esc(p.id)}" data-name="${esc(p.name)}" role="button" tabindex="0">
              <div class="qq-pl-art"><img src="${esc(p.cover)}" alt="" loading="lazy"></div>
              <div class="qq-pl-name">${esc(p.name)}</div>
              <div class="qq-pl-meta">${p.count} 首</div>
              <button class="ghost-btn qq-pl-import" data-action="qq-import-playlist" data-id="${esc(p.id)}" data-name="${esc(p.name)}">导入</button>
            </div>`).join("")}</div>`;
        } else {
          inner = `<div class="online-hint">读取你的「我喜欢」与创建的歌单，一键导入为 Aria 播放列表。<button class="primary-btn" data-action="qq-load-playlists">加载我的歌单</button></div>`;
        }
        myBlock = `
          <div class="qq-my">
            <div class="qq-my-head">
              <h3 class="qq-my-title">我的歌单</h3>
              <button class="ghost-btn" data-action="qq-load-playlists">${o.qqPlaylists.length ? "刷新" : "加载我的歌单"}</button>
            </div>
            ${inner}
          </div>`;
      }
    }

    return `
      <div class="detail-head">
        <div class="detail-info">
          <div class="detail-kind">在线音乐</div>
          <h1 class="detail-title">发现音乐</h1>
          <div class="detail-sub">${esc(subText)}</div>
        </div>
      </div>
      <div class="online-search">
        <div class="online-search-box">
          ${icon("search")}
          <input id="onlineSearchInput" type="search" placeholder="搜索歌曲、歌手或专辑" autocomplete="off" spellcheck="false" value="${esc(o.query)}">
          <button class="primary-btn" id="onlineSearchBtn" ${o.loading ? "disabled" : ""}>${icon("search")}<span>${o.loading ? "搜索中" : "搜索"}</span></button>
        </div>
        ${sourceSwitch}
      </div>
      ${qqBanner}
      ${myBlock}
      ${o.qqActiveList ? "" : body}`;
  }

  function uniqueAlbums(tracks) {
    const map = new Map();
    tracks.forEach((t) => {
      const name = t.album || "未分类";
      if (!map.has(name)) {
        map.set(name, { name, cover: t.cover, tracks: [], artist: t.artist });
      }
      const a = map.get(name);
      a.tracks.push(t);
      if (!a.cover && t.cover) a.cover = t.cover;
    });
    return [...map.values()];
  }

  function importBtn() {
    return `<button class="ghost-btn" data-action="open-import">${icon("folder-plus")}导入音乐</button>`;
  }

  return {
    esc,
    icon,
    trackTable,
    homeView,
    songsView,
    albumsView,
    albumView,
    favoritesView,
    playlistView,
    searchView,
    onlineView,
    uniqueAlbums,
    emptyState
  };
})();
