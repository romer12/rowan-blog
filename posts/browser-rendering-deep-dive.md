---
title: 浏览器渲染原理深度解析：从 URL 到像素的完整旅程
date: 2026-11-25
summary: 一篇把导航、解析、布局、绘制、合成讲透的长文，包含 30 余个层级标题，专门用来检验多级目录的渲染与滚动同步效果。
category: 前端
tags: [前端, 浏览器, 性能优化]
views: 301
author: BlogMe Author
---

## 第一章：从输入 URL 开始

当你在地址栏敲下回车，浏览器要做的事情远比想象中多。这一章先把整个流程串起来，后面再逐段拆开。

### 1.1 导航流程总览

#### 1.1.1 URL 解析

浏览器先判断输入是搜索词还是 URL，然后补齐协议、解析出 host、path、port 等信息。

#### 1.1.2 DNS 查询

依次查浏览器缓存、系统缓存、hosts 文件、递归 DNS 服务器，拿到 IP 地址。

#### 1.1.3 TCP 与 TLS

三次握手建立连接，HTTPS 还要完成 TLS 握手交换密钥。

```text
DNS -> TCP 三次握手 -> TLS 握手 -> HTTP 请求 -> 响应
```

### 1.2 响应处理

#### 1.2.1 状态码与缓存

200、304、301、404 这些状态码决定了后续是解析内容还是走缓存。

#### 1.2.2 内容编码

gzip / br 压缩在传输层解压，这一步通常透明但会影响首字节时间。

## 第二章：HTML 解析与 DOM 构建

### 2.1 字节到字符

#### 2.1.1 解码

根据 Content-Type 或 meta charset 把字节流解码成字符串。

#### 2.1.2 分词

分词器把字符串切成 token，比如 `<div>`、`</div>`、属性、文本节点。

### 2.2 树构建

#### 2.2.1 DOM 树

token 依次入栈形成 DOM 树，遇到 script 可能阻塞解析。

#### 2.2.2 CSSOM 树

CSS 同样被解析成树状结构，样式计算时会做层叠与继承。

### 2.3 阻塞与优化

#### 2.3.1 关键渲染路径

DOM 和 CSSOM 都构建完才能进入渲染树，任何一环慢都会拖慢首屏。

#### 2.3.2 defer 与 async

```html
<script src="a.js" defer></script>
<script src="b.js" async></script>
```

## 第三章：渲染树与布局

### 3.1 渲染树构建

#### 3.1.1 可见性过滤

display:none 的节点不进渲染树，visibility:hidden 的会进但不绘制。

#### 3.1.2 伪元素

::before / ::after 会作为节点参与渲染树构建。

### 3.2 布局计算

#### 3.2.1 盒模型

content、padding、border、margin 共同决定元素占据的空间。

#### 3.2.2 布局模式

普通流、浮动、Flex、Grid 各自的布局算法不同，代价也不同。

### 3.3 重排与重绘

#### 3.3.1 触发重排的操作

- 读写 offsetWidth / scrollTop
- 改变窗口尺寸
- 增删 DOM 节点

#### 3.3.2 如何减少

批量读写、使用 transform 代替 top、用 DocumentFragment。

## 第四章：绘制与合成

### 4.1 绘制阶段

#### 4.1.1 绘制顺序

背景、边框、文字、阴影按顺序绘制，层叠上下文决定前后关系。

#### 4.1.2 图层提升

会创建独立图层的属性：transform、opacity、will-change、position:fixed。

### 4.2 合成阶段

#### 4.2.1 合成线程

合成线程在不阻塞主线程的情况下把图层合成最终图像。

#### 4.2.2 GPU 加速

transform 和 opacity 动画可以完全在合成线程完成，不触发重排重绘。

```css
.box {
  transition: transform .3s;
  will-change: transform;
}
```

## 第五章：性能指标

### 5.1 Core Web Vitals

#### 5.1.1 LCP

最大内容绘制，衡量加载速度，良好阈值 2.5 秒以内。

#### 5.1.2 INP

交互到下一次绘制，衡量响应性，良好阈值 200 毫秒以内。

#### 5.1.3 CLS

累积布局偏移，衡量视觉稳定性，良好阈值 0.1 以内。

### 5.2 采集方式

#### 5.2.1 PerformanceObserver

```js
const po = new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) console.log(entry);
});
po.observe({ type: 'largest-contentful-paint' });
```

#### 5.2.2 实验室与现场数据

Lighthouse 是实验室数据，Web Vitals 上报才是真实用户体验。

## 第六章：实战优化清单

### 6.1 加载阶段

#### 6.1.1 压缩与 CDN

静态资源上 CDN，开启 Brotli 压缩和长缓存。

#### 6.1.2 图片优化

WebP/AVIF 格式、响应式 srcset、懒加载。

### 6.2 渲染阶段

#### 6.2.1 Critical CSS

首屏关键样式内联，其余异步加载。

#### 6.2.2 虚拟列表

长列表只渲染可视区域，避免一次性创建上万个节点。

### 6.3 交互阶段

#### 6.3.1 防抖与节流

高频事件用防抖或节流控制执行频率。

#### 6.3.2 时间切片

把长任务拆成多个小任务，用 requestIdleCallback 或 scheduler。

## 结语

理解渲染原理不是为了背流程，而是当性能出问题时知道该往哪里看。
