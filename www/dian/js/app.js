/* 司南·典籍阁 — 纯前端 SPA，无后端，离线可用 */
'use strict';

const IS_EMBEDDED = window.self !== window.top;
if (IS_EMBEDDED) document.documentElement.classList.add('embedded');

// ─── i18n 取词别名 ───
// 运行时见 daos/js/i18n.js（须在本文件前加载），字典 js/i18n/{zh,en}.js（dj.* 命名空间）。
// 铁律：zh 模式 L(k) 恒等于中文母本（zh.js 值逐字复刻页面/本文件原文），故接线不改变中文行为；
//   EN 缺键自动回落 zh；无 I18N（理论上不会）时回落键名。动态 chrome 串按此逐步接线。
const L = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);

// ─── 持久化键 ───
const LS = {
  theme: 'dj-theme', fs: 'dj-fs', orient: 'dj-orient',
  last: 'dj-last', marks: 'dj-marks', scroll: 'dj-scroll',
  readChapters: 'dj-rchaps', showBai: 'dj-showbai',
};

// ─── 状态 ───
const State = {
  registry: null,
  theme: localStorage.getItem(LS.theme) || (IS_EMBEDDED ? 'night' : 'antique'),
  fontSize: parseFloat(localStorage.getItem(LS.fs)) || 18,
  orientation: localStorage.getItem(LS.orient) || 'horizontal',
  searchQuery: '',
  activeCat: 'all',
  hidePending: true,        // 「仅看有内容」默认勾选
  annotatedOnly: false,     // 「有译注」过滤
  lastRead: safeParse(localStorage.getItem(LS.last), null),
  marks: safeParse(localStorage.getItem(LS.marks), []),
  readChapters: safeParse(localStorage.getItem(LS.readChapters), {}),
  textCache: {},        // id -> textData，避免重复 fetch
  textPromises: {},     // id -> Promise，预取与点开共用同一请求
  annotated: {},        // id -> 逐句白话译注数据（data/annotated/<id>.json），无则 null
  annotatedPromises: {}, // id -> Promise，避免预取/点开重复请求
  translations: {},     // id -> {idx:{`ch/i`:{origHash,en,enNote,conf}}, meta} 英译 sidecar（Layer B），无则 null
  enCaptions: {},       // 当前书预备好的 EN caption：`ch/i` -> {en,enNote,conf}（origHash 现场比对后）
  showBai: localStorage.getItem(LS.showBai) !== '0', // 阅读器是否显示白话译文，默认开
  searchIdx: null,      // 全文索引（第二段，按需拉分片后填充）
  searchIdxP: null,     // 兼容旧字段
  searchManifestP: null,// data/search-index.json 清单
  titleIdx: null,       // 标题索引（第一段：书名+章名，进站即载）
  titleIdxP: null,
  ftP: null,            // 全文分片加载中的 Promise
  ftLoaded: false,      // 全文分片是否已载齐（决定搜索覆盖面的口径）
  _composing: false,    // 输入法组字中
  _cleanups: [],        // 当前页面需要解绑的监听
  _lastView: '',        // 上一个视图标识，用于决定是否播放切换动画
  _routeDepth: 0,       // 书架→书目→正文的空间层级，用于决定过渡方向
  _navDirection: '',    // 上一篇/返回等同层导航显式指定方向
  _lazyReader: null,    // 当前章节的分批展卷状态
  _renderToken: 0,      // 异步载书路由令牌，防止快速返回后旧页面覆盖新页面
  _marksExpanded: false, // 书签全部展开状态
};

// ─── 工具函数 ───
function el(id) { return document.getElementById(id); }
function qs(sel, ctx) { return (ctx || document).querySelector(sel); }
function qsa(sel, ctx) { return [...(ctx || document).querySelectorAll(sel)]; }
function safeParse(s, fb) { try { return s ? JSON.parse(s) : fb; } catch { return fb; } }
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function cleanSourceText(s) {
  return String(s || '')
    .replace(/\[([^\]]+)\]\((?:https?:\/\/)?[^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
const CATEGORY_USER_LABELS = Object.freeze({
  jingyi: '先秦经典', zhexue: '人生哲学', mingli: '八字命理', kanyu: '山水与地形',
  liqi: '罗盘与方位', sanshi: '古代推演', bushi: '易经占问', xiangshu: '相术与杂占',
  zeri: '日期与节气', tianwen: '星空与历法', bencao: '草药与医学', daozang: '道教经典'
});
function categoryUserLabel(category) {
  if (!category) return '';
  return CATEGORY_USER_LABELS[category.id] || category.label || '';
}
function debounce(fn, ms) {
  let t; return function (...a) { clearTimeout(t); t = setTimeout(() => fn.apply(this, a), ms); };
}

// ─── 繁簡混搜：繁→簡字形映射（约140对，覆盖本站典籍高频字） ───
const _T2S_PAIRS = '書书學学龍龙經经傳传陰阴陽阳氣气風风靈灵數数術术歷历東东長长門门關关開开國国來来過过時时會会為为萬万興兴發发說说讀读後后義义實实從从體体認认個个見见無无對对兩两漢汉間间結结運运聯联節节際际觀观線线圖图總总統统強强進进語语邊边變变頭头電电題题場场難难達达愛爱遠远歸归處处屬属張张單单話话種种導导連连繼继記记樂乐壽寿聲声師师華华腎肾膽胆臟脏脈脉針针協协羅罗綱纲筆笔談谈莊庄禮礼範范澤泽點点廣广廟庙雲云鄉乡顯显響响齊齐齋斋魚鱼馬马鳥鸟黃黄龜龟鳳凤劍剑寶宝斷断腦脑臨临補补視视請请謝谢識识遷迁銀银錢钱鐵铁鎮镇帶带樹树車车與与並并參参歲岁紀纪質质聖圣賢贤貴贵財财費费資资廢废廳厅廬庐陸陆險险隱隐隨随雖虽雙双雜杂霧雾領领頻频顏颜類类飛飞養养驗验鬧闹鬥斗麗丽黨党齒齿齡龄動动藥药絡络蘭兰陳陈蔣蒋覽览勝胜鑑鉴離离兌兑損损漸渐晉晋復复豐丰謙谦則则積积產产壇坛燈灯禪禅緣缘願愿護护擇择讓让祿禄鬚须蔭荫須须錄录濟济儀仪訣诀選选論论釋释醫医殘残據据驚惊';
const _T2S = (() => {
  const m = {};
  for (let i = 0; i + 1 < _T2S_PAIRS.length; i += 2) m[_T2S_PAIRS[i]] = _T2S_PAIRS[i + 1];
  return m;
})();
// 将字符串中的繁体字归一化为简体（仅用于搜索比较，不影响显示）
function normalizeHan(s) {
  if (!s) return '';
  let r = '';
  for (const c of s) r += _T2S[c] || c;
  return r;
}

// 繁简混搜：在原文中查找词并高亮（查询词/原文均做繁→简归一化后比较，高亮原文中对应的繁体字）
function highlight(text, query) {
  if (!query || !text) return esc(text || '');
  const normQ = normalizeHan(query);
  const normT = normalizeHan(text);
  if (!normQ) return esc(text);
  const parts = [];
  let i = 0;
  while (i < text.length) {
    const pos = normT.indexOf(normQ, i);
    if (pos < 0) { parts.push(esc(text.slice(i))); break; }
    if (pos > i) parts.push(esc(text.slice(i, pos)));
    parts.push('<mark>' + esc(text.slice(pos, pos + normQ.length)) + '</mark>');
    i = pos + normQ.length;
    if (i === pos) i++; // 防止零长死循环
  }
  return parts.join('');
}

// 有白话译文的字数占比（registry.baiPct，由 tools/build_lookup.py 统计）。不足 1% 按没有译文处理。
function hasBai(b) { return (b.baiPct || 0) >= 1; }
function baiLabel(b) {
  if (!hasBai(b)) return '';
  if (b.baiPct >= 95) return isEN() ? 'Original + modern Chinese' : '原文＋白话';
  return isEN() ? `${b.baiPct}% in modern Chinese` : `白话译了 ${b.baiPct}%`;
}

// ─── 典籍封面与卷册主题 ───
// 重点典籍使用逐本叙事封面；其余书使用由书名语义与稳定 hash 生成的独立装帧。
// 每个 book id 都对应一个实际文件，不再让同门类几十本书共享同一张图片。
const BOOK_PALETTES = Object.freeze({
  jingyi:   ['#8f3b24', '#cb8b55', '#2e1711', '#f5e4c2', '#efe0c5'],
  zhexue:   ['#42645d', '#85a08b', '#142a29', '#edf0df', '#e7ebdc'],
  mingli:   ['#a24c2c', '#d69b50', '#32150f', '#f8e3bd', '#f1dfc0'],
  kanyu:    ['#365f59', '#b09152', '#102b29', '#edf0dc', '#e3eadb'],
  liqi:     ['#9b5a28', '#d6a95f', '#2f1b10', '#f4e4c5', '#ece0c8'],
  sanshi:   ['#3f5a68', '#c49a50', '#111e29', '#e8e7dc', '#dfe4df'],
  bushi:    ['#75512c', '#c79a58', '#291b0d', '#f4e7cb', '#ece0c8'],
  xiangshu: ['#5e4955', '#b48a77', '#231720', '#f0e3dc', '#e8ddda'],
  zeri:     ['#963d31', '#d4aa62', '#30130f', '#f5e4ca', '#eee0ca'],
  tianwen:  ['#315269', '#b19a60', '#101d2a', '#e8e9df', '#dde3e1'],
  bencao:   ['#49633d', '#a99456', '#182516', '#edf0dc', '#e3e8d8'],
  daozang:  ['#31545b', '#bb985a', '#102326', '#e9e9d9', '#dfe5dc'],
});
const BOOK_COVERS_V2 = new Set([
  'bazhai-mingjing', 'bencao-gangmu', 'boshan-pian', 'daodejing', 'dili-bianzheng',
  'dili-renzi', 'dili-wujue', 'ditiansui', 'fawei-lun',
  'hanlong-jing', 'huainanzi', 'kaiyuan-zhanjing', 'luojing-toujie', 'meihua-yishu', 'nuqing-tianlu', 'sanfu-huangtu',
  'sanming-tonghui', 'shanhaijing', 'shenfeng-tongkao', 'shenshi-xuankong', 'shishuo-xinyu',
  'tonghua-lu', 'xinji-bianfang', 'yangzhai-sanyao', 'yangzhai-shishu',
  'yilong-jing', 'yingzao-fashi', 'yuanhai-ziping', 'zangshu', 'ziping-zhenquan', 'zhouyi'
]);
const BOOK_PALETTE_OVERRIDES = Object.freeze({
  'bazhai-mingjing': ['#9a542b', '#d5a06a', '#15191d', '#eee1ca', '#e8dac3'],
  'bencao-gangmu': ['#9e3825', '#9b8e61', '#302d25', '#f0e5ce', '#e6dbc7'],
  'boshan-pian': ['#526b62', '#a69a7b', '#272823', '#e5dfd1', '#ded8cb'],
  'daodejing': ['#5f7271', '#a3aaa0', '#323735', '#f2eee2', '#ebe6da'],
  'dili-bianzheng': ['#b34f3b', '#7eaaa5', '#304340', '#f1eadb', '#e7e2d7'],
  'dili-renzi': ['#9b3029', '#b89062', '#141c23', '#eee1ca', '#e5d8c3'],
  'dili-wujue': ['#b45735', '#758d73', '#172229', '#f0e7d8', '#e8dfcf'],
  'ditiansui': ['#272a29', '#c89493', '#323536', '#f3f0e8', '#ebe8df'],
  'fawei-lun': ['#973d30', '#9e9b91', '#191918', '#e9e4da', '#dfdbd2'],
  'hanlong-jing': ['#b16d48', '#61907d', '#10201d', '#e7e2d4', '#dce1d7'],
  'huainanzi': ['#2f6372', '#b59b69', '#101923', '#e7e2d7', '#d9dce0'],
  'kaiyuan-zhanjing': ['#365773', '#aa8a54', '#101824', '#e5e3dc', '#d9dee1'],
  'meihua-yishu': ['#b74435', '#b7a78c', '#37342f', '#f4eee3', '#ebe4da'],
  'luojing-toujie': ['#315f78', '#a58d6b', '#262b2d', '#ebe4d6', '#e0dbd1'],
  'nuqing-tianlu': ['#a74839', '#8d9da3', '#111e2a', '#e9e1d2', '#ded9d0'],
  'sanfu-huangtu': ['#a6492c', '#447e91', '#3b2616', '#f0dfc0', '#e5d2b5'],
  'sanming-tonghui': ['#bd7748', '#6f7785', '#332b25', '#efe2cc', '#e6dac6'],
  'shanhaijing': ['#a9482e', '#38566a', '#392317', '#f0dfc4', '#e5d3b8'],
  'shenfeng-tongkao': ['#a96739', '#938471', '#211b16', '#eadcc6', '#e1d2bd'],
  'shenshi-xuankong': ['#395f8e', '#91a5b7', '#111f33', '#e8e4db', '#dce1e4'],
  'shishuo-xinyu': ['#9f4939', '#8da89d', '#28231d', '#eee2ce', '#e5d9c7'],
  'tonghua-lu': ['#a33e31', '#81a198', '#3d3831', '#f0e3cc', '#e7dbc7'],
  'xinji-bianfang': ['#b54735', '#88929b', '#303334', '#ede4d6', '#e5ddd2'],
  'yangzhai-sanyao': ['#aa3b27', '#31577b', '#60301f', '#f1dfc5', '#e8d5bc'],
  'yangzhai-shishu': ['#c0923c', '#7c8580', '#242421', '#e9e1d2', '#dfd8cc'],
  'yilong-jing': ['#325fa8', '#999d9b', '#44423e', '#efede7', '#e5e3dd'],
  'yingzao-fashi': ['#b14b31', '#ad8757', '#4a3827', '#eee0c6', '#e4d6bd'],
  'yuanhai-ziping': ['#bd4631', '#7d8c93', '#101e2b', '#e9deca', '#ded4c3'],
  'zangshu': ['#b06d36', '#4f7770', '#1d2926', '#eee6d7', '#e3ddd1'],
  'ziping-zhenquan': ['#b44d2d', '#91816d', '#393127', '#efe0c4', '#e5d7be'],
  'zhouyi': ['#9a3a25', '#bd9a61', '#221b13', '#eee1c8', '#e4d7c0'],
});
function bookPalette(book) {
  return (book && BOOK_PALETTE_OVERRIDES[book.id]) || BOOK_PALETTES[book && book.category] || BOOK_PALETTES.jingyi;
}
// 命中理由要看得见命中词本身：从头切 40 字往往整段都不含搜索词，
// 用户的疑问会从「这本书为什么出现」变成「这段没头没尾的话是什么」。
// 清空搜索时必须一并清掉全文命中区：否则会出现「未找到」和上一次的「命中 1 处」同屏并存。
// 键盘可达兜底：仓库里仍有多处 div[onclick]（书卡、全文命中、章节目录、相关书）。
// 逐个改成 button 风险大，这里统一补 role/tabindex 并把 Enter/Space 映射成点击。
(function wireKeyboardActivation() {
  const SEL = '[onclick]:not(button):not(a)';
  const sweep = () => document.querySelectorAll(SEL).forEach(el => {
    if (el.dataset.kbWired) return;
    el.dataset.kbWired = '1';
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
    if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target.closest && e.target.closest(SEL);
    if (!el) return;
    e.preventDefault();
    el.click();
  });
  document.addEventListener('DOMContentLoaded', sweep);
  setInterval(sweep, 900);
})();

// 竖排下鼠标滚轮只会带动整页纵向滚动，横向读不下去——桌面用户会永远卡在空白首屏。
// 把滚轮映射到横轴。
(function wireVerticalWheel() {
  document.addEventListener('wheel', e => {
    const rt = document.getElementById('reader-text');
    if (!rt || !rt.classList.contains('vertical')) return;
    if (!rt.contains(e.target)) return;
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;   // 用户本来就在横向滚，别插手
    rt.scrollLeft += e.deltaY;
    e.preventDefault();
  }, { passive: false });
})();

function clearFullTextResults() {
  const box = el('fulltext-results');
  if (box) box.innerHTML = '';
}

function snippetAround(text, qNorm, radius) {
  const src = String(text || '');
  if (!src) return '';
  const r = radius || 16;
  const idx = normalizeHan(src).indexOf(qNorm);
  if (idx < 0) return src.slice(0, r * 2) + (src.length > r * 2 ? '…' : '');
  const from = Math.max(0, idx - r);
  const to = Math.min(src.length, idx + qNorm.length + r);
  return (from > 0 ? '…' : '') + src.slice(from, to) + (to < src.length ? '…' : '');
}

function bookCover(book) {
  if (book && BOOK_COVERS_V2.has(book.id)) return `./img/covers/books-v2/${encodeURIComponent(book.id)}.webp`;
  if (book && book.id) return `./img/covers/books-generated/${encodeURIComponent(book.id)}.webp`;
  return './img/covers/books-generated/zhouyi.webp';
}
function bookThemeStyle(book) {
  const [accent, accentLight, dark, paper, card] = bookPalette(book);
  return `--book-accent:${accent};--book-accent-light:${accentLight};--book-dark:${dark};--book-paper:${paper};--book-card:${card};--book-cover:url('${bookCover(book)}')`;
}
const COVER_THEME_CACHE = Object.create(null);
let activeThemeBookId = '';
function mixRgb(a, b, ratio) {
  return a.map((v, i) => Math.round(v * (1 - ratio) + b[i] * ratio));
}
function rgbHex(rgb) { return '#' + rgb.map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join(''); }
function commitCoverTheme(book, colors) {
  if (!book || activeThemeBookId !== book.id || !colors) return;
  const root = document.documentElement;
  root.style.setProperty('--accent', colors.accent);
  root.style.setProperty('--accent-light', colors.light);
  root.style.setProperty('--bg-header', colors.dark);
  if (State.theme !== 'night') root.style.setProperty('--reader-bg', colors.paper);
  const applyNodes = () => document.querySelectorAll('.book-themed, .book-detail-header').forEach(node => {
      node.style.setProperty('--book-accent', colors.accent);
      node.style.setProperty('--book-accent-light', colors.light);
      node.style.setProperty('--book-dark', colors.dark);
      node.style.setProperty('--book-paper', colors.paper);
      node.style.setProperty('--book-card', colors.card);
    });
  applyNodes();
  requestAnimationFrame(() => requestAnimationFrame(applyNodes));
}
function sampleCoverTheme(book) {
  if (!book || !book.id) return;
  activeThemeBookId = book.id;
  if (COVER_THEME_CACHE[book.id]) { commitCoverTheme(book, COVER_THEME_CACHE[book.id]); return; }
  const img = new Image();
  img.onload = () => {
    try {
      const canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = 48;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, 32, 48);
      const data = ctx.getImageData(0, 0, 32, 48).data;
      const picks = [];
      for (let i = 0; i < data.length; i += 16) {
        const rgb = [data[i], data[i + 1], data[i + 2]];
        const hi = Math.max(...rgb), lo = Math.min(...rgb);
        const lum = (rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722) / 255;
        const sat = hi ? (hi - lo) / hi : 0;
        if (lum < .12 || lum > .9) continue;
        picks.push({ rgb, score: sat * .72 + (1 - Math.abs(lum - .48)) * .28 });
      }
      picks.sort((a, b) => b.score - a.score);
      const chosen = picks.slice(0, 80);
      const base = chosen.length
        ? chosen.reduce((sum, p) => sum.map((v, j) => v + p.rgb[j]), [0, 0, 0]).map(v => Math.round(v / chosen.length))
        : [139, 94, 60];
      const colors = {
        accent: rgbHex(mixRgb(base, [210, 156, 76], .16)),
        light: rgbHex(mixRgb(base, [245, 232, 202], .42)),
        dark: rgbHex(mixRgb(base, [16, 17, 18], .72)),
        paper: rgbHex(mixRgb([244, 235, 216], base, .1)),
        card: rgbHex(mixRgb([235, 224, 202], base, .15)),
      };
      COVER_THEME_CACHE[book.id] = colors;
      commitCoverTheme(book, colors);
    } catch (_) { /* canvas 不可用时保留人工调色板 */ }
  };
  img.src = bookCover(book);
}
function applyBookTheme(book) {
  const root = document.documentElement;
  const props = ['--accent', '--accent-light', '--bg-header', '--reader-bg'];
  if (!book) { activeThemeBookId = ''; props.forEach(prop => root.style.removeProperty(prop)); delete root.dataset.bookCategory; return; }
  const [accent, accentLight, dark, paper] = bookPalette(book);
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-light', accentLight);
  root.style.setProperty('--bg-header', dark);
  if (State.theme !== 'night') root.style.setProperty('--reader-bg', paper);
  else root.style.removeProperty('--reader-bg');
  root.dataset.bookCategory = book.category || '';
  sampleCoverTheme(book);
}
// 220 本书共用 12 张门类插画，最多一张被 38 本共用，书架看下来像同一张图印了几十遍。
// 逐本出图是美术工作；在那之前，按书 id 稳定取一个取景偏移，让每本显示插画的不同区域——
// 不动颜色（古画调色容易失真），只改构图，卡片之间就有了辨识度。
function coverFraming(book) {
  if (!book || BOOK_COVERS_V2.has(book.id)) return '';   // 有定制封面的不动
  let h = 2166136261;
  const id = String(book.id || '');
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h = Math.abs(h);
  const x = 18 + (h % 65);                   // 18%~82% 横向取景
  const y = 14 + ((h >>> 7) % 60);           // 14%~74% 纵向取景
  const z = 1.06 + ((h >>> 13) % 22) / 100;  // 1.06~1.28 轻微放大，避免露出边缘
  return `object-position:${x}% ${y}%;transform:scale(${z.toFixed(2)});`;
}
function bookCoverHtml(book, cls = '', options = {}) {
  const showCaption = options.caption !== false;
  return `<figure class="book-cover ${cls}" style="${bookThemeStyle(book)}">
    <img src="${bookCover(book)}" alt="${esc(book.title)}封面插画" width="800" height="1200" loading="lazy" decoding="async" style="${coverFraming(book)}">
    ${showCaption ? `<span class="book-cover-shade" aria-hidden="true"></span>
    <figcaption><span class="book-cover-cat">${esc(categoryUserLabel((State.registry.categories || []).find(c => c.id === book.category)))}</span><b>${esc(book.title)}</b><small>${esc([book.dynasty, book.author].filter(Boolean).join(' · '))}</small></figcaption>` : ''}
  </figure>`;
}

// ─── 主题 / 字号 ───
function applyTheme() {
  document.documentElement.setAttribute('data-theme', State.theme === 'night' ? 'night' : '');
  const route = getRoute();
  applyBookTheme(State.registry && (route.page === 'book' || route.page === 'read') ? findBook(route.id) : null);
  localStorage.setItem(LS.theme, State.theme);
}
function applyFontSize() {
  document.documentElement.style.setProperty('--font-size', State.fontSize + 'px');
  localStorage.setItem(LS.fs, State.fontSize);
}
function toggleTheme() {
  State.theme = State.theme === 'night' ? 'antique' : 'night';
  applyTheme();
  const btn = el('theme-btn');
  if (btn) btn.textContent = State.theme === 'night' ? L('dj.theme.toDay') : L('dj.theme.toNight');
}
window.toggleTheme = toggleTheme;

// ─── 收藏 ───
function markKey(bookId, chapterId) { return bookId + '::' + chapterId; }
function isMarked(bookId, chapterId) {
  return State.marks.some(m => m.bookId === bookId && m.chapterId === chapterId);
}
function toggleMark(bookId, chapterId, label, bookTitle) {
  const i = State.marks.findIndex(m => m.bookId === bookId && m.chapterId === chapterId);
  if (i >= 0) State.marks.splice(i, 1);
  else State.marks.unshift({ bookId, chapterId, label, bookTitle, t: State.marks.length });
  localStorage.setItem(LS.marks, JSON.stringify(State.marks.slice(0, 60)));
}

// ─── 已读章节追踪 ───
function isChapterRead(bookId, chapterId) {
  const list = State.readChapters[bookId];
  return Array.isArray(list) && list.includes(chapterId);
}
function markChapterRead(bookId, chapterId) {
  if (!State.readChapters[bookId]) State.readChapters[bookId] = [];
  if (!State.readChapters[bookId].includes(chapterId)) {
    State.readChapters[bookId].push(chapterId);
    localStorage.setItem(LS.readChapters, JSON.stringify(State.readChapters));
  }
}
function getReadCount(bookId) {
  return (State.readChapters[bookId] || []).length;
}

// ─── 阅读进度 ───
function setLastRead(bookId, chapterId, label, bookTitle) {
  const key = bookId + '::' + chapterId;
  const oldRatio = State.lastRead && State.lastRead.bookId === bookId && State.lastRead.chapterId === chapterId
    ? Number(State.lastRead.ratio || 0) : getScroll(key);
  State.lastRead = { bookId, chapterId, label, bookTitle, ratio: oldRatio, updatedAt: Date.now() };
  localStorage.setItem(LS.last, JSON.stringify(State.lastRead));
}
function saveScroll(key, ratio) {
  const m = safeParse(localStorage.getItem(LS.scroll), {});
  m[key] = ratio;
  localStorage.setItem(LS.scroll, JSON.stringify(m));
  if (State.lastRead && key === State.lastRead.bookId + '::' + State.lastRead.chapterId) {
    State.lastRead.ratio = ratio;
    State.lastRead.updatedAt = Date.now();
    localStorage.setItem(LS.last, JSON.stringify(State.lastRead));
  }
}
function getScroll(key) {
  const m = safeParse(localStorage.getItem(LS.scroll), {});
  return m[key] || 0;
}

// ─── 数据加载 ───
async function loadRegistry() {
  const res = await fetch('./data/registry.json');
  State.registry = await res.json();
  return State.registry;
}
async function loadTextData(id) {
  if (State.textCache[id]) return State.textCache[id];
  if (State.textPromises[id]) return State.textPromises[id];
  State.textPromises[id] = fetch(`./data/texts/${id}.json`)
    .then(res => res.ok ? res.json() : null)
    .then(d => { if (d) State.textCache[id] = d; return d; })
    .catch(() => null)
    .finally(() => { delete State.textPromises[id]; });
  return State.textPromises[id];
}
// 逐句白话译注数据：data/annotated/<id>.json（风水/堪舆/命理类深做；无则 null）
async function loadAnnotated(id) {
  if (id in State.annotated) return State.annotated[id];
  if (State.annotatedPromises[id]) return State.annotatedPromises[id];
  State.annotatedPromises[id] = fetch(`./data/annotated/${id}.json`)
    .then(r => r.ok ? r.json() : null)
    .then(d => { State.annotated[id] = d; return d; })
    .catch(() => { State.annotated[id] = null; return null; })
    .finally(() => { delete State.annotatedPromises[id]; });
  return State.annotatedPromises[id];
}

function prefetchBook(id) {
  if (!id || !State.registry) return;
  const book = findBook(id);
  if (!book) return;
  if (book.hasTextData) loadTextData(id);
  if (book.hasAnnotated) loadAnnotated(id);
}

// ── 古籍英译层（Layer B）：EN 模式在原文句下挂一行英译 caption ──
// 铁律：orig 汉字原样在场，英译只作 caption；缺译/过期只显 orig，不回落 bai（诚实空白）。
// 书名的拼音与英译（data/glossary.json bookTitles）
const TITLE_EN = {"周易": ["Zhōuyì", "Book of Changes"], "道德经": ["Dàodéjīng", "Tao Te Ching / Daodejing"], "论语": ["Lúnyǔ", "The Analects"], "庄子": ["Zhuāngzǐ", "Zhuangzi"], "黄帝内经·素问": ["Huángdì Nèijīng · Sùwèn", "Inner Classic — Basic Questions"], "黄帝内经·灵枢": ["Huángdì Nèijīng · Língshū", "Inner Classic — Divine Pivot"], "难经": ["Nànjīng", "Classic of Difficult Issues"], "礼记·月令": ["Lǐjì · Yuèlìng", "Book of Rites — \"Proceedings of Government in the Different Months\""], "尚书·洪范": ["Shàngshū · Hóngfàn", "Book of Documents — \"The Great Plan\""], "说文解字": ["Shuōwén Jiězì", "Shuowen Jiezi (Explaining Graphs)"], "吕氏春秋": ["Lǚshì Chūnqiū", "The Annals of Lü Buwei"], "春秋繁露": ["Chūnqiū Fánlù", "Luxuriant Gems of the Spring and Autumn"], "白虎通义": ["Báihǔ Tōngyì", "Comprehensive Discussions in the White Tiger Hall"], "抱朴子": ["Bàopǔzǐ", "The Master Who Embraces Simplicity"], "云笈七签": ["Yúnjí Qīqiān", "Seven Slips from the Cloudy Satchel"], "梦溪笔谈": ["Mèngxī Bǐtán", "Brush Talks from Dream Brook"], "太上感应篇": ["Tàishàng Gǎnyìng Piān", "Treatise on Action and Response"], "本草纲目": ["Běncǎo Gāngmù", "Compendium of Materia Medica"], "葬书": ["Zàngshū", "Book of Burial"], "撼龙经": ["Hànlóng Jīng", "Classic of Rousing the Dragon"], "疑龙经": ["Yílóng Jīng", "Classic of Doubting the Dragon"], "博山篇": ["Bóshān Piān", "The Boshan Essay"], "地理人子须知": ["Dìlǐ Rénzǐ Xūzhī", "What Every Filial Son Must Know of Siting"], "地理辨正": ["Dìlǐ Biànzhèng", "Correcting the Errors in Siting"], "八宅明镜": ["Bāzhái Míngjìng", "Mirror of the Eight Mansions"], "阳宅三要": ["Yángzhái Sānyào", "Three Essentials of the Yang Dwelling"], "阳宅十书": ["Yángzhái Shíshū", "Ten Books on the Yang Dwelling"], "沈氏玄空学": ["Shěnshì Xuánkōng Xué", "Master Shen's Study of Xuankong"], "钦定协纪辨方书": ["Qīndìng Xiéjì Biànfāng Shū", "Imperially Endorsed Treatise on Harmonizing Times and Distinguishing Directions"], "渊海子平": ["Yuānhǎi Zǐpíng", "Yuanhai Ziping (Ocean-Deep Ziping)"], "三命通会": ["Sānmìng Tōnghuì", "Comprehensive Compendium of the Three Fates"], "神峰通考": ["Shénfēng Tōngkǎo", "Shenfeng's Comprehensive Examination"], "地理五诀": ["Dìlǐ Wǔjué", ""], "发微论": ["Fāwēi Lùn", ""]};
// 已有部分英译的书（data/translations/en/）：书、名称、句数、第一句
const EN_BOOKS = [['zangshu', '<i>Zangshu</i> 葬书 (Book of Burial)', 4, 'ch01/s0'], ['yuanhai-ziping', '<i>Yuanhai Ziping</i> 渊海子平', 72, 'ch02/s0'], ['sanming-tonghui', '<i>Sanming Tonghui</i> 三命通会', 19, 'ch10/s1'], ['shenfeng-tongkao', '<i>Shenfeng Tongkao</i> 神峰通考', 107, 'ch03/s47'], ['ditiansui', '<i>Ditiansui</i> 滴天髓', 41, 'ch01/s11'], ['xinji-bianfang', '<i>Xieji Bianfang Shu</i> 协纪辨方书', 32, 'ch18/s13'], ['bazhai-mingjing', '<i>Bazhai Mingjing</i> 八宅明镜', 1, 'ch04/s6']];
function isEN() { return !!(window.I18N && window.I18N.lang === 'en'); }
// 句级短哈希：与 daos/tools/i18n/translate_tool.py orig_hash 同源（NFC 后 sha256 前 8 位十六进制）
async function sha8(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode((str || '').normalize('NFC')));
  return [...new Uint8Array(buf)].slice(0, 4).map(b => b.toString(16).padStart(2, '0')).join('');
}
// 加载某书英译 sidecar（data/translations/en/<id>.json）；索引 {`ch/i`: 句对象}。无则 null（懒加载+缓存）。
async function loadTranslation(id) {
  if (id in State.translations) return State.translations[id];
  try {
    const r = await fetch(`./data/translations/en/${id}.json`);
    if (!r.ok) { State.translations[id] = null; return null; }
    const d = await r.json();
    const idx = {};
    (d.sentences || []).forEach(s => { idx[s.ch + '/' + s.i] = s; });
    State.translations[id] = { idx, meta: d };
  } catch { State.translations[id] = null; }
  return State.translations[id];
}
// 预备当前书的 EN caption：逐句现场比对 origHash，失配（原文已改）即弃用该 en。仅 EN 模式做。
async function prepareEnCaptions(id) {
  State.enCaptions = {};
  if (!isEN()) return;
  const tr = await loadTranslation(id);
  const ann = State.annotated[id];
  if (!tr || !tr.idx || !ann) return;
  for (const ch of (ann.chapters || [])) {
    let arrIdx = -1;
    for (const s of (ch.sentences || [])) {
      arrIdx++;
      const di = (typeof s.i === 'number') ? s.i : arrIdx;   // 与 renderAnnotatedBody 同源的数据索引
      const t = tr.idx[ch.id + '/' + di];
      if (!t || !t.en || !s.orig || s.orig === '【待补】') continue;
      const live = await sha8(s.orig);
      if (t.origHash && live !== t.origHash) {
        console.warn('[i18n] 弃用过期译文 ' + id + ' ' + ch.id + '/' + di + '（origHash ' + t.origHash + ' != ' + live + '）');
        continue;   // 过期：诚实空白，只显原文
      }
      State.enCaptions[ch.id + '/' + di] = { en: t.en, enNote: t.enNote, conf: t.conf };
    }
  }
}
function toggleBai() {
  State.showBai = !State.showBai;
  localStorage.setItem(LS.showBai, State.showBai ? '1' : '0');
  render();
}
window.toggleBai = toggleBai;
function toggleAsent(si) {
  const d = el('asent-d-' + si); if (!d) return;
  d.hidden = !d.hidden;
  if (d.hidden || State.orientation === 'vertical') return;
  const btn = d.querySelector('.cite-copy').getBoundingClientRect(), over = btn.bottom + 16 - window.innerHeight;
  if (over > 0) window.scrollBy({ top: over, behavior: 'smooth' });   // 长句点开后，按钮要在屏幕里
}
window.toggleAsent = toggleAsent;
// 来源一栏只给读者能查到的书或网页；数据里混有整理时的工作代号，在这里剔除
const INTERNAL_SRC = /worklist|longmai|\bspec\b|kanyu_terms|\.json|\bdaos\b|派生量|本体/i;
function srcLabel(r) {
  const t = cleanSourceText((r && (r.source || r.what)) || '').replace(/[（(](?:本仓库|本体[^）)]*)[）)]/g, '').replace(/·\s*本仓库/g, '').trim();
  return INTERNAL_SRC.test(t) ? '' : t;
}
function srcHtml(s) {
  const list = Array.isArray(s.src) ? s.src : typeof s.src === 'string' && s.src ? [{ source: s.src }] : [];
  const seen = new Set();
  return list.map(r => { const t = srcLabel(r); if (!t || seen.has(t)) return ''; seen.add(t);
    return r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(t)}</a>` : esc(t); }).filter(Boolean).join('、');
}
function glossHtml(g) {
  const one = t => `<span class="gloss">${esc(t)}</span>`;
  if (Array.isArray(g)) return g.map(x => one(Array.isArray(x) ? `${x[0]}：${x[1]}` : String(x))).join('');
  if (g && typeof g === 'object') return Object.entries(g).map(([k, v]) => one(`${k}：${v}`)).join('');
  return typeof g === 'string' && g ? one(g) : '';
}
const isUnsure = s => s.conf === 'low' && !((Array.isArray(s.src) && s.src.length) || (typeof s.src === 'string' && s.src));
// 单句的「字词/校记/来源」展开内容
function sentDetailHtml(s) {
  let h = '';
  // 译注数据里 gloss 有三种历史形态（[[字,义]]/{字:义}/整段字符串）、src 有数组和字符串两种、
  // quant 偶见字符串——都是不同批次 agent 的输出漂移，此处全部兼容，缺一种就静默丢一批「释」内容
  const en = isEN(), gl = glossHtml(s.gloss);
  if (gl) h += `<div class="sd-row"><b>${en ? 'Notes (in Chinese)' : '字词解释'}</b>${gl}</div>`;
  if (s.note) h += `<div class="sd-row sd-note"><b>${en ? 'Collation' : '校记'}</b>${esc(s.note)}</div>`;
  // logic / quant 是给规则引擎用的机器笔记（IF…THEN、GIS 指标），不是给读者看的解释，不显示。
  const src = srcHtml(s);
  if (src) h += `<div class="sd-row sd-src"><b>${en ? 'Sources' : '来源'}</b>${src}</div>`;
  if (isUnsure(s)) h += `<div class="sd-row sd-low">${en ? 'This modern rendering is still being checked; rely on the original.' : '这一句的白话仍待核对，请以原文为准。'}</div>`;
  return h;
}
// 分批展卷：首屏先落约两页，接近末端时再追加一页；数据已在内存，只延后 DOM/排版成本。
function lazyReaderHtml(items, renderer, options) {
  const opts = options || {};
  const pageSize = Math.max(1, opts.pageSize || 8);
  const keyOf = opts.keyOf || ((_, i) => i);
  const targetPos = opts.targetKey == null ? -1 : items.findIndex((item, i) => keyOf(item, i) === opts.targetKey);
  const initialCount = Math.min(items.length, Math.max(pageSize * 2, targetPos + 1));
  const state = {
    items, renderer, pageSize, keyOf, next: initialCount,
    containerClass: opts.containerClass || '', observer: null, append: null, expandAll: null, ensureIndex: null,
  };
  State._lazyReader = state;
  const first = items.slice(0, initialCount).map((item, i) => renderer(item, i)).join('');
  const sentinel = initialCount < items.length
    ? `<div class="reader-lazy-sentinel" id="reader-lazy-sentinel"><button onclick="loadMoreReader()"><i></i><span>${isEN() ? 'Show more' : '继续显示后文'}</span></button></div>` : '';
  return `<div class="${state.containerClass}">${first}${sentinel}</div>`;
}

function bindLazyReader() {
  const state = State._lazyReader;
  let sentinel = el('reader-lazy-sentinel');
  if (!state || !sentinel) return;
  const appendTo = end => {
    sentinel = el('reader-lazy-sentinel');
    if (!sentinel || end <= state.next) return;
    const html = state.items.slice(state.next, end).map((item, i) => state.renderer(item, state.next + i)).join('');
    sentinel.insertAdjacentHTML('beforebegin', html);
    state.next = end;
    bindPassageLongPress();
    if (state.next >= state.items.length) {
      if (state.observer) state.observer.disconnect();
      sentinel.remove(); sentinel = null;
    }
  };
  state.append = () => appendTo(Math.min(state.items.length, state.next + state.pageSize));
  state.expandAll = () => appendTo(state.items.length);
  state.ensureIndex = key => {
    const pos = state.items.findIndex((item, i) => state.keyOf(item, i) === key);
    if (pos >= state.next) appendTo(Math.min(state.items.length, pos + 1));
  };
  if ('IntersectionObserver' in window) {
    const root = State.orientation === 'vertical' ? el('reader-text') : null;
    state.observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) state.append();
    }, { root, rootMargin: '110%', threshold: 0.01 });
    state.observer.observe(sentinel);
    State._cleanups.push(() => state.observer && state.observer.disconnect());
  }
}
function loadMoreReader() { if (State._lazyReader && State._lazyReader.append) State._lazyReader.append(); }
window.loadMoreReader = loadMoreReader;

// 译注只覆盖了本章一部分时，找出还没译的原文段落。
// 译注会整章替换原文显示，少了这一步，没译的部分就等于从书里消失。
function untranslatedParts(annChapter, chapter) {
  const key = t => normalizeHan(t || '').replace(/[^\u3400-\u9fff]/g, '');
  const lines = (chapter.fragments || []).flatMap(f => String(f.text || '').split(/\n+/)).filter(t => t.trim() && t !== '【待补】');
  const done = key((annChapter.sentences || []).map(s => s.orig === '【待补】' ? '' : s.orig).join(''));
  const total = lines.reduce((n, t) => n + key(t).length, 0);
  if (!total || done.length >= total * 0.9) return [];
  const grams = new Set();
  for (let i = 0; i + 1 < done.length; i++) grams.add(done.slice(i, i + 2));
  return lines.filter(t => {
    const k = key(t);
    if (k.length < 2) return false;
    let hit = 0;
    for (let i = 0; i + 1 < k.length; i++) if (grams.has(k.slice(i, i + 2))) hit++;
    return hit < (k.length - 1) * 0.6;
  });
}
// 用逐句译注数据渲染一章正文（原文句下挂白话，点「释」展开）
function renderAnnotatedBody(annChapter, targetSent, chapter) {
  // 保留原始数据索引（句级锚点 #asent-<i> / toggle 用「数据索引 i」，非过滤后的渲染序号）
  const sents = (annChapter.sentences || [])
    .map((s, arrIdx) => ({ s, di: (typeof s.i === 'number') ? s.i : arrIdx }))
    .filter(x => x.s.orig && x.s.orig !== '【待补】');
  const en = isEN();
  const rest = untranslatedParts(annChapter, chapter || {}).map((text, n) => ({ rest: text, first: n === 0, di: 'r' + n }));
  const renderer = ({ s, di, rest: plain, first }) => {
    if (plain) return `${first ? `<div class="asent-kind">${en ? 'The rest of this chapter has no translation yet' : '本章其余原文，还没有译文'}</div>` : ''}<div class="passage-block passage-plain" data-lazy-key="${di}"><div class="passage-text">${esc(plain)}</div></div>`;
    const detail = sentDetailHtml(s);
    // kind 缺省 = 原书正文。网站点校本里混有今人解说，必须标出来，不能让它冒充古文。
    const kindClass = { '标题': ' is-title', '按语': ' is-modern', '残字': ' is-stray' }[s.kind] || '';
    const kindTag = s.kind === '按语' ? `<div class="asent-kind">${en ? 'Modern editor’s note, not part of the book' : '今人按语，非原书文字'}</div>` : '';
    // EN 模式：原文句下挂一行英译 caption（§0.3 原文永在场）；缺译/过期只显 orig，不回落 bai
    const cap = en ? State.enCaptions[annChapter.id + '/' + di] : null;
    return `<div class="asent${kindClass}" id="asent-${di}" data-lazy-key="${di}">
      ${kindTag}<div class="asent-orig" onclick="toggleAsent('${di}')">${esc(s.orig)}${detail ? `<span class="asent-more">${en ? 'notes' : s.note ? '校记·解释' : '看解释'}</span>` : ''}</div>
      ${cap && cap.en ? `<div class="asent-en${cap.conf === 'low' ? ' asent-en-low' : ''}">${esc(cap.en)}${cap.conf === 'low' ? '<span class="asent-en-tag">site translation · unreviewed</span>' : ''}${cap.enNote ? `<span class="asent-en-note">${esc(cap.enNote)}</span>` : ''}</div>` : ''}
      ${!en && s.bai && State.showBai ? `<div class="asent-bai">${esc(s.bai)}</div>` : ''}
      <div class="asent-detail" id="asent-d-${di}" hidden><button class="cite-copy" type="button" onclick="copyCitation('${annChapter.id}','${di}')">${en ? 'Copy with citation' : '复制原文、译文和出处'}</button>${detail}</div>
    </div>`;
  };
  return lazyReaderHtml(sents.concat(rest), renderer, {
    pageSize: 10, containerClass: 'annotated-body', targetKey: targetSent, keyOf: item => item.di,
  });
}
// 名著权威译本指引：data/classics-refs.json（这些经典不重译，指向已有权威译注）
async function loadClassicsRefs() {
  if (State.classicsRefs !== undefined) return State.classicsRefs;
  try {
    const r = await fetch('./data/classics-refs.json');
    State.classicsRefs = r.ok ? await r.json() : null;
  } catch { State.classicsRefs = null; }
  return State.classicsRefs;
}
// bare=true 时省略内部标题（由外层 accordion summary 提供）
function classicsRefHtml(id, bare) {
  const list = State.classicsRefs;
  if (!Array.isArray(list)) return '';
  const e = list.find(x => x.id === id);
  if (!e) return '';
  const refs = Array.isArray(e.refs) ? e.refs : [];
  const items = refs.map(r => {
    const note = String(r.note || '');
    const readability = /白话|今译|语译|全译/.test(note) && !/非白话|无现代白话/.test(note)
      ? '有现代白话'
      : (/学术|考据|校释|校勘|点校|辑校/.test(note) ? '偏学术整理' : '可作延伸阅读');
    return `<li><b>${esc(r.book || '')}</b>${r.author ? ' · ' + esc(r.author) : ''}${r.publisher ? ' · ' + esc(r.publisher) : ''}<span class="ref-readability">${readability}</span></li>`;
  }).join('');
  if (e.status === 'has_refs') {
    return `<div class="classics-refs">
      ${bare ? '' : '<div class="classics-refs-title">📖 权威白话译注指引</div>'}
      <div class="classics-refs-lead">想配合现代白话阅读，可以参考这些常见版本：</div>
      <ul class="classics-refs-list">${items}</ul></div>`;
  }
  return `<div class="classics-refs none">
    ${bare ? '' : '<div class="classics-refs-title">📖 译注情况</div>'}
    <div class="classics-refs-lead">本书<b>暂未找到通行的现代白话版本</b>${refs.length ? '，下面列出可参考的整理或校点本：' : '，目前可以先阅读原文。'}</div>
    ${refs.length ? `<ul class="classics-refs-list">${items}</ul>` : ''}</div>`;
}
function findBook(id) { return (State.registry.books || []).find(b => b.id === id); }
// 是否「待补空壳」：状态待补、无引文、且无逐句译注（有译注的书永远算有内容，须露出）
function isBookPending(b) {
  return b.status === '待补' && !(b.fragments && b.fragments.length) && !b.hasAnnotated;
}
// ─── 搜索索引：两段式 ───
// 藏书扩到 244 部 / 千万字后，全文索引 35MB（gzip 14MB）。一进站就下这个量，
// 手机上不可接受；而截断正文来压体积等于让搜索悄悄搜不全，更不可接受。
// 所以分两段：
//   第一段 _titles.json（599KB / gzip 50KB）只含书名章名，进站即载，打开就能搜；
//   第二段 <category>.json 是正文，用户点「搜正文」时才拉，拉完这一会话内一直可用。
// 正文分片本身未做任何截断——全部载完后的覆盖面与合并成一份完全一致。
// 分片同时解决 Cloudflare Pages 的 25MB 单文件上限。
// 兼容：若 search-index.json 仍是旧的扁平数组（未跑 ingest.py index），直接当全文用。
async function loadSearchManifest() {
  if (!State.searchManifestP) {
    State.searchManifestP = fetch('./data/search-index.json')
      .then(r => (r.ok ? r.json() : null)).catch(() => null);
  }
  return State.searchManifestP;
}

async function loadTitleIndex() {
  if (State.titleIdx) return State.titleIdx;
  if (!State.titleIdxP) {
    State.titleIdxP = (async () => {
      const m = await loadSearchManifest();
      if (Array.isArray(m)) {                       // 旧格式：本身就是全文索引
        for (const e of m) e._n = normalizeHan(e.text || '');
        State.searchIdx = m;
        State.ftLoaded = true;
        return m;
      }
      const r = await fetch('./data/search-index/_titles.json').catch(() => null);
      const d = r && r.ok ? await r.json() : [];
      for (const e of d) e._nl = normalizeHan((e.chapterLabel || '') + (e.bookTitle || ''));
      State.titleIdx = d;
      return d;
    })();
  }
  return State.titleIdxP;
}

// 按需拉全文分片。onProgress(已完成片数, 总片数) 用于显示进度。
async function loadFullIndex(onProgress) {
  if (State.searchIdx) return State.searchIdx;
  if (!State.ftP) {
    State.ftP = (async () => {
      const m = await loadSearchManifest();
      if (Array.isArray(m)) return m;
      const shards = (m && m.shards) || [];
      const out = [];
      let done = 0, failed = 0;
      for (const s of shards) {
        try {
          const r = await fetch(`./data/search-index/${s}.json`);
          if (r.ok) out.push(...(await r.json()));
          else failed++;
        } catch (_) { failed++; }
        done++;
        if (onProgress) onProgress(done, shards.length);
      }
      for (const e of out) e._n = normalizeHan(e.text || '');
      State.searchIdx = out;
      // 有分片没拉下来就不能声称「全文已载齐」：否则弱网/离线下会静默漏书，
      // 界面却照常显示「全文命中」。失败时不缓存 Promise，下次搜索可以重试。
      State.ftShardsFailed = failed;
      State.ftLoaded = failed === 0;
      if (failed > 0) State.ftP = null;
      return out;
    })();
  }
  return State.ftP;
}

// 第一段：只搜书名与章名，进站即可用
function titleSearch(q, titles) {
  if (!titles || !ftQueryValid(q)) return [];
  const normQ = normalizeHan(q);
  const results = [];
  for (const e of titles) {
    if ((e._nl || '').includes(normQ)) {
      results.push({ bookId: e.bookId, bookTitle: e.bookTitle, chapterId: e.chapterId,
                     chapterLabel: e.chapterLabel, isAnnot: false, snippet: '' });
      if (results.length >= 80) break;
    }
  }
  return results;
}

// 在 entry.t 中找 q 的位置，返回前后 40 字的片段（繁简混搜：用归一化形式定位，高亮原文对应字）
function makeSnippet(text, q) {
  if (!text || !q) return '';
  const normT = normalizeHan(text);
  const normQ = normalizeHan(q);
  const idx = normT.indexOf(normQ);
  if (idx < 0) return '';
  const start = Math.max(0, idx - 40);
  const end = Math.min(text.length, idx + normQ.length + 40);
  const raw = (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
  return highlight(raw, q);  // highlight 内部再次归一化，正确标记繁体原文
}

// 查询是否达到全文搜索的最小长度：单个汉字即可（表意，检索有意义），
// 拉丁/ASCII 需≥2 字符以避免过度命中。
function ftQueryValid(q) {
  if (!q) return false;
  if (/[㐀-鿿豈-﫿]/.test(q)) return q.length >= 1;
  return q.length >= 2;
}

// 执行全文搜索，繁简混搜：用归一化形式比较，原文原样显示高亮
// 返回 [{bookId, bookTitle, chapterId, chapterLabel, snippet}]
function fullTextSearch(q, idx) {
  const entries = Array.isArray(idx) ? idx : (idx && idx.entries);
  if (!entries || !ftQueryValid(q)) return [];
  const results = [];
  const seen = new Set();
  const normQ = normalizeHan(q);
  for (const e of entries) {
    const normT = e._n || normalizeHan(e.text || ''); // 优先用预计算的归一化文本
    if (normT.includes(normQ)) {
      const key = e.bookId + '::' + e.chapterId;
      if (!seen.has(key)) {
        seen.add(key);
        const isAnnot = e.type === 'annotation';
        const cleanLabel = (e.chapterLabel || '').replace(/^\[导读\]/, '');
        results.push({ bookId: e.bookId, bookTitle: e.bookTitle, chapterId: e.chapterId, chapterLabel: cleanLabel, isAnnot, snippet: makeSnippet(e.text, q) });
      }
    }
    if (results.length >= 600) break;
  }
  return results;
}

// 章节是否仅有占位（用于淡化“待补”章）
function chapterIsPending(c) {
  const frags = c.fragments || [];
  if (!frags.length) return !(c.content && c.content.trim() && c.content !== '（内容待补）');
  return frags.every(f => f.text === '【待补】');
}
function chapterPreview(c) {
  const frags = (c.fragments || []).filter(f => f.text && f.text !== '【待补】');
  if (frags.length) {
    const t = frags[0].text;
    return t.substring(0, 34) + (t.length > 34 ? '…' : '');
  }
  if (c.content && c.content !== '（内容待补）') return c.content.substring(0, 34) + '…';
  return '待补';
}

// ─── 路由 ───
function getRoute() {
  const hash = location.hash.replace(/^#/, '') || '/';
  const parts = hash.split('/').filter(Boolean);
  // 第4段 s<i> = 句级锚点（司南溯源深链），i 为逐句译注的数据索引
  const sentMatch = parts[3] && parts[3].match(/^s(\d+)$/);
  return {
    page: parts[0] || 'shelf', id: parts[1], chapter: parts[2] && decodeURIComponent(parts[2]),
    sent: sentMatch ? parseInt(sentMatch[1], 10) : null,
    phrase: parts[3] && parts[3].startsWith('q-') ? decodeURIComponent(parts[3].slice(2)) : '',
  };
}
function navigate(path, direction) {
  State._navDirection = direction || '';
  location.hash = path;
}
window.navigate = navigate;
// 点目录、上一篇、下一篇：从章首读起；「继续阅读」、刷新和浏览器返回才回到上次的位置。
function openChapter(path, direction) { State._fromTop = true; navigate(path, direction); }
window.openChapter = openChapter;

window.addEventListener('hashchange', render);
window.addEventListener('DOMContentLoaded', init);

async function init() {
  applyTheme();
  applyFontSize();
  try {
    await loadRegistry();
    render();
    const warm = () => {
      if (State.lastRead) prefetchBook(State.lastRead.bookId);
    };
    if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 900 });
    else setTimeout(warm, 80);
    document.addEventListener('pointerdown', e => {
      const target = e.target.closest && e.target.closest('[data-book-id]');
      if (target) prefetchBook(target.dataset.bookId);
    }, { passive: true });
  } catch (e) {
    el('app').innerHTML = `<div class="empty-state"><div class="icon">⚠</div><div>加载书目失败：${esc(e.message)}</div></div>`;
  }
}

function runCleanups() {
  State._cleanups.forEach(fn => { try { fn(); } catch {} });
  State._cleanups = [];
}

function render() {
  runCleanups();
  State._lazyReader = null;
  const renderToken = ++State._renderToken;
  const route = getRoute();
  applyBookTheme(route.page === 'book' || route.page === 'read' ? findBook(route.id) : null);
  const app = el('app');
  const depth = route.page === 'read' ? 2 : route.page === 'book' || route.page === 'citations' || route.page === 'marks' || route.page === 'find' ? 1 : 0;
  const direction = State._navDirection || (depth < State._routeDepth ? 'back' : 'forward');
  State._navDirection = '';
  State._routeDepth = depth;
  document.documentElement.dataset.view = route.page;
  document.documentElement.dataset.nav = direction;
  // 仅在“视图类型/对象”切换时播放过渡动画，避免原地更新闪烁
  const viewKey = route.page + ':' + (route.id || '') + ':' + (route.chapter || '');
  const animate = viewKey.split(':')[0] + viewKey.split(':')[1] !== State._lastView;
  State._lastView = viewKey.split(':')[0] + viewKey.split(':')[1];
  app.classList.toggle('view-anim', animate);
  if (animate) { app.classList.remove('view-anim'); void app.offsetWidth; app.classList.add('view-anim'); }
  app.classList.remove('view-forward', 'view-back');
  void app.offsetWidth;
  app.classList.add(direction === 'back' ? 'view-back' : 'view-forward');

  if (IS_EMBEDDED) {
    try { window.parent.postMessage({ type: 'sinan-dian-route', page: route.page }, location.origin); } catch (e) {}
  }

  switch (route.page) {
    case 'book': renderBook(route.id, renderToken); break;
    case 'read': renderReader(route.id, route.chapter, route.sent, renderToken); break;
    case 'citations': renderCitations(); window.scrollTo(0, 0); break;
    case 'marks': renderMarks(); window.scrollTo(0, 0); break;
    case 'find': renderFind(route.id, route.chapter, renderToken); break;
    default: renderShelf(); window.scrollTo(0, 0); break;
  }
}

/* ══════════════════ 书架页 ══════════════════ */
function renderShelf() {
  const { registry, activeCat } = State;
  if (!registry) return;
  const categories = registry.categories;
  const allBooks = registry.books;
  const q = State.searchQuery.trim();

  // 顶部：继续阅读 + 收藏
  const lastPct = State.lastRead ? Math.round(Math.max(0, Math.min(1, Number(State.lastRead.ratio || 0))) * 100) : 0;
  const cont = State.lastRead && findBook(State.lastRead.bookId) ? `
    <button class="continue-bar" data-book-id="${esc(State.lastRead.bookId)}" onclick="navigate('#/read/${State.lastRead.bookId}/${encodeURIComponent(State.lastRead.chapterId)}')">
      <span class="continue-ic">▶</span>
      <span class="continue-txt">继续阅读 · <b>${esc(State.lastRead.bookTitle)}</b>
        <span class="continue-ch">${esc(State.lastRead.label || '')}${lastPct ? ` · ${lastPct}%` : ''}</span></span>
      <span class="continue-bookmark">${isEN() ? 'Auto bookmark' : '自动书签'}</span>
      <span class="continue-go">↪</span>
    </button>` : '';

  const html = `
    ${renderHero(allBooks)}
    ${isEN() ? `<p class="en-note">The books and this catalogue are in Chinese. <a href="#/find">Find passages by object or direction</a>, with English labels.<br>These passages have an English translation by this site (drafts, not yet reviewed): ${EN_BOOKS.map(([b, t, n, at]) => `<a href="#/read/${b}/${at}">${t}</a> ${n}`).join(', ')}.</p>` : ''}
    <div class="shelf-chrome">
      <div class="search-bar">
        <input type="search" id="search-input" placeholder="${isEN() ? 'Try: well, door, southeast' : '搜书名、作者，或「灶 东南」'}"
          value="${esc(q)}" autocomplete="off" inputmode="search" enterkeyhint="search">
        ${q ? '<button class="search-clear" id="search-clear" aria-label="清空">✕</button>' : ''}
      </div>
      <div class="cat-tabs" id="cat-tabs">
        <button class="cat-tab ${activeCat === 'all' ? 'active' : ''}" data-cat="all">全部</button>
        ${categories.map(c => `<button class="cat-tab ${activeCat === c.id ? 'active' : ''}" data-cat="${c.id}" title="传统分类：${esc(c.label)}">${c.icon} ${esc(categoryUserLabel(c))}</button>`).join('')}
      </div>
      <div class="cat-scroll-hint">左右滑动可以看全部分类</div>
      <div class="filter-row">
        <button class="filter-chip ${State.annotatedOnly ? 'active' : ''}" id="filter-annotated" type="button" aria-pressed="${State.annotatedOnly}">只看有白话解释的书</button>
        <button class="filter-chip" type="button" onclick="navigate('#/find')">${isEN() ? 'Find passages by object or direction' : '按东西、方位查原句'} ›</button>
      </div>
    </div>
    ${cont}
    ${renderBookmarks()}
    <div class="bookshelf" id="shelf-results"></div>
    <div id="fulltext-results"></div>
  `;
  el('app').innerHTML = html;
  updateResults();
  updateFullTextResults();

  // 搜索：输入框只建一次，按键只更新结果，组字中途不过滤
  const si = el('search-input');
  const apply = debounce(() => { State.searchQuery = si.value; if (!si.value.trim()) State.searchBook = ''; refreshChrome(); updateResults(); updateFullTextResults(); }, 120);
  si.addEventListener('compositionstart', () => { State._composing = true; });
  si.addEventListener('compositionend', () => { State._composing = false; apply(); });
  si.addEventListener('input', () => { if (!State._composing) apply(); });
  // 桌面端进入书架自动聚焦；移动端不抢焦点（避免弹键盘遮挡）
  if (!('ontouchstart' in window)) si.focus();

  // 分类切换：不重建输入框
  el('cat-tabs').addEventListener('click', e => {
    const btn = e.target.closest('.cat-tab'); if (!btn) return;
    State.activeCat = btn.dataset.cat;
    qsa('.cat-tab').forEach(b => b.classList.toggle('active', b === btn));
    updateResults();
  });
  el('filter-annotated').addEventListener('click', e => {
    State.annotatedOnly = !State.annotatedOnly;
    e.currentTarget.classList.toggle('active', State.annotatedOnly);
    e.currentTarget.setAttribute('aria-pressed', String(State.annotatedOnly));
    updateResults();
  });
  const sc = el('search-clear');
  if (sc) sc.addEventListener('click', () => { si.value = ''; State.searchQuery = ''; si.focus(); refreshChrome(); updateResults(); clearFullTextResults(); });
}

// 仅刷新搜索框旁的清空按钮（避免重建输入框）
function refreshChrome() {
  const bar = qs('.search-bar'); if (!bar) return;
  const has = !!State.searchQuery.trim();
  let btn = el('search-clear');
  if (has && !btn) {
    btn = document.createElement('button');
    btn.className = 'search-clear'; btn.id = 'search-clear'; btn.textContent = '✕';
    btn.addEventListener('click', () => { const si = el('search-input'); si.value = ''; State.searchQuery = ''; si.focus(); refreshChrome(); updateResults(); clearFullTextResults(); });
    bar.appendChild(btn);
  } else if (!has && btn) btn.remove();
}

// 首页 hero：一句话定位 + 数据选出的「从这本开始」精选大卡
function renderHero(allBooks) {
  const featured = allBooks
    .filter(b => b.baiPct >= 95 && b.status !== '待补')
    .sort((a, b) => (b.charCount || 0) - (a.charCount || 0))
    .slice(0, 4);
  const cards = featured.map(b => `
    <button class="hero-card" style="${bookThemeStyle(b)}" data-book-id="${esc(b.id)}" onclick="navigate('#/book/${b.id}')">
      <img class="hero-card-cover" src="${bookCover(b)}" alt="" width="800" height="1200" loading="lazy" decoding="async">
      <span class="hero-card-shade" aria-hidden="true"></span>
      <span class="hero-card-badge">原文旁有白话解释</span>
      <span class="hero-card-title">${esc(b.title)}</span>
      <span class="hero-card-meta">${esc(b.dynasty || '')}</span>
    </button>`).join('');
  return `<div class="shelf-hero has-archive" id="shelf-hero">
    <div class="archive-hero-copy">
      <div class="hero-tag">司南 · 古籍</div>
      <div class="hero-headline">选一本你想读的古籍</div>
      <div class="hero-sub">每本先说明讲什么；有白话解释的书会明确标出。</div>
    </div>
    ${cards ? `<div class="archive-hero-picks"><div class="hero-pick-label">适合先读的四本</div>
    <div class="hero-cards">${cards}</div></div>` : ''}
  </div>`;
}

function renderBookmarks() {
  if (!State.marks.length) return '';
  const showN = Math.min(State.marks.length, 8);
  const items = State.marks.slice(0, showN).map(m => `
    <button class="mark-chip" onclick="navigate('#/read/${m.bookId}/${encodeURIComponent(m.chapterId)}')">
      <b>${esc(m.bookTitle)}</b> · ${esc(m.label)}
    </button>`).join('');
  const moreCount = State.marks.length - 8;
  const moreBtn = moreCount > 0
    ? `<button class="marks-more" onclick="navigate('#/marks')">+${moreCount} 更多 →</button>` : '';
  const manageBtn = `<button class="marks-export" onclick="navigate('#/marks')" title="管理全部书签">管理</button>`;
  return `<div class="marks-row" id="marks-row">
    <div class="marks-header"><span class="marks-title">★ 收藏${State.marks.length > 1 ? '（' + State.marks.length + '）' : ''}</span>${manageBtn}</div>
    <div class="marks-list">${items}${moreBtn}</div>
  </div>`;
}

function exportMarks() {
  if (!State.marks.length) { showToast('暂无收藏'); return; }
  const lines = State.marks.map(m => `${m.bookTitle}·${m.label}`);
  const txt = '司南·典籍阁 书签导出\n' + new Date().toLocaleDateString('zh-CN') + '\n\n' + lines.join('\n');
  const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '典籍阁书签.txt';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(a.href);
  showToast('书签已导出（' + State.marks.length + ' 条）');
}
window.exportMarks = exportMarks;

/* expandMarks 已废弃，#/marks 页代替 */

// 只更新结果区，不动输入框/分类条
function updateResults() {
  const { registry, activeCat } = State;
  const allBooks = registry.books;
  const q = State.searchQuery.trim();
  const qNorm = q ? normalizeHan(q) : '';
  const books = allBooks.filter(b => {
    const matchCat = activeCat === 'all' || b.category === activeCat;
    if (State.hidePending && isBookPending(b)) return false;
    // 与首页 hero 的 annotatedCount 用同一判定，否则首页说 22 部、筛选列出 23 本。
    if (State.annotatedOnly && !(hasBai(b) && b.status !== '待补')) return false;
    if (!q) return matchCat;
    const n = s => normalizeHan(s || '');
    const inFrag = (b.fragments || []).some(f =>
      (f.text && n(f.text).includes(qNorm)) || (f.ref && n(f.ref).includes(qNorm)));
    // 分类名与分类简介也参与匹配：搜「风水」时《葬书》这类堪舆典籍本该出现，
    // 此前只比标题/作者/朝代/内部备注，于是真正的风水书一本都搜不到。
    const cat = (registry.categories || []).find(c => c.id === b.category) || {};
    const inCat = n(cat.label).includes(qNorm) || n(cat.desc).includes(qNorm);
    // 作者考据可以参与检索；statusNote 是编目维护备注，绝不能进入用户搜索面。
    const visibleHit = n(b.title).includes(qNorm) || n(b.subtitle).includes(qNorm) ||
      n(b.author).includes(qNorm) || n(b.dynasty).includes(qNorm);
    const hiddenHit = n(b.authorNote).includes(qNorm);
    const matchSearch = visibleHit || hiddenHit || inFrag || inCat;
    // 命中的是卡面上看不到的字段时，把理由记下来显示出来——
    // 否则用户看到的是一张跟关键词毫无关系的书卡，只会觉得搜索坏了。
    b._why = null;
    if (!visibleHit && matchSearch) {
      if (hiddenHit) {
        b._why = '相关说明：' + snippetAround(b.authorNote || '', qNorm);
      }
      else if (inCat) b._why = '分类：' + categoryUserLabel(cat) + (cat.desc ? '（' + cat.desc + '）' : '');
      else if (inFrag) b._why = '正文中出现';
    }
    return matchCat && matchSearch;
  });

  // hero 仅在默认书架（无搜索、全部分类）时可见
  const heroEl = el('shelf-hero');
  if (heroEl) heroEl.style.display = (!q && activeCat === 'all') ? '' : 'none';

  const box = el('shelf-results'); if (!box) return;
  showFindHint(q);
  if (!books.length) {
    // 空态要说清是被哪个开关筛掉的，而不是只丢一句「未找到」。
    const filtersOn = [];
    if (State.annotatedOnly) filtersOn.push('只看有白话解释的书');
    if (activeCat !== 'all') {
      const c = (registry.categories || []).find(x => x.id === activeCat);
      if (c) filtersOn.push('限定分类「' + categoryUserLabel(c) + '」');
    }
    box.innerHTML = q && !filtersOn.length ? State.searchBook ? '' : `<div class="empty-why">${isEN() ? `No title or author matches “${esc(q)}”.` : `没有书名或作者叫「${esc(q)}」。`}</div>` : `<div class="empty-state"><div class="icon">🔍</div>
      <div>未找到${q ? `「${esc(q)}」相关` : ''}典籍</div>
      ${filtersOn.length ? `<div class="empty-why">当前还开着：${esc(filtersOn.join(' · '))}——关掉可能就有了</div>` : ''}</div>`;
    return;
  }
  const categories = registry.categories;
  const grouped = {}; categories.forEach(c => grouped[c.id] = []);
  books.forEach(b => { if (grouped[b.category]) grouped[b.category].push(b); });

  const searching = !!q;
  box.innerHTML = categories.filter(c => grouped[c.id].length).map(c => {
    const catBooks = grouped[c.id];
    // 未收录正文的书不进入用户书架；可读书中把带白话译注的排前。
    const content = catBooks.filter(b => !isBookPending(b))
      .sort((a, b) => (b.baiPct || 0) - (a.baiPct || 0));
    const grid = arr => `<div class="book-grid">${arr.map(b => renderBookCard(b, q)).join('')}</div>`;
    let contentHtml;
    // 搜索态或不足 4 本时全展开；否则每分类默认 4 本 + 展开全部
    if (searching || content.length <= 4) {
      contentHtml = grid(content);
    } else {
      contentHtml = grid(content.slice(0, 4)) +
        `<details class="cat-expand"><summary>展开${esc(categoryUserLabel(c))}的其余 ${content.length - 4} 本</summary>${grid(content.slice(4))}</details>`;
    }
    return `<div class="section-heading">${c.icon} ${esc(categoryUserLabel(c))}<small>传统分类：${esc(c.label)}</small></div>${contentHtml}`;
  }).join('')
    + `
    <div class="license-footer">
      <button class="cit-all-btn" onclick="navigate('#/citations')">查看本站引用过哪些古籍</button> ·
      <a href="https://wa.me/6586863695" target="_blank" rel="noopener">反馈问题</a>
    </div>`;
}

// 平常说法 → 古书用字。「厨房在东南」这样的搜索，直接带去按物象、方位查原句。
const FIND_SAY = {
  obj: { '灶': /厨房|灶|炉/, '床': /床/, '井': /井/, '厕': /厕|洗手间|卫生间/, '窗': /窗/, '卧房': /卧室|卧房|睡房/, '厅': /客厅|厅/, '门': /门/, '楼': /楼/, '墙': /墙/, '路': /路/, '桥': /桥/, '树': /树/, '坟': /坟|墓/, '庙': /庙/, '塔': /塔/, '池': /池/, '水口': /水口/, '明堂': /明堂/ },
  dir: [['东南', /东南|巽/], ['东北', /东北|艮/], ['西南', /西南|坤/], ['西北', /西北|乾/], ['东', /东|震/], ['南', /南|离/], ['西', /西|兑/], ['北', /北|坎/]],
};
// 英文词 → 物象、方位（FIND_EN 反查，再补整词）
const EN_SAY = { kitchen: '灶', hearth: '灶', toilet: '厕', bathroom: '厕', home: '屋', dwelling: '屋', street: '路', gate: '门', tomb: '坟', shrine: '庙', mountain: '山', pool: '池',
  southeast: '东南', northeast: '东北', southwest: '西南', northwest: '西北' };
function findFromEnglish(q) {
  const words = q.toLowerCase().replace(/south[\s-]east/g, 'southeast').replace(/north[\s-]east/g, 'northeast').replace(/south[\s-]west/g, 'southwest').replace(/north[\s-]west/g, 'northwest').match(/[a-z]+/g) || [];
  const keys = f => FIND_GROUPS.filter(g => g[0] === f).flatMap(g => g[2]);
  const pick = f => { for (const w of words) { const one = w.replace(/s$/, ''), k = [EN_SAY[w], EN_SAY[one]].find(x => x && keys(f).includes(x)) || keys(f).find(x => FIND_EN[x] && [w, one].includes(FIND_EN[x].toLowerCase())); if (k) return k; } return ''; };
  const obj = pick('obj'), dir = pick('dir');
  return obj || dir ? { obj, dir } : null;
}
function findFromWords(q) {
  if (/^[\x00-\x7f]+$/.test(q || '')) return findFromEnglish(q);
  const t = normalizeHan(q || '');
  if (!t || t.length > 14) return null;
  const obj = Object.keys(FIND_SAY.obj).find(k => FIND_SAY.obj[k].test(t)) || '';
  const d = FIND_SAY.dir.find(([, re]) => re.test(t));
  return obj || (d && t.length <= 4) ? { obj, dir: d ? d[0] : '' } : null;
}
function showFindHint(q) {
  let box = el('find-hint');
  if (!box) { const at = el('shelf-results'); if (!at) return; box = document.createElement('div'); box.id = 'find-hint'; at.before(box); }
  const f = findFromWords(q);
  const w = f && [f.obj, f.dir].filter(Boolean).map(x => `「${x}」`).join('和');
  box.innerHTML = f ? `<button class="find-hint-btn" type="button" onclick="navigate('#/find/${encodeURIComponent(f.obj || '-')}/${encodeURIComponent(f.dir || '-')}')">${isEN() ? `Passages in the classics on ${esc([f.obj, f.dir].filter(Boolean).map(x => FIND_EN[x] ? `${x} ${FIND_EN[x]}` : x).join(' + '))}` : `看古籍里讲到${esc(w)}的原句和译文`} ›</button>` : '';
}

// 全文搜索结果区（异步更新，不阻塞书架渲染）
async function updateFullTextResults() {
  const box = el('fulltext-results'); if (!box) return;
  const q = State.searchQuery.trim();
  if (!ftQueryValid(q)) { box.innerHTML = ''; return; }

  // 显示加载中占位
  box.innerHTML = `<div class="ft-loading">${isEN() ? 'Searching…' : '搜索中…'}</div>`;

  // 记录本次 query，异步结束后校验是否仍有效（防止乱序回填）
  const thisQ = q;

  // 正文分片已在本会话载过就直接全文搜；否则先出章名命中，正文按需再拉。
  let hits, scope;
  if (State.ftLoaded) {
    hits = fullTextSearch(q, State.searchIdx);
    scope = 'full';
  } else {
    hits = titleSearch(q, await loadTitleIndex());
    scope = State.ftLoaded ? 'full' : 'title';   // 旧格式索引会在 loadTitleIndex 里直接转全文
    if (scope === 'full') hits = fullTextSearch(q, State.searchIdx);
  }
  if (State.searchQuery.trim() !== thisQ) return; // 用户已改变搜索词
  const only = State.searchBook && findBook(State.searchBook);
  if (only) {
    if (scope !== 'full') { runDeepSearch(); return; }
    hits = hits.filter(h => h.bookId === only.id);
  }
  const onlyBar = only ? `<div class="ft-only">${isEN() ? 'Only in' : '只看'}《${esc(only.title)}》 <button type="button" onclick="clearSearchBook()">${isEN() ? 'Search all books' : '看全部古籍'}</button></div>` : '';

  if (!hits.length) {
    if (scope === 'full') { box.innerHTML = isEN() && findFromWords(q) ? '' : onlyBar + `<div class="ft-deep"><span>${isEN() ? `“${esc(q)}” is not in the texts, which are in Chinese. Try an English word such as door, stove or southeast, or <a href="#/find">pick an object or direction</a>.` : `正文里也没有「${esc(q)}」。古书多用单字，可以换成「门」「灶」「巽」这样的字再搜。`}</span></div>`; return; }
    if (!el('shelf-results').querySelector('.book-card')) { runDeepSearch(); return; }   // 没有同名的书：直接查正文，不让人停在空页
    box.innerHTML = `<div class="ft-deep">
      <span>上面先显示书名和作者结果；还可以继续查这句话是否出现在正文里。</span>
      <button class="ft-deep-btn" onclick="runDeepSearch()">继续搜索正文</button>
    </div>`;
    return;
  }

  // 按书分组
  const byBook = {};
  hits.forEach(h => {
    if (!byBook[h.bookId]) byBook[h.bookId] = { bookTitle: h.bookTitle, chapters: [] };
    byBook[h.bookId].chapters.push(h);
  });

  const deepBar = scope === 'title'
    ? `<div class="ft-deep">
         <span>目前显示书名和章节名结果，还可以继续搜索所有正文。</span>
         <button class="ft-deep-btn" onclick="runDeepSearch()">继续搜索正文</button>
       </div>`
    : '';

  const html = `
    ${onlyBar}<div class="ft-header">${isEN() ? `Found in ${hits.length} chapters of ${Object.keys(byBook).length} books` : only ? `这本书有 ${hits.length} 篇提到，点开停在第一处` : `${Object.keys(byBook).length} 本书、${hits.length} 篇提到，有译文的排在前面`}${
      State.ftShardsFailed > 0 ? '<span class="ft-partial">部分正文暂时没查到，可以再试一次。</span>' : ''}</div>
    ${deepBar}
    ${Object.entries(byBook).sort((a, b) => hasTr(b[0]) - hasTr(a[0])).map(([bid, g]) => `
      <div class="ft-book-group">
        <div class="ft-book-title" onclick="navigate('#/book/${bid}')">${highlight(g.bookTitle, q)}</div>
        ${g.chapters.map((h, n) => `${n === 5 ? `<details class="ft-rest"><summary>还有 ${g.chapters.length - 5} 处</summary>` : ''}
          <div class="ft-chapter${h.isAnnot ? ' ft-chapter-annot' : ''}" onclick="navigate('#/read/${h.bookId}/${encodeURIComponent(h.chapterId)}${h.snippet ? '/q-' + encodeURIComponent(q).replace(/'/g, '%27') : ''}')">
            ${h.isAnnot ? '<span class="ft-annot-tag">导读</span>' : ''}
            <span class="ft-ch-label">${esc(h.chapterLabel)}</span>
            <span class="ft-snippet">${h.snippet}</span>
          </div>`).join('')}${g.chapters.length > 5 ? '</details>' : ''}
      </div>`).join('')}`;
  if (State.searchQuery.trim() !== thisQ) return;
  box.innerHTML = html;
}

const hasTr = id => { const b = findBook(id); return (b && b.baiPct) || 0; };
window.clearSearchBook = () => { State.searchBook = ''; updateResults(); updateFullTextResults(); };
// 用户显式要求搜正文：按片拉取并回报进度，拉完重跑搜索。
// 空结果也照常回报，不假装「正在加载」——见 registry.meta.notice 的诚实原则。
window.runDeepSearch = runDeepSearch;
async function runDeepSearch() {
  const box = el('fulltext-results'); if (!box) return;
  let bar = box.querySelector('.ft-deep');
  if (!bar) { box.innerHTML = '<div class="ft-deep"></div>'; bar = box.firstChild; }
  bar.innerHTML = (isEN() ? '<span>Searching the full text…</span>' : '<span>正在查正文…</span>');
  await loadFullIndex((done, total) => {
    if (bar) bar.innerHTML = (isEN() ? '<span>Searching the full text…</span>' : '<span>正在查正文…</span>');
  });
  updateFullTextResults();
}

function renderBookCard(b, q) {
  const isPending = isBookPending(b);
  const readN = getReadCount(b.id);
  const readStr = readN > 0 ? `已读 ${readN} 章` : '';
  const shelfMeta = [b.dynasty, b.author].filter(Boolean).join(' · ');
  const category = (State.registry.categories || []).find(c => c.id === b.category) || {};
  const readMode = hasBai(b) ? baiLabel(b) : '阅读原文';
  return `
    <div role="button" tabindex="0" class="book-card ${q ? 'is-search-result' : ''} ${isPending ? 'is-pending' : ''} ${hasBai(b) ? 'has-annotated' : ''} ${State.lastRead && State.lastRead.bookId === b.id ? 'is-last-read' : ''}" style="${bookThemeStyle(b)}"
      data-book-id="${esc(b.id)}" onclick="navigate('#/book/${b.id}')">
      ${hasBai(b) ? `<span class="book-annot-badge">${baiLabel(b)}</span>` : ''}
      ${State.lastRead && State.lastRead.bookId === b.id ? `<span class="book-last-ribbon">${isEN() ? 'Last read' : '上次读到'}</span>` : ''}
      ${bookCoverHtml(b, 'book-card-cover', { caption: false })}
      <div class="book-card-copy">
      <div class="book-title">${highlight(b.title, q)}</div>
      ${isEN() && TITLE_EN[b.title] ? `<div class="book-author">${esc(TITLE_EN[b.title][0])}</div>` : ''}
      ${shelfMeta ? `<div class="book-author">${highlight(shelfMeta, q)}</div>` : ''}
      <div class="book-purpose"><b>讲什么：</b>${esc(category.desc || category.label || '传统古籍')}<span>${esc(readMode)}</span></div>
      ${q && b._why ? `<div class="book-why">${esc(b._why)}</div>` : ''}
      ${readStr ? `<div class="book-foot"><span class="book-read-tag">${esc(readStr)}</span></div>` : ''}</div>
    </div>`;
}

/* ══════════════════ 书目详情页 ══════════════════ */
async function renderBook(id, renderToken) {
  const book = findBook(id);
  if (!book) { el('app').innerHTML = notFound('找不到典籍'); return; }
  State.currentBook = book;
  const fragments = book.fragments || [];

  el('app').innerHTML = `<div class="book-detail"><div class="reader-skeleton">正在打开《${esc(book.title)}》…</div></div>`;

  const [, textData] = await Promise.all([
    loadClassicsRefs(),
    book.hasTextData ? loadTextData(id) : Promise.resolve(null),
  ]);
  if (renderToken !== State._renderToken) return;
  if (book.hasTextData && !textData) {
    el('app').innerHTML = `<div class="book-detail"><div class="load-failed"><b>《${esc(book.title)}》暂时没有打开</b><p>可能是网络中断。你的阅读记录不会丢失。</p><button type="button" onclick="location.reload()">重新加载</button><button type="button" onclick="navigate('#/')">返回书架</button></div></div>`;
    return;
  }
  const chapters = (textData && textData.chapters) || book.chapters || [];
  const readableCh = chapters.filter(c => !chapterIsPending(c));
  const firstReadable = readableCh[0];
  // 阅读进度圆环（书目详情页顶部，仅有阅读记录时显示）
  const readN = getReadCount(id);
  const totalCh = readableCh.length;
  const ringHtml = (() => {
    if (readN <= 0 || totalCh <= 0) return '';
    const r = 22, circ = +(2 * Math.PI * r).toFixed(1);
    const off = +(circ * (1 - readN / totalCh)).toFixed(1);
    const pct = Math.round(readN / totalCh * 100);
    return `<div class="book-read-ring-row">
      <div class="book-read-ring-wrap">
        <svg viewBox="0 0 56 56" width="56" height="56">
          <circle cx="28" cy="28" r="${r}" fill="none" stroke="var(--border)" stroke-width="5"/>
          <circle cx="28" cy="28" r="${r}" fill="none" stroke="var(--accent)" stroke-width="5"
            stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${off}"
            style="transform:rotate(-90deg);transform-origin:28px 28px"/>
        </svg>
        <div class="book-read-ring-center">${readN}</div>
      </div>
      <div class="book-read-ring-info">
        <div class="book-read-ring-text">已读 <b>${readN}/${totalCh}</b> 章</div>
        <div class="book-read-ring-pct">${pct}% 完成</div>
      </div>
    </div>`;
  })();
  // 本书名句：滤掉占位/待补片段（占位不当名句展示）；保留原始下标供 fragment-N 路由
  const fragItems = fragments
    .map((f, i) => ({ f, i }))
    .filter(({ f }) => f.text && f.text.length >= 5 && !f.text.includes('待从维基') && !f.text.includes('仓库已有') && !f.text.startsWith('（'));

  // 只保留读者需要核对的作者与底本信息。statusNote 是编目维护备注，禁止外露。
  const hasAuthorNotice = book.authorNote && /^【(?:托名|存疑)】/.test(book.authorNote);
  const authorNote = hasAuthorNotice ? String(book.authorNote || '').replace(/^【(?:托名|存疑)】\s*/, '') : '';
  const authorNotice = hasAuthorNotice
    ? '这本书的作者归属有不同说法。'
    : '';
  const metaAccordion = `<details class="meta-acc">
    <summary>${isEN() ? 'Source text' : '版本与出处'}</summary>
    <div class="acc-body">
      ${authorNotice ? `<div class="book-detail-note"><strong>${esc(authorNotice)}</strong>${authorNote ? ` ${esc(authorNote)}` : ''}</div>` : ''}
      <div class="book-detail-source">${isEN() ? 'Original text from: ' : '原文来自：'}<a href="${esc(book.source)}" target="_blank" rel="noopener">${esc(book.sourceName || '维基文库')}</a>${book.sourceCC ? ` · ${esc(book.sourceCC)}` : ''}</div>
    </div></details>`;

  // 权威白话译注指引：移到目录之后并默认收起
  const refsInner = classicsRefHtml(id, true);
  const refsAccordion = refsInner
    ? `<details class="refs-acc"><summary>白话解释与推荐版本</summary><div class="acc-body">${refsInner}</div></details>`
    : '';

  el('app').innerHTML = `
    <div class="book-detail">
      <div class="book-nav-bar">
        <button class="back-btn" onclick="goBack()">← 书架</button>
        <input type="search" class="quick-search" id="quick-search-input"
          placeholder="${isEN() ? 'Search this book…' : '在这本书里搜…'}" autocomplete="off" enterkeyhint="search"
          value="${State.searchBook === id ? esc(State.searchQuery) : ''}" onkeydown="handleQuickSearch(event, '${id}')">
      </div>

      <div class="book-detail-header" style="${bookThemeStyle(book)}">
        ${bookCoverHtml(book, 'book-detail-cover', { caption: false })}
        <div class="book-detail-copy"><div class="book-detail-title">${esc(book.title)}</div>
        ${book.subtitle && normalizeHan(book.subtitle) !== normalizeHan(book.title) ? `<div class="book-detail-subtitle">${esc(book.subtitle)}</div>` : ''}
        <div class="book-detail-meta">
          <span class="meta-chip">📅 ${esc(book.dynasty || '')}</span>
          <span class="meta-chip">✍ ${esc(book.author || '')}</span>
          ${hasBai(book) ? `<span class="meta-chip annot">${baiLabel(book)}</span>` : '<span class="meta-chip">本书仅显示原文</span>'}
        </div>
        ${ringHtml}
        ${firstReadable ? `<button class="primary-read-btn"
          onclick="navigate('#/read/${id}/${encodeURIComponent(firstReadable.id)}')">▶ ${hasBai(book) ? '读原文并显示白话译文' : '开始读原文'}</button>` : ''}
        </div>
      </div>

      ${readableCh.length ? `
        <div class="section-title">目录</div>
        <div class="chapter-list">
          ${readableCh.map((c, i) => {
            const label = c.label || c.title || c.id;
            return `<div class="chapter-row"
                onclick="openChapter('#/read/${id}/${encodeURIComponent(c.id)}')">
                <span class="chapter-idx">${i + 1}</span>
                <span class="chapter-main">
                  <span class="chapter-label">${esc(label)}</span>
                  <span class="chapter-prev">${esc(chapterPreview(c))}</span>
                </span>
                <span class="chapter-arrow">›</span>
              </div>`;
          }).join('')}
        </div>` : (fragItems.length ? '' : `
        <div class="empty-state">
          <div class="icon">📜</div><div>全文尚未收录</div>
          <div class="sub">可前往 <a href="${esc(book.source)}" target="_blank" rel="noopener">${esc(book.sourceName || '维基文库')}</a> 查阅原文</div>
        </div>`)}

      ${fragItems.length ? `
        <div class="section-title">书中选句</div>
        <div class="fragment-list">
          ${fragItems.map(({ f, i }) => {
            const mch = findChapterForFragment(f, chapters);
            const dest = mch ? `#/read/${id}/${encodeURIComponent(mch.id)}` : `#/read/${id}/fragment-${i}`;
            const chLink = mch ? `<div class="frag-chapter-link">→ 跳至·<b>${esc(mch.label || mch.id)}</b></div>` : '';
            return `<div class="fragment-item" onclick="navigate('${dest}')">
              <div class="fragment-ref">【${esc(f.ref)}】</div>
              <div class="fragment-text">${esc(f.text)}</div>
              ${f.source ? `<div class="fragment-source">出处：${esc(cleanSourceText(f.source))}</div>` : ''}
              ${chLink}
            </div>`;
          }).join('')}
        </div>` : ''}

      ${metaAccordion}
      ${refsAccordion}

      ${renderRelatedBooks(book)}
    </div>`;
  window.scrollTo(0, 0);
}

// 同类推荐（同分类的其他可读书，最多4本）
function renderRelatedBooks(book) {
  const siblings = (State.registry.books || [])
    .filter(b => b.id !== book.id && b.category === book.category && !isBookPending(b))
    .sort((a, b) => (b.charCount || 0) - (a.charCount || 0))
    .slice(0, 4);
  if (!siblings.length) return '';
  const catLabel = categoryUserLabel((State.registry.categories || []).find(c => c.id === book.category));
  return `
    <div class="section-title">同类典籍（${catLabel}）</div>
    <div class="related-books">
      ${siblings.map(s => `<div class="related-chip" onclick="navigate('#/book/${s.id}')">
          <span class="related-title">${esc(s.title)}</span>
        </div>`).join('')}
    </div>`;
}

function goBack() {
  // 从外部链接直接进 #/book/... 时，history.length>1 会把人退回外部站点，
  // 而按钮写的是「书架」。只有确认上一条历史仍在本站内才 back。
  const sameSite = document.referrer && document.referrer.indexOf(location.origin + location.pathname.replace(/[^/]*$/, '')) === 0;
  if (history.length > 1 && sameSite) history.back();
  else navigate('#/');
}
window.goBack = goBack;

function handleQuickSearch(e, bookId) {
  if (e.key === 'Enter' && e.target.value.trim()) { State.searchQuery = e.target.value.trim(); State.searchBook = bookId || ''; navigate('#/'); }
}
window.handleQuickSearch = handleQuickSearch;

/* ══════════════════ 阅读器页 ══════════════════ */
// 合并掉的章：旧链接转到现在的位置
const MOVED = { 'yangzhai-shishu/lun-zhai-waixing': 'ch02/s12' };
async function renderReader(id, chapterParam, sent, renderToken) {
  if (MOVED[id + '/' + chapterParam]) { location.replace(`#/read/${id}/${MOVED[id + '/' + chapterParam]}`); return; }
  const book = findBook(id);
  if (!book) { el('app').innerHTML = notFound('找不到典籍'); return; }

  // 引文片段阅读
  const fragMatch = chapterParam && chapterParam.match(/^fragment-(\d+)$/);
  if (fragMatch) {
    const f = (book.fragments || [])[parseInt(fragMatch[1])];
    if (f) { renderFragmentReader(book, f); return; }
  }

  el('app').innerHTML = `<div class="reader-container"><div class="reader-skeleton">正在打开《${esc(book.title)}》正文…</div></div>`;
  const [textData] = await Promise.all([
    loadTextData(id),
    book.hasAnnotated ? loadAnnotated(id) : Promise.resolve(null),
  ]); // 文本与译注并发；预取命中时两者都直接从内存返回
  if (book.hasAnnotated && isEN()) await prepareEnCaptions(id);  // EN 模式预备英译 caption（含 origHash 现场比对）
  if (renderToken !== State._renderToken) return;
  if (book.hasTextData && !textData) {
    el('app').innerHTML = `<div class="reader-container"><div class="load-failed"><b>《${esc(book.title)}》正文暂时没有打开</b><p>可能是网络中断。重试后会回到这一篇。</p><button type="button" onclick="location.reload()">重新加载</button><button type="button" onclick="navigate('#/book/${esc(id)}')">返回书目</button></div></div>`;
    return;
  }
  const chapters = (textData && textData.chapters) || book.chapters || [];
  const idx = chapters.findIndex(c => c.id === chapterParam);
  const chapter = idx >= 0 ? chapters[idx] : null;

  if (!chapter) {
    el('app').innerHTML = `
      <div class="reader-container"><div class="reader-content">
        <div class="empty-state"><div class="icon">📜</div><div>本篇章尚未收录</div>
          <div class="sub"><a href="${esc(book.source)}" target="_blank" rel="noopener">前往 ${esc(book.sourceName || '维基文库')}</a></div></div>
        <button class="back-btn center" onclick="navigate('#/book/${id}')">← 返回 ${esc(book.title)}</button>
      </div></div>`;
    return;
  }
  renderChapterContent(book, chapters, idx, sent);
}

// 落到某一句：先直接跳到位，再在字体和折叠段落撑开版面后补几次，直到读者自己动手滚动。
// 平滑滚动会被后来的版面变化带偏，那一句常常落在屏幕外面。
function landOn(target) {
  let off = false;
  const stop = () => { off = true; };
  ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(t => window.addEventListener(t, stop, { once: true, passive: true }));
  const place = () => {
    if (off || !target.isConnected) return;
    const tall = target.getBoundingClientRect().height > window.innerHeight * 0.6;
    target.scrollIntoView({ behavior: 'instant', block: tall ? 'start' : 'center' });
  };
  place();
  [60, 250, 600, 1200].forEach(t => setTimeout(place, t));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);
  target.classList.add('asent-here', 'asent-flash');
  setTimeout(() => target.classList.remove('asent-flash'), 2000);
}
function scrollToSentence(sent) {
  const target = sent == null ? null : document.getElementById('asent-' + sent);
  if (target) landOn(target);   // 无此段：静默回退（已在章顶）
}
// 搜索结果：落到章内第一处出现搜索词的段落
function scrollToPhrase(q) {
  const st = State._lazyReader, want = normalizeHan(q || '');
  if (!st || !want) return;
  const textOf = it => typeof it === 'string' ? it : it.rest || (it.s ? it.s.orig + '\n' + (it.s.bai || '') : it.f ? it.f.text : '');
  const pos = st.items.findIndex(it => normalizeHan(textOf(it)).includes(want));
  if (pos < 0) return;
  const key = st.keyOf(st.items[pos], pos);
  if (st.ensureIndex) st.ensureIndex(key);
  const target = document.querySelector(`#reader-text [data-lazy-key="${key}"]`);
  if (target) landOn(target);
}

function readerChrome(book, breadcrumb, bodyHtml, navHtml, markBtn, chapPos) {
  const isVertical = State.orientation === 'vertical';
  return `
    <div class="reading-progress" id="reading-progress"><span id="progress-fill"></span></div>
    <div class="reader-container book-themed" style="${bookThemeStyle(book)}">
      <div class="reader-toolbar">
        <img class="reader-cover-mark" src="${bookCover(book)}" alt="" width="32" height="48">
        <button class="back-btn" onclick="navigate('#/book/${book.id}', 'back')">← ${esc(isEN() && TITLE_EN[book.title] ? TITLE_EN[book.title][0] : book.title)}</button>
        <div class="breadcrumb">${esc(breadcrumb)}${chapPos ? `<span class="chap-pos">${esc(chapPos)}</span>` : ''}</div>
        ${markBtn || ''}
        <button class="orientation-btn ${!isVertical ? 'active' : ''}" data-o="horizontal" title="${isEN() ? 'Horizontal text' : '切换为横排'}">${isEN() ? 'Rows' : '横排'}</button>
        <button class="orientation-btn ${isVertical ? 'active' : ''}" data-o="vertical" title="${isEN() ? 'Vertical text' : '切换为竖排'}">${isEN() ? 'Columns' : '竖排'}</button>
        <button class="fs-btn" id="fs-btn" title="${isEN() ? 'Text size' : '调整字号'}">${isEN() ? 'Size' : '字号'}</button>
      </div>
      <div class="reader-content ${isVertical ? 'vertical' : 'horizontal'}" id="reader-text">
        ${bodyHtml}
      </div>
      ${navHtml || ''}
    </div>
    <button class="back-to-top" id="back-to-top" title="回到顶部" onclick="scrollToTop()">↑</button>
    ${renderFsPanel()}`;
}

function renderFragmentBody(book, label, fragments, chapterSource) {
  const items = fragments.map((f, fi) => ({ f, fi })).filter(({ f }) => f.text && f.text !== '【待补】');
  const renderer = ({ f, fi }) => {
    return `<div class="passage-block" id="frag-${fi}" data-lazy-key="${fi}">
      ${f.attribution ? `<div class="passage-attr">（${esc(f.attribution)}）</div>` : ''}
      <div class="passage-text">${esc(f.text)}</div>
      ${f.note ? `<div class="passage-note">${esc(cleanSourceText(f.note))}</div>` : ''}
      <button class="copy-btn" onclick="copyPassage(this)" data-text="${esc(f.text)}" data-src="${esc(book.title + '·' + label)}" title="复制原文">📋</button></div>`;
  };
  return lazyReaderHtml(items, renderer, { pageSize: 4, containerClass: 'fragment-body', keyOf: item => item.fi });
}

function renderPlainBody(content) {
  const raw = String(content || '');
  const paragraphs = raw.split(/\n{2,}/).flatMap(part => {
    if (part.length <= 900) return [part];
    const chunks = [];
    for (let i = 0; i < part.length; i += 900) chunks.push(part.slice(i, i + 900));
    return chunks;
  }).filter(Boolean);
  return lazyReaderHtml(paragraphs, (part, i) =>
    `<div class="passage-block passage-plain" data-lazy-key="${i}"><div class="passage-text">${esc(part)}</div></div>`,
    { pageSize: 1, containerClass: 'plain-body' });
}

function renderChapterContent(book, chapters, idx, sent) {
  const chapter = chapters[idx];
  const label = chapter.label || chapter.title || chapter.id;
  const fragments = (chapter.fragments || []).filter(f => f.text && f.text !== '【待补】');
  const hasFragments = fragments.length > 0;

  // 逐句白话译注（风水/堪舆/命理类深做章节）：原文句下挂白话，点句展开逐字/量化/来源
  const annBook = State.annotated[book.id];
  const annChapter = annBook && (annBook.chapters || []).find(c => c.id === chapter.id);
  const hasAnn = !!(annChapter && (annChapter.sentences || []).some(s => s.bai));
  // EN 模式隐藏「白话开关」——白话是给中文读者的声部，EN 下停显（缺译只显原文，不回落白话）
  const baiToggleBar = (hasAnn && !isEN())
    ? `<div class="bai-toggle-bar"><button class="bai-btn ${State.showBai ? 'active' : ''}" onclick="toggleBai()" title="${isEN() ? 'Modern Chinese rendering' : '切换白话解释'}" ${isEN() ? 'hidden' : ''}>${State.showBai ? '隐藏白话解释' : '显示白话解释'}</button><span class="bai-hint">${isEN() ? 'Tap a sentence for notes or to copy it with its source' : '点一句原文，可以看字词解释，或连译文和出处一起复制'}</span></div>`
    : '';

  const bodyInner = hasAnn
    ? renderAnnotatedBody(annChapter, sent, chapter)
    : hasFragments
    ? renderFragmentBody(book, label, fragments, chapter.wikisource)
    : renderPlainBody(chapter.content);

  // 站方导读批注（chapter.annotation，自撰现代汉语，非古文）
  const annotHtml = chapter.annotation
    ? `<div class="chapter-annotation"><span class="chapter-annotation-label">阅读提示（现代白话）</span>${esc(chapter.annotation)}</div>`
    : '';

  // 段落跳转栏（章节超过15段时显示）
  const jumpBar = hasFragments && fragments.length > 15
    ? `<div class="frag-jump-bar" id="frag-jump-bar">
        <label class="frag-jump-label" for="frag-jump-select">跳到本篇的某一段：</label>
        <select class="frag-jump-select" id="frag-jump-select" onchange="fragJump(Number(this.value))">
          <option value="">选择段落</option>
          ${fragments.map((f, fi) => `<option value="${fi}">${fi + 1} · ${esc((f.ref || f.text || '').replace(/\s+/g, ' ').slice(0, 22))}</option>`).join('')}
        </select>
      </div>`
    : '';

  const bodyHtml = `<div class="chapter-heading">【${esc(label)}】</div>${annotHtml}${baiToggleBar}${jumpBar}${bodyInner}
    <div class="passage-source">出处：${esc(book.title)}·${esc(label)}${book.sourceCC === 'CC-BY-SA' ? ` · <a href="${esc(book.source)}" target="_blank" rel="noopener">${esc(book.sourceName)}</a>` : ''}</div>`;

  // 上一/下一章（跳过纯待补章）
  const prev = prevReadable(chapters, idx);
  const next = nextReadable(chapters, idx);
  const navHtml = `<div class="chapter-nav">
      <button class="chap-btn ${prev ? '' : 'disabled'}" ${prev ? `onclick="openChapter('#/read/${book.id}/${encodeURIComponent(prev.id)}', 'back')"` : 'disabled'}>‹ ${isEN() ? 'Previous' : '上一篇'}</button>
      <button class="chap-btn mid" onclick="openDrawer()">${isEN() ? 'Contents' : '目录'}</button>
      <button class="chap-btn ${next ? '' : 'disabled'}" ${next ? `onclick="openChapter('#/read/${book.id}/${encodeURIComponent(next.id)}')"` : 'disabled'}>${isEN() ? 'Next' : '下一篇'} ›</button>
    </div>`;

  const marked = isMarked(book.id, chapter.id);
  const markBtn = `<button class="mark-btn ${marked ? 'on' : ''}" id="mark-btn" title="${isEN() ? 'Save this chapter' : '收藏本篇'}">${marked ? (isEN() ? '★ Saved' : '★ 已收藏') : (isEN() ? '☆ Save' : '☆ 收藏')}</button>`;
  const chapPos = chapters.length > 1 ? `${idx + 1}/${chapters.length}` : '';

  el('app').innerHTML = readerChrome(book, label, bodyHtml, navHtml, markBtn, chapPos)
    + renderDrawer(book, chapters, idx);

  setLastRead(book.id, chapter.id, label, book.title);
  bindLazyReader();
  const phrase = getRoute().phrase;
  bindReaderControls(book, chapters, idx, sent != null || !!phrase);
  bindPassageLongPress();
  if (sent != null) scrollToSentence(sent); else if (phrase) scrollToPhrase(phrase);
}

// 回顶：横排滚动页面，竖排滚动阅读器容器横轴
function scrollToTop() {
  const rt = el('reader-text');
  if (rt && rt.classList.contains('vertical')) {
    const first = rt.querySelector('.passage, .frag, p, div');
    if (first && first.scrollIntoView) first.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'smooth' });
    else rt.scrollTo({ left: 0, behavior: 'smooth' });
  } else {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}
window.scrollToTop = scrollToTop;

// 段落跳转：横排模式滚动到对应锚点；竖排模式也类似
function fragJump(fi) {
  let target = document.getElementById('frag-' + fi);
  if (!target && State._lazyReader && State._lazyReader.ensureIndex) {
    State._lazyReader.ensureIndex(fi);
    target = document.getElementById('frag-' + fi);
  }
  if (!target) return;
  const rt = el('reader-text');
  if (rt && rt.classList.contains('vertical')) {
    // 竖排模式：横向滚动
    const containerRect = rt.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    rt.scrollLeft += targetRect.left - containerRect.left - 20;
  } else {
    const top = target.getBoundingClientRect().top + window.scrollY - 110;
    window.scrollTo({ top, behavior: 'smooth' });
  }
}
window.fragJump = fragJump;

// 复制引文到剪贴板（附出处），显示 toast 提示
function showToast(msg, durationMs) {
  let t = document.getElementById('copy-toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'copy-toast';
    t.className = 'copy-toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), durationMs || 1800);
}

function copyText(full) {
  const ok = () => showToast(isEN() ? 'Copied' : '已复制');
  const old = () => {
    const ta = document.createElement('textarea');
    ta.value = full; ta.style.cssText = 'position:fixed;opacity:0;top:0';
    document.body.appendChild(ta); ta.select();
    let done = false; try { done = document.execCommand('copy'); } catch {}
    ta.remove();
    if (done) ok(); else showToast(isEN() ? 'Could not copy. Please select the text.' : '没有复制成功，请选中文字手动复制');
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(full).then(ok, old);
  else old();
}
function copyPassage(btn) {
  copyText((btn.getAttribute('data-text') || '') + '\n——《' + (btn.getAttribute('data-src') || '') + '》');
}
// 引用一句：原文、书、章、底本、能回到这一句的链接
function copyCitation(chId, di, bookId) {
  const book = findBook(bookId || getRoute().id), ann = book && State.annotated[book.id];
  const ch = ann && (ann.chapters || []).find(c => c.id === chId);
  const s = ch && (ch.sentences || []).find((x, n) => String(typeof x.i === 'number' ? x.i : n) === String(di));
  if (!book || !s) return;
  const url = location.origin + location.pathname + `#/read/${book.id}/${encodeURIComponent(chId)}/s${di}`;
  const bare = t => String(t || '').replace(/（[^）]*）/g, '').trim();
  const label = String(ch.label || chId).replace(`《${book.title}》`, '').trim();
  const who = [bare(book.dynasty), book.author].filter(Boolean).join('·'), from = bare(book.sourceName);
  if (isEN()) {
    const cap = (State.enCaptions || {})[chId + '/' + di], t = TITLE_EN[book.title];
    const day = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    copyText(`${s.orig}\n${cap && cap.en ? cap.en + ' (site translation, draft)\n' : ''}— ${t ? `${t[0]} ${book.title}${t[1] ? ` (${t[1]})` : ''}` : book.title}, ${label}${who ? `; ${who}` : ''}.${from ? ` Electronic text: ${from}.` : ''} ${url} (accessed ${day})`);
    return;
  }
  copyText(`${s.orig}\n${s.bai ? `白话：${s.bai}${isUnsure(s) ? '（待核对）' : ''}\n` : ''}——《${book.title}》${label}${who ? `，${who}` : ''}${s.kind === '按语' ? '（今人按语，非原书文字）' : ''}${from ? `。文本来源：${from}` : ''}\n${url}`);
}
window.copyCitation = copyCitation;
window.copyPassage = copyPassage;

// 移动端长按 passage-block 触发复制（补偿 iOS 无 hover 场景）
function bindPassageLongPress() {
  const LONG_MS = 600;
  document.querySelectorAll('.passage-block:not([data-longpress-bound])').forEach(block => {
    block.dataset.longpressBound = '1';
    let timer = null;
    const cancel = () => { clearTimeout(timer); timer = null; block.classList.remove('pressing'); };
    block.addEventListener('touchstart', e => {
      // 忽略多指手势（缩放/双指）
      if (e.touches.length > 1) return;
      cancel();
      block.classList.add('pressing');
      timer = setTimeout(() => {
        block.classList.remove('pressing');
        timer = null;
        const btn = block.querySelector('.copy-btn');
        if (btn) btn.click();
      }, LONG_MS);
    }, { passive: true });
    block.addEventListener('touchmove', cancel, { passive: true });
    block.addEventListener('touchend', cancel, { passive: true });
    block.addEventListener('touchcancel', cancel, { passive: true });
  });
}

function renderFragmentReader(book, f) {
  const bodyHtml = `<div class="chapter-heading">【${esc(f.ref)}】</div>
    <div class="passage-block"><div class="passage-text">${esc(f.text)}</div></div>
    <div class="passage-source">出处：${esc(book.title)}·${esc(f.ref)}${f.source ? ` · ${esc(cleanSourceText(f.source))}` : ''}</div>`;
  const navHtml = `<div class="chapter-nav"><button class="chap-btn mid" onclick="navigate('#/book/${book.id}')">← 返回 ${esc(book.title)}</button></div>`;
  el('app').innerHTML = readerChrome(book, f.ref, bodyHtml, navHtml, '');
  bindReaderControls(book, null, -1);
}

function prevReadable(chapters, idx) {
  for (let i = idx - 1; i >= 0; i--) if (!chapterIsPending(chapters[i])) return chapters[i];
  return null;
}
function nextReadable(chapters, idx) {
  for (let i = idx + 1; i < chapters.length; i++) if (!chapterIsPending(chapters[i])) return chapters[i];
  return null;
}

function renderDrawer(book, chapters, idx) {
  const readable = chapters.map((c, i) => ({ c, i })).filter(({ c }) => !chapterIsPending(c));
  const showSearch = readable.length >= 6;
  return `
    <div class="drawer-mask" id="drawer-mask" onclick="closeDrawer()"></div>
    <div class="drawer" id="drawer">
      <div class="drawer-head"><span>${esc(book.title)} · 目录</span><button type="button" class="drawer-close" onclick="closeDrawer()" aria-label="关闭目录">✕</button></div>
      ${showSearch ? `<input type="search" class="drawer-search" id="drawer-search"
        placeholder="搜章节…" oninput="filterDrawer(this.value)" autocomplete="off">` : ''}
      <div class="drawer-list" id="drawer-list">
        ${readable.map(({ c, i }, visibleIndex) => {
          const label = c.label || c.title || c.id;
          const isRead = isChapterRead(book.id, c.id);
          return `<button type="button" class="drawer-item ${i === idx ? 'current' : ''}${isRead ? ' is-read' : ''}"
            data-label="${esc(label.toLowerCase())}"
            onclick="closeDrawer();openChapter('#/read/${book.id}/${encodeURIComponent(c.id)}')">
            <span class="drawer-idx">${visibleIndex + 1}</span><span>${esc(label)}</span>
            ${isRead ? '<span class="drawer-read-mark" title="已读">✓</span>' : ''}</button>`;
        }).join('')}
        <div class="drawer-no-result hidden" id="drawer-no-result">无匹配章节</div>
      </div>
    </div>`;
}
function filterDrawer(q) {
  const term = q.trim().toLowerCase();
  let shown = 0;
  document.querySelectorAll('.drawer-item').forEach(item => {
    const label = item.dataset.label || '';
    const match = !term || label.includes(term);
    item.classList.toggle('hidden', !match);
    if (match) shown++;
  });
  const noResult = el('drawer-no-result');
  if (noResult) noResult.classList.toggle('hidden', shown > 0 || !term);
}
function openDrawer() {
  el('drawer')?.classList.add('open');
  el('drawer-mask')?.classList.add('show');
  // 触屏设备不自动聚焦：一打开就弹起软键盘会把目录挤掉大半，用户是来看目录的不是来搜的。
  if (!('ontouchstart' in window)) setTimeout(() => el('drawer-search')?.focus(), 280);
}
function closeDrawer() {
  el('drawer')?.classList.remove('open');
  el('drawer-mask')?.classList.remove('show');
  const s = el('drawer-search');
  if (s) { s.value = ''; filterDrawer(''); }
}
window.openDrawer = openDrawer; window.closeDrawer = closeDrawer; window.filterDrawer = filterDrawer;

function renderFsPanel() {
  return `<div class="fs-panel hidden" id="fs-panel">
      <span class="fs-label">字号</span>
      <button class="fs-step" id="fs-minus">−</button>
      <span class="fs-label" id="fs-value">${State.fontSize}px</span>
      <button class="fs-step" id="fs-plus">＋</button>
    </div>`;
}

// ─── 阅读器交互绑定（统一在 _cleanups 注销）───
function bindReaderControls(book, chapters, idx, landing) {
  const text = el('reader-text');
  const fsBtn = el('fs-btn'), fsPanel = el('fs-panel');
  const isVertical = () => State.orientation === 'vertical';

  // 字号面板
  const onFsBtn = e => { e.stopPropagation(); fsPanel.classList.toggle('hidden'); };
  const onDocClick = e => { if (fsPanel && !fsPanel.contains(e.target) && e.target !== fsBtn) fsPanel.classList.add('hidden'); };
  fsBtn?.addEventListener('click', onFsBtn);
  document.addEventListener('click', onDocClick);
  el('fs-minus')?.addEventListener('click', () => changeFontSize(-1));
  el('fs-plus')?.addEventListener('click', () => changeFontSize(1));

  // 横竖排切换
  qsa('.orientation-btn').forEach(b => b.addEventListener('click', () => setOrientation(b.dataset.o)));

  // 收藏
  const mb = el('mark-btn');
  if (mb && chapters && idx >= 0) {
    const c = chapters[idx];
    mb.addEventListener('click', () => {
      toggleMark(book.id, c.id, c.label || c.title || c.id, book.title);
      const on = isMarked(book.id, c.id);
      mb.classList.toggle('on', on); mb.textContent = on ? (isEN() ? '★ Saved' : '★ 已收藏') : (isEN() ? '☆ Save' : '☆ 收藏');
    });
  }

  // 阅读进度条 + 滚动位置记忆 + 回顶按钮显隐
  const scrollKey = book.id + '::' + (chapters && idx >= 0 ? chapters[idx].id : 'frag');
  const fill = el('progress-fill');
  const btt = el('back-to-top');
  let scrollRaf = 0;
  const updateScroll = () => {
    scrollRaf = 0;
    try { if (window.frameElement && !window.frameElement.getClientRects().length) return; } catch (e) { /* 独立打开 */ }   // 切到别的页时浏览器会把滚动清零，别记成读到开头
    let r;
    if (isVertical() && text) {
      const sl = text.scrollWidth - text.clientWidth;        // 竖排：横向滚动轴
      r = sl > 0 ? Math.min(1, Math.abs(text.scrollLeft) / sl) : 0;
      if (btt) btt.classList.toggle('show', Math.abs(text.scrollLeft) > 200);
    } else {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      r = h > 0 ? window.scrollY / h : 0;
      if (btt) btt.classList.toggle('show', window.scrollY > 300);
    }
    if (fill) fill.style.transform = `scaleX(${Math.max(0, Math.min(1, r)).toFixed(4)})`;
    if (r >= 0.85 && chapters && idx >= 0) markChapterRead(book.id, chapters[idx].id);
    saveScrollThrottled(scrollKey, r);
  };
  const onScroll = () => { if (!scrollRaf) scrollRaf = requestAnimationFrame(updateScroll); };
  window.addEventListener('scroll', onScroll, { passive: true });
  if (text) text.addEventListener('scroll', onScroll, { passive: true });

  // 恢复滚动位置（仅横排；竖排为横向滚动另处理）
  const fromTop = State._fromTop; State._fromTop = false;
  if (landing) { /* 由 landOn 定位 */ }
  else if (!isVertical()) {
    const r = getScroll(scrollKey);
    if (r > 0.02 && !fromTop) {
      if (State._lazyReader && State._lazyReader.expandAll) State._lazyReader.expandAll();
      requestAnimationFrame(() => {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo(0, r * h);
      onScroll();
      showToast(isEN() ? 'Back to where you left off' : '已回到上次读到的位置');
    });
    } else window.scrollTo(0, 0);
  } else { window.scrollTo(0, 0); }

  // 方向键 / 滑动翻篇
  const prev = chapters ? prevReadable(chapters, idx) : null;
  const next = chapters ? nextReadable(chapters, idx) : null;
  const goPrev = () => prev && openChapter(`#/read/${book.id}/${encodeURIComponent(prev.id)}`, 'back');
  const goNext = () => next && openChapter(`#/read/${book.id}/${encodeURIComponent(next.id)}`);
  const onKey = e => {
    if (e.target.matches('input,textarea')) return;
    if (e.key === 'ArrowLeft') goPrev();
    else if (e.key === 'ArrowRight') goNext();
    else if (e.key === 'Escape') closeDrawer();
  };
  document.addEventListener('keydown', onKey);

  let sx = 0, sy = 0;
  const onTS = e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; };
  const onTE = e => {
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (isVertical()) return;                 // 竖排靠横向滚动，不拦截
    if (Math.abs(dx) > 70 && Math.abs(dy) < 50) { dx > 0 ? goPrev() : goNext(); }
  };
  if (text) { text.addEventListener('touchstart', onTS, { passive: true }); text.addEventListener('touchend', onTE, { passive: true }); }

  State._cleanups.push(() => {
    if (scrollRaf) cancelAnimationFrame(scrollRaf);
    document.removeEventListener('click', onDocClick);
    window.removeEventListener('scroll', onScroll);
    document.removeEventListener('keydown', onKey);
  });
}

let _scrollT = 0;
function saveScrollThrottled(key, r) {
  if (_scrollT) return;
  _scrollT = setTimeout(() => { _scrollT = 0; saveScroll(key, r); }, 400);
}

function setOrientation(o) {
  State.orientation = o;
  localStorage.setItem(LS.orient, o);
  const rt = el('reader-text');
  if (rt) rt.className = `reader-content ${o === 'vertical' ? 'vertical' : 'horizontal'}`;
  qsa('.orientation-btn').forEach(b => b.classList.toggle('active', b.dataset.o === o));
  // 竖排是 vertical-rl：正文从右往左排，而容器初始停在最左边——那是全文的末尾，
  // 于是点「竖」之后第一屏是一张白纸。用 scrollIntoView 定位到第一段，
  // 不依赖各浏览器对 vertical-rl 下 scrollLeft 正负号的不同约定。
  if (rt && o === 'vertical') {
    requestAnimationFrame(() => {
      // vertical-rl 下 block 轴才是横向（从右往左）的阅读方向，inline 轴是竖直的。
      // 之前写成 inline:'start' 根本不横向定位，白屏照旧。
      // 跳过横排的「导读」块，定位到第一句真正的原文——否则首屏 70~85% 是空白，
      // 用户会以为这章没内容。
      const first = rt.querySelector('.passage, .frag, .para, .chapter-body p') || rt.querySelector('p, div');
      if (first && first.scrollIntoView) first.scrollIntoView({ block: 'start', inline: 'nearest' });
      else rt.scrollLeft = rt.scrollWidth;
    });
  }
}
window.setOrientation = setOrientation;

function changeFontSize(delta) {
  State.fontSize = Math.max(14, Math.min(30, State.fontSize + delta));
  applyFontSize();
  const v = el('fs-value'); if (v) v.textContent = State.fontSize + 'px';
}
window.changeFontSize = changeFontSize;

function notFound(msg) {
  return `<div class="empty-state"><div class="icon">⚠</div><div>${esc(msg)}</div>
    <button class="back-btn center" onclick="navigate('#/')">← 返回书架</button></div>`;
}

/* ══════════════════ 引文章节匹配 ══════════════════ */
// 在 chapters 中定位包含该 registry fragment 文本的章节（取前15字匹配）
function findChapterForFragment(frag, chapters) {
  if (!frag || !frag.text || frag.text.length < 8) return null;
  // 去标点后取前15字作为匹配键，避免标点差异导致失配
  const strip = s => s.replace(/[，。、：；！？「」『』〔〕…—　\s]/g, '');
  const needle = strip(frag.text).slice(0, 15);
  if (!needle) return null;
  for (const ch of (chapters || [])) {
    for (const fr of (ch.fragments || [])) {
      if (fr.text && strip(fr.text).includes(needle)) return ch;
    }
    if (ch.content && strip(ch.content).includes(needle)) return ch;
  }
  return null;
}

/* ══════════════════ 引文全览页 ══════════════════ */
function renderCitations() {
  const { registry } = State;
  if (!registry) { el('app').innerHTML = notFound('书目未加载'); return; }

  const categories = registry.categories || [];
  const allBooks = registry.books || [];

  let totalFrags = 0;
  const citGroups = [];

  categories.forEach(cat => {
    const fragItems = [];
    allBooks.filter(b => b.category === cat.id).forEach(b => {
      (b.fragments || []).forEach((f, i) => {
        if (!f.text || f.text.length < 5 || f.text.includes('待从维基') || f.text.includes('仓库已有')) return;
        fragItems.push({ bookId: b.id, bookTitle: b.title, frag: f, fragIdx: i });
        totalFrags++;
      });
    });
    if (fragItems.length) citGroups.push({ cat, fragItems });
  });

  const booksWithFrags = allBooks.filter(b =>
    (b.fragments || []).some(f => f.text && f.text.length >= 5 && !f.text.includes('待从维基') && !f.text.includes('仓库已有'))
  ).length;

  const currentCat = State._citCat || '';
  const catChips = citGroups.map(({ cat }) =>
    `<button class="cit-chip${currentCat === cat.id ? ' active' : ''}" data-cat="${cat.id}" onclick="setCitCat(this,'${cat.id}')">${cat.icon} ${esc(cat.label)}</button>`
  ).join('');

  el('app').innerHTML = `
    <div class="citations-page">
      <div class="book-nav-bar">
        <button class="back-btn" onclick="navigate('#/')">← 书架</button>
        <span class="nav-title">引文全览</span>
      </div>
      <div class="citations-header">
        <div class="citations-title">司南·引文索引</div>
        <div class="citations-meta">共 ${totalFrags} 条已验证引文，源自 ${booksWithFrags} 部典籍</div>
        <div class="citations-desc">以下为司南 App 各项判断所引用的古籍原文，经逐条核实后收录。点击引文可进入对应章节阅读器。</div>
      </div>
      <div class="cit-search-bar">
        <input class="cit-search-input" id="cit-q" type="search" placeholder="搜索引文正文、书名、出处…"
               oninput="filterCitations(this.value)" autocomplete="off" spellcheck="false">
        <div class="cit-filter-chips">
          <button class="cit-chip${!currentCat ? ' active' : ''}" data-cat="" onclick="setCitCat(this,'')">全部</button>
          ${catChips}
        </div>
      </div>
      <div class="cit-count-bar" id="cit-count">共 ${totalFrags} 条</div>
      ${citGroups.map(({ cat, fragItems }) => `
        <div class="cit-section" data-cat="${cat.id}" ${currentCat && currentCat !== cat.id ? 'style="display:none"' : ''}>
          <div class="section-title">${cat.icon} ${esc(cat.label)}</div>
          <div class="cit-list">
            ${fragItems.map(({ bookId, bookTitle, frag, fragIdx }) => {
              const searchText = normalizeHan((bookTitle + ' ' + (frag.ref || '') + ' ' + frag.text).toLowerCase());
              return `
            <div class="cit-frag" data-search="${esc(searchText)}"
                 onclick="navigate('#/read/${bookId}/fragment-${fragIdx}')">
              <div class="cit-book-label" onclick="event.stopPropagation();navigate('#/book/${bookId}')">${esc(bookTitle)}</div>
              <div class="cit-ref">【${esc(frag.ref)}】</div>
              <div class="cit-text">${esc(frag.text.length > 120 ? frag.text.slice(0, 117) + '…' : frag.text)}</div>
              <div class="cit-src">${esc(frag.source)}</div>
            </div>`;
            }).join('')}
          </div>
          <div class="cit-no-result" style="display:none">此分类无匹配引文</div>
        </div>`).join('')}
      <div class="cit-global-no-result" id="cit-no-result" style="display:none">无匹配引文</div>
      <div class="license-footer">如发现原文或出处有误，欢迎反馈。</div>
    </div>`;

  const qEl = el('cit-q');
  if (qEl && currentCat) filterCitations('');
  if (qEl) setTimeout(() => qEl.focus(), 120);
}

window.filterCitations = function(rawQ) {
  const qNorm = normalizeHan((rawQ || '').trim().toLowerCase());
  const catFilter = State._citCat || '';
  const sections = document.querySelectorAll('.cit-section');
  let totalVisible = 0, totalAll = 0;

  sections.forEach(sec => {
    const catMatch = !catFilter || sec.dataset.cat === catFilter;
    if (!catMatch) { sec.style.display = 'none'; return; }
    sec.style.display = '';
    const frags = sec.querySelectorAll('.cit-frag');
    let secVisible = 0;
    frags.forEach(f => {
      const match = !qNorm || (f.dataset.search || '').includes(qNorm);
      f.style.display = match ? '' : 'none';
      if (match) secVisible++;
      totalAll++;
    });
    totalVisible += secVisible;
    const noResult = sec.querySelector('.cit-no-result');
    if (noResult) noResult.style.display = secVisible === 0 ? '' : 'none';
  });

  const countEl = el('cit-count');
  if (countEl) countEl.textContent = (qNorm || catFilter) ? `显示 ${totalVisible}/${totalAll} 条` : `共 ${totalAll} 条`;
  const globalNo = el('cit-no-result');
  if (globalNo) globalNo.style.display = totalVisible === 0 ? '' : 'none';
};

window.setCitCat = function(btn, catId) {
  State._citCat = catId;
  document.querySelectorAll('.cit-chip').forEach(c => c.classList.toggle('active', c.dataset.cat === catId));
  filterCitations(el('cit-q') ? el('cit-q').value : '');
};

/* ══════════════════ 书签管理页 #/marks ══════════════════ */
/* ══════════════════ 按物象 / 方位查原句 ══════════════════
   路由 #/find/<物象|->/<方位|->。索引 data/lookup.json 只有句址，原文与译文按需读 annotated。
   只匹配原文里出现的字，不做推算（选「坎」不会带出只写「北」的句子）。 */
const FIND_GROUPS = [
  ['obj', '住宅', ['门', '灶', '床', '井', '厕', '屋', '厅', '卧房', '楼', '窗', '天井', '墙', '仓', '碓磨', '畜栏']],
  ['obj', '周围', ['路', '桥', '树', '水', '池', '山', '坟', '庙', '塔']],
  ['obj', '地形术语', ['龙', '穴', '砂', '向', '明堂', '水口']],
  ['dir', '方向', ['东', '南', '西', '北', '东南', '东北', '西南', '西北', '中', '左', '右', '前', '后']],
  ['dir', '八卦', ['乾', '坎', '艮', '震', '巽', '离', '坤', '兑']],
  ['dir', '干支山向', ['壬', '子', '癸', '丑', '寅', '甲', '卯', '乙', '辰', '巳', '丙', '午', '丁', '未', '申', '庚', '酉', '辛', '戌', '亥']],
];
const FIND_EN = {
  '住宅': 'House', '周围': 'Surroundings', '地形术语': 'Landform terms', '八卦': 'Trigrams', '干支山向': 'Stems & branches', '方向': 'Directions',
  '门': 'door', '灶': 'stove', '床': 'bed', '井': 'well', '厕': 'privy', '屋': 'house', '厅': 'hall', '卧房': 'bedroom', '楼': 'storey', '窗': 'window',
  '天井': 'courtyard', '墙': 'wall', '仓': 'granary', '碓磨': 'mill', '畜栏': 'livestock pen', '路': 'road', '桥': 'bridge', '树': 'tree', '水': 'water',
  '池': 'pond', '山': 'hill', '坟': 'grave', '庙': 'temple', '塔': 'pagoda', '龙': 'dragon vein', '穴': 'site', '砂': 'flanking hills', '向': 'facing',
  '明堂': 'bright hall', '水口': 'water mouth', '东': 'east', '南': 'south', '西': 'west', '北': 'north', '东南': 'SE', '东北': 'NE', '西南': 'SW', '西北': 'NW',
  '中': 'centre', '左': 'left', '右': 'right', '前': 'front', '后': 'back',
};
async function loadLookup() {
  if (!State.lookupP) State.lookupP = fetch('./data/lookup.json').then(r => { if (!r.ok) throw new Error('lookup ' + r.status); return r.json(); })
    .catch(e => { State.lookupP = null; throw e; });
  return State.lookupP;
}
// 古书讲方向多用卦名：东南写作「巽」。选方向时把同一方位的卦也算上，并在页面写明。
const DIR_GUA = { '东': '震', '南': '离', '西': '兑', '北': '坎', '东南': '巽', '东北': '艮', '西南': '坤', '西北': '乾' };
const GUA_DIR = Object.fromEntries(Object.entries(DIR_GUA).map(([d, g]) => [g, d]));
function dirHits(idx, dir) {
  const a = idx.dir[dir] || {}, b = DIR_GUA[dir] ? idx.dir[DIR_GUA[dir]] || {} : {}, out = {};
  idx.books.forEach(bk => {
    const extra = b[bk.id] || [], own = a[bk.id] || [];
    if (own.length || extra.length) out[bk.id] = [...new Set(own.concat(extra))];
  });
  return out;
}
function findRefs(idx, objs, dir) {
  const lists = objs.map(o => idx.obj[o] || {}).concat(dir ? [dirHits(idx, dir)] : []);
  return idx.books.map(bk => {
    let refs = lists[0][bk.id] || [];
    lists.slice(1).forEach(l => { const set = new Set(l[bk.id] || []); refs = refs.filter(x => set.has(x)); });
    return { book: bk, refs };
  }).filter(x => x.refs.length).sort((x, y) => y.refs.length - x.refs.length);
}
// 同时选了两个词：两者在原文里离得近的排前；只选方位：直接讲这个向、方、门的排前。其余按书里的顺序。
const OBJ_CHARS = {'门': '门户', '灶': '灶竈厨', '床': '床牀榻', '井': '井', '厕': '厕圊坑', '路': '路道街巷径', '桥': '桥', '树': '树木林竹槐柳桑榆杏桃枣松柏', '水': '水', '池': '池塘', '山': '山峰', '坟': '坟墓冢', '庙': '庙寺观祠坛', '塔': '塔', '墙': '墙垣壁篱', '屋': '屋房宅舍', '厅': '厅堂', '卧房': '房卧室', '楼': '楼阁', '窗': '窗牖', '仓': '仓库', '碓磨': '碓磨碾', '畜栏': '牛马猪羊鸡栏'};
function rankRefs(rows, objs, dir) {
  const pos = (t, chars) => { const out = []; for (let i = 0; i < t.length; i++) if (chars.includes(t[i])) out.push(i); return out; };
  const dirOf = t => { const g = DIR_GUA[dir], out = []; for (let i = t.indexOf(dir); i >= 0; i = t.indexOf(dir, i + 1)) out.push(i); return g ? out.concat(pos(t, g)) : out; };
  const say = dir && new RegExp(`(?:${dir}${DIR_GUA[dir] ? '|' + DIR_GUA[dir] : ''})(?:[山向方位宫门宅地]|[一-龥]向)`);
  const score = s => {
    const t = normalizeHan(s.orig || '');
    const sets = objs.map(o => pos(t, OBJ_CHARS[o] || o)).concat(dir ? [dirOf(t)] : []);
    if (sets.length > 1) {   // 各词到第一个词的最近距离之和；译文还没把握的放最后
      const near = (a, b) => { let m = 99; a.forEach(x => b.forEach(y => { m = Math.min(m, Math.abs(x - y)); })); return m; };
      return sets.slice(1).reduce((n, b) => n + near(sets[0], b), 0) + (isUnsure(s) ? 1000 : 0);
    }
    return dir ? (say.test(t) ? 0 : 1) : 0;
  };
  return rows.map((r, n) => ({ r, n, k: score(r.s) })).sort((a, b) => a.k - b.k || a.n - b.n).map(x => x.r);
}
// 在原文里标出命中的字
function markHits(orig, objs, dir) {
  const t = normalizeHan(orig); if (t.length !== orig.length) return esc(orig);
  const on = new Array(orig.length).fill(false);
  objs.forEach(o => { const cs = OBJ_CHARS[o] || o; for (let i = 0; i < t.length; i++) if (cs.includes(t[i])) on[i] = true; });
  if (dir) [dir, DIR_GUA[dir]].filter(Boolean).forEach(w => { for (let i = t.indexOf(w); i >= 0; i = t.indexOf(w, i + 1)) for (let k = 0; k < w.length; k++) on[i + k] = true; });
  let h = ''; for (let i = 0; i < orig.length; i++) { if (on[i] && !on[i - 1]) h += '<b class="hit">'; h += esc(orig[i]); if (on[i] && !on[i + 1]) h += '</b>'; }
  return h;
}
async function renderFind(rawObj, rawDir, renderToken) {
  const en = isEN();
  const dec = x => { try { return x && x !== '-' ? decodeURIComponent(x) : ''; } catch { return ''; } };
  let idx;
  try { idx = await loadLookup(); } catch {
    if (renderToken !== State._renderToken) return;
    el('app').innerHTML = `<div class="empty-state"><div>${en ? 'The index could not be loaded.' : '索引没有加载成功，请检查网络后重试。'}</div></div>`; return;
  }
  if (renderToken !== State._renderToken) return;
  const objs = dec(rawObj).split('+').filter(o => idx.obj[o]).slice(0, 2), obj = objs.join('+'), dir = idx.dir[dec(rawDir)] ? dec(rawDir) : '';
  const sum = t => Object.values(t || {}).reduce((n, r) => n + r.length, 0);
  const chip = (field, k) => {
    const on = field === 'obj' ? objs.includes(k) : k === dir, n = sum(field === 'dir' ? dirHits(idx, k) : idx[field][k]);
    const o = field === 'obj' ? (on ? objs.filter(x => x !== k) : objs.slice(-1).concat(k)).join('+') : obj, d = field === 'dir' ? (on ? '' : k) : dir;
    return n ? `<button class="filter-chip find-chip ${on ? 'active' : ''}" type="button" aria-pressed="${on}" data-go="#/find/${encodeURIComponent(o || '-')}/${encodeURIComponent(d || '-')}">${esc(k)}${en ? (FIND_EN[k] ? ` <small>${esc(FIND_EN[k])}</small>` : '') : field === 'dir' && GUA_DIR[k] ? ` <small>${GUA_DIR[k]}</small>` : ''}</button>` : '';
  };
  const groups = FIND_GROUPS.map(([f, name, ks]) => {
    const chips = ks.map(k => chip(f, k)).join('');
    return chips ? `<div class="find-group"><span class="find-label">${esc(en ? FIND_EN[name] : name)}</span><div class="find-chips">${chips}</div></div>` : '';
  }).join('');
  const res = obj || dir ? findRefs(idx, objs, dir) : [];
  const total = res.reduce((n, x) => n + x.refs.length, 0);
  const words = objs.concat(dir || []), picked = words.map(x => en ? `${x}${FIND_EN[x] ? ' ' + FIND_EN[x] : ''}` : `「${x}」`).join(en ? ' + ' : '和');
  const bookName = t => en && TITLE_EN[t] ? `${TITLE_EN[t][0]} ${t}` : `《${t}》`;
  const names = idx.books.map(b => bookName(b.title)).join(en ? ', ' : '');
  let enHits = new Set();
  if (en && res.length) { await Promise.all(res.map(x => x.book.id).filter(b => EN_BOOKS.some(e => e[0] === b)).map(async b => { const tr = await loadTranslation(b); if (tr) Object.keys(tr.idx).forEach(k => enHits.add(b + '|' + k)); })); if (renderToken !== State._renderToken) return; }
  const enCount = res.reduce((n, x) => n + x.refs.filter(k => enHits.has(x.book.id + '|' + k)).length, 0);
  const head = !(obj || dir)
    ? `<p class="find-note">${en ? 'Pick up to two objects and one direction.' : '可以选一两样东西，再加一个方位。'}<br>${en ? 'Books covered: ' : '目前收了'}${esc(names)}${en ? '' : '。'}</p>`
    : total ? `<p class="find-note">${en ? `${total} passages on ${esc(picked)} in ${res.length} books, matched by the characters in the original${DIR_GUA[dir] ? ` (the classics usually write ${esc(FIND_EN[dir] || dir)} as ${DIR_GUA[dir]})` : ''}. ${enCount ? `${enCount} of them have an English translation and come first.` : 'None of them has an English translation yet.'}` : `讲到${esc(picked)}的原句有 ${total} 条，出自 ${res.length} 部书。查的是已经译出的 ${idx.books.length} 部书，按原文里出现的字匹配${words.length > 1 ? '，几个字离得近的排在前面' : ''}${DIR_GUA[dir] ? `；${esc(dir)}在古书里多写作「${DIR_GUA[dir]}」，已一起列出` : ''}。`}</p>`
      : `<p class="find-note">${en ? `No passage mentions ${esc(picked)} together.` : `没有同时讲到${esc(picked)}的原句，可以点开上面去掉一个再查。`}</p>`;
  // 从「看上下文」返回：回到刚才那一条
  const back = State._findBack && State._findBack.hash === location.hash ? State._findBack : null; State._findBack = null;
  const keepScroll = State._findOpen ? window.scrollY : 0;
  const pickerOpen = !(obj || dir) || window.innerWidth >= 900 || (State._findPick && !back);
  el('app').innerHTML = `<div class="find-page">
    <button class="back-btn" onclick="navigate('#/', 'back')">← ${en ? 'Library' : '书架'}</button>
    <h1 class="find-title">${en ? 'Find passages' : '按东西、方位查原句'}</h1>
    <details class="find-picker" ${pickerOpen ? 'open' : ''}>
      <summary>${obj || dir ? (en ? `Selected: ${esc(picked)} · change` : `已选${esc(words.map(x => `「${x}」`).join(''))} · 改选${!dir ? '，或再加一个方位' : !obj ? '，或再加一样东西' : ''}`) : (en ? 'Choose' : '选东西或方位')}</summary>
      ${groups}${total && window.innerWidth < 900 ? `<button type="button" class="find-show" id="find-show">${en ? `Show ${total} passages` : `看这 ${total} 条原句`}</button>` : ''}</details>${head}
    ${res.length > 1 ? `<div class="find-jump">${res.map((x, i) => `<button type="button" class="filter-chip" data-jump="${i}">${esc(bookName(x.book.title))} ${x.refs.length}</button>`).join('')}</div>` : ''}
    <div id="find-results">${res.map((x, i) => `<details class="find-book" data-k="${i}" ${(back ? back.open.includes(i) : i < 2) ? 'open' : ''}>
      <summary>${esc(bookName(x.book.title))}<span>${esc(x.book.dynasty)} · ${x.refs.length}${en ? '' : ' 条'}</span></summary><div class="find-list"></div></details>`).join('')}</div>
  </div>`;
  window.scrollTo(0, keepScroll); State._findOpen = true;
  State._cleanups.push(() => { if (getRoute().page !== 'find') State._findOpen = false; });
  qsa('.find-chip').forEach(b => b.addEventListener('click', () => { State._findPick = true; location.hash = b.dataset.go; }));
  const show = el('find-show'); if (show) show.addEventListener('click', () => { State._findPick = false; el('app').querySelector('.find-picker').open = false; window.scrollTo({ top: 0, behavior: 'instant' }); });
  qsa('[data-jump]').forEach(b => b.addEventListener('click', () => { const d = el('app').querySelector(`.find-book[data-k="${b.dataset.jump}"]`); d.open = true; d.scrollIntoView({ behavior: 'instant', block: 'start' }); }));
  const fill = async (d, upto) => {
    const x = res[+d.dataset.k], box = d.querySelector('.find-list');
    const ann = await loadAnnotated(x.book.id);
    if (renderToken !== State._renderToken) return;
    if (!ann) { box.innerHTML = `<p class="find-note">${en ? 'Could not load this book.' : '这部书没有加载成功，收起再展开可以重试。'}</p>`; return; }
    if (en) await prepareEnCaptions(x.book.id);
    if (renderToken !== State._renderToken) return;
    const chs = new Map(ann.chapters.map(c => [c.id, { label: c.label, by: new Map(c.sentences.map((s, n) => [String(typeof s.i === 'number' ? s.i : n), s])) }]));
    const rows = rankRefs(x.refs.map(ref => {
      const cut = ref.lastIndexOf('/'), ch = ref.slice(0, cut), i = ref.slice(cut + 1), c = chs.get(ch);
      return { ref, ch, i, c, s: c && c.by.get(i) };
    }).filter(r => r.s), objs, dir);
    if (en) rows.sort((a, b) => enHits.has(x.book.id + '|' + b.ref) - enHits.has(x.book.id + '|' + a.ref));
    d.dataset.upto = upto;
    box.innerHTML = rows.slice(0, upto).map(({ ref, ch, i, c, s }) => {
      const cap = en ? State.enCaptions[ref] : null;
      return `<div class="find-item"><div class="asent-orig">${markHits(s.orig, objs, dir)}</div>
        ${en ? (cap && cap.en ? `<div class="asent-en">${esc(cap.en)}</div>` : '') : `<div class="asent-bai">${esc(s.bai)}</div>`}
        ${isUnsure(s) ? `<div class="find-unsure">${en ? 'Modern rendering still being checked.' : '白话仍待核对，请以原文为准。'}</div>` : ''}
        ${s.note ? `<div class="find-collation">${en ? 'Collation: ' : '校记：'}${esc(s.note)}</div>` : ''}
        ${glossHtml(s.gloss) ? `<details class="find-gloss"><summary>${en ? 'Notes (in Chinese)' : '字词解释'}</summary>${glossHtml(s.gloss)}</details>` : ''}
        <a class="find-src" data-ref="${esc(ref)}" href="#/read/${x.book.id}/${encodeURIComponent(ch)}/s${i}">${esc(c.label)} · ${en ? 'read in context' : '看上下文'} ›</a>
        <button class="find-copy" type="button" onclick="copyCitation('${esc(ch)}','${esc(i)}','${x.book.id}')">${en ? 'Copy' : '复制'}</button></div>`;
    }).join('') + (x.refs.length > upto ? `<button class="filter-chip find-more" type="button">${en ? 'Show more' : `继续显示（还有 ${x.refs.length - upto} 条）`}</button>` : '');
    const more = box.querySelector('.find-more'); if (more) more.addEventListener('click', () => fill(d, upto + 40));
    d.dataset.done = '1';
    box.querySelectorAll('.find-src').forEach(a => a.addEventListener('click', () => {
      const books = [...qsa('.find-book')];
      State._findBack = { hash: location.hash, ref: a.dataset.ref, top: a.getBoundingClientRect().top, open: books.filter(b => b.open).map(b => +b.dataset.k), upto: Object.fromEntries(books.map(b => [b.dataset.k, +b.dataset.upto || 20])) };
    }));
  };
  const fills = [];
  qsa('.find-book').forEach(d => {
    d.addEventListener('toggle', () => { if (d.open && !d.dataset.done) fill(d, 20); });
    if (d.open) fills.push(fill(d, back ? back.upto[d.dataset.k] || 20 : 20));
  });
  if (back) Promise.all(fills).then(() => {
    const a = [...qsa('.find-src')].find(n => n.dataset.ref === back.ref);
    if (!a || renderToken !== State._renderToken) return;
    window.scrollTo({ top: window.scrollY + a.getBoundingClientRect().top - back.top, behavior: 'instant' });
    a.closest('.find-item').classList.add('asent-here');
  });
}

function renderMarks() {
  const marks = State.marks;

  function itemHtml(m, i) {
    return `<div class="marks-mgr-item" id="marks-mgr-${i}">
      <button class="marks-mgr-jump" onclick="navigate('#/read/${m.bookId}/${encodeURIComponent(m.chapterId)}')" title="跳至章节">
        <span class="marks-mgr-book">${esc(m.bookTitle)}</span>
        <span class="marks-mgr-ch">${esc(m.label)}</span>
      </button>
      <button class="marks-mgr-del" onclick="deleteMark(${i})" title="删除此书签">✕</button>
    </div>`;
  }

  const listHtml = marks.length
    ? marks.map((m, i) => itemHtml(m, i)).join('')
    : `<div class="marks-mgr-empty">暂无收藏。阅读章节时点击 ☆ 收藏。</div>`;

  // 阅读历史区块
  const readBooks = Object.entries(State.readChapters)
    .filter(([, arr]) => arr && arr.length > 0)
    .sort((a, b) => b[1].length - a[1].length);
  const readTotal = readBooks.reduce((s, [, arr]) => s + arr.length, 0);
  const readHistoryHtml = `
    <div class="read-history-section">
      <div class="marks-mgr-header">
        <span class="marks-mgr-count">${readTotal ? `阅读历史 · ${readBooks.length} 部 · ${readTotal} 章` : '阅读历史为空'}</span>
        ${readTotal ? `<button class="marks-mgr-clear-btn" onclick="clearReadHistory()">清空历史</button>` : ''}
      </div>
      ${readBooks.length ? `<div class="marks-mgr-list">${readBooks.map(([bookId, chIds]) => {
        const bk = findBook(bookId);
        if (!bk) return '';
        return `<div class="read-history-item" onclick="navigate('#/book/${bookId}')">
          <div class="read-history-info">
            <div class="read-history-book">${esc(bk.title)}</div>
            <div class="read-history-ch">已读 ${chIds.length}${bk.chapterCount ? '/' + bk.chapterCount : ''} 章</div>
          </div>
          <div class="read-history-arrow">›</div>
        </div>`;
      }).join('')}</div>`
      : `<div class="marks-mgr-empty">尚无阅读历史。阅读章节超过 85% 自动记录。</div>`}
    </div>`;

  el('app').innerHTML = `
    <div class="marks-page">
      <div class="book-nav-bar">
        <button class="back-btn" onclick="navigate('#/')">← 书架</button>
        <span class="nav-title">书签管理</span>
      </div>
      <div class="marks-mgr-header">
        <span class="marks-mgr-count">${marks.length ? `共 ${marks.length} 条书签` : '书签为空'}</span>
        <div class="marks-mgr-actions">
          ${marks.length ? `<button class="marks-mgr-export-btn" onclick="exportMarks()">↓ 导出</button>` : ''}
          ${marks.length ? `<button class="marks-mgr-clear-btn" onclick="clearAllMarks()">清空全部</button>` : ''}
        </div>
      </div>
      <div class="marks-mgr-list" id="marks-mgr-list">
        ${listHtml}
      </div>
      ${readHistoryHtml}
    </div>`;
}

window.deleteMark = function(idx) {
  State.marks.splice(idx, 1);
  localStorage.setItem(LS.marks, JSON.stringify(State.marks.slice(0, 60)));
  renderMarks();
  showToast('已删除书签');
};

window.clearAllMarks = function() {
  if (!State.marks.length) return;
  if (!confirm(`确认删除全部 ${State.marks.length} 条书签？`)) return;
  State.marks = [];
  localStorage.setItem(LS.marks, JSON.stringify([]));
  renderMarks();
  showToast('已清空全部书签');
};

window.clearReadHistory = function() {
  const total = Object.values(State.readChapters).reduce((s, arr) => s + arr.length, 0);
  if (!total) { showToast('暂无阅读历史'); return; }
  if (!confirm('确认清空全部阅读历史（共 ' + total + ' 章）？')) return;
  State.readChapters = {};
  localStorage.removeItem(LS.readChapters);
  renderMarks();
  showToast('已清空阅读历史');
};
