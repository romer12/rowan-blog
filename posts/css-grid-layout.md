---
title: CSS Grid 布局速查：两栏博客是这样排出来的
date: 2026-11-08
summary: 用最小的最少代码实现自适应的内容区与侧栏布局。
category: CSS
tags: [前端, CSS]
views: 74
author: BlogMe Author
---

## 基本骨架

主体区域使用 Grid 分成两栏，窄屏下自动折叠成单栏。

```css
.site-main {
  display: grid;
  grid-template-columns: 1fr 300px;
  gap: 2rem;
}
```

## 关键细节

### min-width: 0

网格项默认 min-width 为 auto，长内容会把布局撑破，记得重置。

### 响应式断点

在 1024px 以下隐藏侧栏，文章正文占满宽度，移动端阅读更舒适。

## 结语

Grid 的价值在于把「布局意图」直接写进 CSS，而不是靠一堆嵌套容器。
