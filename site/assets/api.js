/**
 * BlogMe 真实后端 API 客户端（原生 fetch，零依赖）
 * ------------------------------------------------------------------
 * 静态页默认不发起任何请求；后续需要真实数据时直接调用 window.BlogAPI。
 *
 * 配置优先级：
 *   1) 页面里 <script>window.BLOG_API_CONFIG = {...}</script> 覆盖
 *   2) localStorage 的 blogme-api-base（便于临时切换环境）
 *   3) 默认值 http://localhost:8081/api/v1
 *
 * 后端约定（来自 badger-cms web 服务）：
 *   - 响应体：{ code: 0, message: '', data: ... }，code !== 0 视为失败
 *   - 写接口（POST/PUT/PATCH/DELETE）需带 X-Timestamp / X-Nonce 防重放头
 *   - 资源 URL 可能是相对路径，需与 IMAGE_BASE 拼接
 */
(function (global) {
  'use strict';

  var DEFAULT_BASE = 'http://localhost:8081/api/v1';
  var DEFAULT_IMAGE_BASE = 'http://localhost:8081';

  function readStore(key) {
    try { return localStorage.getItem(key) || ''; } catch (_) { return ''; }
  }

  var override = global.BLOG_API_CONFIG || {};
  var API_BASE = String(override.apiBase || readStore('blogme-api-base') || DEFAULT_BASE).replace(/\/+$/, '');
  var IMAGE_BASE = String(override.imageBase || readStore('blogme-image-base') || DEFAULT_IMAGE_BASE).replace(/\/+$/, '');

  // 最近一次错误，便于调用方展示友好提示
  var lastError = '';

  function generateNonce() {
    var bytes = new Uint8Array(12);
    if (global.crypto && global.crypto.getRandomValues) global.crypto.getRandomValues(bytes);
    else for (var i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    return Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  /** 资源地址转绝对 URL */
  function assetURL(path) {
    if (!path) return '';
    if (/^(https?:|data:|blob:|\/\/)/i.test(path)) return path.indexOf('//') === 0 ? 'https:' + path : path;
    return IMAGE_BASE + (path.charAt(0) === '/' ? '' : '/') + path;
  }

  /**
   * 统一请求入口。
   * @param {string} endpoint 例如 '/posts/slug/comments'（可带 query）
   * @param {object} options  fetch options，额外支持 { query: {} }
   * @returns {Promise<*>} 成功返回 data 字段；失败返回 null（并写入 lastError）
   */
  async function request(endpoint, options) {
    options = options || {};
    var method = String(options.method || 'GET').toUpperCase();
    var url = API_BASE + (endpoint.charAt(0) === '/' ? '' : '/') + endpoint;

    if (options.query) {
      var params = new URLSearchParams();
      Object.keys(options.query).forEach(function (k) {
        var v = options.query[k];
        if (v !== undefined && v !== null && v !== '') params.append(k, v);
      });
      var qs = params.toString();
      if (qs) url += (url.indexOf('?') === -1 ? '?' : '&') + qs;
    }

    var headers = new Headers(options.headers || {});
    // 写接口附带防重放头
    if (['POST', 'PUT', 'PATCH', 'DELETE'].indexOf(method) !== -1) {
      headers.set('X-Timestamp', String(Math.floor(Date.now() / 1000)));
      headers.set('X-Nonce', generateNonce());
    }

    lastError = '';
    try {
      var response = await fetch(url, {
        method: method,
        headers: headers,
        body: options.body,
        credentials: options.credentials || 'same-origin',
        cache: options.cache
      });
      var payload = null;
      try { payload = await response.json(); } catch (_) { /* 非 JSON 响应 */ }
      if (!response.ok || !payload || payload.code !== 0) {
        throw new Error((payload && payload.message) || ('HTTP ' + response.status));
      }
      return payload.data;
    } catch (err) {
      lastError = (err && err.message) || '请求失败';
      console.error('[BlogAPI] ' + method + ' ' + endpoint + ' 失败:', err);
      return null;
    }
  }

  // 便捷方法
  function get(endpoint, query, options) {
    return request(endpoint, Object.assign({}, options || {}, { method: 'GET', query: query }));
  }
  function postJSON(endpoint, body, options) {
    return request(endpoint, Object.assign({}, options || {}, {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, (options && options.headers) || {}),
      body: JSON.stringify(body || {})
    }));
  }

  // 字段归一化：后端 nickname/count 等与页面字段对齐
  function normalizeComment(c) {
    if (!c) return c;
    return Object.assign({}, c, {
      authorName: c.authorName || c.nickname || '访客',
      avatar: assetURL(c.avatar),
      replies: (c.replies || []).map(normalizeComment)
    });
  }

  var api = {
    config: { apiBase: API_BASE, imageBase: IMAGE_BASE },
    request: request,
    get: get,
    post: postJSON,
    assetURL: assetURL,
    getLastError: function () { return lastError; },
    generateNonce: generateNonce,

    // 文章
    getPosts: function (params) { return get('/posts', params); },
    getPost: function (slug) { return get('/posts/' + encodeURIComponent(slug)); },
    recordView: function (slug) { return postJSON('/posts/' + encodeURIComponent(slug) + '/view'); },

    // 评论：GET 返回 { list, total }（归一化后 list 带 apiTotal）
    getComments: async function (slug) {
      var data = await get('/posts/' + encodeURIComponent(slug) + '/comments');
      if (!data) return null;
      var list = (Array.isArray(data) ? data : (data.list || [])).map(normalizeComment);
      var total = data.total !== undefined ? data.total : list.length;
      list.apiTotal = total;
      return { list: list, total: total };
    },
    postComment: function (slug, payload) {
      return postJSON('/posts/' + encodeURIComponent(slug) + '/comments', payload);
    },
    likeComment: function (id) { return postJSON('/comments/' + encodeURIComponent(id) + '/like'); },

    // 其他
    getCategories: function () { return get('/categories'); },
    getArchives: function () { return get('/archives'); },
    getLinks: function () { return get('/friend-links'); },
    getSiteConfig: function () { return get('/site/config'); },
    submitMessage: function (payload) { return postJSON('/messages', payload); }
  };

  global.BlogAPI = api;
})(window);
