---
title: 再谈 JavaScript 事件循环：宏任务与微任务
date: 2026-10-28
summary: 通过几个具体例子，理清异步代码真正的执行顺序。
category: JavaScript
tags: [JavaScript, 基础]
views: 152
author: BlogMe Author
---

## 一句话概括

同步代码执行完 → 清空微任务队列 → 取一个宏任务执行 → 再清空微任务，如此循环。

## 示例

```js
console.log("start");
setTimeout(() => console.log("timeout"), 0);
Promise.resolve().then(() => console.log("promise"));
console.log("end");
// start → end → promise → timeout
```

## 常见误区

- `setTimeout(fn, 0)` 并不是立即执行
- Promise 回调属于微任务，优先级高于定时器
- 大量微任务会阻塞渲染，注意拆分

## 实践建议

遇到顺序问题先画队列，不要凭直觉猜。
