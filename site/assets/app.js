// 静态站点轻量交互：主题切换、代码块复制、目录滚动高亮、点赞。无框架、无网络请求。
(function () {
  'use strict';

  // 回到顶部：滚动超过一屏后出现，点击平滑滚回；有小屏目录按钮时上移避让
  const toTop = document.getElementById('backToTop');
  if (toTop) {
    if (document.getElementById('mobileTocBtn')) toTop.classList.add('with-toc');
    let topTicking = false;
    function updateToTop() {
      toTop.classList.toggle('show', window.pageYOffset > 320);
      topTicking = false;
    }
    window.addEventListener('scroll', function () {
      if (!topTicking) { topTicking = true; requestAnimationFrame(updateToTop); }
    }, { passive: true });
    updateToTop();
    toTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // 详情页 header：标题滚出视口后，Logo 换成博主头像+姓名，中间显示文章标题（过长则来回滚动）
  const headerEl = document.querySelector('.site-header');
  const postTitleEl = document.querySelector('.post-title');
  const headerTitle = document.getElementById('headerTitle');
  if (headerEl && postTitleEl && headerTitle) {
    const titleText = headerTitle.querySelector('.header-title-text');
    function measureTitle() {
      headerTitle.classList.remove('scrolling');
      const overflow = titleText.offsetWidth - headerTitle.clientWidth;
      if (overflow > 0) {
        titleText.style.setProperty('--marquee-dist', '-' + overflow + 'px');
        titleText.style.setProperty('--marquee-dur', Math.max(6, overflow / 30 + 4) + 's');
        headerTitle.classList.add('scrolling');
      }
    }
    let metaTicking = false;
    function updateHeaderMeta() {
      const show = postTitleEl.getBoundingClientRect().bottom < headerEl.offsetHeight;
      if (show !== headerEl.classList.contains('show-post-meta')) {
        headerEl.classList.toggle('show-post-meta', show);
        if (show) measureTitle();
      }
      metaTicking = false;
    }
    window.addEventListener('scroll', function () {
      if (!metaTicking) { metaTicking = true; requestAnimationFrame(updateHeaderMeta); }
    }, { passive: true });
    window.addEventListener('resize', measureTitle);
    updateHeaderMeta();
  }

  // ===== 登录状态（localStorage 演示；接真实后端时改用 window.BlogAPI）=====
  var USER_KEY = 'blogme-user';
  function readUser() {
    try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch (_) { return null; }
  }
  function writeUser(u) {
    if (u) localStorage.setItem(USER_KEY, JSON.stringify(u));
    else localStorage.removeItem(USER_KEY);
    refreshAuthUI();
  }
  function refreshAuthUI() {
    var user = readUser();
    // 头部：未登录显示“登录”按钮；登录后显示头像 + hover 下拉菜单
    var authBtn = document.getElementById('authBtn');
    var menu = document.getElementById('userMenu');
    if (authBtn) authBtn.hidden = !!user;
    if (menu) {
      menu.hidden = !user;
      if (user) {
        var name = (user.name || '?').trim();
        var av = document.getElementById('userAvatar');
        if (av) {
          av.textContent = name.charAt(0).toUpperCase();
          av.style.background = avatarColor(name);
          av.title = name;
        }
        var nm = document.getElementById('userMenuName');
        if (nm) nm.textContent = name;
      }
    }
    document.querySelectorAll('[data-comment-form]').forEach(function (form) {
      var guest = form.querySelector('[data-guest-fields]');
      var bar = form.querySelector('[data-user-bar]');
      var nameEl = form.querySelector('[data-cf-username]');
      var avatar = form.querySelector('.comment-form-avatar');
      if (user) {
        if (guest) guest.hidden = true;
        if (bar) bar.hidden = false;
        if (nameEl) nameEl.textContent = user.name;
        if (avatar) avatar.innerHTML = '<div class="comment-avatar" style="background:#00c16a">' + (user.name || '?').trim().charAt(0).toUpperCase() + '</div>';
      } else {
        if (guest) guest.hidden = false;
        if (bar) bar.hidden = true;
        if (avatar) avatar.innerHTML = '<div class="comment-avatar" style="background:#86909c">访</div>';
      }
    });
  }
  refreshAuthUI();

  // 头像底色统一为主题绿，不再按昵称 hash 取彩虹色
  function avatarColor() {
    return '#00c16a';
  }

  // 头像下拉：hover 展开（CSS），触屏点击头像切换
  var userMenu = document.getElementById('userMenu');
  if (userMenu) {
    var avatarBtn = document.getElementById('userAvatar');
    if (avatarBtn) avatarBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      userMenu.classList.toggle('open');
    });
    document.addEventListener('click', function (e) {
      if (!userMenu.contains(e.target)) userMenu.classList.remove('open');
    });
    var menuLogout = userMenu.querySelector('[data-logout-menu]');
    if (menuLogout) menuLogout.addEventListener('click', function () {
      userMenu.classList.remove('open');
      writeUser(null);
      // 在需要登录的页面退出后回到首页
      if (document.querySelector('[data-page]')) window.location.href = 'index.html';
    });
  }

  // 评论表单：emoji 面板 + 提交
  document.querySelectorAll('[data-comment-form]').forEach(function (form) {
    var textarea = form.querySelector('[data-cf-content]');
    var tip = form.querySelector('[data-cf-tip]');
    var panel = form.querySelector('[data-emoji-panel]');
    var toggle = form.querySelector('[data-emoji-toggle]');
    var submit = form.querySelector('[data-cf-submit]');

    if (toggle && panel) {
      toggle.addEventListener('click', function (e) {
        e.stopPropagation();
        panel.hidden = !panel.hidden;
      });
      panel.querySelectorAll('[data-emoji]').forEach(function (item) {
        item.addEventListener('click', function () {
          if (!textarea) return;
          var emoji = item.getAttribute('data-emoji');
          var start = textarea.selectionStart != null ? textarea.selectionStart : textarea.value.length;
          var end = textarea.selectionEnd != null ? textarea.selectionEnd : textarea.value.length;
          textarea.value = textarea.value.slice(0, start) + emoji + textarea.value.slice(end);
          var pos = start + emoji.length;
          textarea.focus();
          textarea.setSelectionRange(pos, pos);
        });
      });
      document.addEventListener('click', function (e) {
        if (!panel.hidden && !panel.contains(e.target) && e.target !== toggle) panel.hidden = true;
      });
    }

    var logout = form.querySelector('[data-logout]');
    if (logout) logout.addEventListener('click', function () { writeUser(null); });

    function showTip(msg, type) {
      if (!tip) return;
      tip.textContent = msg;
      tip.className = 'comment-form-tip' + (type ? ' ' + type : '');
    }

    if (submit) submit.addEventListener('click', function () {
      var content = textarea ? textarea.value.trim() : '';
      if (!content) { showTip('请输入评论内容', 'error'); if (textarea) textarea.focus(); return; }
      var user = readUser();
      var name;
      if (user) {
        name = user.name;
      } else {
        var nameInput = form.querySelector('[data-cf-name]');
        var emailInput = form.querySelector('[data-cf-email]');
        name = nameInput ? nameInput.value.trim() : '';
        var email = emailInput ? emailInput.value.trim() : '';
        if (!name || !email) { showTip('请填写昵称和邮箱', 'error'); return; }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showTip('邮箱格式不正确', 'error'); return; }
      }
      // 本地演示：把评论插入列表顶部。接真实后端时改为调用 window.BlogAPI.postComment(slug, {...})
      var section = form.closest('[data-comments-section]');
      var list = section ? section.querySelector('.comment-list') : null;
      if (list) {
        var item = document.createElement('div');
        item.className = 'comment-item';
        var color = '#00c16a';
        item.innerHTML = '<div class="comment-avatar" style="background:' + color + '">' + escapeText(name.charAt(0).toUpperCase()) + '</div>' +
          '<div class="comment-main"><div class="comment-head"><span class="comment-author">' + escapeText(name) + '</span>' +
          '<span class="comment-time">刚刚</span></div><div class="comment-text">' + escapeText(content) + '</div></div>';
        list.insertBefore(item, list.firstChild);
        var badge = section.querySelector('.count-badge');
        if (badge) {
          var m = badge.textContent.match(/\d+/);
          var n = m ? Number(m[0]) : 0;
          badge.textContent = '共 ' + (n + 1) + ' 条';
        }
      }
      if (textarea) textarea.value = '';
      if (panel) panel.hidden = true;
      showTip('评论已发表（本地演示）', 'success');
    });
  });

  function escapeText(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // 密码框：眼睛图标切换显示 / 隐藏
  document.querySelectorAll('[data-pwd-toggle]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var input = btn.parentElement.querySelector('input');
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.classList.toggle('on', show);
      btn.setAttribute('aria-label', show ? '隐藏密码' : '显示密码');
    });
  });

  // 认证页：登录 / 注册
  document.querySelectorAll('[data-auth-form]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var mode = form.getAttribute('data-mode');
      var errEl = form.querySelector('[data-auth-error]');
      function fail(msg) { if (errEl) { errEl.textContent = msg; errEl.hidden = false; } }
      if (errEl) errEl.hidden = true;

      if (mode === 'register') {
        var name = form.querySelector('[data-auth-name]').value.trim();
        var email = form.querySelector('[data-auth-email]').value.trim();
        var pwd = form.querySelector('[data-auth-password]').value;
        var pwd2 = form.querySelector('[data-auth-password2]').value;
        if (!name || !email || !pwd) return fail('请填写完整信息');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('邮箱格式不正确');
        if (pwd.length < 6) return fail('密码至少 6 位');
        if (pwd !== pwd2) return fail('两次密码不一致');
        var users = [];
        try { users = JSON.parse(localStorage.getItem('blogme-users') || '[]'); } catch (_) {}
        if (users.some(function (u) { return u.email === email; })) return fail('该邮箱已注册');
        users.push({ name: name, email: email, password: pwd });
        localStorage.setItem('blogme-users', JSON.stringify(users));
        writeUser({ name: name, email: email });
        window.location.href = 'index.html';
      } else {
        var account = form.querySelector('[data-auth-account]').value.trim();
        var password = form.querySelector('[data-auth-password]').value;
        if (!account || !password) return fail('请填写账号和密码');
        var list = [];
        try { list = JSON.parse(localStorage.getItem('blogme-users') || '[]'); } catch (_) {}
        // 内置演示账号，便于直接体验登录后的功能
        list.push({ name: 'demo', email: 'demo@blogme.dev', password: 'demo123456' });
        var found = list.find(function (u) { return (u.name === account || u.email === account) && u.password === password; });
        if (!found) return fail('账号或密码错误');
        writeUser({ name: found.name, email: found.email });
        window.location.href = 'index.html';
      }
    });
  });

  // 主题
  // 默认暗色（不再跟随系统），用户手动切换后记住选择
  const saved = localStorage.getItem('blogme-theme');
  document.documentElement.setAttribute('data-theme', saved === 'light' ? 'light' : 'dark');

  const themeBtn = document.querySelector('.theme-toggle');
  if (themeBtn) themeBtn.addEventListener('click', function () {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    document.documentElement.setAttribute('data-theme', dark ? 'light' : 'dark');
    localStorage.setItem('blogme-theme', dark ? 'light' : 'dark');
  });

  // 代码块：语言标签 + 复制按钮
  document.querySelectorAll('.code-block').forEach(function (block) {
    const lang = block.getAttribute('data-language') || 'text';
    const label = document.createElement('span');
    label.className = 'lang-label';
    label.textContent = lang;
    block.appendChild(label);

    const btn = document.createElement('button');
    btn.className = 'copy-btn';
    btn.type = 'button';
    btn.textContent = '复制';
    btn.addEventListener('click', function () {
      const code = block.querySelector('code');
      const text = code ? code.innerText : '';
      const done = function () {
        btn.textContent = '已复制';
        btn.classList.add('done');
        setTimeout(function () { btn.textContent = '复制'; btn.classList.remove('done'); }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(fallback);
      } else fallback();
      function fallback() {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); done(); } catch (e) {}
        document.body.removeChild(ta);
      }
    });
    block.appendChild(btn);
  });

  // 移动端导航菜单：小屏下拉，展开/收起
  const menuToggle = document.querySelector('.menu-toggle');
  const siteNav = document.getElementById('siteNav');
  if (menuToggle && siteNav) {
    menuToggle.addEventListener('click', function () {
      const open = siteNav.classList.toggle('open');
      menuToggle.classList.toggle('open', open);
      menuToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    siteNav.addEventListener('click', function (e) {
      if (e.target.closest('.nav-link')) {
        siteNav.classList.remove('open');
        menuToggle.classList.remove('open');
        menuToggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // 目录高亮：电路线指示条（阶梯细线 + 滑动色块）+ 同屏可见标题一起点亮
  // 逻辑与 nuxt.com 文档侧栏一致：用一条 SVG 折线做 mask，色块沿折线滑动；
  // 命中判定用 IntersectionObserver（默认阈值为 0，露头即算），而不是 scroll 里算偏移。
  const tocContainers = Array.prototype.slice.call(document.querySelectorAll('.toc-content'))
    .filter(function (c) { return c.querySelector('a[data-target]'); });
  if (tocContainers.length) {
    const tocLinks = Array.prototype.slice.call(document.querySelectorAll('.toc-content a[data-target]'));
    const entries = [];
    const seenId = {};
    tocLinks.forEach(function (a) {
      const id = a.getAttribute('data-target');
      if (seenId[id]) return;
      const li = a.parentElement;
      let level = li ? Number(li.getAttribute('data-level')) : 0;
      if (!level && li) {
        const m = (li.className || '').match(/toc-level-(\d+)/);
        level = m ? Number(m[1]) : 2;
      }
      const el = document.getElementById(id);
      if (!el) return;
      seenId[id] = true;
      entries.push({ id: id, level: level || 2, el: el });
    });

    if (entries.length) {
      const baseStyle = getComputedStyle(tocContainers[0]);
      const linkH = parseFloat(baseStyle.getPropertyValue('--toc-link-h')) || 28;
      const railBase = parseFloat(baseStyle.getPropertyValue('--toc-rail-base')) || 8;
      const railStep = parseFloat(baseStyle.getPropertyValue('--toc-rail-step')) || 10;
      const railOf = function (level) { return railBase + Math.max(0, level - 2) * railStep; };

      // 生成阶梯折线：层级变化处用一小段斜切过渡，再做进 mask
      (function buildMask() {
        const height = entries.length * linkH;
        let maxRail = railBase;
        entries.forEach(function (e) { maxRail = Math.max(maxRail, railOf(e.level)); });
        const width = Math.ceil(maxRail + 2);
        const elbow = Math.min(6, linkH / 4);
        let d = '';
        let currentX = null;
        entries.forEach(function (item, i) {
          const x = railOf(item.level);
          const y = i * linkH;
          if (currentX === null) { d += 'M' + x + ' ' + y; currentX = x; }
          if (x !== currentX) { d += ' L' + x + ' ' + (y + elbow); currentX = x; }
          const next = entries[i + 1];
          const shorten = next && next.level !== item.level ? elbow : 0;
          d += ' L' + currentX + ' ' + (y + linkH - shorten);
        });
        const svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 " + width + ' ' + height + "'>" +
          "<path d='" + d + "' stroke='black' stroke-width='1' fill='none'/></svg>";
        const url = 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
        tocContainers.forEach(function (c) {
          const ind = c.querySelector('.toc-indicator');
          if (!ind) return;
          ind.style.width = width + 'px';
          ind.style.height = height + 'px';
          ind.style.maskImage = url;
          ind.style.webkitMaskImage = url;
        });
      })();

      const visible = {};
      let visibleCount = 0;
      let lastIndex = -1;
      let lastCount = 0;

      function atBottom() {
        return window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      }

      // 找到真正的滚动容器：桌面端是卡片内的列表，移动端是弹窗内的列表
      function scrollParentOf(el) {
        let p = el;
        while (p && p !== document.body && p !== document.documentElement) {
          const st = getComputedStyle(p);
          if (/(auto|scroll)/.test(st.overflowY) && p.scrollHeight > p.clientHeight + 1) return p;
          p = p.parentElement;
        }
        return null;
      }

      // 把「当前高亮整段」滚到滚动容器中间；整段都在可视区内就不动
      function centerOn(container) {
        const scroller = scrollParentOf(container);
        if (!scroller) return;
        const actives = container.querySelectorAll('a.is-active');
        if (!actives.length) return;
        const first = actives[0];
        const last = actives[actives.length - 1];
        const cRect = scroller.getBoundingClientRect();
        const fRect = first.getBoundingClientRect();
        const lRect = last.getBoundingClientRect();
        if (fRect.top >= cRect.top && lRect.bottom <= cRect.bottom) return;
        const blockTop = (fRect.top - cRect.top) + scroller.scrollTop;
        const blockHeight = lRect.bottom - fRect.top;
        scroller.scrollTo({
          top: blockTop - scroller.clientHeight / 2 + blockHeight / 2,
          behavior: 'smooth'
        });
      }

      function apply(ids) {
        let index = -1;
        for (let i = 0; i < entries.length; i++) {
          if (ids.indexOf(entries[i].id) !== -1) { index = i; break; }
        }
        if (index < 0) return;
        tocLinks.forEach(function (a) {
          a.classList.toggle('is-active', ids.indexOf(a.getAttribute('data-target')) !== -1);
        });
        tocContainers.forEach(function (c) {
          const ind = c.querySelector('.toc-indicator');
          if (!ind) return;
          ind.classList.add('is-ready');
          ind.style.setProperty('--indicator-position', (index * linkH) + 'px');
          ind.style.setProperty('--indicator-size', (ids.length * linkH) + 'px');
        });
        if (index !== lastIndex || ids.length !== lastCount) {
          lastIndex = index;
          lastCount = ids.length;
          tocContainers.forEach(centerOn);
        }
      }

      // 首屏 / 尺寸变化后手动同步一次：IntersectionObserver 的首次回调可能早于布局完成
      function sync() {
        if (atBottom()) { apply([entries[entries.length - 1].id]); return; }
        const vh = window.innerHeight || document.documentElement.clientHeight;
        const ids = [];
        entries.forEach(function (e) {
          const r = e.el.getBoundingClientRect();
          if (r.top < vh && r.bottom > 0) ids.push(e.id);
        });
        if (!ids.length) return;
        Object.keys(visible).forEach(function (k) { delete visible[k]; });
        ids.forEach(function (id) { visible[id] = true; });
        visibleCount = ids.length;
        apply(ids);
      }

      const observer = new IntersectionObserver(function (batch) {
        let changed = false;
        batch.forEach(function (entry) {
          const id = entry.target.id;
          if (!id) return;
          if (entry.isIntersecting) {
            if (!visible[id]) { visible[id] = true; visibleCount++; changed = true; }
          } else if (visible[id]) {
            delete visible[id]; visibleCount--; changed = true;
          }
        });
        if (!changed) return;
        if (atBottom()) { apply([entries[entries.length - 1].id]); return; }
        if (!visibleCount) return;
        apply(Object.keys(visible));
      });

      entries.forEach(function (e) { observer.observe(e.el); });
      requestAnimationFrame(sync);
      window.addEventListener('load', sync);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(sync);
      let tocResizeTimer;
      window.addEventListener('resize', function () {
        clearTimeout(tocResizeTimer);
        tocResizeTimer = setTimeout(sync, 120);
      });
      // 移动端弹窗打开时容器才有尺寸：重算一次，并把当前项滚到可视区中间
      window.blogTocUpdate = function () {
        sync();
        tocContainers.forEach(centerOn);
      };
    }
  }

  // 移动端目录弹窗
  const tocBtn = document.getElementById('mobileTocBtn');
  const tocModal = document.getElementById('mobileTocModal');
  const tocClose = document.getElementById('mobileTocClose');
  if (tocBtn && tocModal) {
    function closeTOC() { tocModal.classList.remove('active'); document.body.style.overflow = ''; }
    tocBtn.addEventListener('click', function () {
      tocModal.classList.add('active');
      if (window.blogTocUpdate) window.blogTocUpdate();
      document.body.style.overflow = 'hidden';
    });
    if (tocClose) tocClose.addEventListener('click', closeTOC);
    tocModal.addEventListener('click', function (e) {
      if (e.target === tocModal || e.target.closest('.toc-content a')) closeTOC();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeTOC(); });
  }

  // 首页搜索：跨页检索。索引由 build-site.mjs 生成到站点根的 search-index.js，
  // 首次输入时才懒加载，不占首屏；用 <script> 而不是 fetch，file:// 直接打开也能用。
  const searchInput = document.getElementById('siteSearchInput');
  const searchBtn = document.getElementById('siteSearchBtn');
  const searchTip = document.getElementById('searchTip');
  const postList = document.querySelector('.post-list');
  const pagerEl = document.querySelector('.pager');
  const headTitle = document.querySelector('.section-head h2');
  const countLabel = document.querySelector('.section-head .section-count');
  const postCards = Array.prototype.slice.call(document.querySelectorAll('.post-list .post-card'));
  if (searchInput && searchBtn && postList) {
    const headHTML = headTitle ? headTitle.innerHTML : '';
    const siteTotal = countLabel ? Number(countLabel.getAttribute('data-total')) || postCards.length : postCards.length;
    const resultsEl = document.createElement('div');
    resultsEl.className = 'search-results';
    resultsEl.hidden = true;
    postList.parentNode.insertBefore(resultsEl, postList);
    let index = null;
    let indexLoading = false;
    let indexFailed = false;
    let searchTimer = null;

    // 搜索态：隐藏当页列表与分页条，标题换成「搜索结果」；清空后原样恢复
    function setActive(on) {
      resultsEl.hidden = !on;
      postList.style.display = on ? 'none' : '';
      if (pagerEl) pagerEl.style.display = on ? 'none' : '';
      if (headTitle) headTitle.innerHTML = on ? '搜索结果' : headHTML;
    }

    function hitNode(item) {
      const a = document.createElement('a');
      a.className = 'search-hit';
      a.href = 'post-' + item.s + '.html';
      const title = document.createElement('span');
      title.className = 'search-hit-title';
      title.textContent = item.t;
      const meta = document.createElement('span');
      meta.className = 'search-hit-meta';
      meta.textContent = [item.a, item.d, (item.g || []).join(' · ')].filter(Boolean).join(' · ');
      a.appendChild(title);
      a.appendChild(meta);
      if (item.m) {
        const summary = document.createElement('p');
        summary.className = 'search-hit-summary';
        summary.textContent = item.m;
        a.appendChild(summary);
      }
      return a;
    }

    function renderIndex(q) {
      setActive(true);
      const key = q.toLowerCase();
      const hits = index.filter(function (item) {
        return (item.t + ' ' + item.m + ' ' + (item.g || []).join(' ') + ' ' + item.a).toLowerCase().indexOf(key) !== -1;
      });
      resultsEl.textContent = '';
      hits.forEach(function (item) { resultsEl.appendChild(hitNode(item)); });
      if (!hits.length) {
        const empty = document.createElement('p');
        empty.className = 'search-empty';
        empty.textContent = '全站没有找到与「' + q + '」相关的文章';
        resultsEl.appendChild(empty);
      }
      if (countLabel) countLabel.textContent = '找到 ' + hits.length + ' 篇';
      if (searchTip) {
        searchTip.hidden = false;
        searchTip.textContent = '已在全站 ' + siteTotal + ' 篇中检索';
      }
    }

    // 索引加载失败时退化成「只过滤当前页」，至少搜索框不会没反应
    function renderLocal(q) {
      const key = q.toLowerCase();
      let shown = 0;
      postCards.forEach(function (card) {
        const match = card.textContent.toLowerCase().indexOf(key) !== -1;
        card.style.display = match ? '' : 'none';
        if (match) shown++;
      });
      setActive(false);
      if (countLabel) countLabel.textContent = '本页找到 ' + shown + ' 篇';
      if (searchTip) { searchTip.hidden = false; searchTip.textContent = '索引不可用，仅搜索当前页'; }
    }

    function loadIndex(done) {
      if (index || indexFailed || indexLoading) return done ? done() : undefined;
      indexLoading = true;
      const script = document.createElement('script');
      script.src = 'search-index.js';
      script.onload = function () {
        indexLoading = false;
        index = Array.isArray(window.BLOG_SEARCH_INDEX) ? window.BLOG_SEARCH_INDEX : [];
        if (!index.length) indexFailed = true;
        if (done) done();
      };
      script.onerror = function () {
        indexLoading = false;
        indexFailed = true;
        if (done) done();
      };
      document.head.appendChild(script);
    }

    function runSearch() {
      const q = searchInput.value.trim();
      if (!q) {
        setActive(false);
        resultsEl.textContent = '';
        postCards.forEach(function (card) { card.style.display = ''; });
        if (countLabel) countLabel.textContent = '共 ' + siteTotal + ' 篇';
        if (searchTip) { searchTip.hidden = true; searchTip.textContent = ''; }
        return;
      }
      if (index) return renderIndex(q);
      if (indexFailed) return renderLocal(q);
      if (searchTip) { searchTip.hidden = false; searchTip.textContent = '正在加载搜索索引…'; }
      loadIndex(function () {
        // 加载期间用户可能又改了词，统一用当前输入重跑
        const cur = searchInput.value.trim();
        if (!cur) return;
        if (index) renderIndex(cur); else renderLocal(cur);
      });
    }

    searchBtn.addEventListener('click', runSearch);
    searchInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') runSearch(); });
    searchInput.addEventListener('input', function () {
      clearTimeout(searchTimer);
      if (!searchInput.value.trim()) return runSearch();
      searchTimer = setTimeout(runSearch, 180);
    });
  }

  // 点赞
  document.querySelectorAll('.like-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const count = btn.querySelector('.like-count');
      const heart = btn.querySelector('.heart');
      const liked = btn.classList.toggle('liked');
      const base = Number(btn.getAttribute('data-likes') || 0);
      if (count) count.textContent = String(base + (liked ? 1 : 0));
      if (heart) heart.textContent = liked ? '♥' : '♡';
      btn.style.color = liked ? '#e11d48' : '';
    });
  });

  // 文章分享：链接在运行时拼，换域名 / 换仓库路径都不用重建页面
  const shareBar = document.querySelector('[data-share-bar]');
  if (shareBar) {
    const shareUrl = location.href;
    const titleEl = document.querySelector('.post-title');
    const shareTitle = shareBar.getAttribute('data-share-title')
      || (titleEl ? titleEl.textContent.trim() : document.title);

    const weiboLink = shareBar.querySelector('[data-share-weibo]');
    const xLink = shareBar.querySelector('[data-share-x]');
    const copyBtn = shareBar.querySelector('[data-share-copy]');
    const nativeBtn = shareBar.querySelector('[data-share-native]');

    if (weiboLink) {
      weiboLink.href = 'https://service.weibo.com/share/share.php?url=' + encodeURIComponent(shareUrl)
        + '&title=' + encodeURIComponent(shareTitle);
    }
    if (xLink) {
      xLink.href = 'https://twitter.com/intent/tweet?url=' + encodeURIComponent(shareUrl)
        + '&text=' + encodeURIComponent(shareTitle);
    }

    // 支持 Web Share API 的设备（主要是手机）多给一个「系统分享」
    if (nativeBtn && navigator.share) {
      nativeBtn.hidden = false;
      nativeBtn.addEventListener('click', function () {
        navigator.share({ title: shareTitle, url: shareUrl }).catch(function () {});
      });
    }

    if (copyBtn) {
      const label = copyBtn.querySelector('span');
      let timer = 0;
      const done = function () {
        copyBtn.classList.add('copied');
        if (label) label.textContent = '已复制';
        clearTimeout(timer);
        timer = setTimeout(function () {
          copyBtn.classList.remove('copied');
          if (label) label.textContent = '复制链接';
        }, 1800);
      };
      copyBtn.addEventListener('click', function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(shareUrl).then(done).catch(fallback);
        } else fallback();
        // 非安全上下文（http / file://）下 clipboard 不可用，退回 execCommand
        function fallback() {
          const ta = document.createElement('textarea');
          ta.value = shareUrl;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.top = '-1000px';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand('copy'); done(); } catch (e) {}
          document.body.removeChild(ta);
        }
      });
    }
  }
})();
