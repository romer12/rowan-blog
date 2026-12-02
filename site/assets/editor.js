// 写文章 / 文章管理 / 文章预览。数据存 localStorage（演示）；接后端时替换 Store 的实现即可。
(function () {
  'use strict';

  var page = document.querySelector('[data-page]');
  if (!page) return;
  var kind = page.getAttribute('data-page');

  // ===== 登录守卫 =====
  var user = null;
  try { user = JSON.parse(localStorage.getItem('blogme-user') || 'null'); } catch (_) {}
  if (!user) { window.location.replace('login.html'); return; }
  page.hidden = false;

  // ===== 存储：按作者邮箱隔离 =====
  var KEY = 'blogme-my-posts';
  var Store = {
    all: function () {
      try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (_) { return []; }
    },
    mine: function () {
      return Store.all().filter(function (p) { return p.owner === user.email; })
        .sort(function (a, b) { return b.updatedAt - a.updatedAt; });
    },
    get: function (id) {
      return Store.mine().filter(function (p) { return p.id === id; })[0] || null;
    },
    save: function (post) {
      var list = Store.all();
      var i = list.findIndex(function (p) { return p.id === post.id; });
      if (i >= 0) list[i] = post; else list.push(post);
      localStorage.setItem(KEY, JSON.stringify(list));
    },
    remove: function (id) {
      localStorage.setItem(KEY, JSON.stringify(Store.all().filter(function (p) {
        return !(p.id === id && p.owner === user.email);
      })));
    }
  };

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function $(sel, root) { return (root || page).querySelector(sel); }
  function fmt(ts) {
    var d = new Date(ts);
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function param(name) { return new URLSearchParams(location.search).get(name); }
  function newId() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  var md = window.markdownit ? window.markdownit({ html: false, linkify: true, typographer: true }) : null;
  function render(src) {
    if (!md) return '<pre>' + esc(src) + '</pre>';
    return md.render(src || '');
  }
  function autoSummary(src) {
    return String(src || '').replace(/```[\s\S]*?```/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[#>*_`~|-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);
  }

  // ===================== 写文章 =====================
  if (kind === 'write') {
    var fTitle = $('[data-f-title]'), fTags = $('[data-f-tags]'), fSummary = $('[data-f-summary]');
    var ta = $('[data-f-content]'), preview = $('[data-preview]'), statusEl = $('[data-editor-status]');
    var panes = $('.md-panes');
    var editingId = param('id');
    var current = null;
    var dirty = false;

    if (editingId) {
      current = Store.get(editingId);
      if (!current) { alert('文章不存在'); location.replace('manage.html'); return; }
      $('[data-editor-heading]').textContent = '编辑文章';
      fTitle.value = current.title;
      fTags.value = (current.tags || []).join(', ');
      fSummary.value = current.summary || '';
      ta.value = current.content;
    }

    var timer;
    function refreshPreview() { preview.innerHTML = render(ta.value) || '<p class="md-placeholder">预览区</p>'; }
    function markDirty() {
      dirty = true;
      statusEl.textContent = '未保存';
      clearTimeout(timer);
      timer = setTimeout(refreshPreview, 120);
    }
    refreshPreview();
    [fTitle, fTags, fSummary, ta].forEach(function (el) { el.addEventListener('input', markDirty); });
    window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

    function collect(status) {
      var title = fTitle.value.trim();
      var content = ta.value;
      if (!title) { fTitle.focus(); flash('请填写标题', true); return null; }
      if (status === 'published' && !content.trim()) { ta.focus(); flash('正文不能为空', true); return null; }
      var tags = fTags.value.split(/[,，]/).map(function (t) { return t.trim(); }).filter(Boolean)
        .filter(function (t, i, a) { return a.indexOf(t) === i; }).slice(0, 8);
      var now = Date.now();
      return {
        id: current ? current.id : newId(),
        owner: user.email,
        author: user.name,
        title: title,
        summary: fSummary.value.trim() || autoSummary(content),
        tags: tags,
        content: content,
        status: status,
        createdAt: current ? current.createdAt : now,
        publishedAt: status === 'published' ? ((current && current.publishedAt) || now) : (current ? current.publishedAt : null),
        updatedAt: now
      };
    }
    function flash(msg, isErr) {
      statusEl.textContent = msg;
      statusEl.classList.toggle('error', !!isErr);
    }
    function persist(status, goManage) {
      var post = collect(status);
      if (!post) return;
      Store.save(post);
      current = post;
      dirty = false;
      flash(status === 'published' ? '已发布' : '草稿已保存 ' + fmt(post.updatedAt).slice(11), false);
      if (goManage) location.href = 'manage.html';
      else if (!editingId) history.replaceState(null, '', 'write.html?id=' + encodeURIComponent(post.id));
      editingId = post.id;
    }
    $('[data-save-draft]').addEventListener('click', function () {
      // 已发布的文章点“保存草稿”会转为草稿
      persist('draft', false);
    });
    $('[data-publish]').addEventListener('click', function () { persist('published', true); });

    // 工具栏
    function wrap(before, after, placeholder) {
      var s = ta.selectionStart, e = ta.selectionEnd, v = ta.value;
      var sel = v.slice(s, e) || placeholder;
      ta.value = v.slice(0, s) + before + sel + after + v.slice(e);
      ta.focus();
      ta.setSelectionRange(s + before.length, s + before.length + sel.length);
      markDirty();
    }
    function linePrefix(prefixFn) {
      var v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
      var ls = v.lastIndexOf('\n', s - 1) + 1;
      var le = v.indexOf('\n', e); if (le < 0) le = v.length;
      var lines = v.slice(ls, le).split('\n').map(function (l, i) { return prefixFn(i) + l; });
      var out = lines.join('\n');
      ta.value = v.slice(0, ls) + out + v.slice(le);
      ta.focus();
      ta.setSelectionRange(ls, ls + out.length);
      markDirty();
    }
    function insertBlock(text) {
      var s = ta.selectionStart, v = ta.value;
      var pre = s > 0 && v[s - 1] !== '\n' ? '\n\n' : '';
      ta.value = v.slice(0, s) + pre + text + '\n' + v.slice(ta.selectionEnd);
      var pos = s + pre.length + text.length + 1;
      ta.focus(); ta.setSelectionRange(pos, pos);
      markDirty();
    }
    var actions = {
      h2: function () { linePrefix(function () { return '## '; }); },
      bold: function () { wrap('**', '**', '加粗文字'); },
      italic: function () { wrap('*', '*', '斜体文字'); },
      strike: function () { wrap('~~', '~~', '删除线'); },
      quote: function () { linePrefix(function () { return '> '; }); },
      ul: function () { linePrefix(function () { return '- '; }); },
      ol: function () { linePrefix(function (i) { return (i + 1) + '. '; }); },
      code: function () { wrap('`', '`', 'code'); },
      codeblock: function () { wrap('\n```js\n', '\n```\n', '// 代码'); },
      link: function () { wrap('[', '](https://)', '链接文字'); },
      image: function () { wrap('![', '](https://)', '图片描述'); },
      hr: function () { insertBlock('---'); },
      table: function () { insertBlock('| 列 1 | 列 2 |\n| --- | --- |\n| 内容 | 内容 |'); }
    };
    page.querySelectorAll('[data-md]').forEach(function (b) {
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', function () { actions[b.getAttribute('data-md')](); });
    });
    page.querySelectorAll('[data-view]').forEach(function (b) {
      b.addEventListener('click', function () {
        panes.setAttribute('data-panes', b.getAttribute('data-view'));
        page.querySelectorAll('[data-view]').forEach(function (x) { x.classList.toggle('active', x === b); });
      });
    });
    ta.addEventListener('keydown', function (e) {
      var mod = e.ctrlKey || e.metaKey;
      if (e.key === 'Tab') {
        e.preventDefault();
        var s = ta.selectionStart;
        ta.value = ta.value.slice(0, s) + '  ' + ta.value.slice(ta.selectionEnd);
        ta.setSelectionRange(s + 2, s + 2);
        markDirty();
      } else if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); actions.bold(); }
      else if (mod && e.key.toLowerCase() === 'i') { e.preventDefault(); actions.italic(); }
      else if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); actions.link(); }
    });
    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); persist('draft', false); }
    });
    // 预览滚动与编辑区按比例同步
    ta.addEventListener('scroll', function () {
      var r = ta.scrollTop / Math.max(1, ta.scrollHeight - ta.clientHeight);
      preview.scrollTop = r * (preview.scrollHeight - preview.clientHeight);
    });
  }

  // ===================== 文章管理 =====================
  if (kind === 'manage') {
    var listEl = $('[data-manage-list]'), emptyEl = $('[data-manage-empty]');
    var filter = 'all', query = '';

    function draw() {
      var all = Store.mine();
      ['all', 'published', 'draft'].forEach(function (k) {
        $('[data-count="' + k + '"]').textContent = k === 'all' ? all.length
          : all.filter(function (p) { return p.status === k; }).length;
      });
      var q = query.toLowerCase();
      var rows = all.filter(function (p) {
        if (filter !== 'all' && p.status !== filter) return false;
        return !q || (p.title + ' ' + (p.tags || []).join(' ')).toLowerCase().indexOf(q) !== -1;
      });
      emptyEl.hidden = all.length > 0;
      listEl.innerHTML = rows.map(function (p) {
        var pub = p.status === 'published';
        return '<div class="manage-item" data-id="' + esc(p.id) + '">' +
          '<div class="manage-main">' +
            '<a class="manage-title" href="post.html?id=' + encodeURIComponent(p.id) + '">' + esc(p.title) + '</a>' +
            '<div class="manage-meta"><span class="badge ' + (pub ? 'pub' : 'draft') + '">' + (pub ? '已发布' : '草稿') + '</span>' +
              '<span>更新于 ' + fmt(p.updatedAt) + '</span>' +
              (p.tags || []).map(function (t) { return '<span class="manage-tag">' + esc(t) + '</span>'; }).join('') +
            '</div>' +
            (p.summary ? '<p class="manage-summary">' + esc(p.summary) + '</p>' : '') +
          '</div>' +
          '<div class="manage-ops">' +
            '<a class="op" href="post.html?id=' + encodeURIComponent(p.id) + '">查看</a>' +
            '<a class="op" href="write.html?id=' + encodeURIComponent(p.id) + '">编辑</a>' +
            '<button type="button" class="op" data-toggle>' + (pub ? '撤回为草稿' : '发布') + '</button>' +
            '<button type="button" class="op danger" data-del>删除</button>' +
          '</div></div>';
      }).join('');
      if (all.length && !rows.length) listEl.innerHTML = '<p class="manage-empty">没有符合条件的文章</p>';
    }

    $('[data-manage-tabs]').addEventListener('click', function (e) {
      var b = e.target.closest('[data-filter]');
      if (!b) return;
      filter = b.getAttribute('data-filter');
      page.querySelectorAll('[data-filter]').forEach(function (x) { x.classList.toggle('active', x === b); });
      draw();
    });
    $('[data-manage-search]').addEventListener('input', function (e) { query = e.target.value.trim(); draw(); });
    listEl.addEventListener('click', function (e) {
      var item = e.target.closest('.manage-item');
      if (!item) return;
      var id = item.getAttribute('data-id');
      var post = Store.get(id);
      if (!post) return;
      if (e.target.closest('[data-del]')) {
        if (confirm('确定删除《' + post.title + '》吗？此操作不可恢复。')) { Store.remove(id); draw(); }
      } else if (e.target.closest('[data-toggle]')) {
        var pub = post.status === 'published';
        post.status = pub ? 'draft' : 'published';
        if (!pub && !post.publishedAt) post.publishedAt = Date.now();
        post.updatedAt = Date.now();
        Store.save(post);
        draw();
      }
    });
    draw();
  }

  // ===================== 文章预览 =====================
  if (kind === 'view') {
    var vp = Store.get(param('id'));
    if (!vp) {
      $('.post-detail').hidden = true;
      $('[data-v-missing]').hidden = false;
    } else {
      document.title = vp.title + ' · BlogMe';
      $('[data-v-title]').textContent = vp.title;
      $('[data-v-info]').innerHTML = '<span>' + esc(vp.author || user.name) + '</span><span class="dot">·</span><span>' +
        fmt(vp.publishedAt || vp.updatedAt) + '</span><span class="dot">·</span><span>' + (vp.status === 'published' ? '已发布' : '草稿') + '</span>';
      if (vp.summary) { var sm = $('[data-v-summary]'); sm.textContent = vp.summary; sm.hidden = false; }
      $('[data-v-content]').innerHTML = render(vp.content);
      $('[data-v-tags]').innerHTML = (vp.tags || []).map(function (t) { return '<span class="post-tag">' + esc(t) + '</span>'; }).join('');
    }
  }
})();
