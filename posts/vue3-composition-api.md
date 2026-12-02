---
title: Vue 3 组合式 API 实践笔记
date: 2026-11-15
summary: 从选项式迁移到组合式 API 时，真正提升可维护性的几个习惯。
category: 前端
tags: [前端, Vue]
views: 96
author: BlogMe Author
---

## 为什么要换

组合式 API 解决的核心问题是**关注点分散**：同一个功能的代码不再被拆到 data、methods、watch 等不同区块里。

## 我习惯的组织方式

### 按功能拆分 composable

把请求、状态、副作用封进独立文件，组件只做编排。

```js
import { ref, onMounted } from "vue";

export function useArticles() {
  const list = ref([]);
  const loading = ref(false);
  onMounted(async () => { list.value = await fetchList(); });
  return { list, loading };
}
```

### 明确响应式边界

不需要响应式的数据就别用 ref，避免过度代理带来的心智负担。

## 小结

工具本身不保证质量，清晰的边界和命名才会。
