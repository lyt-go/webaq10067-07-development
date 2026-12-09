# 性能剖析分析台

登记性能剖析剖面，核对操作前后的资源传输时间序列及脚本加载差异。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── desk.html / desk.js / profile.js  生产图册（现场路线图册）独立入口与沿线剖面
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/views/ReleaseView.vue        生产资产发布 · 资产复核清单（/release）
│   ├── src/domain/           每个模块独立数据计算与状态逻辑（含 atlas-release 发布核对）
│   ├── src/atlas/            图册运行时与发布编排（release-service / atlas-runtime）
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理；双 HTML 入口）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 剖析剖面 | `profile` | 剖析剖面 | 剖面名称、采集时刻、页面URL |
| 资源捆包 | `bundle` | 资源捆包 | 捆包名称、文件数量、总体积 |
| 拆包分片 | `chunk` | 拆包分片 | 分片编号、所属捆包、分片尺寸 |
| 加载时序 | `waterfall` | 加载时序 | 请求编号、资源路径、耗时毫秒 |
| 脚本开销 | `scriptcost` | 脚本开销 | 脚本路径、解析耗时、执行耗时 |
| 布局偏移 | `layout` | 布局偏移 | 偏移分数、触发元素、记录时刻 |
| 绘制事件 | `paint` | 绘制事件 | 事件类型、涉及元素、发生时刻 |
| 缓存策略 | `cache` | 缓存策略 | 资源路径、缓存命中、过期策略 |
| 预加载项 | `prefetch` | 预加载项 | 目标路径、预载策略、触发时机 |
| 字体加载 | `font` | 字体加载 | 字体名称、文件格式、加载耗时 |
| 图片加载 | `image` | 图片加载 | 图片路径、原始尺寸、压缩比 |
| 三方脚本 | `thirdparty` | 三方脚本 | 脚本来源、注入方式、加载后果 |
| DOM节点 | `dom` | DOM节点 | 节点标签、子节点数、渲染时刻 |
| 懒加载项 | `lazy` | 懒加载项 | 组件路径、可见阈值、触发滚动 |
| 摇树结果 | `tree` | 摇树结果 | 入口模块、移除导出、回收体积 |
| 性能报告 | `report` | 性能报告 | 报告标题、覆盖版本、生成时刻 |
| 性能基线 | `baseline` | 性能基线 | 基线版本、测量指标、基线数值 |
| 对比分析 | `compare` | 对比分析 | 基准剖面、目标剖面、差异比率 |

## 生产图册发布核对（双版本）

`desk.html` 是独立的「现场路线图册」生产资产入口（构建时与 `index.html` 同为 Vite 入口），
`desk.js` 点击「查看沿线剖面」时动态加载 `profile.js`，剖面运行时位于
`frontend/src/atlas/atlas-runtime.ts`，版本契约与核对逻辑集中在
`frontend/src/domain/atlas-release.ts`，异步发布编排位于
`frontend/src/atlas/release-service.ts`，发布/复核页面为
`frontend/src/views/ReleaseView.vue`（路由 `/release`，侧边导航「生产发布复核」）。

- 一次发布单涉及两个图册版本：旧版 `1.0.0`（`?atlas=old`，资源块 `BLK-ATLAS-LINE-V1`）
  与新版 `2.0.0`（`?atlas=new`，资源块 `BLK-ATLAS-LINE-V2`）；深链可用
  `desk.html?atlas=old&observation=donggu` 直接定位某份生产观察。
- 确认发布前必须从「拆包分片」清单（`chunk` 模块）逐项核对三项：
  图册首页入口（真实抓取 `desk.html` 校验标记）、沿线剖面点击入口（解析 desk 脚本并确认
  引用 profile 运行时）、图册点击引用的资源块全部分片（在册且已确认、捆包已确认）。
  只通过首页而剖面缺片时，发布被拦截，结论为「不能给出全流程可用结论」，关联性能报告
  不会被置为已确认；`/report` 页面上关联图册版本的报告执行「发布报告」走同一闸门。
- 每份生产观察（北坡/山脊/东谷）在「资产复核清单」中给出 `可继续办理 / 暂不可办理`
  结论；发布状态、核对结果、图册查阅请求与发布动态持久化在
  `localStorage` 键 `perf-profile-desk:atlas-release:v1`，跨页通过轮询与
  `storage` 事件同步。
- 图册查阅请求在受理时锁定版本：发布确认把生效版本切到新版后，旧图册已在途/已受理的
  查阅仍按旧版契约与旧里程渲染，不会改拿新版资源。
- 「回滚当前发布」把生效版本切回上一版；新旧两份已确认报告（`REPO-ATLAS-OLD` /
  `REPO-ATLAS-NEW`）状态不变，报告行与复核清单中的「点回对应生产观察」深链在回滚后
  仍可分别打开对应版本的真实资源。
- 首次播种的基线刻意保留旧版缺片事故（`CHUN-ATLAS-V1-03` 不在清单）；可在发布页用
  「补齐缺片并重新核对」修复，或在「拆包分片」模块登记并确认对应分片后重新核对。
  「重置发布演练」会把发布单及图册相关示例模块恢复到该基线。

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `perf-profile-desk:entries` 这一项，或调用 `resetModule(模块)`。
