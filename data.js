/* ============================================================
   Aria · 数据层
   封面生成 / 示例音轨合成 / LRC 解析 / 音频标签解析
   ============================================================ */

const AriaData = (() => {
  /* ------------------ 通用工具 ------------------ */

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
  }

  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) return "0:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ":" + String(s).padStart(2, "0");
  }

  /* ------------------ 封面生成 ------------------ */

  function makeCover(seed, forceHue) {
    const h = hashString(String(seed));
    const h1 = typeof forceHue === "number" ? forceHue : h % 360;
    const h2 = (h1 + 42 + (h % 70)) % 360;
    const h3 = (h1 + 180 + (h % 40)) % 360;
    const variant = h % 4;
    const cx = 120 + (h % 260);
    const cy = 90 + ((h >> 5) % 260);
    const r = 150 + ((h >> 3) % 90);
    const rings = 3 + (h % 4);
    const rotation = (h % 60) - 30;

    let deco = "";

    if (variant === 0) {
      // 同心圆
      for (let i = 0; i < rings; i++) {
        deco += `<circle cx="256" cy="256" r="${86 + i * 34}" fill="none" stroke="rgba(255,255,255,${0.3 - i * 0.045})" stroke-width="1.2"/>`;
      }
      deco += `<circle cx="256" cy="256" r="${r * 0.62}" fill="url(#glow)" opacity=".85"/>`;
    } else if (variant === 1) {
      // 斜向条纹
      deco += `<g transform="rotate(${rotation} 256 256)" opacity=".24">`;
      for (let i = -6; i < 10; i++) {
        deco += `<rect x="${i * 64}" y="-120" width="${18 + (h % 14)}" height="800" fill="#fff" opacity="${0.14 + (i % 3) * 0.06}"/>`;
      }
      deco += `</g>`;
      deco += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#glow)"/>`;
    } else if (variant === 2) {
      // 网格点阵 + 光晕
      deco += `<g fill="rgba(255,255,255,.28)">`;
      for (let y = 0; y < 9; y++) {
        for (let x = 0; x < 9; x++) {
          const rd = 1.1 + ((x * 7 + y * 13 + h) % 5) * 0.9;
          deco += `<circle cx="${40 + x * 54}" cy="${40 + y * 54}" r="${rd}"/>`;
        }
      }
      deco += `</g>`;
      deco += `<circle cx="${cx}" cy="${cy}" r="${r * 0.9}" fill="url(#glow)"/>`;
    } else {
      // 折线光束
      deco += `<g opacity=".5" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="1.4">`;
      for (let i = 0; i < 5; i++) {
        const y = 70 + i * 82 + (h % 30);
        deco += `<path d="M-40 ${y} Q 170 ${y - 90 + i * 18} 300 ${y + 20} T 580 ${y - 20}"/>`;
      }
      deco += `</g>`;
      deco += `<circle cx="${cx}" cy="${cy}" r="${r * 0.72}" fill="url(#glow)"/>`;
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="hsl(${h1},70%,58%)"/>
<stop offset="52%" stop-color="hsl(${h2},64%,38%)"/>
<stop offset="100%" stop-color="hsl(${h3},58%,14%)"/>
</linearGradient>
<radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
<stop offset="0" stop-color="rgba(255,255,255,.72)"/>
<stop offset="55%" stop-color="rgba(255,255,255,.18)"/>
<stop offset="100%" stop-color="rgba(255,255,255,0)"/>
</radialGradient>
<radialGradient id="light" cx="0.2" cy="0.1" r="0.9">
<stop offset="0" stop-color="rgba(255,255,255,.4)"/>
<stop offset="100%" stop-color="rgba(255,255,255,0)"/>
</radialGradient>
<filter id="soft"><feGaussianBlur stdDeviation="34"/></filter>
</defs>
<rect width="512" height="512" fill="url(#bg)"/>
<circle cx="${cx}" cy="${cy}" r="${r}" fill="hsl(${h1},92%,72%)" opacity=".5" filter="url(#soft)"/>
${deco}
<rect width="512" height="512" fill="url(#light)"/>
<rect x="0" y="400" width="512" height="112" fill="url(#bg)" opacity=".35"/>
</svg>`;

    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  /* ------------------ 示例音轨合成 ------------------ */

  const SAMPLE_RATE = 22050;

  const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function addVoice(L, R, freq, start, dur, opt) {
    const sr = SAMPLE_RATE;
    const i0 = Math.max(0, Math.floor(start * sr));
    const i1 = Math.min(L.length, Math.floor((start + dur + opt.release) * sr));
    if (i1 <= i0) return;

    const attack = Math.max(1, Math.floor(opt.attack * sr));
    const hold = Math.max(1, Math.floor(opt.hold * sr));
    const power = opt.power || 2;
    const harm = opt.harm;
    const nh = harm.length;
    const panL = Math.cos((opt.pan + 1) * Math.PI / 4);
    const panR = Math.sin((opt.pan + 1) * Math.PI / 4);
    const gain = opt.gain;
    const w = 2 * Math.PI * freq;

    for (let i = i0; i < i1; i++) {
      const t = (i - i0) / sr;
      let env;
      if (t < attack) env = t / attack;
      else if (t < attack + hold) env = 1;
      else env = Math.pow(Math.max(0, 1 - (t - attack - hold) / opt.release), power);

      const base = w * t;
      let s = 0;
      for (let k = 0; k < nh; k++) s += Math.sin(base * harm[k][0]) * harm[k][1];

      const v = s * env * gain;
      L[i] += v * panL;
      R[i] += v * panR;
    }
  }

  function synthTrack(preset) {
    const sr = SAMPLE_RATE;
    const beat = 60 / preset.bpm;
    const barLen = beat * 4;
    const bars = 8;
    const musicDur = bars * barLen;
    const tail = 1.8;
    const n = Math.ceil((musicDur + tail) * sr);
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    const chords = preset.chords;

    for (let b = 0; b < bars; b++) {
      const chord = chords[b % chords.length];
      const t0 = b * barLen;

      // 铺底和弦
      for (let k = 0; k < chord.length; k++) {
        addVoice(L, R, midiToFreq(chord[k]), t0, barLen * 0.92, {
          gain: 0.052, attack: 0.7, hold: barLen * 0.8, release: 1.2, power: 2,
          pan: -0.2 + k * 0.2,
          harm: [[1, 1], [2, 0.24], [3, 0.07]]
        });
      }

      // 低音
      const root = chord[0] - 12;
      for (let k = 0; k < 4; k++) {
        addVoice(L, R, midiToFreq(root), t0 + k * beat, beat * 0.6, {
          gain: 0.085, attack: 0.012, hold: beat * 0.25, release: 0.34, power: 2.4,
          pan: 0,
          harm: [[1, 1], [2, 0.16]]
        });
      }

      // 琶音
      const arp = [chord[0] + 12, chord[1] + 12, chord[2] + 12, chord[1] + 12];
      for (let k = 0; k < 8; k++) {
        const note = arp[k % 4] + (k >= 4 ? 12 : 0);
        addVoice(L, R, midiToFreq(note), t0 + k * beat * 0.5, beat * 0.42, {
          gain: 0.042, attack: 0.006, hold: 0.01, release: 0.5, power: 2.6,
          pan: (k % 2 === 0 ? -0.45 : 0.45),
          harm: [[1, 1], [2, 0.2], [3, 0.06]]
        });
      }
    }

    // 立体声延迟
    const d = Math.floor(beat * 0.75 * sr);
    for (let i = n - 1; i >= d; i--) {
      L[i] += R[i - d] * 0.24;
      R[i] += L[i - d] * 0.22;
    }

    // 一阶低通，柔化高频
    let lpL = 0, lpR = 0;
    const a = 0.34;
    for (let i = 0; i < n; i++) {
      lpL += a * (L[i] - lpL);
      lpR += a * (R[i] - lpR);
      L[i] = lpL;
      R[i] = lpR;
    }

    // 归一化
    let peak = 0.0001;
    for (let i = 0; i < n; i++) {
      const p = Math.max(Math.abs(L[i]), Math.abs(R[i]));
      if (p > peak) peak = p;
    }
    const scale = 0.86 / peak;

    // 淡入淡出
    const fadeIn = Math.floor(0.9 * sr);
    const fadeOut = Math.floor(1.6 * sr);
    for (let i = 0; i < n; i++) {
      let g = scale;
      if (i < fadeIn) g *= i / fadeIn;
      if (i > n - fadeOut) g *= (n - i) / fadeOut;
      L[i] *= g;
      R[i] *= g;
    }

    return { buffer: encodeWav(L, R, sr), duration: n / sr };
  }

  function encodeWav(L, R, sr) {
    const n = L.length;
    const buf = new ArrayBuffer(44 + n * 4);
    const v = new DataView(buf);

    const writeStr = (off, s) => {
      for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i));
    };

    writeStr(0, "RIFF");
    v.setUint32(4, 36 + n * 4, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 2, true);
    v.setUint32(24, sr, true);
    v.setUint32(28, sr * 4, true);
    v.setUint16(32, 4, true);
    v.setUint16(34, 16, true);
    writeStr(36, "data");
    v.setUint32(40, n * 4, true);

    let o = 44;
    for (let i = 0; i < n; i++) {
      v.setInt16(o, clamp(L[i], -1, 1) * 0x7fff, true);
      v.setInt16(o + 2, clamp(R[i], -1, 1) * 0x7fff, true);
      o += 4;
    }
    return buf;
  }

  /* ------------------ 示例曲目 ------------------ */

  const DEMO_TRACKS = [
    {
      id: "demo-night",
      title: "晚风与霓虹",
      artist: "Aria Sessions",
      album: "Night Bloom",
      hue: 266,
      bpm: 78,
      chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
      lyrics: [
        [0, "晚风与霓虹"],
        [5.5, "路灯把影子拉得很长"],
        [10, "人群散去以后的街道"],
        [14.5, "只剩心跳在回响"],
        [19, "我们把耳机分一半"],
        [23.5, "让夜色慢慢变柔软"],
        [28, "霓虹落进你的眼睛"],
        [32.5, "像一场无声的告白"],
        [37, "风经过 城市的缝隙"],
        [41.5, "带走所有疲惫的叹息"],
        [46, "这一刻 不需要语言"],
        [50.5, "晚风替我们说再见"]
      ]
    },
    {
      id: "demo-glass",
      title: "玻璃海岸",
      artist: "Aria Sessions",
      album: "Coastal Drift",
      hue: 192,
      bpm: 92,
      chords: [[48, 52, 55], [55, 59, 62], [57, 60, 64], [53, 57, 60]],
      lyrics: [
        [0, "玻璃海岸"],
        [4.5, "潮水退去 露出透明的沙"],
        [9, "阳光在浪尖上碎成光斑"],
        [13.5, "我沿着海岸线慢慢走"],
        [18, "把烦恼都留给海风"],
        [22.5, "远处有船 正驶向天际"],
        [27, "海鸥划过一片蔚蓝"],
        [31.5, "如果时间可以停在这里"],
        [36, "我愿意一直听海"],
        [40.5, "波浪写着重复的句子"],
        [45, "关于夏天 关于你"],
        [49.5, "玻璃一样的海面"],
        [54, "映出我们最好的样子"]
      ]
    },
    {
      id: "demo-train",
      title: "夜行列车",
      artist: "Aria Sessions",
      album: "Slow Motion",
      hue: 330,
      bpm: 72,
      chords: [[50, 53, 57], [46, 50, 53], [53, 57, 60], [48, 52, 55]],
      lyrics: [
        [0, "夜行列车"],
        [6, "车窗外的灯火一闪而过"],
        [12, "像散落在记忆里的星"],
        [18, "我把心事折成纸飞机"],
        [24, "放进夜色里飘远"],
        [30, "铁轨在低声呢喃"],
        [36, "载着梦里的人去远方"],
        [42, "If I close my eyes"],
        [48, "the night will carry me home"],
        [54, "下一站 是黎明"],
        [60, "也是新的开始"]
      ]
    },
    {
      id: "demo-aurora",
      title: "极光信笺",
      artist: "Aria Sessions",
      album: "Northern Letters",
      hue: 152,
      bpm: 84,
      chords: [[52, 55, 59], [48, 52, 55], [55, 59, 62], [50, 54, 57]],
      lyrics: [
        [0, "极光信笺"],
        [5, "我把信写在极光下面"],
        [10, "绿色的光 像你的指尖"],
        [15, "沿着北方的天空蔓延"],
        [20, "雪落在没有寄出的信上"],
        [25, "字迹慢慢变得模糊"],
        [30, "但那句喜欢 还很清楚"],
        [35, "如果你也抬头看见"],
        [40, "同一片会发光的夜"],
        [45, "请替我收下这场极光"],
        [50, "当作我迟到的回信"],
        [55, "晚安 远方的人"]
      ]
    }
  ];

  /* ------------------ LRC 解析（支持增强 LRC 逐字时间） ------------------ */

  const WORD_TAG_RE = /<(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)>/g;

  /**
   * 解析增强 LRC 的行内逐字标签，如：
   *   <00:12.34>Hello <00:12.90>world
   * 返回 [{ text, t }]；没有逐字标签时返回 null。
   */
  function splitWordTags(content, baseTime) {
    WORD_TAG_RE.lastIndex = 0;
    if (!WORD_TAG_RE.test(content)) return null;
    WORD_TAG_RE.lastIndex = 0;

    const words = [];
    const firstTag = content.search(/<\d{1,3}:/);
    if (firstTag > 0) words.push({ text: content.slice(0, firstTag), t: baseTime });

    let match;
    while ((match = WORD_TAG_RE.exec(content)) !== null) {
      const t = parseInt(match[1], 10) * 60 + parseFloat(String(match[2]).replace(":", "."));
      const start = WORD_TAG_RE.lastIndex;
      const next = content.indexOf("<", start);
      const seg = content.slice(start, next === -1 ? content.length : next);
      if (seg) words.push({ text: seg, t });
    }
    return words.length ? words : null;
  }

  function parseLRC(text) {
    if (!text) return [];
    const lines = [];
    const tagRe = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;

    text.split(/\r?\n/).forEach((raw) => {
      const content = raw.replace(/\[[^\]]*\]/g, "").trim();
      if (!content) return;

      const times = [];
      tagRe.lastIndex = 0;
      let match;
      while ((match = tagRe.exec(raw)) !== null) {
        const sec = parseFloat(String(match[2]).replace(":", "."));
        times.push(parseInt(match[1], 10) * 60 + sec);
      }
      if (!times.length) return;

      const base = times[0];
      const words = splitWordTags(content, base);
      const plain = content.replace(/<[^>]*>/g, "").trim();
      if (!plain) return;

      times.forEach((t) => {
        if (words) {
          // 多个行时间标签时，逐字时间按偏移平移
          const shift = t - base;
          const ws = words.map((w) => ({ text: w.text, t: w.t + shift }));
          lines.push({ time: t, text: ws.map((w) => w.text).join(""), words: ws });
        } else {
          lines.push({ time: t, text: plain });
        }
      });
    });

    if (!lines.length) {
      // 忽略时间标签也允许纯文本歌词
      const plain = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      if (plain.length > 1) {
        return plain.map((t, i) => ({ time: i * 6, text: t }));
      }
    }

    return lines.sort((a, b) => a.time - b.time);
  }

  /* ------------------ ID3 标签解析 ------------------ */

  function synchSafe(v, off) {
    return ((v.getUint8(off) & 0x7f) << 21) |
      ((v.getUint8(off + 1) & 0x7f) << 14) |
      ((v.getUint8(off + 2) & 0x7f) << 7) |
      (v.getUint8(off + 3) & 0x7f);
  }

  function decodeText(bytes, encoding) {
    try {
      if (encoding === 0) return new TextDecoder("iso-8859-1").decode(bytes);
      if (encoding === 2) return new TextDecoder("utf-16be").decode(bytes);
      if (encoding === 1) {
        // UTF-16 with BOM
        if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
          return new TextDecoder("utf-16le").decode(bytes.subarray(2));
        }
        if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
          return new TextDecoder("utf-16be").decode(bytes.subarray(2));
        }
        return new TextDecoder("utf-16le").decode(bytes);
      }
      return new TextDecoder("utf-8").decode(bytes);
    } catch (e) {
      return "";
    }
  }

  function cleanText(s) {
    return (s || "").replace(/\u0000/g, "").trim();
  }

  async function readAudioTags(file) {
    const result = { title: "", artist: "", album: "", cover: "", lyrics: "" };
    let buffer;
    try {
      const size = Math.min(file.size, 4 * 1024 * 1024);
      buffer = await file.slice(0, size).arrayBuffer();
    } catch (e) {
      return result;
    }

    const view = new DataView(buffer);
    if (buffer.byteLength < 10) return result;

    if (view.getUint8(0) !== 0x49 || view.getUint8(1) !== 0x44 || view.getUint8(2) !== 0x33) {
      return result;
    }

    const major = view.getUint8(3);
    const flags = view.getUint8(5);
    const tagSize = synchSafe(view, 6);
    const start = 10 + (flags & 0x40 ? 10 : 0);
    const end = Math.min(buffer.byteLength, 10 + tagSize);
    let pos = start;

    const textFrames = {};
    let coverBytes = null;
    let coverMime = "image/jpeg";

    const frameHeaderSize = major === 2 ? 6 : 10;

    while (pos + frameHeaderSize <= end) {
      let id, size;

      if (major === 2) {
        id = String.fromCharCode(
          view.getUint8(pos), view.getUint8(pos + 1), view.getUint8(pos + 2)
        );
        size = (view.getUint8(pos + 3) << 16) | (view.getUint8(pos + 4) << 8) | view.getUint8(pos + 5);
      } else {
        id = String.fromCharCode(
          view.getUint8(pos), view.getUint8(pos + 1), view.getUint8(pos + 2), view.getUint8(pos + 3)
        );
        size = major === 4
          ? synchSafe(view, pos + 4)
          : ((view.getUint8(pos + 4) << 24) | (view.getUint8(pos + 5) << 16) |
            (view.getUint8(pos + 6) << 8) | view.getUint8(pos + 7)) >>> 0;
      }

      if (!/^[A-Z0-9]{3,4}$/.test(id) || size <= 0) break;
      const dataStart = pos + frameHeaderSize;
      if (dataStart + size > buffer.byteLength) break;

      const data = new Uint8Array(buffer, dataStart, size);
      let encoding = data[0];

      if (id === "TIT2" || id === "TT2") {
        textFrames.title = cleanText(decodeText(data.subarray(1), encoding));
      } else if (id === "TPE1" || id === "TP1") {
        textFrames.artist = cleanText(decodeText(data.subarray(1), encoding));
      } else if (id === "TALB" || id === "TAL") {
        textFrames.album = cleanText(decodeText(data.subarray(1), encoding));
      } else if ((id === "APIC" || id === "PIC") && !coverBytes) {
        // 解析封面
        let p = 1;
        if (major === 2) {
          const mimeLen = data[p]; p += 1;
          const mime = cleanText(decodeText(data.subarray(p, p + mimeLen), 0)).toLowerCase();
          p += mimeLen;
          coverMime = mime === "png" ? "image/png" : "image/jpeg";
          p += 1; // 图片类型
        } else {
          // MIME 以 0 结尾
          let mimeEnd = p;
          while (mimeEnd < data.length && data[mimeEnd] !== 0) mimeEnd++;
          const mime = cleanText(decodeText(data.subarray(p, mimeEnd), 0)).toLowerCase();
          if (mime) coverMime = mime;
          p = mimeEnd + 1;
          p += 1; // 图片类型
        }
        // 描述，以 0 结尾（编码相关）
        if (encoding === 1 || encoding === 2) {
          while (p + 1 < data.length && !(data[p] === 0 && data[p + 1] === 0)) p += 2;
          p += 2;
        } else {
          while (p < data.length && data[p] !== 0) p++;
          p += 1;
        }
        if (p < data.length) {
          coverBytes = data.subarray(p);
        }
      } else if (id === "USLT" || id === "ULT") {
        const encoding2 = data[0];
        let p = 4; // 编码 + 语言(3)
        // 描述
        if (encoding2 === 1 || encoding2 === 2) {
          while (p + 1 < data.length && !(data[p] === 0 && data[p + 1] === 0)) p += 2;
          p += 2;
        } else {
          while (p < data.length && data[p] !== 0) p++;
          p += 1;
        }
        result.lyrics = cleanText(decodeText(data.subarray(p), encoding2));
      }

      pos += frameHeaderSize + size;
      if (major === 4 && size % 2) pos += 0;
    }

    result.title = textFrames.title || "";
    result.artist = textFrames.artist || "";
    result.album = textFrames.album || "";

    if (coverBytes && coverBytes.length > 100) {
      try {
        const blob = new Blob([coverBytes], { type: coverMime });
        result.cover = URL.createObjectURL(blob);
      } catch (e) {
        result.cover = "";
      }
    }

    return result;
  }

  function fileNameToTitle(name) {
    return name
      .replace(/\.[^.]+$/, "")
      .replace(/^\d{1,3}[\s._-]+/, "")
      .replace(/_/g, " ")
      .trim() || "未知曲目";
  }

  function getAudioDuration(file) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const a = new Audio();
      let done = false;
      const finish = (d) => {
        if (done) return;
        done = true;
        a.removeAttribute("src");
        URL.revokeObjectURL(url);
        resolve(d);
      };
      a.preload = "metadata";
      a.onloadedmetadata = () => finish(isFinite(a.duration) ? a.duration : 0);
      a.onerror = () => finish(0);
      setTimeout(() => finish(0), 4000);
      a.src = url;
    });
  }

  return {
    makeCover,
    synthTrack,
    DEMO_TRACKS,
    parseLRC,
    readAudioTags,
    fileNameToTitle,
    getAudioDuration,
    fmtTime,
    hashString
  };
})();
