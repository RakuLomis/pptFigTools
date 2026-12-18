import './styles.css';

const app = document.querySelector<HTMLDivElement>('#app');

if (app) {
  app.innerHTML = `
    <main class="shell">
      <header class="hero">
        <span class="eyebrow">WPS 演示加载项</span>
        <h1>图元吸附画板</h1>
        <p>直线端点吸附圆心与圆周 12 等分点</p>
      </header>
      <section class="placeholder">
        <strong>正在连接 WPS…</strong>
        <p>如果长时间没有进入画板，请刷新页面或重新打开任务窗格。</p>
      </section>
    </main>
  `;
}
