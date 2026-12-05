// 构建脚本：把静态数据 + markdown 正文预渲染成纯静态站点（site/ 目录）。
// 渲染发生在构建期，生成的页面零 JS 框架、零外部 CDN，正文/高亮/目录全部是成品 HTML。
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, 'site');

// markdown-it（仅构建期使用）：官方 UMD 单文件已 vendor 化，clone 后无需 npm 安装。
// UMD 在 CommonJS 环境把构造函数挂到 module.exports，import() 取 .default 即可。
const MarkdownIt = (await import('./vendor/markdown-it.min.js')).default;

// highlight.js（仅构建期使用）
const hljs = (await import('./vendor/highlight.min.js', { assert: { type: undefined } }).catch(() => null))?.default
  || (() => { try { return require('./vendor/highlight.min.js'); } catch (_) { return null; } })();

// --- 读取站点数据 ---
// site-data.js 是唯一数据源，纯数据 ESM 模块（无 DOM / 网络依赖）。
// 项目未配置 package.json，.js 默认按 CommonJS 解析，因此不能直接 import；
// 这里去掉 export 关键字后在隔离上下文中求值，最后一行取回对象。
function loadData() {
  const code = fs.readFileSync(path.join(__dirname, 'site-data.js'), 'utf8')
    .replace(/\bexport\s+const\s+STATIC_DATA\b/, 'const STATIC_DATA');
  const sandbox = {};
  vm.createContext(sandbox);
  const data = vm.runInContext(code + '\n;STATIC_DATA', sandbox);
  // 文章优先取自 posts/*.md；目录不存在或为空时回退到 site-data.js 里的 posts
  const fromDisk = loadPosts();
  if (fromDisk && fromDisk.length) data.posts = fromDisk;
  return data;
}

// --- posts/*.md：一篇一个文件，文件名即 slug ---
const POSTS_DIR = path.join(__dirname, 'posts');
const DEFAULT_AUTHOR = 'Rowan';

// 极简 frontmatter：只认 `key: value`，支持 [a, b] 数组、数字、去掉首尾引号。
// 不引第三方 YAML 依赖，避免构建期出现 npm install。
function parseFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  for (const rawLine of m[1].split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf(':');
    if (i <= 0) continue;
    const key = line.slice(0, i).trim();
    let val = line.slice(i + 1).trim();
    if (/^\[.*\]$/.test(val)) {
      val = val.slice(1, -1).split(',').map(v => v.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
    } else {
      val = val.replace(/^['"]|['"]$/g, '');
      if (/^\d+$/.test(val)) val = Number(val);
    }
    meta[key] = val;
  }
  return { meta, body: text.slice(m[0].length) };
}

// 按日期倒序（同日按文件名），保证构建结果稳定可复现
function loadPosts() {
  if (!fs.existsSync(POSTS_DIR)) return null;
  const files = fs.readdirSync(POSTS_DIR).filter(f => f.toLowerCase().endsWith('.md')).sort();
  if (!files.length) return null;
  const posts = [];
  for (const file of files) {
    const raw = fs.readFileSync(path.join(POSTS_DIR, file), 'utf8');
    const { meta, body } = parseFrontmatter(raw);
    const slug = meta.slug || file.replace(/\.md$/i, '');
    if (meta.draft === true || meta.draft === 'true') continue;
    posts.push({
      slug,
      title: meta.title || slug,
      summary: meta.summary || '',
      author: meta.author || DEFAULT_AUTHOR,
      publishedAt: meta.date || meta.publishedAt || '',
      views: Number(meta.views || 0),
      category: meta.category || '未分类',
      tags: Array.isArray(meta.tags) ? meta.tags : (meta.tags ? [meta.tags] : []),
      content: body.trim()
    });
  }
  posts.sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)) || a.slug.localeCompare(b.slug));
  return posts;
}

// --- markdown 渲染（markdown-it + highlight.js）---
const md = new MarkdownIt({
  html: false,
  linkify: true,
  typographer: true,
  highlight(str, lang) {
    if (lang && hljs && hljs.getLanguage && hljs.getLanguage(lang)) {
      try {
        const out = hljs.highlight(str, { language: lang, ignoreIllegals: true }).value;
        return `<div class="code-block" data-language="${escapeAttr(lang)}"><pre><code class="hljs">${out}</code></pre></div>`;
      } catch (_) {}
    }
    if (hljs) {
      try {
        const out = hljs.highlightAuto(str).value;
        return `<div class="code-block" data-language="text"><pre><code class="hljs">${out}</code></pre></div>`;
      } catch (_) {}
    }
    return `<div class="code-block" data-language="${escapeAttr(lang || 'text')}"><pre><code>${escapeHTML(str)}</code></pre></div>`;
  }
});

function escapeHTML(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function escapeAttr(s) {
  return escapeHTML(s).replace(/"/g, '&#34;');
}

// 渲染 markdown，给标题注入锚点并收集目录
function renderContent(markdown) {
  let html = md.render(String(markdown || ''));
  const toc = [];
  let i = 0;
  html = html.replace(/<h([1-6])>([\s\S]*?)<\/h\1>/g, (m, level, inner) => {
    i++;
    const id = `md-heading-${i}`;
    const text = inner.replace(/<[^>]+>/g, '').trim();
    toc.push({ id, level: Number(level), text });
    return `<h${level} id="${id}">${inner}</h${level}>`;
  });
  return { html, toc };
}

// 内联图标
const ICON_TAG = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41 12 22l-9-9V3h10l7.59 7.59a2 2 0 0 1 0 2.82Z"/><circle cx="7.5" cy="7.5" r="1"/></svg>';
const ICON_SMILE = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01M15 9h.01"/></svg>';
const ICON_USER = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';
const ICON_EDIT = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
const ICON_FILES = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></svg>';
const ICON_LOGOUT = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/></svg>';
const ICON_LIST = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>';
const ICON_LINK = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07L11 4.9"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07L13 19.1"/></svg>';
const ICON_WEIBO = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9.4" cy="15.2" r="4.6" fill="currentColor"/><path d="M16.4 5.4c2.4.5 3.9 2.4 3.9 4.7M15.7 8.8c1.2.2 1.9 1.1 1.9 2.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const ICON_SHARE = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>';
const ICON_X = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M17.53 3H21l-7.19 8.21L22 21h-6.56l-4.28-5.6L6.2 21H2.73l7.51-8.58L2 3h6.56l4.03 5.33L17.53 3Zm-1.15 16h1.92L7.7 4.9H5.65L16.38 19Z"/></svg>';

// --- 工具 ---
function fmtDate(s) {
  const d = new Date(s);
  if (isNaN(d.getTime())) return String(s);
  return `${d.getFullYear()}年${String(d.getMonth() + 1).padStart(2, '0')}月${String(d.getDate()).padStart(2, '0')}日`;
}
function initial(name) {
  return escapeHTML(String(name || '?').trim().charAt(0) || '?');
}
// 头像底色统一为主题绿，不再按昵称 hash 取彩虹色
function avatarColor() {
  return '#00c16a';
}
function commentAvatar(name) {
  return `<div class="comment-avatar" style="background:${avatarColor(name)}">${initial(name)}</div>`;
}
function relativeTime(s) {
  const d = new Date(s);
  if (isNaN(d.getTime())) return String(s);
  const diff = Date.now() - d.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return '刚刚';
  if (mins < 60) return mins + '分钟前';
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return hrs + '小时前';
  const days = Math.floor(hrs / 24);
  if (days < 30) return days + '天前';
  return fmtDate(s);
}

// --- 评论（递归）---
function countComments(list) {
  return (list || []).reduce((n, c) => n + 1 + countComments(c.replies), 0);
}
function renderComment(c, depth = 0) {
  const replies = c.replies || [];
  return `<div class="comment-item">
    ${commentAvatar(c.authorName)}
    <div class="comment-main">
      <div class="comment-head">
        <span class="comment-author">${escapeHTML(c.authorName)}</span>
        <span class="comment-time">${relativeTime(c.createdAt)}</span>
      </div>
      <div class="comment-text">${escapeHTML(c.content)}</div>
      <div class="comment-actions">
        <button class="like-btn" data-likes="${c.likes || 0}"><span class="heart">♡</span> <span class="like-count">${c.likes || 0}</span></button>
        <button class="reply-btn">回复</button>
      </div>
      ${replies.length ? `<div class="replies">${replies.map(r => renderComment(r, depth + 1)).join('')}</div>` : ''}
    </div>
  </div>`;
}
// emoji 面板数据：分组展示，面板自身限高滚动，内容再多也不会溢出表单
const EMOJI_GROUPS = [
  { title: '笑脸表情', items: ['😀','😃','😄','😁','😆','😅','🤣','😂','🙂','🙃','😉','😊','😇','🥰','😍','🤩','😘','😋','😛','🤪','🤨','🧐','🤓','😎','🥳','😏','😒','😔','😢','😭','😤','😡','🤯','😱','🥺','😴','🤔','🤗','🤭','😬','🙄'] },
  { title: '手势与人', items: ['👍','👎','👏','🙌','🤝','👌','✌️','🤞','🤟','🤙','👊','✋','🙏','💪','👀','🫶','👋','🤌'] },
  { title: '情感与符号', items: ['❤️','🧡','💛','💚','💙','💜','💔','💯','✨','🌟','⭐','🔥','⚡','💥','✅','❌','❓','❗','💬','💡','🎉','🎊','🏆','🎯'] },
  { title: '物品与自然', items: ['☕','🍺','🍻','🍕','🍔','🎂','🐛','🐞','🌈','🌸','🍀','🌙','☀️','🚀','💻','📝','📚','🔧','🎁','🔍','🐱','🐶','🧩','🛠️'] }
];

// 评论表单：游客需填昵称/邮箱/网址(选填)，登录用户免填；支持 emoji 插入
function commentForm() {
  return `<div class="comment-form" data-comment-form>
    <div class="comment-form-avatar">${commentAvatar('访客')}</div>
    <div class="comment-form-main">
      <div class="comment-guest-fields" data-guest-fields>
        <div class="field-row">
          <input type="text" class="cf-input" data-cf-name placeholder="昵称 *" autocomplete="nickname" aria-label="昵称">
          <input type="email" class="cf-input" data-cf-email placeholder="邮箱 *" autocomplete="email" aria-label="邮箱">
          <input type="text" class="cf-input" data-cf-site placeholder="网址（选填）" autocomplete="url" aria-label="网址">
        </div>
      </div>
      <div class="comment-user-bar" data-user-bar hidden>
        ${ICON_USER} <span>以 <strong data-cf-username></strong> 身份发表</span>
        <button type="button" class="logout-link" data-logout>退出登录</button>
      </div>
      <div class="comment-editor">
        <textarea class="cf-textarea" data-cf-content placeholder="写下你的评论，支持 emoji..." rows="3"></textarea>
        <button type="button" class="emoji-toggle" data-emoji-toggle aria-label="插入 emoji">${ICON_SMILE}</button>
        <div class="emoji-panel" data-emoji-panel hidden>
          ${EMOJI_GROUPS.map(g => `<div class="emoji-group">
            <p class="emoji-group-title">${g.title}</p>
            <div class="emoji-grid">${g.items.map(e => `<button type="button" class="emoji-item" data-emoji="${e}" aria-label="插入 ${e}">${e}</button>`).join('')}</div>
          </div>`).join('')}
        </div>
      </div>
      <div class="comment-form-foot">
        <span class="comment-form-tip" data-cf-tip></span>
        <button type="button" class="btn-primary" data-cf-submit>发表评论</button>
      </div>
    </div>
  </div>`;
}
function renderComments(list, slug) {
  return `<section class="comments-section" data-comments-section data-slug="${escapeAttr(slug || '')}">
    <h2 class="section-title">评论 <span class="count-badge">共 ${countComments(list)} 条</span></h2>
    ${commentForm()}
    <div class="comment-list">${(list || []).map(c => renderComment(c)).join('')}</div>
  </section>`;
}

// --- Twikoo 评论（可选）---
// 读者只填昵称 + 邮箱（网址选填）即可评论，不需要任何账号。
// site-data.js 里 twikoo.envId 非空才启用；留空则回退到静态评论假数据。
// 延迟求值：data 在本文件靠后处才定义，模块级读取会触发 TDZ 错误。
const TWIKOO_CDN = 'https://cdn.jsdelivr.net/npm/twikoo@2.0.19/dist/twikoo.min.js';

function twikooConfig() {
  const t = (data && data.twikoo) || {};
  return t.envId ? t : null;
}
function hasTwikoo() { return !!twikooConfig(); }

function renderTwikoo(postOrPath, title = '评论') {
  const t = twikooConfig();
  // path 固定成 post-<slug> 或自定义页标识，换域名、改仓库名、从 /<repo>/ 子路径搬到根域名都不会丢评论
  const path = typeof postOrPath === 'string' ? postOrPath : 'post-' + (postOrPath.slug || '');
  const opts = {
    envId: t.envId,
    el: '#tcomment',
    path,
    lang: t.lang || 'zh-CN'
  };
  return `<section class="comments-section twikoo-section">
    <h2 class="section-title">${title}</h2>
    <div id="tcomment" class="twikoo-wrap"></div>
    <script src="${TWIKOO_CDN}"></script>
    <script>twikoo.init(${JSON.stringify(opts)});</script>
  </section>`;
}

// --- 页面骨架 ---
function layout(title, body, opts = {}) {
  const { active = '', detail = false, toc = [], auth = false, scripts = [], mainClass = '', dandelion = false } = opts;
  const nav = [
    ['index.html', '首页'],
    ['tags.html', '标签'],
    ['archives.html', '归档'],
    ['links.html', '友链'],
    ['about.html', '关于']
  ].map(([href, label]) => `<a href="${href}" class="nav-link${active === label ? ' active' : ''}">${label}</a>`).join('');
  // 未登录显示“登录”；登录后由 app.js 切换为头像 + hover 下拉菜单
  // 做静态站点暂时隐藏登录和下拉菜单
  const authBtn = `<a href="login.html" class="auth-btn" id="authBtn" title="登录 / 注册" style="display:none;">${ICON_USER}<span>登录</span></a>
    <div class="user-menu" id="userMenu" hidden style="display:none;">
      <button type="button" class="user-avatar" id="userAvatar" aria-haspopup="true" aria-label="用户菜单"></button>
      <div class="user-dropdown" role="menu">
        <div class="user-dropdown-head" id="userMenuName"></div>
        <a href="write.html" role="menuitem">${ICON_EDIT}<span>写文章</span></a>
        <a href="manage.html" role="menuitem">${ICON_FILES}<span>文章管理</span></a>
        <a href="profile.html" role="menuitem">${ICON_USER}<span>个人资料</span></a>
        <button type="button" role="menuitem" data-logout-menu>${ICON_LOGOUT}<span>退出登录</span></button>
      </div>
    </div>`;
  const menuBtn = `<button class="menu-toggle" aria-label="打开菜单" aria-expanded="false">
    <svg class="menu-icon-open" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
    <svg class="menu-icon-close" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
  </button>`;
  // 详情页移动端：右下角固定目录按钮 + 弹出目录列表
  const mobileTOC = (detail && toc.length) ? `
<button class="mobile-toc-btn" id="mobileTocBtn" aria-label="文章目录">
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1" fill="currentColor" stroke="none"/><circle cx="3.5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="3.5" cy="18" r="1" fill="currentColor" stroke="none"/></svg>
</button>
<div class="mobile-toc-modal" id="mobileTocModal">
  <div class="mobile-toc-panel">
    <div class="mobile-toc-head"><h3>文章目录</h3><button class="mobile-toc-close" id="mobileTocClose" aria-label="关闭">✕</button></div>
    ${tocListHTML(toc)}
  </div>
</div>` : '';
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHTML(title)} · Rowan</title>
<link rel="stylesheet" href="assets/style.css">
<link rel="stylesheet" href="assets/highlight.css">
</head>
<body>
${dandelion ? '<canvas class="dandelion-bg" id="dandelionBg" aria-hidden="true"></canvas>\n' : ''}<header class="site-header">
  <div class="wrap header-inner">
    <div class="brand-slot">
      <a class="logo" href="index.html"><span class="logo-mark">R</span> Rowan</a>${detail ? `
      <a class="header-author" href="about.html" aria-hidden="true" tabindex="-1"><span class="header-author-avatar">R</span><span class="header-author-name">Rowan</span></a>` : ''}
    </div>${detail ? `
    <div class="header-title" id="headerTitle" aria-hidden="true"><span class="header-title-text">${escapeHTML(title)}</span></div>` : ''}
    <nav class="nav" id="siteNav">${nav}</nav>
    ${menuBtn}
    <button class="theme-toggle" aria-label="切换主题">◐</button>
    ${authBtn}
  </div>
</header>
<main class="wrap ${mainClass || (auth ? 'auth-layout' : (detail ? 'detail-layout' : ''))}">${body}</main>
<footer class="site-footer"><div class="wrap">Power by - Rowan</div></footer>
${mobileTOC}
<button class="back-to-top" id="backToTop" aria-label="回到顶部" title="回到顶部">
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>
</button>
<script src="assets/api.js"></script>
<script src="assets/app.js"></script>
${dandelion ? '<script src="assets/dandelion.js"></script>\n' : ''}${scripts.map(src => `<script src="assets/${src}"></script>`).join("")}
</body>
</html>`;
}

// 文章底部分享条：复制链接、微博、X。链接在运行时由 app.js 拼上当前地址，
// 这样同一份 HTML 换域名、换仓库名都不用重建。
function shareBar(title) {
  return `<div class="share-bar" data-share-bar data-share-title="${escapeAttr(title)}">
      <span class="share-bar-label">分享这篇文章</span>
      <button type="button" class="share-btn" data-share-copy>${ICON_LINK}<span>复制链接</span></button>
      <a class="share-btn" data-share-weibo href="#" target="_blank" rel="noopener">${ICON_WEIBO}<span>微博</span></a>
      <a class="share-btn" data-share-x href="#" target="_blank" rel="noopener">${ICON_X}<span>X</span></a>
      <button type="button" class="share-btn" data-share-native hidden>${ICON_SHARE}<span>系统分享</span></button>
    </div>`;
}

function postCard(p) {
  // 布局：左侧 标题 / 作者·日期·浏览量 / 两行摘要 / 标签行，右侧文章图垂直居中
  const summary = String(p.summary || '');
  const tags = (p.tags || []).map(t => {
    const tag = (data.tags || []).find(x => x.name === t);
    const slug = tag ? tag.slug : tagSlug(t);
    return `<a class="post-tag" href="tag-${escapeAttr(slug)}.html" title="查看标签 ${escapeAttr(t)}">${ICON_TAG}${escapeHTML(t)}</a>`;
  }).join('');
  return `<article class="post-card">
    <div class="post-card-link">
      <div class="post-card-body">
        <h2><a href="post-${p.slug}.html">${escapeHTML(p.title)}</a></h2>
        <div class="post-meta">
          <span>${escapeHTML(p.author || 'Rowan')}</span>
          <span class="dot">·</span>
          <span>${fmtDate(p.publishedAt)}</span>
          <span class="dot">·</span>
          <span>${p.views || 0} 阅读</span>
        </div>
        <p class="post-summary" title="${escapeAttr(summary)}">${escapeHTML(summary)}</p>
        ${tags ? `<div class="post-tags">${tags}</div>` : ''}
      </div>
      <a class="post-thumb" href="post-${p.slug}.html" style="background:var(--brand-grad)"><span>${initial(p.title)}</span></a>
    </div>
  </article>`;
}

// 作者卡：取 markdown 里第一句正文作为纯文字简介（去掉标题/列表/加粗等标记）
function plainBio(markdown) {
  const lines = String(markdown || '').split('\n');
  for (const line of lines) {
    const text = line.trim();
    if (!text || /^#{1,6}\s/.test(text) || /^[-*]\s/.test(text) || /^\d+\.\s/.test(text) || /^>\s/.test(text)) continue;
    return text
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/<[^>]+>/g, '')
      .trim();
  }
  return '探索技术边界，记录成长点滴。';
}

// 从 aboutMe 文本中提取 GitHub / 邮箱，生成横向图标按钮（无文字）
function authorContacts(data) {
  const text = String(data.aboutMe || '');
  const gh = text.match(/github[：:]\s*([^\s，,]+)/i);
  const mail = text.match(/邮箱[：:]\s*([^\s，,]+)/);
 
  
  // 做静态站点，这里先写死，如果要做动态站点则删除这两行然后去掉底下两行的注释
  const github = 'github.com/romer12';
  const email = '2829393271@qq.com';
  // const github = gh ? gh[1] : 'github.com/example';
  // const email = mail ? mail[1] : 'hello@example.com';
  
  return {
    github: /^https?:\/\//i.test(github) ? github : `https://${github}`,
    email
  };
}

const ICON_GITHUB = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 .297a12 12 0 0 0-3.793 23.385c.6.111.82-.26.82-.577v-2.04c-3.338.724-4.042-1.61-4.042-1.61-.546-1.387-1.333-1.757-1.333-1.757-1.09-.745.083-.73.083-.73 1.205.084 1.84 1.237 1.84 1.237 1.07 1.835 2.807 1.305 3.492.998.108-.775.418-1.305.76-1.605-2.665-.304-5.466-1.332-5.466-5.93 0-1.31.469-2.38 1.236-3.22-.124-.303-.536-1.523.117-3.176 0 0 1.008-.322 3.3 1.23a11.5 11.5 0 0 1 6.003 0c2.29-1.552 3.296-1.23 3.296-1.23.655 1.653.243 2.873.12 3.176.77.84 1.234 1.91 1.234 3.22 0 4.61-2.807 5.624-5.482 5.921.43.372.823 1.102.823 2.222v3.293c0 .32.216.694.825.576A12.001 12.001 0 0 0 12 .297Z"/></svg>';
const ICON_MAIL = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/></svg>';

function authorCard(data) {
  const contacts = authorContacts(data);
  return `<div class="widget author-card box-shadow">
    <div class="author-avatar"><span>R</span></div>
    <h3>Rowan</h3>
    <p class="author-bio">${escapeHTML(plainBio(data.aboutMe))}</p>
    <div class="author-contacts">
      <a class="contact-icon" href="${escapeAttr(contacts.github)}" target="_blank" rel="noopener" title="GitHub" aria-label="GitHub">${ICON_GITHUB}</a>
      <a class="contact-icon" href="mailto:${escapeAttr(contacts.email)}" title="QQ邮箱" aria-label="QQ邮箱">${ICON_MAIL}</a>
    </div>
  </div>`;
}

// 侧栏：标签云（字号随文章数变化）+ 推荐文章（按阅读量排序）
function tagCloudWidget(data) {
  const tags = data.tags || [];
  if (!tags.length) return '';
  const counts = {};
  (data.posts || []).forEach(p => (p.tags || []).forEach(t => { counts[t] = (counts[t] || 0) + 1; }));
  return `<div class="widget tag-cloud-widget box-shadow">
    <h3>标签云</h3>
    <div class="tag-cloud">${tags.map(t => {
      const n = counts[t.name] || 0;
      const size = (0.78 + Math.min(n, 5) * 0.09).toFixed(2);
      return `<a class="tag-cloud-item" href="tag-${escapeAttr(t.slug)}.html" style="font-size:${size}rem" title="${n} 篇文章">${escapeHTML(t.name)}</a>`;
    }).join('')}</div>
  </div>`;
}

function recommendWidget(data) {
  const top = [...(data.posts || [])].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 5);
  if (!top.length) return '';
  return `<div class="widget recommend-widget box-shadow">
    <h3>推荐文章</h3>
    <div class="recommend-list">${top.map(p => `<a class="recommend-item" href="post-${p.slug}.html" title="${escapeAttr(p.title)}"><span class="recommend-title">${escapeHTML(p.title)}</span></a>`).join('')}</div>
  </div>`;
}

// 首页搜索卡片：客户端过滤文章列表，无需后端
const ICON_SEARCH = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>';
const ICON_ARROW_RIGHT = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>';
const ICON_ARROW_LEFT = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="m11 6-6 6 6 6"/></svg>';
function searchWidget() {
  return `<div class="widget search-widget box-shadow">
    <h3>搜索</h3>
    <div class="search-form">
      <input type="search" id="siteSearchInput" placeholder="搜索标题、摘要或标签..." autocomplete="off" aria-label="搜索文章">
      <button type="button" id="siteSearchBtn" aria-label="搜索">${ICON_SEARCH}</button>
    </div>
    <p class="search-tip" id="searchTip" hidden></p>
  </div>`;
}

// 目录列表：侧栏卡片与移动端弹窗共用。
// 指示条（阶梯细线 + 滑动色块）是空容器，尺寸与折线由 app.js 按行数与层级生成；
// li 上带 data-level，CSS 据此决定每一级走哪条竖线轨道。
function tocListHTML(toc) {
  const items = toc.map(t => `<li class="toc-level-${t.level}" data-level="${t.level}"><a href="#${t.id}" data-target="${t.id}">${escapeHTML(t.text)}</a></li>`).join('');
  return `<div class="toc-content">
      <div class="toc-indicator" aria-hidden="true"><div class="toc-indicator-line"></div><div class="toc-indicator-active"></div></div>
      <ul>${items}</ul>
    </div>`;
}

function tocWidget(toc) {
  if (!toc.length) return '';
  return `<nav class="widget toc-widget">
    <h3>${ICON_LIST}目录</h3>
    ${tocListHTML(toc)}
  </nav>`;
}

function sidebar(data, activeTOC = null, detail = false, showSearch = false) {
  // 首页/列表页：个人信息 →（首页搜索）→ 标签云 → 推荐文章；详情页：个人信息 → 目录
  const secondary = detail && activeTOC
    ? tocWidget(activeTOC)
    : `${tagCloudWidget(data)}${recommendWidget(data)}`;
  // 详情页不显示个人信息卡：只留目录，避免作者卡把目录挤到视口外
  return `<aside class="sidebar">
    ${detail ? '' : authorCard(data)}
    ${showSearch ? searchWidget() : ''}
    ${secondary}
  </aside>`;
}

// --- 生成各页面 ---
const data = loadData();
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
// 清理旧版分类页产物，避免残留造成混淆
// 标签页的清理放到 tagGroups 计算之后：新标签（文章里新出现的）也要算作有效，
// 否则本次刚生成的标签页会在下一次构建时被当成“过期文件”删掉。
for (const f of fs.readdirSync(OUT)) {
  if (/^categories\.html$|^category-.*\.html$/.test(f)) fs.unlinkSync(path.join(OUT, f));
}
// 文章页同理：删掉 / 改了名的 md，对应的 post-<slug>.html 不该留在产物里（post.html 是预览页，保留）
const validPostFiles = new Set(data.posts.map(p => `post-${p.slug}.html`));
for (const f of fs.readdirSync(OUT)) {
  if (/^post-.*\.html$/.test(f) && f !== 'post.html' && !validPostFiles.has(f)) fs.unlinkSync(path.join(OUT, f));
}

// 全站搜索索引：所有页面共用一份，搜索框首次输入时才懒加载（<script> 方式，file:// 下也能用）。
// 只放检索需要的字段，短键名压体积；正文不进来，避免几十篇文章就上百 KB。
const searchIndex = data.posts.map(p => ({
  s: p.slug,
  t: p.title,
  d: p.publishedAt || '',
  a: p.author || DEFAULT_AUTHOR,
  m: p.summary || '',
  g: p.tags || []
}));
fs.writeFileSync(path.join(OUT, 'search-index.js'), 'window.BLOG_SEARCH_INDEX=' + JSON.stringify(searchIndex) + ';\n');

// 首页分页：构建期按 PAGE_SIZE 切片，一页一个静态 HTML，翻页就是打开另一个文件。
// 第 1 页固定 index.html；第 N 页平铺成 page-N.html——不建子目录，
// 这样页面里的 assets/、post-*.html 等相对路径全部无需改写。
const PAGE_SIZE = 5;

function pagerHTML(current, total) {
  if (total <= 1) return '';
  const GAP = '…';
  const href = i => (i === 0 ? 'index.html' : `page-${i + 1}.html`);
  // 页码窗口：首末页固定显示，当前页左右各留一页，其余折叠成省略号
  const slots = [];
  for (let i = 0; i < total; i++) {
    if (i === 0 || i === total - 1 || Math.abs(i - current) <= 1) slots.push(i);
    else if (slots[slots.length - 1] !== GAP) slots.push(GAP);
  }
  const nums = slots.map(i => (i === GAP
    ? `<span class="pager-gap">${GAP}</span>`
    : `<a class="pager-num${i === current ? ' active' : ''}" href="${href(i)}"${i === current ? ' aria-current="page"' : ''}>${i + 1}</a>`)).join('');
  const prev = current > 0
    ? `<a class="pager-btn prev" href="${href(current - 1)}" rel="prev">${ICON_ARROW_LEFT}<span>上一页</span></a>`
    : `<span class="pager-btn prev disabled" aria-disabled="true">${ICON_ARROW_LEFT}<span>上一页</span></span>`;
  const next = current < total - 1
    ? `<a class="pager-btn next" href="${href(current + 1)}" rel="next"><span>下一页</span>${ICON_ARROW_RIGHT}</a>`
    : `<span class="pager-btn next disabled" aria-disabled="true"><span>下一页</span>${ICON_ARROW_RIGHT}</span>`;
  return `<nav class="pager" aria-label="分页导航">${prev}<div class="pager-nums">${nums}</div>${next}</nav>`;
}

const totalPages = Math.max(1, Math.ceil(data.posts.length / PAGE_SIZE));
for (let i = 0; i < totalPages; i++) {
  const pagePosts = data.posts.slice(i * PAGE_SIZE, (i + 1) * PAGE_SIZE);
  // 「共 N 篇」始终是总数，不是当前页条数；.section-count 由 app.js 在搜索时改写
  const homeBody = `<div class="content-col">
  <div class="section-head"><h2>最新文章${i ? ` <span class="section-page">第 ${i + 1} 页</span>` : ''}</h2><span class="section-count" data-total="${data.posts.length}">共 ${data.posts.length} 篇</span></div>
  <div class="post-list box-shadow">${pagePosts.map(postCard).join('')}</div>
  ${pagerHTML(i, totalPages)}
</div>
${sidebar(data, null, false, true)}`;
  fs.writeFileSync(
    path.join(OUT, i === 0 ? 'index.html' : `page-${i + 1}.html`),
    layout(i === 0 ? '首页' : `首页 · 第 ${i + 1} 页`, homeBody, { active: '首页', dandelion: true })
  );
}
// 删文章后总页数会变少，旧的 page-N.html 必须清掉，否则线上留下死链
const validPageFiles = new Set(Array.from({ length: totalPages }, (_, i) => (i === 0 ? 'index.html' : `page-${i + 1}.html`)));
for (const f of fs.readdirSync(OUT)) {
  if (/^page-\d+\.html$/.test(f) && !validPageFiles.has(f)) fs.unlinkSync(path.join(OUT, f));
}

// 详情页
let tocMap = {};
for (const p of data.posts) {
  const { html, toc } = renderContent(p.content);
  tocMap[p.slug] = toc;
  const comments = data.comments[p.slug] || [];
  // 文章末尾标签（与卡片标签同款，点击进入对应标签页）
  const detailTags = (p.tags || []).map(t => {
    const tag = (data.tags || []).find(x => x.name === t);
    const slug = tag ? tag.slug : tagSlug(t);
    return `<a class="post-tag" href="tag-${escapeAttr(slug)}.html" title="查看标签 ${escapeAttr(t)}">${ICON_TAG}${escapeHTML(t)}</a>`;
  }).join('');
  // 上一篇 / 下一篇（按文章列表顺序，首末篇只显示一侧）
  const idx = data.posts.findIndex(x => x.slug === p.slug);
  const prev = idx > 0 ? data.posts[idx - 1] : null;
  const next = idx >= 0 && idx < data.posts.length - 1 ? data.posts[idx + 1] : null;
  const postNav = (prev || next) ? `<nav class="post-nav">
    ${prev ? `<a class="post-nav-item prev" href="post-${escapeAttr(prev.slug)}.html"><span class="post-nav-label">${ICON_ARROW_LEFT}<span>上一篇</span></span><span class="post-nav-title">${escapeHTML(prev.title)}</span></a>` : '<span class="post-nav-item placeholder"></span>'}
    ${next ? `<a class="post-nav-item next" href="post-${escapeAttr(next.slug)}.html"><span class="post-nav-label"><span>下一篇</span>${ICON_ARROW_RIGHT}</span><span class="post-nav-title">${escapeHTML(next.title)}</span></a>` : '<span class="post-nav-item placeholder"></span>'}
  </nav>` : '';
  // 正文 / 上一篇下一篇 / 评论区 拆成独立容器，中间留出明显缝隙
  const body = `<div class="content-col detail-content">
    <article class="post-detail">
      <a href="index.html" class="back-link"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"></path><path d="m11 6-6 6 6 6"></path></svg><span>返回列表</span></a>
      <h1 class="post-title">${escapeHTML(p.title)}</h1>
      <div class="post-info">
        <span>${escapeHTML(p.author || 'Rowan')}</span><span class="dot">·</span>
        <span>${fmtDate(p.publishedAt)}</span><span class="dot">·</span>
        <span>${p.views || 0} 阅读</span>
      </div>
      ${p.summary ? `<p class="post-lead">${escapeHTML(p.summary)}</p>` : ''}
      <div class="post-content">${html}</div>
      ${detailTags ? `<div class="detail-tags">${detailTags}</div>` : ''}
      ${shareBar(p.title)}
    </article>
    ${postNav}
    <section class="comments-panel">
      ${hasTwikoo() ? renderTwikoo(p) : renderComments(comments, p.slug)}
    </section>
  </div>
  ${sidebar(data, toc, true)}`;
  fs.writeFileSync(path.join(OUT, `post-${p.slug}.html`), layout(p.title, body, { detail: true, toc }));
}

// 标签页（取代原分类页）
function tagSlug(name) {
  const found = (data.tags || []).find(t => t.name === name);
  if (found) return found.slug;
  const ascii = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  // 纯中文标签没有对应的 data.tags 条目时，用稳定 hash 生成 slug，避免出现空串
  return ascii || Array.from(String(name)).reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
}
// 收集所有标签及文章（以 data.tags 为顺序，补充文章里出现但 tags 未声明的）
const tagGroups = [];
for (const t of (data.tags || [])) {
  tagGroups.push({ name: t.name, slug: t.slug, posts: data.posts.filter(p => (p.tags || []).includes(t.name)) });
}
const declared = new Set((data.tags || []).map(t => t.name));
for (const name of new Set(data.posts.flatMap(p => p.tags || []))) {
  if (!declared.has(name)) tagGroups.push({ name, slug: tagSlug(name), posts: data.posts.filter(p => (p.tags || []).includes(name)) });
}
const tagBody = `<div class="content-col">
  <div class="page-head"><h1>标签</h1><p>按标签浏览文章</p></div>
  <div class="cat-grid">${tagGroups.map(g => `<section class="cat-group">
    <div class="cat-group-head">
      <h2>${ICON_TAG}${escapeHTML(g.name)} <span>${g.posts.length}</span></h2>
      <a class="cat-more" href="tag-${g.slug}.html" title="查看 ${escapeAttr(g.name)} 标签的全部文章">更多${ICON_ARROW_RIGHT}</a>
    </div>
    ${g.posts.map(p => `<a class="cat-post" href="post-${p.slug}.html">${escapeHTML(p.title)} <time>${fmtDate(p.publishedAt)}</time></a>`).join('')}
  </section>`).join('')}</div>
</div>${sidebar(data)}`;
fs.writeFileSync(path.join(OUT, 'tags.html'), layout('标签', tagBody, { active: '标签' }));

// 各标签的独立列表页（由标签卡片的“更多”或文章卡片标签进入）
// 标签页以 tagGroups 为准，删掉不再使用的旧标签页
const validTagFiles = new Set(tagGroups.map(g => `tag-${g.slug}.html`));
for (const f of fs.readdirSync(OUT)) {
  if (/^tag-.*\.html$/.test(f) && !validTagFiles.has(f)) fs.unlinkSync(path.join(OUT, f));
}
for (const g of tagGroups) {
  const listBody = `<div class="content-col">
    <div class="page-head">
      <a href="tags.html" class="back-link"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"></path><path d="m11 6-6 6 6 6"></path></svg><span>返回全部标签</span></a>
      <h1>${ICON_TAG} ${escapeHTML(g.name)}</h1>
      <p>共 ${g.posts.length} 篇文章</p>
    </div>
    <div class="post-list">${g.posts.map(postCard).join('')}</div>
  </div>${sidebar(data)}`;
  fs.writeFileSync(path.join(OUT, `tag-${g.slug}.html`), layout(`${g.name} 标签`, listBody, { active: '标签' }));
}

// 归档页
const byYear = {};
for (const p of data.posts) {
  const y = new Date(p.publishedAt).getFullYear();
  (byYear[y] ||= []).push(p);
}
const arcBody = `<div class="content-col">
  <div class="page-head"><h1>归档</h1><p>按时间回顾所有文章</p></div>
  <div class="timeline">
    ${Object.keys(byYear).sort((a, b) => b - a).map(y => `<section class="timeline-year">
      <h2>${y} <span>${byYear[y].length} 篇</span></h2>
      <div class="timeline-list">
        ${byYear[y].map(p => `<a class="timeline-entry" href="post-${p.slug}.html">
          <span class="timeline-node"></span>
          <time>${fmtDate(p.publishedAt)}</time>
          <span class="timeline-title">${escapeHTML(p.title)}</span>
        </a>`).join('')}
      </div>
    </section>`).join('')}
  </div>
</div>${sidebar(data)}`;
fs.writeFileSync(path.join(OUT, 'archives.html'), layout('归档', arcBody, { active: '归档' }));

// 友链页
const linksBody = `<div class="content-col">
  <div class="page-head"><h1>友链</h1><p>一些值得一看的站点</p></div>
  <div class="link-grid">${(data.links || []).map(l => `<a class="link-card" href="${escapeAttr(l.url)}" target="_blank" rel="noopener">
    <div class="link-logo">${initial(l.name)}</div>
    <h3>${escapeHTML(l.name)}</h3>
    <p>${escapeHTML(l.description || '')}</p>
  </a>`).join('')}</div>
</div>${sidebar(data)}`;
fs.writeFileSync(path.join(OUT, 'links.html'), layout('友链', linksBody, { active: '友链' }));

// 关于页
const aboutHTML = renderContent(data.aboutMe || '').html || '<p>正在完善介绍。</p>';
// 留言墙：配了 twikoo 就走真实留言（独立 path，与文章评论互不混在一起），否则回退静态假数据
const messageWall = hasTwikoo()
  ? renderTwikoo('page-about', '留言墙')
  : `<section class="comments-section">
    <h2 class="section-title">留言墙</h2>
    <div class="comment-list">${(data.messages || []).map(m => `<div class="comment-item">
      ${commentAvatar(m.authorName)}
      <div class="comment-main">
        <div class="comment-head"><span class="comment-author">${escapeHTML(m.authorName)}</span><span class="comment-time">${relativeTime(m.createdAt)}</span></div>
        <div class="comment-text">${escapeHTML(m.content)}</div>
      </div>
    </div>`).join('')}</div>
  </section>`;
const aboutBody = `<div class="content-col">
  <div class="page-head"><h1>关于</h1></div>
  <div class="post-content about-content">${aboutHTML}</div>
  ${messageWall}
</div>${sidebar(data)}`;
fs.writeFileSync(path.join(OUT, 'about.html'), layout('关于', aboutBody, { active: '关于' }));

// 登录 / 注册页（静态表单，提交逻辑在 app.js 中用 localStorage 演示；接真实 API 时改用 window.BlogAPI）
const ICON_EYE = '<svg class="eye-on" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg><svg class="eye-off" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.4 10.4 0 0 1 12 19c-6.5 0-10-7-10-7a18 18 0 0 1 5.06-5.94M9.9 4.24A9.1 9.1 0 0 1 12 4c6.5 0 10 8 10 8a18 18 0 0 1-2.16 3.19M1 1l22 22"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/></svg>';
const pwdInput = (attr, ph, ac) => `<span class="pwd-wrap"><input type="password" ${attr} placeholder="${ph}" autocomplete="${ac}"><button type="button" class="pwd-toggle" data-pwd-toggle aria-label="显示密码" title="显示/隐藏密码">${ICON_EYE}</button></span>`;
function authPage(mode) {
  const isLogin = mode === 'login';
  const title = isLogin ? '登录' : '注册';
  const fields = isLogin
    ? `<label class="auth-field"><span>用户名或邮箱</span><input type="text" data-auth-account placeholder="请输入用户名或邮箱" autocomplete="username"></label>
       <label class="auth-field"><span>密码</span>${pwdInput('data-auth-password', '请输入密码', 'current-password')}</label>`
    : `<label class="auth-field"><span>昵称</span><input type="text" data-auth-name placeholder="怎么称呼你" autocomplete="nickname"></label>
       <label class="auth-field"><span>邮箱</span><input type="email" data-auth-email placeholder="you@example.com" autocomplete="email"></label>
       <label class="auth-field"><span>密码</span>${pwdInput('data-auth-password', '至少 6 位', 'new-password')}</label>
       <label class="auth-field"><span>确认密码</span>${pwdInput('data-auth-password2', '再次输入密码', 'new-password')}</label>`;
  const switchLink = isLogin
    ? '还没有账号？<a href="register.html">立即注册</a>'
    : '已有账号？<a href="login.html">立即登录</a>';
  const body = `<div class="auth-page">
    <div class="auth-card">
      <a href="index.html" class="auth-brand"><span class="logo-mark">R</span> Rowan</a>
      <h1>${title}</h1>
      <p class="auth-subtitle">${isLogin ? '欢迎回来，登录后评论无需重复填写信息' : '创建账号，畅快评论与互动'}</p>
      <form class="auth-form" data-auth-form data-mode="${mode}">
        ${fields}
        <p class="auth-error" data-auth-error hidden></p>
        <button type="submit" class="btn-primary auth-submit">${title}</button>
      </form>
      <p class="auth-switch">${switchLink}</p>
      ${isLogin ? '<p class="auth-note">演示账号：demo@blogme.dev / demo123456</p>' : ''}
      <p class="auth-note">当前为静态站点演示：账号信息仅保存在本地浏览器中。</p>
    </div>
  </div>`;
  return body;
}
fs.writeFileSync(path.join(OUT, 'login.html'), layout('登录', authPage('login'), { active: '登录', auth: true }));
fs.writeFileSync(path.join(OUT, 'register.html'), layout('注册', authPage('register'), { active: '注册', auth: true }));

// --- 用户文章：写文章 / 文章管理 / 用户文章详情（数据存 localStorage，由 editor.js 驱动）---
// 运行期 Markdown 预览需要 markdown-it；仅这三个页面加载，其余页面仍零依赖。
fs.copyFileSync(path.join(__dirname, 'vendor', 'markdown-it.min.js'), path.join(OUT, 'assets', 'markdown-it.min.js'));
const EDITOR_SCRIPTS = ['markdown-it.min.js', 'editor.js'];
const tb = (cmd, title, label) => `<button type="button" class="md-tool" data-md="${cmd}" title="${title}" aria-label="${title}">${label}</button>`;
const writeBody = `<div class="editor-page" data-page="write" hidden>
  <div class="editor-head">
    <h1 data-editor-heading>写文章</h1>
    <div class="editor-actions">
      <span class="editor-status" data-editor-status></span>
      <button type="button" class="btn-ghost" data-save-draft>保存草稿</button>
      <button type="button" class="btn-primary" data-publish>发布</button>
    </div>
  </div>
  <input type="text" class="editor-title" data-f-title placeholder="文章标题" maxlength="120" aria-label="文章标题">
  <div class="editor-meta">
    <input type="text" class="editor-input" data-f-tags placeholder="标签，用逗号分隔（如：前端, Vue）" aria-label="标签">
    <input type="text" class="editor-input" data-f-summary placeholder="摘要（选填，留空则自动截取正文）" maxlength="200" aria-label="摘要">
  </div>
  <div class="md-toolbar">
    ${tb('h2', '标题', 'H')}${tb('bold', '加粗 (Ctrl+B)', '<b>B</b>')}${tb('italic', '斜体 (Ctrl+I)', '<i>I</i>')}${tb('strike', '删除线', '<s>S</s>')}
    <span class="md-sep"></span>
    ${tb('quote', '引用', '❝')}${tb('ul', '无序列表', '•&#8239;≡')}${tb('ol', '有序列表', '1.')}${tb('code', '行内代码', '&lt;/&gt;')}${tb('codeblock', '代码块', '{ }')}
    <span class="md-sep"></span>
    ${tb('link', '链接 (Ctrl+K)', '🔗')}${tb('image', '图片', '🖼')}${tb('hr', '分割线', '—')}${tb('table', '表格', '▦')}
    <span class="md-spacer"></span>
    <div class="md-views" role="group" aria-label="视图">
      <button type="button" class="md-view" data-view="edit">编辑</button>
      <button type="button" class="md-view active" data-view="split">分栏</button>
      <button type="button" class="md-view" data-view="preview">预览</button>
    </div>
  </div>
  <div class="md-panes" data-panes="split">
    <textarea class="md-input" data-f-content placeholder="用 Markdown 写点什么吧……" spellcheck="false" aria-label="正文"></textarea>
    <div class="md-preview post-content" data-preview></div>
  </div>
</div>`;
fs.writeFileSync(path.join(OUT, 'write.html'), layout('写文章', writeBody, { mainClass: 'editor-layout', scripts: EDITOR_SCRIPTS }));

const manageBody = `<div class="manage-page" data-page="manage" hidden>
  <div class="editor-head">
    <h1>文章管理</h1>
    <div class="editor-actions"><a class="btn-primary" href="write.html">${ICON_EDIT} 写文章</a></div>
  </div>
  <div class="manage-tabs" data-manage-tabs>
    <button type="button" class="active" data-filter="all">全部 <em data-count="all">0</em></button>
    <button type="button" data-filter="published">已发布 <em data-count="published">0</em></button>
    <button type="button" data-filter="draft">草稿 <em data-count="draft">0</em></button>
    <input type="search" class="editor-input manage-search" data-manage-search placeholder="搜索标题或标签..." aria-label="搜索我的文章">
  </div>
  <div class="manage-list" data-manage-list></div>
  <p class="manage-empty" data-manage-empty hidden>还没有文章，<a href="write.html">去写第一篇</a>。</p>
  <p class="auth-note">当前为静态站点演示：文章仅保存在本地浏览器（localStorage）中，清除浏览器数据会丢失。</p>
</div>`;
fs.writeFileSync(path.join(OUT, 'manage.html'), layout('文章管理', manageBody, { mainClass: 'editor-layout', scripts: EDITOR_SCRIPTS }));

const viewBody = `<div class="view-page" data-page="view" hidden>
  <article class="post-detail">
    <a href="manage.html" class="back-link">← 返回文章管理</a>
    <h1 class="post-title" data-v-title></h1>
    <div class="post-info" data-v-info></div>
    <p class="post-lead" data-v-summary hidden></p>
    <div class="post-content" data-v-content></div>
    <div class="detail-tags" data-v-tags></div>
  </article>
  <p class="manage-empty" data-v-missing hidden>文章不存在或已被删除。<a href="manage.html">返回文章管理</a></p>
</div>`;
fs.writeFileSync(path.join(OUT, 'post.html'), layout('文章预览', viewBody, { mainClass: 'editor-layout view-layout', scripts: EDITOR_SCRIPTS }));

// Pages 默认会跑一遍 Jekyll，它会忽略下划线开头的文件/目录；空 .nojekyll 用于关闭该处理
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

console.log('站点生成完成：', OUT);
console.log('页面数：', fs.readdirSync(OUT).filter(f => f.endsWith('.html')).length);
