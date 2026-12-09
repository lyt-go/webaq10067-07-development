<template>
  <div class="app-shell">
    <aside class="app-side">
      <h1 class="app-title">性能剖析分析台</h1>
      <nav class="nav-list">
        <RouterLink v-for="item in navItems" :key="item.path" :to="item.path" class="nav-item" :data-testid="item.testid">
          {{ item.label }}
        </RouterLink>
      </nav>
    </aside>
    <main class="app-main">
      <header class="app-head">
        <span class="head-desc">登记性能剖析剖面，核对操作前后的资源传输时间序列及脚本加载差异。</span>
      </header>
      <RouterView :key="$route.path" />
    </main>
  </div>
</template>

<script setup lang="ts">
const navItems = [
  { label: "运营概览", path: "/", testid: "nav-overview" },
  { label: "生产发布复核", path: "/release", testid: "nav-release" },
  { label: "剖析剖面", path: "/profile", testid: "nav-profile" },
  { label: "资源捆包", path: "/bundle", testid: "nav-bundle" },
  { label: "拆包分片", path: "/chunk", testid: "nav-chunk" },
  { label: "加载时序", path: "/waterfall", testid: "nav-waterfall" },
  { label: "脚本开销", path: "/scriptcost", testid: "nav-scriptcost" },
  { label: "布局偏移", path: "/layout", testid: "nav-layout" },
  { label: "绘制事件", path: "/paint", testid: "nav-paint" },
  { label: "缓存策略", path: "/cache", testid: "nav-cache" },
  { label: "预加载项", path: "/prefetch", testid: "nav-prefetch" },
  { label: "字体加载", path: "/font", testid: "nav-font" },
  { label: "图片加载", path: "/image", testid: "nav-image" },
  { label: "三方脚本", path: "/thirdparty", testid: "nav-thirdparty" },
  { label: "DOM节点", path: "/dom", testid: "nav-dom" },
  { label: "懒加载项", path: "/lazy", testid: "nav-lazy" },
  { label: "摇树结果", path: "/tree", testid: "nav-tree" },
  { label: "性能报告", path: "/report", testid: "nav-report" },
  { label: "性能基线", path: "/baseline", testid: "nav-baseline" },
  { label: "对比分析", path: "/compare", testid: "nav-compare" },
]
</script>
