const button = document.querySelector('#open');

async function openProfile() {
  const { renderProfile } = await import('./profile.js');
  await renderProfile(document.querySelector('#profile'));
}

button?.addEventListener('click', () => {
  void openProfile();
});

// 性能报告 / 资产复核清单“点回对应生产观察”时，地址携带 observation/obs，
// 页面打开后自动完成原来的沿线剖面查阅并定位到对应观察段。
const params = new URLSearchParams(window.location.search);
const hashTarget = /(?:observation|obs)[=/]([a-z0-9-]+)/i.test(window.location.hash) || /^#\/?[a-z0-9-]+$/i.test(window.location.hash);
if (params.get('observation') || params.get('obs') || hashTarget) {
  // 模块脚本在 HTML 解析后执行，按钮已存在；稍候触发以确保版本栏完成布局。
  window.setTimeout(() => button?.click(), 80);
}
