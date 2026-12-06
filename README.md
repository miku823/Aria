# Aria · 音乐播放器

Aria 是一款 Folia 风格的 Electron 桌面音乐播放器，主打简洁美观的界面与流畅的播放体验。内置本地音乐库管理，并接入网易云音乐与 QQ 音乐两大在线音源，支持搜索、在线播放、歌词、歌单导入与扫码登录。

> 当前仅打包并测试 **Windows x64** 平台。

---

## 功能特性

### 本地音乐
- 拖拽或点击导入本地音频文件，支持 **MP3 / FLAC / WAV / M4A / OGG / AAC**
- 自动匹配同名 `.lrc` 歌词文件
- 按「歌曲 / 专辑 / 我喜欢的」浏览与管理本地曲库
- 自定义播放列表，支持新建、重命名、删除

### 在线音乐
- **网易云音乐**：搜索、在线播放、歌词、歌单导入
- **QQ 音乐**：搜索、在线播放、歌词、歌单导入；**扫码登录**（QQ 音乐 App / 手机 QQ / 微信），登录后可获取「我的歌单」与会员取链
- 在线曲目自动缓存到本地，关闭后再次打开可继续播放

### 播放体验
- 播放 / 暂停、上一首 / 下一首、进度拖动、音量调节
- 播放模式：顺序、随机、单曲循环、列表循环
- 播放队列管理，可清空队列
- 「正在播放」全屏视图：专辑封面、动态频谱可视化、滚动歌词
- 主题切换（深色 / 浅色），封面取色的氛围背景

---

## 技术栈

| 模块 | 说明 |
| --- | --- |
| 桌面框架 | Electron 45 |
| 前端 | 原生 HTML / CSS / JavaScript（无构建步骤，直接加载） |
| 网易云音源 | 主进程直接请求网易云公开接口（`musicApi.js`） |
| QQ 音源 | 内嵌运行 [`@yakult-green-tea/qq-music-api@^3.3.9`](https://www.npmjs.com/package/@yakult-green-tea/qq-music-api)（与 Folia 同款），由 `qqMusicApi.js` 作为客户端调用本地 HTTP 服务 |
| 打包 | `electron-packager`（`npm run dist`），启用 asar |

### QQ 内嵌服务说明
QQ 音源不依赖外部服务进程，而是在 Electron 主进程中 `require` 该 npm 包启动一个本地 Koa HTTP 服务：
- 启动时动态寻找空闲端口，设置 `PORT` / `AUTO_OPEN_EXPLORER=false` / `QQ_DISABLE_UPDATE_CHECK=true` 等环境变量
- 会话使用不透明的 `qqmusic_session` token（通过 `x-qq-session` 请求头传递），token 与加密密钥持久化在 `userData/qq-api/` 下
- 扫码登录成功后，包内部管理真实凭证与自动续期；VIP 歌曲需登录后才能取到播放链接

---

## 目录结构

```
.
├── main.js              # Electron 主进程：窗口、IPC、内嵌服务生命周期
├── preload.js           # contextBridge 暴露 window.ariaApi
├── index.html           # 应用界面结构
├── styles.css           # 样式（深色/浅色主题）
├── app.js               # 渲染层核心逻辑（状态、播放、音源调度）
├── ui.js                # 纯函数视图渲染
├── events.js            # 事件委托（[data-action]）
├── data.js              # 示例曲目等静态数据
├── musicApi.js          # 网易云音源客户端
├── qqMusicApi.js        # QQ 音源客户端（内嵌服务封装）
├── assets/
│   └── icon.ico         # 应用图标
├── package.json
└── dist/                # 打包产物（Aria-win32-x64/Aria.exe）
```

---

## 快速开始

### 环境要求
- Node.js（开发环境使用 v24，建议 18+）
- Windows 10 / 11

### 安装依赖
```bash
npm install
```

### 开发运行
```bash
npm start
```

### 打包 Windows 可执行文件
```bash
npm run dist
```
产物输出到 `dist/Aria-win32-x64/Aria.exe`，可直接双击运行。

---

## 参与制作
2642110133 黄子宸
2642110131 姚佳旺

MIT
