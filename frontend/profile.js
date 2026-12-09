// 沿线剖面入口：desk.js 点击「查看沿线剖面」时动态 import 本文件。
// 实际的版本锁定、拆包分片核对与渲染逻辑在 src/atlas/atlas-runtime.ts，
// 由 Vite 一并打进 desk 入口的构建图；这里保留既有 renderProfile 契约。
export { renderProfile } from './src/atlas/atlas-runtime'
