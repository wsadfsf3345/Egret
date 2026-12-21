// End-to-end verification of the built MV3 extension in local Edge.
// Loads dist/ as an unpacked extension, opens the extension page and drives it
// against a local mock API server (no CORS headers, proving the background
// service worker performs the cross-origin fetch).
//
// Run: npm run build && node scripts/e2e-extension.mjs
import { chromium } from 'playwright-core';
import http from 'node:http';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const EDGE = process.env.EGRET_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const distDir = resolve('dist');
const shotsDir = process.env.EGRET_SHOTS || resolve(tmpdir(), 'egret-e2e');
await mkdir(shotsDir, { recursive: true });

const failures = [];
function check(condition, message) {
  if (condition) {
    console.log('  ✓', message);
  } else {
    failures.push(message);
    console.log('  ✗', message);
  }
}

/* ------------------------------------------------------------------ */
/* Mock API server (deliberately no CORS headers)                      */
/* ------------------------------------------------------------------ */
const echoRequests = [];
const server = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString('utf8');
  const url = new URL(req.url, 'http://localhost');
  const sendJson = (status, data, extra = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...extra });
    res.end(JSON.stringify(data));
  };
  if (url.pathname === '/todos/1') {
    sendJson(200, { userId: 1, id: 1, title: 'mock todo', completed: false, nested: { owner: 'egret' } });
  } else if (url.pathname === '/todos') {
    const limit = Number(url.searchParams.get('_limit') || 3);
    sendJson(200, Array.from({ length: limit }, (_, i) => ({ userId: 1, id: i + 1, title: `todo ${i + 1}` })));
  } else if (url.pathname === '/echo') {
    echoRequests.push({ method: req.method, headers: req.headers, body, url: req.url });
    sendJson(200, { method: req.method, url: req.url, headers: req.headers, body, echo: 'ok' });
  } else if (url.pathname === '/status/404') {
    sendJson(404, { error: 'not found' });
  } else if (url.pathname === '/redirect') {
    res.writeHead(302, { Location: '/todos/1' });
    res.end();
  } else if (url.pathname === '/slow') {
    setTimeout(() => sendJson(200, { slow: true }), 1600);
  } else if (url.pathname === '/large') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('x'.repeat(2 * 1024 * 1024));
  } else if (url.pathname === '/text') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('hello plain text');
  } else if (url.pathname === '/long') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    const lines = Array.from(
      { length: 180 },
      (_, i) => `line-${String(i + 1).padStart(3, '0')} ${'x'.repeat(240)}`,
    );
    res.end(lines.join('\n'));
  } else if (url.pathname === '/html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><body><h1 id="mock">Mock HTML</h1><script>window.parent.postMessage("pwn", "*")</script></body></html>');
  } else if (url.pathname === '/image') {
    // 1x1 red PNG
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lV0z4QAAAABJRU5ErkJggg==',
      'base64',
    );
    res.writeHead(200, { 'Content-Type': 'image/png' });
    res.end(png);
  } else if (url.pathname === '/binary') {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
    res.end(Buffer.from([0, 1, 2, 3, 250, 251, 252, 253, 254, 255]));
  } else {
    sendJson(404, { error: 'unknown route' });
  }
});
await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;
console.log('Mock API:', base);

/* ------------------------------------------------------------------ */
/* Launch Edge with the unpacked extension                             */
/* ------------------------------------------------------------------ */
const userDataDir = await mkdtemp(join(tmpdir(), 'egret-edge-'));
const context = await chromium.launchPersistentContext(userDataDir, {
  executablePath: EDGE,
  headless: true,
  viewport: { width: 1440, height: 900 },
  args: [
    `--disable-extensions-except=${distDir}`,
    `--load-extension=${distDir}`,
    '--no-first-run',
    '--no-default-browser-check',
  ],
});

try {
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15000 });
  const extensionId = new URL(worker.url()).host;
  console.log('Extension loaded, id =', extensionId);

  const page = await context.newPage();
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push('PAGEERROR: ' + err.message));

  await page.goto(`chrome-extension://${extensionId}/index.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.workbench', { timeout: 10000 });
  await page.waitForTimeout(500);
  check((await page.title()) === 'Egret API Studio', '扩展页面正常加载（index.html）');
  check(await page.locator('.panel-explorer').isVisible(), '资源管理器可见');
  check((await page.locator('.tree-request-row').count()) === 5, '示例工作区包含 5 个请求');
  const methodBadgeStyles = await page.locator('.tree-request-row .method-badge').evaluateAll((els) =>
    els.map((el) => {
      const style = getComputedStyle(el);
      return { text: (el.textContent || '').trim(), background: style.backgroundColor, color: style.color };
    }),
  );
  check(
    methodBadgeStyles.length === 5 &&
      methodBadgeStyles.every((item) => item.background === 'rgba(0, 0, 0, 0)') &&
      methodBadgeStyles.some((item) => item.text === 'GET' && item.color === 'rgb(78, 201, 176)') &&
      methodBadgeStyles.some((item) => item.text === 'POST' && item.color === 'rgb(226, 185, 111)'),
    '请求列表方法标识仅保留彩色文字，已去除灰色背景',
  );
  const defaultBrandStyle = await page.locator('.statusbar-brand').evaluate((el) => {
    const style = getComputedStyle(el);
    return { background: style.backgroundColor, color: style.color, attr: el.getAttribute('data-workspace-color') };
  });
  const titleBrandIcon = await page
    .locator('.workspace-switch svg')
    .first()
    .evaluate((el) => getComputedStyle(el).color);
  check(
    defaultBrandStyle.background === 'rgb(53, 116, 240)' &&
      defaultBrandStyle.color === 'rgb(255, 255, 255)' &&
      defaultBrandStyle.attr === '#3574f0',
    `状态栏工作区文本使用工作区主题色背景（${defaultBrandStyle.background}）`,
  );
  check(titleBrandIcon === 'rgb(53, 116, 240)', `标题栏工作区图标使用工作区主题色（${titleBrandIcon}）`);

  /* ---------------- Title bar: logo-only brand + menubar ---------- */
  check(
    (await page.locator('.titlebar .brand').innerText()).trim() === '' &&
      (await page.locator('.titlebar .brand-name, .titlebar .brand-sub').count()) === 0,
    '左上角仅保留 LOGO，已移除文字',
  );
  const menubarLabels = (await page.locator('.app-menubar .menubar-btn').allInnerTexts()).map((text) => text.trim());
  check(
    menubarLabels.join(',') === '应用,编辑,视图,搜索,工具,扩展,工作区,高级,帮助',
    `标题栏菜单在编辑与帮助之间新增视图 / 搜索 / 工具 / 扩展 / 工作区 / 高级（${menubarLabels.join(',')}）`,
  );
  await page.locator('.app-menubar .menubar-btn', { hasText: '视图' }).click();
  await page.waitForSelector('.view-menu');
  const viewMenuText = (await page.locator('.view-menu .dropdown-item').allInnerTexts()).map((text) =>
    text.replace(/\s+/g, ' ').trim(),
  );
  check(
    ['深色', '白色', '淡黄色', '自定义主题', '左右拆分', '上下拆分', '合并拆分'].every((label) =>
      viewMenuText.some((item) => item.includes(label)),
    ),
    `视图菜单提供三种预设主题 / 自定义主题与左右拆分 / 上下拆分 / 合并拆分（${viewMenuText.length} 项）`,
  );
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check((await page.locator('.view-menu').count()) === 0, '按 Esc 关闭视图菜单');

  // Help → About side panel with gray folder graphic.
  await page.locator('.app-menubar .menubar-btn', { hasText: '帮助' }).click();
  await page.locator('.help-menu .dropdown-item', { hasText: '关于' }).click();
  await page.waitForSelector('.side-panel[data-panel="about"]');
  const aboutVersion = await page.locator('.side-panel .about-version').first().innerText();
  const folderFills = await page
    .locator('.about-folder-art [fill]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('fill') || ''));
  const allGray = folderFills.length > 0 && folderFills.every((hex) => {
    const match = /^#([0-9a-f]{6})$/i.exec(hex);
    if (!match) return false;
    const value = parseInt(match[1], 16);
    const r = (value >> 16) & 255;
    const g = (value >> 8) & 255;
    const b = value & 255;
    return Math.max(r, g, b) - Math.min(r, g, b) <= 20;
  });
  check(aboutVersion.includes('v0.0.9-network.1') && (await page.locator('.about-folder-art').count()) === 1, `帮助 → 关于打开侧边栏并显示版本（${aboutVersion}）与文件夹图片`);
  check(allGray, '关于侧边栏文件夹图片已替换为灰色调');
  await page.screenshot({ path: join(shotsDir, '00-about-sidebar.png') });
  await page.locator('.side-panel .side-panel-header .icon-btn').click();
  check((await page.locator('.side-panel').count()) === 0, '关于侧边栏可关闭');

  // App menu items + Settings placeholder side panel.
  await page.locator('.app-menubar .menubar-btn', { hasText: '应用' }).click();
  const appMenuText = (await page.locator('.app-menu .dropdown-item').allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim());
  check(
    ['打开设置', '新建请求', '关闭请求', '新建文件夹', '新建标签页'].every((label) => appMenuText.some((item) => item.includes(label))),
    `应用菜单包含设置 / 新建请求 / 关闭请求 / 新建文件夹 / 新建标签页（${appMenuText.join(' | ')}）`,
  );
  await page.locator('.app-menu .dropdown-item', { hasText: '打开设置' }).click();
  await page.waitForSelector('.side-panel[data-panel="settings"] [data-settings-panel]');
  const earlySettingsText = await page.locator('.side-panel').innerText();
  check(
    (await page.locator('.side-panel [data-settings-panel]').count()) === 1 &&
      ['应用设置', '外观与主题', '网络请求', '界面字体', '代码字体', '界面字号', '编辑器字号', '默认超时时间', '自动跟随重定向', '最大响应大小'].every((label) =>
        earlySettingsText.includes(label),
      ),
    '应用 → 打开设置显示应用设置侧边栏（外观 / 字体 / 字号 / 主题 / 网络）',
  );
  await page.screenshot({ path: join(shotsDir, '00-app-settings.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check((await page.locator('.side-panel').count()) === 0, '按 Esc 关闭侧边栏');

  // Edit menu entries.
  await page.locator('.app-menubar .menubar-btn', { hasText: '编辑' }).click();
  const editMenuText = (await page.locator('.edit-menu .dropdown-item').allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim());
  check(
    ['撤销', '恢复', '复制', '粘贴'].every((label) => editMenuText.some((item) => item.includes(label))),
    `编辑菜单包含撤销 / 恢复 / 复制 / 粘贴（${editMenuText.join(' | ')}）`,
  );
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check((await page.locator('.edit-menu').count()) === 0, '按 Esc 关闭标题栏下拉菜单');

  /* ---------------- View menu: themes ---------------------------- */
  const openViewMenu = async () => {
    await page.locator('.app-menubar .menubar-btn', { hasText: '视图' }).click();
    await page.waitForSelector('.view-menu');
  };
  const readThemeState = async () =>
    page.evaluate(() => {
      const root = document.documentElement;
      const style = getComputedStyle(root);
      return {
        mode: root.dataset.theme,
        bodyBg: getComputedStyle(document.body).backgroundColor,
        bg1: style.getPropertyValue('--bg-1').trim(),
        accent: style.getPropertyValue('--accent').trim(),
      };
    });
  await openViewMenu();
  await page.locator('.view-menu [data-theme-option="light"]').click();
  await page.waitForTimeout(250);
  let themeState = await readThemeState();
  check(
    themeState.mode === 'light' &&
      themeState.bodyBg === 'rgb(255, 255, 255)' &&
      themeState.bg1 === '#ffffff' &&
      themeState.accent === '#2563eb',
    `视图 → 白色切换亮色主题并更新全局变量（${themeState.bodyBg} / ${themeState.accent}）`,
  );
  await page.screenshot({ path: join(shotsDir, '02-theme-light.png') });
  await openViewMenu();
  await page.locator('.view-menu [data-theme-option="sepia"]').click();
  await page.waitForTimeout(250);
  themeState = await readThemeState();
  check(
    themeState.mode === 'sepia' &&
      themeState.bodyBg === 'rgb(248, 241, 223)' &&
      themeState.bg1 === '#f8f1df' &&
      themeState.accent === '#a35a00',
    `视图 → 淡黄色切换护眼主题（${themeState.bodyBg} / ${themeState.accent}）`,
  );
  await page.screenshot({ path: join(shotsDir, '02-theme-sepia.png') });
  await openViewMenu();
  await page.locator('.view-menu [data-theme-option="custom"]').click();
  await page.waitForSelector('.theme-dialog');
  check(
    (await page.locator('.theme-dialog .theme-color-row').count()) === 4 &&
      (await page.locator('.theme-custom-preview').isVisible()),
    '视图 → 自定义主题打开四色调色板弹窗并展示实时预览',
  );
  await page.locator('.theme-dialog input[data-theme-color="background"]').evaluate((el) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(el, '#102030');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(250);
  themeState = await readThemeState();
  check(
    themeState.mode === 'custom' && themeState.bodyBg === 'rgb(16, 32, 48)' && themeState.accent === '#3ddc97',
    `自定义主题背景色实时生效（${themeState.bodyBg} / ${themeState.accent}）`,
  );
  await page.locator('.theme-dialog input[data-theme-color="accent"]').evaluate((el) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(el, '#ff3355');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(250);
  themeState = await readThemeState();
  const previewButtonBg = await page
    .locator('.theme-preview-button')
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  check(
    themeState.accent === '#ff3355' && previewButtonBg === 'rgb(255, 51, 85)',
    `自定义主题强调色实时应用并同步预览（${themeState.accent} / ${previewButtonBg}）`,
  );
  await page.screenshot({ path: join(shotsDir, '02-custom-theme.png') });
  await page.locator('.theme-dialog .modal-footer .btn-primary').click();
  await page.waitForTimeout(200);
  check((await page.locator('.theme-dialog').count()) === 0 && (await readThemeState()).mode === 'custom', '自定义主题弹窗关闭后主题保持生效');
  await openViewMenu();
  await page.locator('.view-menu [data-theme-option="dark"]').click();
  await page.waitForTimeout(250);
  themeState = await readThemeState();
  check(
    themeState.mode === 'dark' && themeState.bodyBg === 'rgb(23, 24, 27)' && themeState.accent === '#3574f0',
    `视图 → 深色恢复默认暗色主题（${themeState.bodyBg} / ${themeState.accent}）`,
  );

  /* ---------------- View menu: split editor ---------------------- */
  await openViewMenu();
  await page.locator('.view-menu [data-layout-option="horizontal"]').click();
  await page.waitForSelector('.split-editors.split-horizontal');
  await page.waitForTimeout(500);
  const splitPaneState = await page.evaluate(() => {
    const panes = Array.from(document.querySelectorAll('.editor-pane'));
    return {
      panes: panes.length,
      tabBars: document.querySelectorAll('.request-tabs-bar').length,
      focusedPane: document.querySelector('.editor-pane[data-focused="true"]')?.getAttribute('data-pane'),
      splitActive: document.querySelector('.editor-pane[data-pane="split"] .editor-tab.active')?.getAttribute('title'),
      primaryActive: document.querySelector('.editor-pane[data-pane="primary"] .editor-tab.active')?.getAttribute('title'),
    };
  });
  check(
    splitPaneState.panes === 2 &&
      splitPaneState.tabBars === 2 &&
      splitPaneState.focusedPane === 'split' &&
      splitPaneState.splitActive === splitPaneState.primaryActive &&
      splitPaneState.splitActive?.includes('获取待办详情'),
    `视图 → 左右拆分生成两个独立标签栏窗格，新窗格聚焦并继承当前请求（${splitPaneState.splitActive}）`,
  );
  await page.locator('.tree-request-row', { hasText: '待办列表' }).click();
  await page.waitForTimeout(350);
  const splitTitlesAfterOpen = await page
    .locator('.editor-pane[data-pane="split"] .editor-tab')
    .evaluateAll((els) => els.map((el) => el.getAttribute('title') || ''));
  const primaryTitlesAfterOpen = await page
    .locator('.editor-pane[data-pane="primary"] .editor-tab')
    .evaluateAll((els) => els.map((el) => el.getAttribute('title') || ''));
  check(
    splitTitlesAfterOpen.length === 2 &&
      splitTitlesAfterOpen.some((title) => title.includes('待办列表')) &&
      primaryTitlesAfterOpen.length === 1 &&
      primaryTitlesAfterOpen[0].includes('获取待办详情'),
    '拆分窗格打开新请求不会修改另一窗格的标签栏',
  );
  await page.locator('.editor-pane[data-pane="primary"] .editor-tab.active').click();
  await page.waitForTimeout(200);
  await page.locator('.tree-request-row', { hasText: '获取用户' }).click();
  await page.waitForTimeout(350);
  const independentState = await page.evaluate(() => ({
    focusedPane: document.querySelector('.editor-pane[data-focused="true"]')?.getAttribute('data-pane'),
    primaryActive: document.querySelector('.editor-pane[data-pane="primary"] .editor-tab.active')?.getAttribute('title'),
    primaryCount: document.querySelectorAll('.editor-pane[data-pane="primary"] .editor-tab').length,
    splitActive: document.querySelector('.editor-pane[data-pane="split"] .editor-tab.active')?.getAttribute('title'),
    statusRequest: document.querySelector('.statusbar-request')?.textContent?.trim(),
  }));
  check(
    independentState.focusedPane === 'primary' &&
      independentState.primaryActive?.includes('获取用户') &&
      independentState.primaryCount === 2 &&
      independentState.splitActive?.includes('待办列表') &&
      independentState.statusRequest === '获取用户',
    '点击窗格即可切换焦点，资源管理器在聚焦窗格打开请求且两窗格标签互不影响',
  );
  await page.locator('.editor-pane[data-pane="split"] .editor-tab.active').click();
  await page.waitForTimeout(200);
  check(
    (await page.locator('.statusbar-request').innerText()).trim() === '待办列表',
    '聚焦拆分窗格后状态栏同步显示该窗格当前请求',
  );
  await page.screenshot({ path: join(shotsDir, '03-split-horizontal.png') });
  await openViewMenu();
  await page.locator('.view-menu [data-layout-option="vertical"]').click();
  await page.waitForSelector('.split-editors.split-vertical');
  await page.waitForTimeout(500);
  const verticalTabs = await page
    .locator('.editor-pane[data-pane="split"] .editor-tab')
    .evaluateAll((els) => els.map((el) => el.getAttribute('title') || ''));
  check(
    (await page.locator('.editor-pane').count()) === 2 && verticalTabs.length === 2,
    '视图 → 上下拆分调整拆分方向并保留两个窗格的标签',
  );
  await page.screenshot({ path: join(shotsDir, '03-split-vertical.png') });
  await openViewMenu();
  await page.locator('.view-menu [data-layout-option="merge"]').click();
  await page.waitForTimeout(450);
  const mergedTitles = await page
    .locator('.editor-pane[data-pane="primary"] .editor-tab')
    .evaluateAll((els) => els.map((el) => el.getAttribute('title') || ''));
  const mergedActive = await page.locator('.editor-pane[data-pane="primary"] .editor-tab.active').getAttribute('title');
  check(
    (await page.locator('.editor-pane').count()) === 1 &&
      (await page.locator('.split-editors').count()) === 0 &&
      mergedTitles.length === 3 &&
      ['获取待办详情', '待办列表', '获取用户'].every((name) => mergedTitles.some((title) => title.includes(name))) &&
      Boolean(mergedActive?.includes('待办列表')),
    `视图 → 合并拆分把两窗格标签去重合并回单页并恢复单标签栏（${mergedTitles.join(' | ')}）`,
  );
  await page.locator('.editor-pane[data-pane="primary"] .editor-tab', { hasText: '获取待办详情' }).click({ button: 'right' });
  await page.waitForSelector('.ctx-menu');
  await page.locator('.ctx-menu .ctx-item', { hasText: '关闭其他标签页' }).click();
  await page.waitForTimeout(300);
  check(
    (await page.locator('.editor-pane .editor-tab').count()) === 1 &&
      (await page.locator('.editor-pane .editor-tab.active').getAttribute('title'))?.includes('获取待办详情'),
    '合并后可通过标签菜单清理其他标签并恢复初始状态',
  );

  /* ---------------- URL editor + params sync ---------------------- */
  await page.locator('.tree-request-row', { hasText: '待办详情' }).click();
  await page.waitForTimeout(250);
  const urlInput = page.locator('.url-input');
  await urlInput.fill('{{baseUrl}}/echo?foo=bar&x=1');
  await urlInput.press('Tab');
  await page.waitForTimeout(200);
  const paramKeys = await page.locator('.kv-row .kv-input-key').evaluateAll((els) => els.map((el) => el.value));
  check(paramKeys.join(',') === 'foo,x', `URL 输入 ?foo=bar&x=1 同步到参数表（实际: ${paramKeys.join(',')}）`);

  // Params / Headers hints: close for session and close permanently.
  const paramsHint = page.locator('.request-tab-content .tab-hint');
  const paramsHintActions = (await paramsHint.locator('.tab-hint-action').allInnerTexts()).map((text) => text.trim());
  check(
    paramsHintActions.join(',') === '关闭,关闭且不再提示',
    `参数提示提供“关闭”与“关闭且不再提示”按钮（${paramsHintActions.join(',')}）`,
  );
  await paramsHint.locator('.tab-hint-action').first().click();
  await page.waitForTimeout(150);
  check((await page.locator('.request-tab-content .tab-hint').count()) === 0, '参数提示点击“关闭”后隐藏');
  await page.getByRole('tab', { name: /请求头/ }).click();
  await page.waitForTimeout(150);
  const headersHint = page.locator('.request-tab-content .tab-hint');
  const headersHintActions = (await headersHint.locator('.tab-hint-action').allInnerTexts()).map((text) => text.trim());
  check(
    headersHintActions.join(',') === '关闭,关闭且不再提示',
    `请求头提示提供“关闭”与“关闭且不再提示”按钮（${headersHintActions.join(',')}）`,
  );
  await headersHint.locator('.tab-hint-action').nth(1).click();
  await page.waitForTimeout(150);
  check((await page.locator('.request-tab-content .tab-hint').count()) === 0, '请求头提示点击“关闭且不再提示”后隐藏');
  await page.getByRole('tab', { name: /认证/ }).click();
  await page.waitForTimeout(150);
  const authHint = page.locator('.request-tab-content .tab-hint');
  const authHintActions = (await authHint.locator('.tab-hint-action').allInnerTexts()).map((text) => text.trim());
  check(
    authHintActions.join(',') === '关闭,关闭且不再提示',
    `认证提示提供“关闭”与“关闭且不再提示”按钮（${authHintActions.join(',')}）`,
  );
  await authHint.locator('.tab-hint-action').nth(1).click();
  await page.waitForTimeout(150);
  check((await page.locator('.request-tab-content .tab-hint').count()) === 0, '认证提示点击“关闭且不再提示”后隐藏');
  await page.getByRole('tab', { name: /参数/ }).click();
  await page.waitForTimeout(150);
  check((await page.locator('.request-tab-content .tab-hint').count()) === 0, '“关闭”的提示在当前会话内保持隐藏');

  // Change base URL for this request to our mock server.
  await urlInput.fill(`${base}/echo?foo=bar&x=1`);
  await urlInput.press('Tab');
  await page.waitForTimeout(200);

  /* ---------------- Bypass CORS via background fetch --------------- */
  await page.getByRole('button', { name: /^发送/ }).click();
  await page.waitForSelector('.status-pill', { timeout: 10000 });
  await page.waitForTimeout(500);
  const summary = (await page.locator('.response-header').innerText()).replace(/\n/g, ' | ');
  check(/200 OK/.test(summary), `扩展后台 fetch 成功返回 200（${summary}）`);
  const statusPillStyle = await page.locator('.status-pill').evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      color: style.color,
      background: style.backgroundColor,
      borderStyle: style.borderTopStyle,
      borderWidth: style.borderTopWidth,
    };
  });
  check(
    statusPillStyle.color === 'rgb(123, 212, 125)' &&
      statusPillStyle.background === 'rgba(0, 0, 0, 0)' &&
      statusPillStyle.borderStyle === 'none' &&
      statusPillStyle.borderWidth === '0px',
    `200 OK 状态仅保留绿色文字，无背景无边框（${statusPillStyle.color} / ${statusPillStyle.background} / ${statusPillStyle.borderStyle}）`,
  );
  const responseBody = await page.locator('.response-content').innerText();
  check(responseBody.includes('"echo": "ok"') && responseBody.includes('foo=bar'), '响应体显示 mock /echo 返回内容（含查询参数）');
  check(echoRequests.length === 1 && echoRequests[0].url === '/echo?foo=bar&x=1', 'mock 服务器收到带查询参数的 GET 请求');

  /* ---------------- Response panel toggle arrow ------------------- */
  const responseToggle = page.locator('.request-updated + .response-toggle-btn');
  check(
    (await responseToggle.count()) === 1 &&
      (await responseToggle.getAttribute('title')) === '关闭响应面板' &&
      (await responseToggle.getAttribute('aria-expanded')) === 'true',
    '「更新于」旁显示可关闭响应面板的箭头',
  );
  await responseToggle.click();
  await page.waitForTimeout(350);
  const collapsedWidth = await page.locator('.response-panel-wrap').evaluate((el) => el.getBoundingClientRect().width);
  check(
    (await responseToggle.getAttribute('title')) === '打开响应面板' &&
      (await responseToggle.getAttribute('aria-expanded')) === 'false' &&
      collapsedWidth < 2 &&
      (await page.locator('.resize-separator.collapsed').count()) === 1,
    `点击箭头可关闭响应面板（宽度 ${collapsedWidth.toFixed(1)}px）`,
  );
  await page.screenshot({ path: join(shotsDir, '01-response-collapsed.png') });
  await responseToggle.click();
  await page.waitForTimeout(350);
  const expandedWidth = await page.locator('.response-panel-wrap').evaluate((el) => el.getBoundingClientRect().width);
  check(
    (await responseToggle.getAttribute('title')) === '关闭响应面板' &&
      (await responseToggle.getAttribute('aria-expanded')) === 'true' &&
      expandedWidth > 100 &&
      (await page.locator('.response-content').isVisible()),
    `再次点击箭头可重新打开响应面板（宽度 ${expandedWidth.toFixed(1)}px）`,
  );

  // Params table -> URL sync: disable x row? Just add a row via table add button and check URL.
  await page.getByRole('tab', { name: /参数/ }).click();
  await page.locator('.kv-add').click();
  await page.waitForTimeout(150);
  const newKey = page.locator('.kv-row .kv-input-key').last();
  const newVal = page.locator('.kv-row .kv-col-value input').last();
  await newKey.fill('added');
  await newVal.fill('yes');
  await newVal.press('Tab');
  await page.waitForTimeout(200);
  check((await urlInput.inputValue()).includes('added=yes'), '参数表新增行实时同步到 URL 输入框');
  await page.screenshot({ path: join(shotsDir, '01-echo-response.png') });

  /* ---------------- Auto word wrap toggle ------------------------- */
  const statusWrap = page.locator('.statusbar-toggle');
  const responseWrapState = async () => {
    const cm = page.locator('.response-content .cm-content').first();
    return {
      attr: await statusWrap.getAttribute('data-word-wrap'),
      text: (await statusWrap.innerText()).trim(),
      wrappedCount: await page.locator('.response-content .cm-content.cm-lineWrapping').count(),
      whiteSpace: await cm.evaluate((el) => getComputedStyle(el).whiteSpace).catch(() => ''),
    };
  };
  const wrapOn = await responseWrapState();
  check(
    wrapOn.attr === 'on' &&
      wrapOn.text.includes('自动换行：开') &&
      wrapOn.wrappedCount > 0 &&
      wrapOn.whiteSpace === 'break-spaces',
    `默认开启自动换行且响应 CodeMirror 启用行换行（${wrapOn.whiteSpace}）`,
  );
  const responseTabsInfo = await page.locator('.response-tabs').evaluate((el) => ({
    tabs: Array.from(el.querySelectorAll('.request-tab')).map((tab) => tab.textContent?.trim() || ''),
    otherButtons: el.querySelectorAll('button:not(.request-tab)').length,
    extraControls: el.querySelectorAll('.word-wrap-toggle, .segmented, .response-actions').length,
  }));
  const responseTabsBox = await page.locator('.response-tabs').boundingBox();
  const responseToolbarBox = await page.locator('.response-toolbar').boundingBox();
  const responseToolbarControls = await page.locator('.response-toolbar .word-wrap-toggle, .response-toolbar .segmented').count();
  check(
    responseTabsInfo.tabs.length === 3 &&
      responseTabsInfo.tabs.every((text) => ['响应体', '响应头', '生成代码'].some((label) => text.includes(label))) &&
      responseTabsInfo.otherButtons === 0 &&
      responseTabsInfo.extraControls === 0 &&
      responseToolbarControls >= 2 &&
      Boolean(responseTabsBox && responseToolbarBox) &&
      responseToolbarBox.y >= responseTabsBox.y + responseTabsBox.height - 1,
    '响应页签栏只保留“响应体 / 响应头 / 生成代码”，自动换行与美化等操作位于独立的第二行工具栏',
  );
  await page.locator('.response-toolbar .word-wrap-toggle').click();
  await page.waitForTimeout(200);
  const wrapOff = await responseWrapState();
  check(
    wrapOff.attr === 'off' &&
      wrapOff.text.includes('自动换行：关') &&
      wrapOff.wrappedCount === 0 &&
      wrapOff.whiteSpace === 'pre',
    `响应工具栏可关闭自动换行，状态栏开关同步（${wrapOff.whiteSpace}）`,
  );
  await page.keyboard.press('Alt+Z');
  await page.waitForTimeout(200);
  const wrapRestored = await responseWrapState();
  check(
    wrapRestored.attr === 'on' && wrapRestored.wrappedCount > 0,
    'Alt+Z 快捷键可随时重新开启自动换行',
  );

  /* ---------------- JSON body + POST + response key completion ---- */
  await page.locator('.tree-request-row', { hasText: '创建文章' }).click();
  await page.waitForTimeout(300);
  await urlInput.fill(`${base}/echo`);
  await urlInput.press('Tab');
  await page.getByRole('tab', { name: /请求体/ }).click();
  await page.waitForTimeout(200);
  check(await page.locator('.body-status.valid').isVisible(), '示例 JSON 请求体显示为合法');
  const bodyWrapBtn = page.locator('.body-toolbar .word-wrap-toggle');
  check(
    (await bodyWrapBtn.getAttribute('aria-pressed')) === 'true' &&
      (await page.locator('.body-raw-wrap .cm-content.cm-lineWrapping').count()) === 1,
    '请求体编辑器启用自动换行且工具栏开关处于选中态',
  );
  await bodyWrapBtn.click();
  await page.waitForTimeout(200);
  check(
    (await bodyWrapBtn.getAttribute('aria-pressed')) === 'false' &&
      (await page.locator('.body-raw-wrap .cm-content.cm-lineWrapping').count()) === 0 &&
      (await statusWrap.getAttribute('data-word-wrap')) === 'off',
    '请求体工具栏可关闭自动换行并同步状态栏',
  );
  await bodyWrapBtn.click();
  await page.waitForTimeout(200);
  check(
    (await bodyWrapBtn.getAttribute('aria-pressed')) === 'true' &&
      (await page.locator('.body-raw-wrap .cm-content.cm-lineWrapping').count()) === 1,
    '请求体工具栏可重新开启自动换行',
  );
  await page.getByRole('button', { name: /^发送/ }).click();
  await page.waitForTimeout(1200);
  check(echoRequests.some((r) => r.method === 'POST' && r.body.includes('Egret API Studio')), 'POST JSON 请求体到达 mock 服务器');
  check(echoRequests.some((r) => /application\/json/i.test(r.headers['content-type'] || '')), '自动附带 Content-Type: application/json');
  const echoSummary = await page.locator('.response-header').innerText();
  check(/200 OK/.test(echoSummary), 'POST /echo 返回 200');

  // Switch body to a request whose last response contains userId/title hints.
  await page.locator('.tree-request-row', { hasText: '待办详情' }).click();
  await page.waitForTimeout(300);
  await urlInput.fill(`${base}/todos/1`);
  await urlInput.press('Tab');
  await page.getByRole('button', { name: /^发送/ }).click();
  await page.waitForTimeout(1000);
  const todoText = await page.locator('.response-content').innerText();
  check(todoText.includes('mock todo') && todoText.includes('"owner": "egret"'), 'GET /todos/1 返回并美化 JSON 响应');

  // Generate a JSON response on the same request, then test completion in its body editor.
  await page.locator('.tree-request-row', { hasText: '创建文章' }).click();
  await page.waitForTimeout(300);
  await page.locator('.url-input').fill(`${base}/todos/1`);
  await page.locator('.url-input').press('Tab');
  await page.getByRole('button', { name: /^发送/ }).click();
  await page.waitForTimeout(900);
  const createTodoText = await page.locator('.response-content').innerText();
  check(createTodoText.includes('mock todo') && createTodoText.includes('"owner": "egret"'), '同一请求获取 JSON 响应作为补全数据源');
  await page.getByRole('tab', { name: /请求体/ }).click();
  await page.waitForTimeout(250);
  const cm = page.locator('.body-raw-wrap .cm-content');
  await cm.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('{');
  await page.waitForTimeout(150);
  await page.keyboard.press('Control+Space');
  await page.waitForTimeout(500);
  const completionText = await page.locator('.cm-tooltip-autocomplete').innerText().catch(() => '');
  check(completionText.includes('owner') || completionText.includes('title') || completionText.includes('userId'), `JSON 补全弹出并包含响应字段（${completionText.slice(0, 80).replace(/\n/g, ' ')}）`);
  await page.screenshot({ path: join(shotsDir, '02-json-completion.png') });
  await page.keyboard.press('Escape');

  /* ---------------- Error / 404 display ---------------------------- */
  await page.locator('.tree-request-row', { hasText: '待办详情' }).click();
  await page.waitForTimeout(250);
  await urlInput.fill(`${base}/status/404`);
  await urlInput.press('Tab');
  await page.getByRole('button', { name: /^发送/ }).click();
  await page.waitForTimeout(900);
  const s404 = await page.locator('.response-header').innerText();
  check(/404/.test(s404) && (await page.locator('.status-pill.tone-client').count()) === 1, '404 响应以 client tone 显示');
  await urlInput.fill('http://127.0.0.1:1/unreachable');
  await urlInput.press('Tab');
  await page.getByRole('button', { name: /^发送/ }).click();
  await page.waitForTimeout(1500);
  check(await page.locator('.response-error').isVisible(), '网络失败时显示错误面板');
  await page.screenshot({ path: join(shotsDir, '03-error-response.png') });

  /* ---------------- Environment modal + variable switching -------- */
  // Create a new environment with a mock baseUrl via the UI.
  await page.locator('.env-switch').click();
  await page.getByRole('button', { name: /管理环境变量/ }).click();
  await page.waitForSelector('.env-modal');
  await page.getByRole('button', { name: /新建环境/ }).click();
  await page.waitForTimeout(200);
  const envName = page.locator('.env-name-input');
  await envName.fill('Mock 环境');
  await envName.press('Tab');
  await page.getByRole('button', { name: /添加变量/ }).click();
  await page.waitForTimeout(150);
  const envKeys = page.locator('.env-row .env-col-key input');
  const envVals = page.locator('.env-row .env-col-value input.kv-input');
  await envKeys.last().fill('baseUrl');
  await envVals.last().fill(base);
  await envVals.last().press('Tab');
  await page.waitForTimeout(200);
  // mark secret toggle test on second variable
  await page.getByRole('button', { name: /添加变量/ }).click();
  await envKeys.last().fill('apiToken');
  await envVals.last().fill('top-secret-token');
  await envVals.last().press('Tab');
  await page.locator('.env-row .secret-toggle').last().click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: join(shotsDir, '04-env-modal.png') });
  await page.locator('.env-modal .modal-footer button', { hasText: '完成' }).click();
  await page.waitForTimeout(250);

  // Switch active environment to Mock 环境.
  await page.locator('.env-switch').click();
  await page.getByRole('button', { name: /Mock 环境/ }).click();
  await page.waitForTimeout(250);
  await page.locator('.tree-request-row', { hasText: '待办详情' }).click();
  await page.waitForTimeout(300);
  await urlInput.fill('{{baseUrl}}/todos/1');
  await urlInput.press('Tab');
  await page.waitForTimeout(150);
  await page.getByRole('button', { name: /^发送/ }).click();
  await page.waitForTimeout(1000);
  const envResp = await page.locator('.response-content').innerText();
  check(envResp.includes('mock todo'), '切换到新建环境后 {{baseUrl}} 解析到 Mock 服务器并成功响应');
  await page.screenshot({ path: join(shotsDir, '05-env-switched.png') });

  /* ---------------- Variable rename prompt + auto replace -------- */
  await page.locator('.env-switch').click();
  await page.getByRole('button', { name: /管理环境变量/ }).click();
  await page.waitForSelector('.env-modal');
  const baseUrlKeyInput = page.locator('.env-row').first().locator('.env-col-key input');
  await baseUrlKeyInput.fill('apiBaseUrl');
  await baseUrlKeyInput.press('Tab');
  await page.waitForSelector('.confirm-modal');
  await page.waitForTimeout(200);
  const renamePromptText = await page.locator('.confirm-modal').innerText();
  check(
    renamePromptText.includes('修改变量名称') &&
      renamePromptText.includes('{{baseUrl}}') &&
      renamePromptText.includes('{{apiBaseUrl}}') &&
      (await page.locator('.confirm-modal .btn-primary').innerText()).includes('是，自动替换') &&
      (await page.locator('.confirm-modal .btn', { hasText: '否，不替换' }).count()) === 1,
    '修改环境变量名后弹窗询问是否自动替换工作区引用',
  );
  await page.screenshot({ path: join(shotsDir, '13-variable-rename-prompt.png') });
  await page.locator('.confirm-modal .btn-primary', { hasText: '是，自动替换' }).click();
  await page.waitForTimeout(250);
  check((await page.locator('.confirm-modal').count()) === 0, '点击自动替换后关闭提示弹窗');
  await page.locator('.env-modal .modal-footer button', { hasText: '完成' }).click();
  await page.waitForTimeout(250);
  check(
    (await urlInput.inputValue()) === '{{apiBaseUrl}}/todos/1',
    `选择自动替换后请求中的变量引用同步更新（${await urlInput.inputValue()}）`,
  );

  // Rename back to baseUrl for the remaining tests.
  await page.locator('.env-switch').click();
  await page.getByRole('button', { name: /管理环境变量/ }).click();
  await page.waitForSelector('.env-modal');
  const renamedKeyInput = page.locator('.env-row').first().locator('.env-col-key input');
  await renamedKeyInput.fill('baseUrl');
  await renamedKeyInput.press('Tab');
  await page.waitForSelector('.confirm-modal');
  await page.locator('.confirm-modal .btn-primary', { hasText: '是，自动替换' }).click();
  await page.waitForTimeout(200);
  await page.locator('.env-modal .modal-footer button', { hasText: '完成' }).click();
  await page.waitForTimeout(250);
  check(
    (await urlInput.inputValue()) === '{{baseUrl}}/todos/1',
    '变量名替换回 baseUrl 后请求引用同步恢复',
  );

  /* ---------------- Sidebar view switcher + environments view ----- */
  await page.locator('.sidebar-view-btn').click();
  await page.waitForSelector('.sidebar-view-menu');
  const sidebarViewItems = (await page.locator('.sidebar-view-menu .dropdown-item').allInnerTexts()).map((text) =>
    text.replace(/\s+/g, ' ').trim(),
  );
  check(
    sidebarViewItems.length === 3 &&
      sidebarViewItems[0].includes('资源管理器') &&
      sidebarViewItems[1].includes('环境') &&
      sidebarViewItems[2].includes('历史'),
    `侧边栏标题菜单包含资源管理器 / 环境 / 历史（${sidebarViewItems.join(' | ')}）`,
  );
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check((await page.locator('.sidebar-view-menu').count()) === 0, '按 Esc 关闭侧边栏视图菜单');

  await page.locator('.sidebar-view-btn').click();
  await page.locator('.sidebar-view-menu .dropdown-item', { hasText: '环境' }).click();
  await page.waitForTimeout(250);
  check(
    (await page.locator('.panel-explorer .panel-title').innerText()).trim() === '环境' &&
      (await page.locator('.sidebar-env-row').count()) === 3,
    '切换到「环境」视图并列出当前工作区的 3 个环境',
  );
  const activeSidebarEnv = page.locator('.sidebar-env-row.active-env input.sidebar-env-name');
  check((await activeSidebarEnv.inputValue()) === 'Mock 环境', '环境视图中当前环境高亮为 Mock 环境');

  // Create an environment in the sidebar, add a variable, activate then delete it.
  await page.locator('.panel-header-actions button[title="新建环境"]').click();
  await page.waitForTimeout(250);
  check((await page.locator('.sidebar-env-row').count()) === 4, '环境视图标题栏可新建环境');
  const createdEnvRow = page.locator('.sidebar-env-row').last();
  await createdEnvRow.locator('.sidebar-env-toggle').click();
  await page.waitForTimeout(150);
  await page.locator('.sidebar-env-branch').last().locator('.sidebar-add-row').click();
  await page.waitForTimeout(150);
  const sidebarVar = page.locator('.sidebar-env-branch').last().locator('.sidebar-var-row').first();
  await sidebarVar.locator('input[aria-label="变量名"]').fill('sidebarKey');
  await sidebarVar.locator('input[aria-label="变量值"]').fill('sidebar-value');
  check(
    (await sidebarVar.locator('input[aria-label="变量名"]').inputValue()) === 'sidebarKey' &&
      (await sidebarVar.locator('input[aria-label="变量值"]').inputValue()) === 'sidebar-value',
    '环境视图可直接编辑环境变量名与值',
  );
  const sidebarKeyInput = sidebarVar.locator('input[aria-label="变量名"]');
  await sidebarKeyInput.fill('sidebarRenamed');
  await sidebarKeyInput.press('Tab');
  await page.waitForSelector('.confirm-modal');
  check(
    (await page.locator('.confirm-modal').innerText()).includes('修改变量名称'),
    '在侧边栏环境视图修改变量名后同样弹出替换提示',
  );
  await page.locator('.confirm-modal .btn', { hasText: '否，不替换' }).click();
  await page.waitForTimeout(200);
  check(
    (await page.locator('.confirm-modal').count()) === 0 &&
      (await sidebarKeyInput.inputValue()) === 'sidebarRenamed' &&
      (await sidebarVar.locator('input[aria-label="变量值"]').inputValue()) === 'sidebar-value',
    '选择不替换时保留变量新名称且不改动其他内容',
  );
  await page.screenshot({ path: join(shotsDir, '12-sidebar-env.png') });

  await createdEnvRow.locator('.sidebar-env-check').click();
  await page.waitForTimeout(200);
  check(
    (await page.locator('.env-switch .titlebar-btn-label').innerText()).trim() === '环境 4' &&
      (await createdEnvRow.evaluate((el) => el.classList.contains('active-env'))),
    '环境视图可将新环境设为当前环境',
  );
  // Restore Mock 环境 as active before continuing.
  await page.locator('.sidebar-env-row.active-env .sidebar-env-check').click();
  await page.waitForTimeout(150);
  await page.locator('.sidebar-env-row').nth(2).locator('.sidebar-env-check').click();
  await page.waitForTimeout(150);
  check(
    (await page.locator('.env-switch .titlebar-btn-label').innerText()).includes('Mock 环境'),
    '环境视图可切回 Mock 环境',
  );
  // Delete the temporary environment via the sidebar row action + confirm dialog.
  const tempEnvBranch = page.locator('.sidebar-env-branch').last();
  await tempEnvBranch.locator('.sidebar-env-row').hover();
  await tempEnvBranch.locator('.sidebar-row-actions button[title="删除环境"]').click();
  await page.waitForTimeout(200);
  await page.locator('.confirm-modal .btn-danger', { hasText: '删除环境' }).click();
  await page.waitForTimeout(250);
  check((await page.locator('.sidebar-env-row').count()) === 3, '环境视图可删除环境');

  // Back to explorer for the remaining tests.
  await page.locator('.sidebar-view-btn').click();
  await page.locator('.sidebar-view-menu .dropdown-item', { hasText: '资源管理器' }).click();
  await page.waitForTimeout(250);
  check((await page.locator('.panel-explorer .panel-title').innerText()).trim() === '资源管理器', '可切回资源管理器视图');

  /* ---------------- Generated code tab ---------------------------- */
  await page.getByRole('tab', { name: /生成代码/ }).click();
  await page.waitForTimeout(300);
  const codegen = await page.locator('.codegen-pane').innerText();
  check(codegen.includes('curl --request GET') && codegen.includes(`${base}/todos/1`), '生成代码显示解析变量后的 cURL');
  await page.locator('.codegen-toolbar .check-label').click();
  await page.waitForTimeout(250);
  const codegenRaw = await page.locator('.codegen-pane').innerText();
  check(codegenRaw.includes('{{baseUrl}}/todos/1'), '关闭“解析环境变量”后生成代码保留 {{baseUrl}} 占位符');
  await page.screenshot({ path: join(shotsDir, '06-codegen.png') });
  await page.locator('.codegen-toolbar .check-label').click();

  const multiCodegenChecks = [
    { group: 'c', generator: '', id: 'c-libcurl', tokens: ['curl_easy_setopt(curl, CURLOPT_URL', `${base}/todos/1`, 'CURLOPT_CUSTOMREQUEST, "GET"'] },
    { group: 'node', generator: 'node-fetch', id: 'node-fetch', tokens: ['await fetch(', `${base}/todos/1`, 'method: "GET"'], absent: ['AbortSignal.timeout', 'redirect:'] },
    { group: 'node', generator: 'node-axios', id: 'node-axios', tokens: ['axios.request({', `url: "${base}/todos/1"`], absent: ['timeout: 60000'] },
    { group: 'node', generator: 'node-http', id: 'node-http', tokens: [`const response = await send("${base}/todos/1", "GET")`], absent: ['timeout: 60000'] },
    { group: 'java', generator: 'java-httpclient', id: 'java-httpclient', tokens: ['HttpClient.newBuilder()', `URI.create("${base}/todos/1")`], absent: ['connectTimeout', '.timeout(Duration'] },
    { group: 'java', generator: 'java-okhttp', id: 'java-okhttp', tokens: ['OkHttpClient client = new OkHttpClient();', `.url("${base}/todos/1")`], absent: ['connectTimeout', 'readTimeout', 'callTimeout'] },
    { group: 'java', generator: 'java-apache', id: 'java-apache', tokens: ['HttpClients.createDefault()', `new HttpUriRequestBase("GET", URI.create("${base}/todos/1"))`], absent: ['setResponseTimeout', 'setConnectionRequestTimeout'] },
    { group: 'javascript', generator: 'js-fetch', id: 'js-fetch', tokens: ['const response = await fetch(', `await fetch("${base}/todos/1"`, 'headers,'], absent: ['AbortSignal.timeout', 'redirect:'] },
    { group: 'javascript', generator: 'js-axios', id: 'js-axios', tokens: ['axios.request({', `url: "${base}/todos/1"`], absent: ['timeout: 60000'] },
    { group: 'javascript', generator: 'js-jquery', id: 'js-jquery', tokens: ['$.ajax(settings)', `url: "${base}/todos/1"`], absent: ['timeout: 60000'] },
    { group: 'python', generator: 'python-requests', id: 'python-requests', tokens: ['requests.request(', `"${base}/todos/1"`], absent: ['timeout=60', 'allow_redirects=True'] },
    { group: 'python', generator: 'python-httpx', id: 'python-httpx', tokens: ['httpx.Client(follow_redirects=True)', `"${base}/todos/1"`], absent: ['timeout=60'] },
    { group: 'python', generator: 'python-urllib', id: 'python-urllib', tokens: ['urllib.request.Request(url', `urllib.request.urlopen(request)`], absent: ['timeout=60'] },
  ];
  const failedCodegen = [];
  for (const item of multiCodegenChecks) {
    await page.locator('.codegen-toolbar [data-codegen-group-select]').selectOption(item.group);
    if (item.generator) {
      await page.locator('.codegen-toolbar [data-codegen-generator-select]').selectOption(item.generator);
    }
    await page.waitForTimeout(120);
    const activeId = await page.locator('.codegen-pane').getAttribute('data-codegen-id');
    const text = await page.locator('.codegen-pane').innerText();
    const missing = item.tokens.some((token) => !text.includes(token));
    const leaked = (item.absent ?? []).some((token) => text.includes(token));
    if (activeId !== item.id || missing || leaked) failedCodegen.push(item.id);
    if (item.id === 'python-requests') {
      await page.screenshot({ path: join(shotsDir, '06-codegen-python.png') });
    }
  }
  check(failedCodegen.length === 0, `生成代码支持 C / Node.js / Java / JavaScript / Python 常用库（${multiCodegenChecks.length} 个生成器），默认网络设置下省略超时配置`);
  await page.locator('.codegen-toolbar [data-codegen-group-select]').selectOption('curl');
  await page.waitForTimeout(120);

  /* ---------------- Docs modal ------------------------------------ */
  await page.getByRole('button', { name: /API 文档/ }).click();
  await page.waitForSelector('.md-preview');
  await page.waitForTimeout(500);
  check((await page.locator('.md-preview h1').innerText()).includes('默认工作区 API 文档'), '文档预览渲染标题');
  check((await page.locator('.md-preview h2').count()) >= 3, '文档预览渲染章节标题');
  const tocHrefs = await page.locator('.md-preview a[href^="#"]').evaluateAll((els) => els.map((a) => a.getAttribute('href')));
  const missingAnchors = [];
  for (const href of tocHrefs) {
    const id = decodeURIComponent(href.slice(1));
    if ((await page.locator(`.md-preview [id="${id.replace(/"/g, '\\"')}"]`).count()) === 0) missingAnchors.push(href);
  }
  check(tocHrefs.length === 7 && missingAnchors.length === 0, `文档目录 ${tocHrefs.length} 个锚点全部可定位（缺失: ${missingAnchors.join(',') || '无'}）`);
  check((await page.locator('.md-preview pre code.hljs').count()) > 0, '代码块语法高亮生效');
  check((await page.locator('.md-preview').innerText()).includes('top-secret-token') === false, '文档默认不包含敏感变量明文');
  const docsWrapBtn = page.locator('.docs-toolbar .word-wrap-toggle');
  check(
    (await page.locator('.md-preview.wrap').count()) === 1 && (await docsWrapBtn.getAttribute('aria-pressed')) === 'true',
    '文档预览启用自动换行且工具栏开关处于选中态',
  );
  await docsWrapBtn.click();
  await page.waitForTimeout(200);
  check(
    (await page.locator('.md-preview.wrap').count()) === 0 &&
      (await docsWrapBtn.getAttribute('aria-pressed')) === 'false' &&
      (await statusWrap.getAttribute('data-word-wrap')) === 'off',
    '文档弹窗可关闭自动换行并同步状态栏',
  );
  await docsWrapBtn.click();
  await page.waitForTimeout(200);
  check(
    (await page.locator('.md-preview.wrap').count()) === 1 &&
      (await statusWrap.getAttribute('data-word-wrap')) === 'on',
    '文档弹窗可重新开启自动换行',
  );
  // Click the first TOC link and ensure page scroll position moves.
  const beforeScroll = await page.locator('.md-preview').evaluate((el) => el.scrollTop);
  await page.locator('.md-preview a[href^="#"]').nth(1).click();
  await page.waitForTimeout(600);
  const afterScroll = await page.locator('.md-preview').evaluate((el) => el.scrollTop);
  check(afterScroll !== beforeScroll || afterScroll > 0, `点击目录后预览滚动（${beforeScroll} → ${afterScroll}）`);
  await page.locator('.docs-toolbar .segmented button', { hasText: 'Markdown 源码' }).click();
  await page.waitForTimeout(300);
  const mdSource = await page.locator('.docs-source').innerText();
  check(mdSource.includes('# 默认工作区 API 文档') && mdSource.includes('## 目录') && mdSource.includes('{{baseUrl}}/todos/1'), 'Markdown 源码视图显示生成的文档内容');
  await page.locator('.docs-toolbar .segmented button', { hasText: '预览' }).click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: join(shotsDir, '07-docs-modal.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  // Return the response panel to the body tab before checking subsequent responses.
  await page.locator('.response-tabs .request-tab', { hasText: '响应体' }).click();
  await page.waitForTimeout(200);

  /* ---------------- URLs with query through extension ------------ */
  await page.getByRole('tab', { name: /^参数/ }).click();
  await urlInput.fill(`${base}/todos?_limit=4&_page=1`);
  await urlInput.press('Tab');
  await page.getByRole('button', { name: /^发送/ }).click();
  await page.waitForTimeout(900);
  const todosText = await page.locator('.response-content').innerText();
  check((todosText.match(/"id":/g) || []).length === 4, '查询参数 _limit=4 生效，返回 4 条待办');

  /* ---------------- Plain text, HTML sandbox, image, binary ------ */
  await urlInput.fill(`${base}/text`);
  await urlInput.press('Tab');
  await page.getByRole('button', { name: /^发送/ }).click();
  await page.waitForTimeout(800);
  check((await page.locator('.response-content').innerText()).includes('hello plain text'), '纯文本响应显示正常');

  /* ---------------- Long response code scrolling ------------------ */
  await urlInput.fill(`${base}/long`);
  await urlInput.press('Tab');
  await page.getByRole('button', { name: /^发送/ }).click();
  await page.waitForFunction(
    () => document.querySelector('.response-content')?.textContent?.includes('line-001'),
    null,
    { timeout: 10000 },
  );
  await page.waitForTimeout(300);
  const longScroller = page.locator('.response-content .cm-scroller');
  const longMetrics = await longScroller.evaluate((el) => ({
    clientHeight: el.clientHeight,
    scrollHeight: el.scrollHeight,
    overflowY: getComputedStyle(el).overflowY,
    hostHeight: el.closest('.code-editor-host')?.clientHeight ?? 0,
    themeHeight: el.closest('.cm-theme')?.clientHeight ?? 0,
  }));
  check(
    longMetrics.scrollHeight > longMetrics.clientHeight + 100 &&
      longMetrics.hostHeight > 0 &&
      Math.abs(longMetrics.themeHeight - longMetrics.hostHeight) <= 1 &&
      longMetrics.overflowY === 'auto',
    `长响应体高度受限于面板并可纵向滚动（client ${longMetrics.clientHeight} / scroll ${longMetrics.scrollHeight}）`,
  );
  const scrollerBox = await longScroller.boundingBox();
  if (scrollerBox) {
    await page.mouse.move(scrollerBox.x + scrollerBox.width / 2, scrollerBox.y + scrollerBox.height / 2);
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(250);
  }
  const scrollAfterWheel = await longScroller.evaluate((el) => el.scrollTop);
  check(scrollAfterWheel > 0, `长响应体可通过滚轮纵向滑动查看代码（scrollTop ${scrollAfterWheel}）`);

  await page.locator('.response-toolbar .word-wrap-toggle').click();
  await page.waitForTimeout(200);
  const horizontalMetrics = await longScroller.evaluate((el) => ({
    clientWidth: el.clientWidth,
    scrollWidth: el.scrollWidth,
  }));
  check(
    horizontalMetrics.scrollWidth > horizontalMetrics.clientWidth + 100,
    `关闭自动换行后长行产生横向滚动范围（client ${horizontalMetrics.clientWidth} / scroll ${horizontalMetrics.scrollWidth}）`,
  );
  if (scrollerBox) {
    await page.mouse.move(scrollerBox.x + scrollerBox.width / 2, scrollerBox.y + scrollerBox.height / 2);
    await page.mouse.wheel(700, 0);
    await page.waitForTimeout(250);
  }
  const scrollLeftAfterWheel = await longScroller.evaluate((el) => el.scrollLeft);
  check(scrollLeftAfterWheel > 0, `长响应体可通过横向滚动查看超出范围的代码（scrollLeft ${scrollLeftAfterWheel}）`);
  await page.locator('.response-toolbar .word-wrap-toggle').click();
  await page.waitForTimeout(200);

  await urlInput.fill(`${base}/html`);
  await urlInput.press('Tab');
  await page.getByRole('button', { name: /^发送/ }).click();
  await page.waitForTimeout(800);
  // HTML response should show preview toggle with sandboxed iframe.
  const htmlPreviewBtn = page.locator('.response-toolbar .segmented button', { hasText: /预览/ });
  if ((await htmlPreviewBtn.count()) > 0) {
    await htmlPreviewBtn.click();
    await page.waitForTimeout(300);
    const frame = page.locator('.response-html-frame');
    check((await frame.count()) === 1 && (await frame.getAttribute('sandbox')) === '', 'HTML 响应预览使用 sandbox="" 的 iframe');
    await page.screenshot({ path: join(shotsDir, '08-html-preview.png') });
  } else {
    check(false, 'HTML 响应应提供预览切换');
  }

  await urlInput.fill(`${base}/image`);
  await urlInput.press('Tab');
  await page.getByRole('button', { name: /^发送/ }).click();
  await page.waitForTimeout(800);
  check((await page.locator('.response-image').count()) === 1, '图片响应渲染 <img> 预览');
  await urlInput.fill(`${base}/binary`);
  await urlInput.press('Tab');
  await page.getByRole('button', { name: /^发送/ }).click();
  await page.waitForTimeout(800);
  check((await page.locator('.hex-dump').count()) === 1 && (await page.locator('.response-content').innerText()).includes('00 01 02 03'), '二进制响应显示 hex dump');

  /* ---------------- Persistence across reload --------------------- */
  // Add a folder and rename a request, then reload and verify persisted state.
  await page.locator('.panel-header-actions button[title="新建根文件夹"]').click();
  await page.waitForTimeout(250);
  const renameInput = page.locator('.tree-rename-input');
  if ((await renameInput.count()) > 0) {
    await renameInput.fill('持久化文件夹');
    await renameInput.press('Enter');
  }
  await page.waitForTimeout(400);
  check((await page.locator('.tree-label', { hasText: '持久化文件夹' }).count()) === 1, '资源管理器可新建文件夹并重命名');
  // Rename request via context menu.
  await page.locator('.tree-request-row', { hasText: '待办详情' }).click({ button: 'right' });
  await page.waitForSelector('.ctx-menu');
  await page.locator('.ctx-item', { hasText: /重命名/ }).click();
  await page.waitForTimeout(200);
  await page.locator('.tree-rename-input').fill('Mock 详情');
  await page.locator('.tree-rename-input').press('Enter');
  await page.waitForTimeout(500);
  await page.locator('.statusbar-toggle').click();
  await page.waitForTimeout(200);
  check((await page.locator('.statusbar-toggle').getAttribute('data-word-wrap')) === 'off', '刷新前关闭自动换行以便验证持久化');
  await openViewMenu();
  await page.locator('.view-menu [data-theme-option="sepia"]').click();
  await page.waitForTimeout(250);
  check((await readThemeState()).mode === 'sepia', '刷新前切换到淡黄色主题以验证主题持久化');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.workbench');
  await page.waitForTimeout(800);
  check((await page.locator('.tree-label', { hasText: '持久化文件夹' }).count()) === 1, '刷新后新建文件夹仍存在（chrome.storage 持久化）');
  check((await page.locator('.tree-label', { hasText: 'Mock 详情' }).count()) === 1, '刷新后重命名的请求仍存在');
  const activeEnvLabel = await page.locator('.env-switch .titlebar-btn-label').innerText();
  check(activeEnvLabel.includes('Mock 环境'), `刷新后当前环境保持为 Mock 环境（${activeEnvLabel}）`);
  const persistedWrap = await page.locator('.statusbar-toggle').getAttribute('data-word-wrap');
  check(persistedWrap === 'off', `刷新后自动换行开关状态保持为关闭（${persistedWrap}）`);
  const persistedTheme = await readThemeState();
  check(
    persistedTheme.mode === 'sepia' && persistedTheme.bodyBg === 'rgb(248, 241, 223)',
    `刷新后淡黄色主题保持生效（${persistedTheme.mode} / ${persistedTheme.bodyBg}）`,
  );
  await openViewMenu();
  await page.locator('.view-menu [data-theme-option="dark"]').click();
  await page.waitForTimeout(250);
  check((await readThemeState()).mode === 'dark', '验证主题持久化后恢复深色主题');
  await page.locator('.statusbar-toggle').click();
  await page.waitForTimeout(200);
  check(
    (await page.locator('.statusbar-toggle').getAttribute('data-word-wrap')) === 'on',
    '刷新后可通过状态栏重新开启自动换行',
  );
  const reloadedParamsHint = page.locator('.request-tab-content .tab-hint');
  check(
    (await reloadedParamsHint.count()) === 1 && (await reloadedParamsHint.locator('.tab-hint-action').count()) === 2,
    '刷新后仅点击“关闭”的提示恢复显示',
  );
  await page.getByRole('tab', { name: /请求头/ }).click();
  await page.waitForTimeout(150);
  check((await page.locator('.request-tab-content .tab-hint').count()) === 0, '刷新后“关闭且不再提示”的提示保持隐藏');
  await page.getByRole('tab', { name: /认证/ }).click();
  await page.waitForTimeout(150);
  check((await page.locator('.request-tab-content .tab-hint').count()) === 0, '刷新后认证提示“关闭且不再提示”保持隐藏');
  await page.getByRole('tab', { name: /参数/ }).click();
  await page.waitForTimeout(150);

  /* ---------------- Sidebar history view (persisted) -------------- */
  await page.locator('.sidebar-view-btn').click();
  await page.locator('.sidebar-view-menu .dropdown-item', { hasText: '历史' }).click();
  await page.waitForTimeout(250);
  const historyRows = page.locator('.history-row');
  const historyCount = await historyRows.count();
  check(
    (await page.locator('.panel-explorer .panel-title').innerText()).trim() === '历史' && historyCount > 0,
    `刷新后「历史」视图保留调用历史（${historyCount} 条）`,
  );
  const firstHistoryRow = historyRows.first();
  const firstHistoryText = (await firstHistoryRow.innerText()).replace(/\s+/g, ' ').trim();
  check(/错误|\d{3}/.test(firstHistoryText), `历史列表展示状态码或错误标记（${firstHistoryText}）`);
  await firstHistoryRow.locator('.history-row-main').click();
  await page.waitForTimeout(200);
  const historyDetail = await page.locator('.history-detail').innerText();
  check(
    historyDetail.includes('耗时') && historyDetail.includes('时间') && historyDetail.includes('打开请求'),
    '展开历史记录可查看 URL、时间、状态、耗时与打开原请求入口',
  );
  await page.screenshot({ path: join(shotsDir, '13-sidebar-history.png') });
  // Switch back to the explorer before continuing.
  await page.locator('.sidebar-view-btn').click();
  await page.locator('.sidebar-view-menu .dropdown-item', { hasText: '资源管理器' }).click();
  await page.waitForTimeout(200);
  check((await page.locator('.panel-explorer .panel-title').innerText()).trim() === '资源管理器', '历史视图可切回资源管理器');

  /* ---------------- Search & replace ----------------------------- */
  // Give one request a distinctive Bearer token so search/replace can cover auth fields.
  await page.locator('.tree-request-row', { hasText: '创建文章' }).click();
  await page.waitForTimeout(250);
  await page.getByRole('tab', { name: /认证/ }).click();
  await page.waitForTimeout(150);
  await page.locator('.auth-type-row button', { hasText: 'Bearer Token' }).click();
  await page.waitForTimeout(150);
  const authTokenInput = page.locator('.auth-panel input.text-input').first();
  await authTokenInput.fill('e2e-auth-token-777');
  await page.waitForTimeout(200);

  await page.locator('.app-menubar .menubar-btn', { hasText: '搜索' }).click();
  await page.waitForSelector('.search-menu');
  const searchMenuText = (await page.locator('.search-menu .dropdown-item').allInnerTexts()).map((text) =>
    text.replace(/\s+/g, ' ').trim(),
  );
  check(
    searchMenuText.length === 2 &&
      searchMenuText.some((text) => text.includes('搜索请求')) &&
      searchMenuText.some((text) => text.includes('搜索并替换')),
    `搜索菜单提供搜索请求与搜索并替换入口（${searchMenuText.join(' | ')}）`,
  );
  await page.locator('.search-menu .dropdown-item', { hasText: '搜索请求' }).click();
  await page.waitForSelector('.search-dialog');
  await page.waitForTimeout(200);
  const searchInput = page.locator('.search-dialog [data-search-input]');
  const searchFieldChips = await page.locator('.search-scope-chips .search-chip').count();
  const timeOptions = await page.locator('select[data-search-time] option').allInnerTexts();
  const methodOptions = await page.locator('select[data-search-method] option').allInnerTexts();
  check(
    searchFieldChips === 8 &&
      timeOptions.join(',') === '全部时间,最近 24 小时,最近 7 天,最近 30 天' &&
      methodOptions.length === 8 &&
      (await page.locator('.search-mode-tab').count()) === 2,
    `搜索弹窗提供 8 类搜索范围、时间范围（${timeOptions.join(' / ')}）与方法筛选`,
  );

  await searchInput.fill('e2e-auth-token-777');
  await page.waitForTimeout(250);
  const tokenHit = page.locator('.search-hit').first();
  check(
    (await page.locator('.search-hit').count()) === 1 &&
      (await tokenHit.getAttribute('data-field')) === 'auth' &&
      (await tokenHit.innerText()).includes('认证 · Bearer Token') &&
      (await tokenHit.locator('mark').innerText()) === 'e2e-auth-token-777' &&
      (await tokenHit.innerText()).includes('创建文章'),
    '搜索可命中请求认证页面的 Bearer Token 并高亮匹配片段',
  );

  // Field scope filter: excluding auth drops the token hit.
  await page.locator('.search-scope-chips [data-search-field="auth"]').click();
  await page.waitForTimeout(200);
  check(
    (await page.locator('.search-hit').count()) === 0 &&
      (await page.locator('.search-empty').innerText()).includes('没有找到'),
    '取消勾选认证搜索范围后不再命中 Bearer Token',
  );
  await page.locator('.search-scope-chips [data-search-field="auth"]').click();
  await page.waitForTimeout(150);

  // Body search + method filter + time filter.
  await searchInput.fill('Egret');
  await page.waitForTimeout(250);
  const egretHits = await page.locator('.search-hit').evaluateAll((els) =>
    els.map((el) => ({ field: el.getAttribute('data-field'), text: el.textContent || '' })),
  );
  check(
    egretHits.length === 2 &&
      egretHits.every((hit) => hit.field === 'body' && hit.text.includes('Egret')),
    `可同时搜索多个请求的请求体内容（命中 ${egretHits.length} 条）`,
  );
  await page.locator('select[data-search-method]').selectOption('POST');
  await page.waitForTimeout(250);
  check(
    (await page.locator('.search-hit').count()) === 1 &&
      (await page.locator('.search-hit').innerText()).includes('创建文章'),
    '按 HTTP 方法 POST 筛选仅保留 POST 请求',
  );
  await page.locator('select[data-search-time]').selectOption('week');
  await page.waitForTimeout(200);
  check(
    (await page.locator('.search-hit').count()) === 1 &&
      (await page.locator('.search-hit').innerText()).includes('创建文章'),
    '按最近 7 天时间范围筛选保留近期修改的请求',
  );
  await page.locator('.search-dialog .search-link-btn', { hasText: '重置筛选' }).click();
  await page.waitForTimeout(200);

  // Case sensitivity + regex.
  await searchInput.fill('egret');
  await page.waitForTimeout(200);
  const insensitiveHits = await page.locator('.search-hit').count();
  await page.locator('input[data-search-case]').check();
  await page.waitForTimeout(200);
  const sensitiveHit = page.locator('.search-hit').first();
  const sensitiveCount = await page.locator('.search-hit').count();
  check(
    insensitiveHits === 2 &&
      sensitiveCount === 1 &&
      (await sensitiveHit.innerText()).includes('更新用户信息') &&
      (await sensitiveHit.locator('mark').innerText()) === 'egret',
    `区分大小写开关生效（不区分 ${insensitiveHits} 条 / 区分 ${sensitiveCount} 条）`,
  );
  await page.locator('input[data-search-case]').uncheck();
  await searchInput.fill('compact.*API');
  await page.locator('input[data-search-regex]').check();
  await page.waitForTimeout(250);
  check(
    (await page.locator('.search-hit').count()) === 1 &&
      (await page.locator('.search-hit mark').innerText()).includes('compact') &&
      (await page.locator('.search-hit').innerText()).includes('创建文章'),
    '正则搜索模式可跨文本匹配请求体片段',
  );
  await page.locator('input[data-search-regex]').uncheck();
  await page.waitForTimeout(200);

  // Opening an auth result closes the dialog and switches to the auth tab.
  await searchInput.fill('e2e-auth-token-777');
  await page.waitForTimeout(250);
  await page.locator('.search-hit').first().click();
  await page.waitForTimeout(350);
  check(
    (await page.locator('.search-dialog').count()) === 0 &&
      (await page.locator('.editor-tab.active').getAttribute('title'))?.includes('创建文章') &&
      (await page.locator('.request-tabs .request-tab.active').innerText()).includes('认证') &&
      (await authTokenInput.inputValue()) === 'e2e-auth-token-777',
    '点击认证搜索结果打开对应请求并定位到认证标签',
  );

  // Ctrl+Shift+H opens replace mode and replaces the auth token.
  await page.keyboard.press('Control+Shift+H');
  await page.waitForSelector('.search-dialog');
  await page.waitForTimeout(200);
  check(
    (await page.locator('.search-mode-tab.active').getAttribute('data-mode')) === 'replace' &&
      (await page.locator('.search-target-chips .search-chip').count()) === 8 &&
      (await page.locator('[data-search-replace-run]').count()) === 1,
    'Ctrl+Shift+H 打开搜索并替换模式并提供 8 类替换范围',
  );
  const replaceSearchInput = page.locator('.search-dialog [data-search-input]');
  const replaceInput = page.locator('.search-dialog [data-search-replace-input]');
  await replaceSearchInput.fill('e2e-auth-token-777');
  await replaceInput.fill('e2e-replaced-token-900');
  await page.waitForTimeout(300);
  const replaceRunButton = page.locator('[data-search-replace-run]');
  check(
    (await replaceRunButton.innerText()).includes('1 处') &&
      (await page.locator('.search-replace-hint').innerText()).includes('将替换 1 处'),
    '替换前预览显示命中数量（1 处）',
  );
  await page.screenshot({ path: join(shotsDir, '14-search-replace.png') });
  await replaceRunButton.click();
  await page.waitForTimeout(350);
  const replaceToast = await page.locator('.toast-host').innerText().catch(() => '');
  check(
    replaceToast.includes('已替换 1 处') &&
      (await page.locator('.search-hit').count()) === 0 &&
      (await page.locator('[data-search-summary]').innerText()).includes('找到 0 个结果'),
    `全部替换后提示替换数量并刷新结果（${replaceToast.replace(/\n/g, ' ').slice(0, 40)}）`,
  );
  await replaceSearchInput.fill('e2e-replaced-token-900');
  await page.waitForTimeout(250);
  check(
    (await page.locator('.search-hit').count()) === 1 &&
      (await page.locator('.search-hit').getAttribute('data-field')) === 'auth' &&
      (await page.locator('.search-hit mark').innerText()) === 'e2e-replaced-token-900',
    '替换后的 Bearer Token 可被再次搜索命中',
  );
  await page.locator('.search-dialog .modal-footer .btn', { hasText: '关闭' }).click();
  await page.waitForTimeout(250);
  check(
    (await authTokenInput.inputValue()) === 'e2e-replaced-token-900',
    '替换认证 Token 后请求编辑器认证字段实时更新',
  );

  // Replace an environment variable value and open the environment from the result.
  await page.locator('.app-menubar .menubar-btn', { hasText: '搜索' }).click();
  await page.locator('.search-menu .dropdown-item', { hasText: '搜索并替换' }).click();
  await page.waitForSelector('.search-dialog');
  await page.waitForTimeout(200);
  const envSearchInput = page.locator('.search-dialog [data-search-input]');
  const envReplaceInput = page.locator('.search-dialog [data-search-replace-input]');
  await envSearchInput.fill('top-secret-token');
  await envReplaceInput.fill('e2e-var-token-555');
  await page.waitForTimeout(300);
  const envTokenHit = page.locator('.search-hit').first();
  check(
    (await page.locator('.search-hit').count()) === 1 &&
      (await envTokenHit.getAttribute('data-kind')) === 'environment' &&
      (await envTokenHit.innerText()).includes('Mock 环境') &&
      (await envTokenHit.innerText()).includes('环境变量值 · apiToken') &&
      (await page.locator('[data-search-replace-run]').innerText()).includes('1 处'),
    '搜索可命中环境变量值并纳入替换预览',
  );
  await page.locator('[data-search-replace-run]').click();
  await page.waitForTimeout(350);
  check(
    (await page.locator('.toast-host').innerText().catch(() => '')).includes('已替换 1 处') &&
      (await page.locator('.search-hit').count()) === 0,
    '替换环境变量值后提示成功',
  );
  await envSearchInput.fill('e2e-var-token-555');
  await page.waitForTimeout(250);
  check(
    (await page.locator('.search-hit').count()) === 1 &&
      (await page.locator('.search-hit').getAttribute('data-kind')) === 'environment' &&
      (await page.locator('.search-hit mark').innerText()) === 'e2e-var-token-555',
    '替换后的环境变量值可被搜索命中',
  );
  await page.locator('.search-hit').first().click();
  await page.waitForSelector('.env-modal');
  await page.waitForTimeout(250);
  const replacedEnvRows = await page.locator('.env-modal .env-row').evaluateAll((rows) =>
    rows.map((row) => ({
      key: row.querySelector('.env-col-key input')?.value ?? '',
      value: row.querySelector('.env-col-value input.kv-input')?.value ?? '',
    })),
  );
  check(
    (await page.locator('.search-dialog').count()) === 0 &&
      (await page.locator('.env-name-input').inputValue()) === 'Mock 环境' &&
      replacedEnvRows.some((row) => row.key === 'apiToken' && row.value === 'e2e-var-token-555'),
    '点击环境变量搜索结果打开环境变量弹窗并显示替换后的值',
  );
  await page.locator('.env-modal .modal-footer button', { hasText: '完成' }).click();
  await page.waitForTimeout(250);

  /* ---------------- Export / import legacy ----------------------- */
  // Trigger workspace export download via UI and verify valid JSON file.
  await page.locator('.titlebar .titlebar-btn', { hasText: /^导出/ }).click();
  await page.waitForSelector('.export-menu');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 8000 }),
    page.locator('.export-menu .dropdown-item', { hasText: '导出当前工作区' }).click(),
  ]);
  const downloadPath = await download.path();
  const { readFile, writeFile } = await import('node:fs/promises');
  const exportedText = await readFile(downloadPath, 'utf8');
  let exported = null;
  try {
    exported = JSON.parse(exportedText);
  } catch {
    exported = null;
  }
  check(exported?.format === 'egret-workspace', `导出工作区生成有效 .egret.json（${download.suggestedFilename()}）`);
  check(exported?.workspace?.requests && Object.keys(exported.workspace.requests).length === 5, '导出文件包含全部 5 个请求');
  check(exported?.workspace?.color === '#3574f0', `导出工作区包含主题颜色（${exported?.workspace?.color}）`);

  /* ---------------- Import Postman collection via UI -------------- */
  const importPath = join(shotsDir, 'postman-e2e.json');
  await writeFile(
    importPath,
    JSON.stringify({
      info: {
        name: 'E2E 导入集合',
        schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
      },
      item: [
        {
          name: '导入的请求',
          request: {
            method: 'DELETE',
            header: [{ key: 'Accept', value: 'application/json' }],
            url: 'https://example.com/imported',
          },
        },
      ],
    }),
  );
  const [fileChooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('.titlebar .titlebar-btn', { hasText: '导入' }).click(),
  ]);
  await fileChooser.setFiles(importPath);
  await page.waitForTimeout(800);
  const toastText = await page.locator('.toast-host').innerText().catch(() => '');
  check(
    (await page.locator('.tree-label', { hasText: '导入的请求' }).count()) === 1,
    '通过界面导入 Postman Collection，请求出现在资源管理器',
  );
  check(toastText.includes('E2E 导入集合'), `导入后提示成功（${toastText.replace(/\n/g, ' ').slice(0, 48)}）`);
  check(
    (await page.locator('.request-name-input').inputValue().catch(() => '')) === '导入的请求',
    '导入后的请求自动打开',
  );

  /* ---------------- Multi-workspace management -------------------- */
  await page.locator('.workspace-switch').click();
  await page.locator('.workspace-menu .dropdown-item', { hasText: '新建工作区' }).click();
  await page.waitForSelector('.modal');
  await page.locator('.modal input.text-input').first().fill('第二工作区');
  const swatchCount = await page.locator('.workspace-color-swatches .color-swatch').count();
  await page.locator('.workspace-color-swatches .color-swatch[data-color="#2f7d4a"]').click();
  const previewStyle = await page.locator('.workspace-brand-preview').evaluate((el) => {
    const style = getComputedStyle(el);
    return { background: style.backgroundColor, color: style.color, text: el.textContent || '' };
  });
  check(
    swatchCount >= 6 && previewStyle.background === 'rgb(47, 125, 74)' && previewStyle.text.includes('第二工作区'),
    `新建工作区弹窗可选择主题颜色并实时预览（${swatchCount} 个预设，${previewStyle.background}）`,
  );
  await page.screenshot({ path: join(shotsDir, '10-workspace-color-modal.png') });
  await page.locator('.modal .modal-footer .btn-primary', { hasText: '保存' }).click();
  await page.waitForTimeout(600);
  check(
    (await page.locator('.workspace-switch .titlebar-btn-label').innerText()) === '第二工作区',
    '新建并切换到「第二工作区」',
  );
  const secondBrandStyle = await page.locator('.statusbar-brand').evaluate((el) => {
    const style = getComputedStyle(el);
    return { background: style.backgroundColor, color: style.color, attr: el.getAttribute('data-workspace-color') };
  });
  check(
    secondBrandStyle.background === 'rgb(47, 125, 74)' && secondBrandStyle.attr === '#2f7d4a',
    `状态栏工作区文本背景切换为所选主题色（${secondBrandStyle.background}）`,
  );
  check(
    (await page.locator('.overview-title').innerText().catch(() => '')).includes('第二工作区'),
    '新工作区打开空白概览页',
  );
  const overviewStyle = await page.locator('.overview').evaluate((el) => {
    const style = getComputedStyle(el);
    return { image: style.backgroundImage, color: style.backgroundColor };
  });
  const brandStyle = await page.locator('.brand-mark').evaluate((el) => getComputedStyle(el).backgroundImage);
  check(overviewStyle.image === 'none' && brandStyle === 'none', `空白工作区与 LOGO 背景均为纯色（${overviewStyle.color}）`);
  await page.screenshot({ path: join(shotsDir, '10-overview.png') });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.workbench');
  await page.waitForTimeout(700);
  const persistedBrandColor = await page.locator('.statusbar-brand').getAttribute('data-workspace-color');
  check(persistedBrandColor === '#2f7d4a', `刷新后工作区主题颜色仍保持（${persistedBrandColor}）`);
  await page.locator('.panel-header-actions button[title="新建请求"]').click();
  await page.waitForTimeout(250);
  await page.locator('.tree-rename-input').fill('新工作区请求');
  await page.locator('.tree-rename-input').press('Enter');
  await page.waitForTimeout(400);
  check((await page.locator('.tree-label', { hasText: '新工作区请求' }).count()) === 1, '新工作区可创建并重命名请求');
  await page.locator('.workspace-switch').click();
  const workspaceItems = await page.locator('.workspace-menu .dropdown-item').allInnerTexts();
  check(
    workspaceItems.some((text) => text.includes('第二工作区')) && workspaceItems.some((text) => text.includes('默认工作区')),
    '工作区下拉列出多个工作区',
  );
  await page.locator('.workspace-menu .dropdown-item', { hasText: '默认工作区' }).click();
  await page.waitForTimeout(500);
  check(
    (await page.locator('.tree-label', { hasText: '导入的请求' }).count()) === 1 &&
      (await page.locator('.tree-label', { hasText: '新工作区请求' }).count()) === 0,
    '切换工作区后各自的数据互相隔离',
  );
  const switchedBrandColor = await page.locator('.statusbar-brand').getAttribute('data-workspace-color');
  check(switchedBrandColor === '#3574f0', `切换回默认工作区后状态栏颜色恢复默认蓝（${switchedBrandColor}）`);
  /* ---------------- Title bar app/edit menu actions --------------- */
  await page.locator('.app-menubar .menubar-btn', { hasText: '应用' }).click();
  await page.locator('.app-menu .dropdown-item', { hasText: '新建请求' }).click();
  await page.waitForTimeout(250);
  const menuRename = page.locator('.tree-rename-input');
  check((await menuRename.count()) === 1, '应用 → 新建请求创建请求并进入行内重命名');
  if ((await menuRename.count()) > 0) {
    await menuRename.fill('菜单新建请求');
    await menuRename.press('Enter');
  }
  await page.waitForTimeout(300);
  check((await page.locator('.request-name-input').inputValue().catch(() => '')) === '菜单新建请求', '应用 → 新建请求自动打开新请求');

  await page.locator('.app-menubar .menubar-btn', { hasText: '应用' }).click();
  await page.locator('.app-menu .dropdown-item', { hasText: '关闭请求' }).click();
  await page.waitForTimeout(250);
  const activeTabText = await page.locator('.editor-tab.active').innerText().catch(() => '');
  check(!activeTabText.includes('菜单新建请求'), '应用 → 关闭请求关闭当前请求标签');

  await page.locator('.app-menubar .menubar-btn', { hasText: '应用' }).click();
  await page.locator('.app-menu .dropdown-item', { hasText: '新建文件夹' }).click();
  await page.waitForTimeout(250);
  const folderRename = page.locator('.tree-rename-input');
  if ((await folderRename.count()) > 0) {
    await folderRename.fill('菜单文件夹');
    await folderRename.press('Enter');
  }
  await page.waitForTimeout(300);
  check((await page.locator('.tree-label', { hasText: '菜单文件夹' }).count()) === 1, '应用 → 新建文件夹创建并重命名根文件夹');

  const browserTabPromise = context.waitForEvent('page', { timeout: 8000 });
  await page.locator('.app-menubar .menubar-btn', { hasText: '应用' }).click();
  await page.locator('.app-menu .dropdown-item', { hasText: '新建标签页' }).click();
  const browserTab = await browserTabPromise;
  await browserTab.waitForLoadState('domcontentloaded');
  await browserTab.waitForSelector('.workbench', { timeout: 10000 });
  check(browserTab.url().includes('/index.html'), '应用 → 新建标签页打开新的浏览器扩展标签页');
  await browserTab.close();

  // Edit menu: paste / copy / undo / redo only operate on text editors.
  await page.locator('.tree-request-row', { hasText: '菜单新建请求' }).click();
  await page.waitForTimeout(300);
  await urlInput.click();
  await urlInput.fill('https://example.com/base');
  await page.evaluate(() => navigator.clipboard.writeText('/pasted'));
  await urlInput.evaluate((el) => {
    el.focus();
    const end = el.value.length;
    el.setSelectionRange(end, end);
  });
  await page.locator('.app-menubar .menubar-btn', { hasText: '编辑' }).click();
  await page.locator('.edit-menu .dropdown-item', { hasText: '粘贴' }).click();
  await page.waitForTimeout(300);
  check((await urlInput.inputValue()) === 'https://example.com/base/pasted', '编辑 → 粘贴将文本粘贴到当前输入框');

  await urlInput.evaluate((el) => {
    el.focus();
    el.setSelectionRange(0, 19);
  });
  await page.locator('.app-menubar .menubar-btn', { hasText: '编辑' }).click();
  await page.locator('.edit-menu .dropdown-item', { hasText: '复制' }).click();
  await page.waitForTimeout(250);
  const copiedText = await page.evaluate(() => navigator.clipboard.readText());
  check(copiedText === 'https://example.com', `编辑 → 复制仅复制选中的文本（${copiedText}）`);

  // Undo/redo inside CodeMirror request body.
  await page.getByRole('tab', { name: /请求体/ }).click();
  await page.waitForTimeout(250);
  await page.locator('.body-type-select select').selectOption('json');
  await page.waitForTimeout(300);
  const bodyEditor = page.locator('.body-raw-wrap .cm-content');
  await bodyEditor.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('XEDITMARK');
  await page.waitForTimeout(200);
  const beforeUndo = await page.locator('.body-raw-wrap .cm-content').innerText();
  await page.locator('.app-menubar .menubar-btn', { hasText: '编辑' }).click();
  await page.locator('.edit-menu .dropdown-item', { hasText: '撤销' }).click();
  await page.waitForTimeout(250);
  const afterUndo = await page.locator('.body-raw-wrap .cm-content').innerText();
  check(beforeUndo.includes('XEDITMARK') && !afterUndo.includes('XEDITMARK'), '编辑 → 撤销作用于 CodeMirror 文本编辑器');
  await page.locator('.app-menubar .menubar-btn', { hasText: '编辑' }).click();
  await page.locator('.edit-menu .dropdown-item', { hasText: '恢复' }).click();
  await page.waitForTimeout(250);
  const afterRedo = await page.locator('.body-raw-wrap .cm-content').innerText();
  check(afterRedo.includes('XEDITMARK'), '编辑 → 恢复作用于 CodeMirror 文本编辑器');

  /* ---------------- Tab overflow >> popover ---------------------- */
  const addTabButton = page.locator('.editor-tab-add');
  for (let i = 0; i < 8; i += 1) {
    await addTabButton.click();
    await page.waitForTimeout(100);
  }
  await page.waitForSelector('.editor-tab-overflow', { timeout: 4000 });
  const overflowButton = page.locator('.editor-tab-overflow');
  const overflowCount = Number(await overflowButton.getAttribute('data-overflow-count'));
  const totalTabs = await page.locator('.request-tabs-scroll .editor-tab').count();
  check(
    overflowCount > 0 && overflowCount < totalTabs,
    `标签页超出可用宽度时显示 >> 溢出按钮（隐藏 ${overflowCount}/${totalTabs} 个）`,
  );
  await overflowButton.click();
  await page.waitForSelector('.tabs-overflow-popover');
  const overflowHeader = await page.locator('.tabs-overflow-header').innerText();
  const overflowItems = page.locator('.tabs-overflow-popover .tabs-overflow-item');
  const listedCount = await overflowItems.count();
  check(
    listedCount === overflowCount && overflowHeader.includes('未显示的标签页'),
    `点击 >> 打开弹窗列表展示 ${listedCount} 个无法完整显示的标签页`,
  );
  const clippedTitles = await page.evaluate(() => {
    const scroller = document.querySelector('.request-tabs-scroll');
    if (!scroller) return [];
    const scrollerRect = scroller.getBoundingClientRect();
    return Array.from(scroller.querySelectorAll('.editor-tab'))
      .filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width <= 0 || rect.left < scrollerRect.left - 1 || rect.right > scrollerRect.right + 1;
      })
      .map((el) => el.getAttribute('title'));
  });
  const listedTitles = await overflowItems.evaluateAll((els) => els.map((el) => el.getAttribute('title')));
  check(
    listedTitles.length === clippedTitles.length && listedTitles.every((title) => clippedTitles.includes(title)),
    `溢出弹窗列表仅包含当前无法完整显示的标签页（${listedTitles.length}）`,
  );
  await page.screenshot({ path: join(shotsDir, '11-tabs-overflow.png') });
  const targetTitle = listedTitles[listedTitles.length - 1];
  await overflowItems.last().click();
  await page.waitForTimeout(350);
  const activeTitle = await page.locator('.editor-tab.active').getAttribute('title');
  const activeFullyVisible = await page.evaluate((title) => {
    const scroller = document.querySelector('.request-tabs-scroll');
    if (!scroller) return false;
    const tab = Array.from(scroller.querySelectorAll('.editor-tab')).find((el) => el.getAttribute('title') === title);
    if (!tab) return false;
    const scrollerRect = scroller.getBoundingClientRect();
    const rect = tab.getBoundingClientRect();
    return rect.left >= scrollerRect.left - 1 && rect.right <= scrollerRect.right + 1;
  }, targetTitle);
  check(
    activeTitle === targetTitle && activeFullyVisible && (await page.locator('.tabs-overflow-popover').count()) === 0,
    `可从溢出弹窗切换到隐藏标签页并自动滚动到可视区域（${targetTitle}）`,
  );
  await overflowButton.click();
  await page.waitForSelector('.tabs-overflow-popover');
  const tabsBeforeClose = await page.locator('.request-tabs-scroll .editor-tab').count();
  await page.locator('.tabs-overflow-row .tabs-overflow-close').first().click();
  await page.waitForTimeout(350);
  const tabsAfterClose = await page.locator('.request-tabs-scroll .editor-tab').count();
  check(tabsAfterClose === tabsBeforeClose - 1, '可从溢出弹窗关闭隐藏标签页');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check((await page.locator('.tabs-overflow-popover').count()) === 0, '按 Esc 关闭标签页溢出弹窗');

  /* ---------------- Tools menu ----------------------------------- */
  await page.locator('.app-menubar .menubar-btn', { hasText: '工具' }).click();
  await page.waitForSelector('.tools-menu');
  const toolMenuItems = (await page.locator('.tools-menu .dropdown-item').allInnerTexts()).map((text) =>
    text.replace(/\s+/g, ' ').trim(),
  );
  check(
    ['JSON 格式化', '正则测试', '生成 Markdown 文档', '批量请求', '闹钟'].every((label) =>
      toolMenuItems.some((item) => item.includes(label)),
    ),
    `工具菜单提供 JSON 格式化 / 正则测试 / 生成 Markdown 文档 / 批量请求 / 闹钟（${toolMenuItems.length} 项）`,
  );
  const placeholderCount = await page.locator('.app-menubar .menubar-btn-placeholder').count();
  check(
    placeholderCount === 0 &&
      (await page.locator('.app-menubar .menubar-btn[data-menu="advanced"]').count()) === 1,
    '标题栏全部菜单均为真实入口（含高级菜单，无占位按钮）',
  );
  await page.screenshot({ path: join(shotsDir, '15-tools-menu.png') });

  // JSON formatter.
  await page.locator('.tools-menu [data-tool="json"]').click();
  await page.waitForSelector('.json-tool-dialog');
  await page.locator('.json-tool-dialog [data-json-input]').fill('{"a": }');
  await page.locator('.json-tool-dialog [data-json-format]').click();
  await page.waitForTimeout(150);
  const jsonError = await page.locator('.json-tool-dialog [data-json-error]').innerText().catch(() => '');
  check(jsonError.includes('JSON 解析失败'), `JSON 格式化对无效输入显示中文错误（${jsonError}）`);
  await page.locator('.json-tool-dialog [data-json-sample]').click();
  await page.locator('.json-tool-dialog [data-json-format]').click();
  await page.waitForTimeout(150);
  const jsonPretty = await page.locator('.json-tool-dialog [data-json-output]').inputValue();
  check(
    jsonPretty.includes('\n  "name": "Egret API Studio"') && jsonPretty.includes('\n  "features": ['),
    'JSON 格式化按 2 空格缩进输出结果',
  );
  await page.locator('.json-tool-dialog [data-json-sort]').check();
  await page.locator('.json-tool-dialog [data-json-format]').click();
  await page.waitForTimeout(150);
  const jsonSorted = await page.locator('.json-tool-dialog [data-json-output]').inputValue();
  check(
    jsonSorted.indexOf('"features"') < jsonSorted.indexOf('"name"') &&
      jsonSorted.indexOf('"name"') < jsonSorted.indexOf('"nested"'),
    'JSON 格式化支持递归键名排序',
  );
  await page.locator('.json-tool-dialog [data-json-minify]').click();
  await page.waitForTimeout(150);
  const jsonMinified = await page.locator('.json-tool-dialog [data-json-output]').inputValue();
  const jsonSummary = await page.locator('.json-tool-dialog [data-json-summary]').innerText();
  check(
    !jsonMinified.includes('\n') && jsonMinified.startsWith('{"features":') && jsonSummary.includes('已压缩'),
    'JSON 压缩移除空白并显示完成摘要',
  );
  await page.screenshot({ path: join(shotsDir, '15-tools-json.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check((await page.locator('.json-tool-dialog').count()) === 0, '按 Esc 关闭 JSON 格式化弹窗');

  // Tools → Generate Markdown docs reuses the existing docs modal.
  await page.locator('.app-menubar .menubar-btn', { hasText: '工具' }).click();
  await page.locator('.tools-menu [data-tool="docs"]').click();
  await page.waitForSelector('.docs-modal');
  const toolDocsSubtitle = await page.locator('.docs-modal .modal-subtitle').innerText();
  check(
    toolDocsSubtitle.includes('默认工作区') && (await page.locator('.docs-modal .md-preview').count()) === 1,
    `工具 → 生成 Markdown 文档复用现有 API 文档弹窗（${toolDocsSubtitle}）`,
  );
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check((await page.locator('.docs-modal').count()) === 0, '按 Esc 关闭 Markdown 文档弹窗');

  // Regex tester.
  await page.locator('.app-menubar .menubar-btn', { hasText: '工具' }).click();
  await page.locator('.tools-menu [data-tool="regex"]').click();
  await page.waitForSelector('.regex-tool-dialog');
  await page.locator('.regex-tool-dialog [data-regex-sample]').click();
  await page.waitForTimeout(200);
  const regexSummary = await page.locator('.regex-tool-dialog [data-regex-summary]').innerText();
  const regexMatches = await page.locator('.regex-tool-dialog [data-regex-match]').count();
  const regexHighlights = await page.locator('.regex-tool-dialog [data-regex-highlight]').count();
  const regexFirstMatch = await page.locator('.regex-tool-dialog [data-regex-match]').first().innerText();
  check(
    regexSummary.includes('2 处匹配') && regexMatches === 2 && regexHighlights === 2,
    `正则测试实时匹配示例文本并高亮（${regexSummary.replace(/\s+/g, ' ')}）`,
  );
  check(
    regexFirstMatch.includes('Egret-7') &&
      regexFirstMatch.includes('组 1 = Egret') &&
      regexFirstMatch.includes('组 2 = 7'),
    '正则测试展示匹配文本与捕获组',
  );
  await page.locator('.regex-tool-dialog [data-regex-flag="i"]').click();
  await page.waitForTimeout(200);
  check(
    (await page.locator('.regex-tool-dialog [data-regex-match]').count()) === 0 &&
      (await page.locator('.regex-tool-dialog [data-regex-summary]').innerText()).includes('0 处匹配'),
    '切换正则标志后实时更新匹配结果',
  );
  await page.locator('.regex-tool-dialog [data-regex-pattern]').fill('(');
  await page.waitForTimeout(200);
  const regexError = await page.locator('.regex-tool-dialog [data-regex-error]').innerText().catch(() => '');
  check(regexError.includes('正则表达式无效'), `非法正则表达式显示错误提示（${regexError.slice(0, 40)}）`);
  await page.screenshot({ path: join(shotsDir, '15-tools-regex-error.png') });
  await page.locator('.regex-tool-dialog [data-regex-sample]').click();
  await page.waitForTimeout(150);
  await page.screenshot({ path: join(shotsDir, '15-tools-regex.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check((await page.locator('.regex-tool-dialog').count()) === 0, '按 Esc 关闭正则测试弹窗');

  // Alarm tool: fixed mode check + countdown ringing after closing dialog.
  await page.locator('.app-menubar .menubar-btn', { hasText: '工具' }).click();
  await page.locator('.tools-menu [data-tool="alarm"]').click();
  await page.waitForSelector('.alarm-dialog');
  await page.locator('.alarm-dialog [data-alarm-mode="fixed"]').click();
  await page.waitForTimeout(100);
  check(
    (await page.locator('.alarm-dialog [data-alarm-time]').count()) === 1 &&
      (await page.locator('.alarm-dialog [data-alarm-clock]').innerText()).trim().length === 8,
    '闹钟提供本地时钟与定点闹钟模式',
  );
  await page.locator('.alarm-dialog [data-alarm-mode="countdown"]').click();
  await page.waitForTimeout(100);
  await page.locator('.alarm-dialog [data-alarm-minutes]').fill('0');
  await page.locator('.alarm-dialog [data-alarm-seconds]').fill('1');
  await page.locator('.alarm-dialog [data-alarm-start]').click();
  await page.waitForTimeout(120);
  check(
    (await page.locator('.alarm-dialog [data-alarm-status]').innerText()).includes('计时中'),
    '闹钟倒计时开始后显示计时中状态',
  );
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check((await page.locator('.alarm-dialog').count()) === 0, '闹钟弹窗可关闭并继续后台计时');
  await page.waitForTimeout(1500);
  const alarmToast = await page.locator('.toast-host').innerText().catch(() => '');
  check(
    alarmToast.includes('闹钟时间到'),
    `闹钟到点在弹窗关闭后触发应用内提示（${alarmToast.replace(/\n/g, ' ').slice(0, 40)}）`,
  );
  await page.locator('.app-menubar .menubar-btn', { hasText: '工具' }).click();
  await page.locator('.tools-menu [data-tool="alarm"]').click();
  await page.waitForSelector('.alarm-dialog');
  await page.waitForTimeout(250);
  const alarmRinging = await page.locator('.alarm-dialog [data-alarm-display]').getAttribute('data-alarm-ringing');
  check(
    alarmRinging === 'true' && (await page.locator('.alarm-ringing-banner').count()) === 1,
    '重新打开闹钟弹窗后仍处于响铃状态',
  );
  await page.screenshot({ path: join(shotsDir, '15-tools-alarm-ringing.png') });
  await page.locator('.alarm-dialog [data-alarm-stop]').click();
  await page.waitForTimeout(150);
  check(
    (await page.locator('.alarm-dialog [data-alarm-display]').getAttribute('data-alarm-ringing')) === 'false' &&
      (await page.locator('.alarm-ringing-banner').count()) === 0,
    '闹钟响铃可手动停止',
  );
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);

  // Batch requests: point two requests at the mock server, one at its 404 route.
  await page.locator('.tree-request-row', { hasText: 'Mock 详情' }).click();
  await page.waitForTimeout(250);
  await urlInput.fill(`${base}/todos/1`);
  await urlInput.press('Tab');
  await page.waitForTimeout(150);
  await page.locator('.tree-request-row', { hasText: '待办列表' }).click();
  await page.waitForTimeout(250);
  await urlInput.fill(`${base}/status/404`);
  await urlInput.press('Tab');
  await page.waitForTimeout(150);

  await page.locator('.app-menubar .menubar-btn', { hasText: '工具' }).click();
  await page.locator('.tools-menu [data-tool="batch"]').click();
  await page.waitForSelector('.batch-tool-dialog');
  const batchRowCount = await page.locator('.batch-tool-dialog [data-batch-request]').count();
  const batchInitialSelected = await page.locator('.batch-tool-dialog [data-batch-selected]').innerText();
  check(
    batchRowCount >= 7 && batchInitialSelected.includes(`已选 ${batchRowCount} / ${batchRowCount}`),
    `批量请求列出当前工作区请求并默认全选（${batchInitialSelected}）`,
  );
  await page.locator('.batch-tool-dialog [data-batch-clear]').click();
  await page.waitForTimeout(100);
  check(
    (await page.locator('.batch-tool-dialog [data-batch-selected]').innerText()).includes(`已选 0 / ${batchRowCount}`) &&
      (await page.locator('.batch-tool-dialog [data-batch-run]').isDisabled()),
    '批量请求可清空选择并在未选择时禁用发送',
  );
  for (const name of ['Mock 详情', '待办列表', '菜单新建请求']) {
    const row = page.locator('.batch-tool-dialog [data-batch-request]').filter({ hasText: name });
    await row.locator('[data-batch-check]').check();
  }
  await page.locator('.batch-tool-dialog [data-batch-concurrency]').selectOption('2');
  await page.waitForTimeout(100);
  check(
    (await page.locator('.batch-tool-dialog [data-batch-selected]').innerText()).includes(`已选 3 / ${batchRowCount}`),
    '批量请求支持勾选指定请求并选择并发数',
  );
  await page.locator('.batch-tool-dialog [data-batch-run]').click();
  await page.waitForFunction(
    () => (document.querySelector('.batch-tool-dialog [data-batch-summary]')?.textContent ?? '').includes('已完成'),
    undefined,
    { timeout: 12000 },
  );
  await page.waitForTimeout(200);
  const batchRowResults = page.locator('.batch-tool-dialog [data-batch-row]');
  const batchResultCount = await batchRowResults.count();
  const batchResultTexts = (await batchRowResults.allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim());
  const batchSummary = await page.locator('.batch-tool-dialog [data-batch-summary]').innerText();
  check(
    batchResultCount === 3 &&
      batchResultTexts.some((text) => text.includes('Mock 详情') && text.includes('200')) &&
      batchResultTexts.some((text) => text.includes('待办列表') && text.includes('404')),
    `批量请求汇总状态码与耗时（${batchSummary}）`,
  );
  check(
    batchResultTexts.some((text) => text.includes('菜单新建请求') && text.includes('GET 请求不能携带请求体')),
    '批量请求汇总准备失败原因',
  );
  await page.screenshot({ path: join(shotsDir, '15-tools-batch.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check((await page.locator('.batch-tool-dialog').count()) === 0, '按 Esc 关闭批量请求弹窗');

  // Batch results are appended to the workspace history.
  await page.locator('.sidebar-view-btn').click();
  await page.locator('.sidebar-view-menu .dropdown-item', { hasText: '历史' }).click();
  await page.waitForTimeout(300);
  const batchHistoryTexts = (await page.locator('.history-row').allInnerTexts())
    .slice(0, 3)
    .map((text) => text.replace(/\s+/g, ' ').trim());
  check(
    batchHistoryTexts.some((text) => text.includes('Mock 详情')) &&
      batchHistoryTexts.some((text) => text.includes('待办列表')) &&
      batchHistoryTexts.some((text) => text.includes('菜单新建请求')),
    '批量请求结果写入当前工作区调用历史',
  );
  await page.locator('.sidebar-view-btn').click();
  await page.locator('.sidebar-view-menu .dropdown-item', { hasText: '资源管理器' }).click();
  await page.waitForTimeout(200);

  /* ---------------- Extensions menu (preview only) ---------------- */
  await page.locator('.app-menubar .menubar-btn', { hasText: '扩展' }).click();
  await page.waitForSelector('.extensions-dialog');
  const extensionNotice = await page.locator('.extensions-dialog [data-extensions-notice]').innerText();
  const extensionCards = await page.locator('.extensions-dialog [data-extension-card]').count();
  const disabledInstalls = await page.locator('.extensions-dialog [data-extension-install]:disabled').count();
  check(
    extensionNotice.includes('当前以浏览器扩展方式运行，暂不支持扩展'),
    '扩展菜单提示当前以浏览器扩展方式运行、暂不支持扩展',
  );
  check(extensionCards === 4 && disabledInstalls === 4, '扩展中心仅展示前端样式预览卡片且安装按钮禁用');
  await page.waitForTimeout(250);
  await page.screenshot({ path: join(shotsDir, '16-extensions.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check((await page.locator('.extensions-dialog').count()) === 0, '按 Esc 关闭扩展弹窗');
  await page.locator('.app-menubar .menubar-btn', { hasText: '扩展' }).click();
  await page.waitForSelector('.extensions-dialog');
  await page.locator('.extensions-dialog [data-extensions-close]').click();
  await page.waitForTimeout(150);
  check((await page.locator('.extensions-dialog').count()) === 0, '扩展弹窗可通过「知道了」按钮关闭');

  /* ---------------- Application settings sidebar (v0.0.9) --------- */
  const readAppearance = () =>
    page.evaluate(() => {
      const root = document.documentElement;
      const menubar = document.querySelector('.app-menubar .menubar-btn');
      const cmEditor = document.querySelector('.cm-editor');
      const cmScroller = document.querySelector('.cm-editor .cm-scroller');
      return {
        theme: root.dataset.theme || '',
        fontUi: root.style.getPropertyValue('--font-ui'),
        fontMono: root.style.getPropertyValue('--font-mono'),
        fontScale: root.style.getPropertyValue('--ui-font-scale'),
        editorFontSizeVar: root.dataset.editorFontSize || '',
        menubarFontSize: menubar ? getComputedStyle(menubar).fontSize : '',
        editorFontSize: cmEditor ? getComputedStyle(cmEditor).fontSize : '',
        scrollerFontFamily: cmScroller ? getComputedStyle(cmScroller).fontFamily : '',
      };
    });
  const setRangeValue = async (locator, value) => {
    await locator.evaluate((el, next) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(el, String(next));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, value);
  };

  await page.locator('.tree-request-row', { hasText: '创建文章' }).click();
  await page.waitForTimeout(250);
  await page.getByRole('tab', { name: /请求体/ }).click();
  await page.waitForSelector('.request-tab-content .cm-editor');
  await page.waitForTimeout(250);
  await page.locator('.app-menubar .menubar-btn', { hasText: '应用' }).click();
  await page.locator('.app-menu .dropdown-item', { hasText: '打开设置' }).click();
  await page.waitForSelector('.side-panel[data-panel="settings"] [data-settings-panel]');

  await page.locator('[data-app-theme-option="sepia"]').click();
  await page.waitForTimeout(250);
  check((await page.evaluate(() => document.documentElement.dataset.theme)) === 'sepia', '应用设置选择淡黄色主题立即生效');
  await page.locator('[data-app-theme-option="dark"]').click();
  await page.waitForTimeout(200);

  await page.locator('[data-app-ui-font]').selectOption('yahei');
  await page.locator('[data-app-mono-font]').selectOption('jetbrains');
  await setRangeValue(page.locator('[data-app-ui-font-size]'), 14);
  await setRangeValue(page.locator('[data-app-editor-font-size]'), 16);
  await page.waitForTimeout(300);
  const appearanceAfterChange = await readAppearance();
  const fontScale = Number.parseFloat(appearanceAfterChange.fontScale);
  check(
    appearanceAfterChange.fontUi.includes('Microsoft YaHei UI') &&
      appearanceAfterChange.fontMono.includes('JetBrains Mono') &&
      Math.abs(fontScale - 14 / 12) < 0.001 &&
      appearanceAfterChange.menubarFontSize === '14px' &&
      appearanceAfterChange.editorFontSize === '16px' &&
      appearanceAfterChange.scrollerFontFamily.includes('JetBrains Mono'),
    `应用设置字体与字号立即生效（界面 ${appearanceAfterChange.menubarFontSize} / 编辑器 ${appearanceAfterChange.editorFontSize} / 缩放 ${fontScale.toFixed(3)}）`,
  );

  await page.locator('[data-app-timeout]').fill('45');
  await page.locator('[data-app-timeout]').press('Tab');
  await page.locator('[data-app-follow-redirects]').uncheck();
  await page.waitForTimeout(150);
  const effectiveOff = await page.locator('[data-app-effective-network]').innerText();
  check(effectiveOff.includes('超时 45 秒') && effectiveOff.includes('重定向 不跟随'), '应用设置网络项实时反映到当前有效网络配置');
  await page.locator('[data-app-follow-redirects]').check();
  await page.locator('[data-app-max-response]').selectOption(String(1024 * 1024));
  await page.waitForTimeout(200);
  const effectiveOn = await page.locator('[data-app-effective-network]').innerText();
  check(
    effectiveOn.includes('超时 45 秒') && effectiveOn.includes('重定向 跟随') && effectiveOn.includes('最大响应 1 MB'),
    '应用设置可调整超时、重定向与最大响应大小（1 MB）',
  );
  await page.screenshot({ path: join(shotsDir, '17-app-settings.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);

  /* ---------------- Workspace settings dialog (v0.0.9) ----------- */
  await page.locator('.app-menubar .menubar-btn[data-menu="workspace-settings"]').click();
  await page.waitForSelector('[data-workspace-menu]');
  const workspaceMenuLabels = (await page.locator('[data-workspace-menu] .dropdown-item').allInnerTexts()).map((text) =>
    text.replace(/\s+/g, ' ').trim(),
  );
  check(
    ['工作区设置', '新建工作区', '重命名 / 编辑当前工作区', '复制当前工作区', '重置工作区设置', '删除当前工作区'].every((label) =>
      workspaceMenuLabels.some((item) => item.includes(label)),
    ),
    `标题栏工作区菜单提供设置 / 新建 / 编辑 / 复制 / 重置 / 删除（${workspaceMenuLabels.length} 项）`,
  );
  check(
    (await page.locator('[data-workspace-menu] [data-workspace-action="settings"] .dropdown-meta').innerText()).trim() === '跟随应用',
    '初始工作区无覆盖项，显示跟随应用',
  );
  await page.locator('[data-workspace-action="settings"]').click();
  await page.waitForSelector('.workspace-settings-dialog');
  const workspaceDialogText = await page.locator('.workspace-settings-dialog').innerText();
  check(
    ['工作区主题', '界面字体', '代码字体', '超时时间', '重定向策略', '最大响应大小', '工作区默认请求头'].every((label) =>
      workspaceDialogText.includes(label),
    ),
    '工作区设置弹窗包含主题 / 字体 / 网络默认值 / 默认请求头',
  );

  await page.locator('[data-workspace-theme]').selectOption('light');
  await page.locator('[data-workspace-ui-font]').selectOption('pingfang');
  await page.locator('[data-workspace-mono-font]').selectOption('fira');
  await page.waitForTimeout(250);
  const workspaceOverrideState = await readAppearance();
  check(
    workspaceOverrideState.theme === 'light' &&
      workspaceOverrideState.fontUi.includes('PingFang SC') &&
      workspaceOverrideState.fontMono.includes('Fira Code') &&
      workspaceOverrideState.scrollerFontFamily.includes('Fira Code'),
    '工作区主题与字体覆盖立即生效（白色 / 苹方 / Fira Code）',
  );

  await page.locator('[data-workspace-timeout-inherit]').uncheck();
  await page.locator('[data-workspace-timeout]').fill('1');
  await page.locator('[data-workspace-timeout]').press('Tab');
  await page.locator('[data-workspace-redirect]').selectOption('manual');
  await page.waitForTimeout(200);
  const workspaceNetworkText = await page.locator('[data-settings-section="workspace-network"]').innerText();
  check(
    workspaceNetworkText.includes('当前有效：不跟随重定向') && workspaceNetworkText.includes('单次请求超时 1 秒'),
    '工作区可覆盖超时时间与重定向策略',
  );

  await page.locator('[data-workspace-default-headers] .kv-add').click();
  const headerRow = page.locator('[data-workspace-default-headers] .kv-row:not(.kv-head)').last();
  await headerRow.locator('.kv-input-key').fill('X-Ws-Default');
  await headerRow.locator('.kv-col-value input').fill('workspace-default');
  await page.waitForTimeout(250);
  check(
    (await page.locator('[data-workspace-default-headers-count]').innerText()).includes('已启用 1 个默认请求头'),
    '工作区默认请求头可添加并启用',
  );
  await page.screenshot({ path: join(shotsDir, '18-workspace-settings.png') });
  await page.locator('[data-workspace-done]').click();
  await page.waitForTimeout(200);

  /* ---------------- Settings persistence across reload ----------- */
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.workbench');
  await page.waitForTimeout(700);
  await page.locator('.tree-request-row', { hasText: '创建文章' }).click();
  await page.waitForTimeout(250);
  await page.getByRole('tab', { name: /请求体/ }).click();
  await page.waitForSelector('.request-tab-content .cm-editor');
  await page.waitForTimeout(250);
  const persistedAppearance = await readAppearance();
  const persistedScale = Number.parseFloat(persistedAppearance.fontScale);
  check(
    persistedAppearance.theme === 'light' &&
      persistedAppearance.fontUi.includes('PingFang SC') &&
      persistedAppearance.fontMono.includes('Fira Code') &&
      Math.abs(persistedScale - 14 / 12) < 0.001 &&
      persistedAppearance.menubarFontSize === '14px' &&
      persistedAppearance.editorFontSize === '16px',
    `刷新后应用与工作区外观设置保持（主题 ${persistedAppearance.theme} / 界面 ${persistedAppearance.menubarFontSize} / 编辑器 ${persistedAppearance.editorFontSize}）`,
  );

  /* ---------------- Network settings in real requests ------------ */
  await page.locator('.tree-request-row', { hasText: 'Mock 详情' }).click();
  await page.waitForTimeout(250);
  await urlInput.fill(`${base}/echo`);
  await urlInput.press('Tab');
  await page.waitForTimeout(150);
  await page.getByRole('button', { name: /^发送/ }).click();
  await page.waitForFunction(
    () => document.querySelector('.status-pill')?.textContent?.includes('200'),
    undefined,
    { timeout: 10000 },
  );
  const echoWithDefaults = [...echoRequests].reverse().find((entry) => entry.url === '/echo');
  check(
    echoWithDefaults?.headers?.['x-ws-default'] === 'workspace-default',
    `工作区默认请求头随真实请求发送（x-ws-default: ${echoWithDefaults?.headers?.['x-ws-default'] ?? '缺失'}）`,
  );

  await urlInput.fill(`${base}/redirect`);
  await urlInput.press('Tab');
  await page.getByRole('button', { name: /^发送/ }).click();
  await page.waitForFunction(
    () => document.querySelector('.status-pill')?.textContent?.includes('302'),
    undefined,
    { timeout: 10000 },
  );
  const redirectHeader = (await page.locator('.response-header').innerText()).replace(/\n/g, ' ');
  check(
    redirectHeader.includes('302') && redirectHeader.includes('Redirect (not followed)'),
    `工作区关闭重定向后返回 3xx 原始响应（${redirectHeader.slice(0, 60)}）`,
  );

  await urlInput.fill(`${base}/slow`);
  await urlInput.press('Tab');
  const slowStarted = Date.now();
  await page.getByRole('button', { name: /^发送/ }).click();
  await page.waitForFunction(
    () => (document.querySelector('.response-error-text')?.textContent ?? '').includes('请求超时'),
    undefined,
    { timeout: 6000 },
  );
  const slowDuration = Date.now() - slowStarted;
  const timeoutError = await page.locator('.response-error-text').innerText();
  check(
    timeoutError.includes('请求超时（1 秒）') && slowDuration >= 800 && slowDuration < 4000,
    `工作区超时覆盖生效（${slowDuration}ms，${timeoutError.slice(0, 40)}）`,
  );

  await urlInput.fill(`${base}/large`);
  await urlInput.press('Tab');
  await page.getByRole('button', { name: /^发送/ }).click();
  await page.waitForSelector('.truncate-flag', { timeout: 8000 });
  const largeHeader = (await page.locator('.response-header').innerText()).replace(/\n/g, ' ');
  check(
    largeHeader.includes('已截断') && largeHeader.includes('MB'),
    `应用最大响应大小 1 MB 限制生效并标记截断（${largeHeader.slice(0, 80)}）`,
  );

  /* ---------------- Workspace settings copy / reset -------------- */
  await page.locator('.app-menubar .menubar-btn[data-menu="workspace-settings"]').click();
  await page.waitForSelector('[data-workspace-menu]');
  check(
    (await page.locator('[data-workspace-action="settings"] .dropdown-meta').innerText()).includes('4 项覆盖'),
    '工作区菜单显示覆盖项数量（4 项覆盖）',
  );
  await page.locator('[data-workspace-action="duplicate"]').click();
  await page.waitForTimeout(400);
  check(
    (await page.locator('.workspace-switch .titlebar-btn-label').innerText()).includes('副本'),
    '工作区菜单可复制当前工作区并切换',
  );
  await page.locator('.app-menubar .menubar-btn[data-menu="workspace-settings"]').click();
  await page.locator('[data-workspace-action="settings"]').click();
  await page.waitForSelector('.workspace-settings-dialog');
  const copiedDialog = await page.locator('.workspace-settings-dialog').innerText();
  check(
    (await page.locator('[data-workspace-theme]').inputValue()) === 'light' &&
      (await page.locator('[data-workspace-default-headers] .kv-row:not(.kv-head) .kv-input-key').first().inputValue()) === 'X-Ws-Default' &&
      copiedDialog.includes('已启用 1 个默认请求头'),
    '复制的工作区保留主题 / 网络设置与默认请求头',
  );
  await page.locator('[data-workspace-reset]').click();
  await page.waitForTimeout(300);
  check(
    (await page.locator('[data-workspace-theme]').inputValue()) === 'inherit' &&
      (await page.locator('[data-workspace-timeout-inherit]').isChecked()) &&
      (await page.locator('[data-workspace-redirect]').inputValue()) === 'inherit' &&
      (await page.locator('[data-workspace-default-headers-count]').innerText()).includes('未设置默认请求头'),
    '工作区设置可一键恢复默认并重新继承应用设置',
  );
  check(
    (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark',
    '重置工作区设置后主题恢复跟随应用（深色）',
  );
  await page.locator('[data-workspace-done]').click();
  await page.waitForTimeout(200);

  /* ---------------- Reset application settings ------------------- */
  await page.locator('.app-menubar .menubar-btn', { hasText: '应用' }).click();
  await page.locator('.app-menu .dropdown-item', { hasText: '打开设置' }).click();
  await page.waitForSelector('.side-panel[data-panel="settings"] [data-settings-panel]');
  await page.locator('[data-app-reset]').click();
  await page.waitForTimeout(350);
  const resetAppearance = await readAppearance();
  check(
    resetAppearance.theme === 'dark' &&
      resetAppearance.fontScale === '1' &&
      resetAppearance.menubarFontSize === '12px' &&
      resetAppearance.editorFontSizeVar === '12.5' &&
      (await page.locator('[data-app-ui-font]').inputValue()) === 'system' &&
      (await page.locator('[data-app-mono-font]').inputValue()) === 'cascadia' &&
      (await page.locator('[data-app-timeout]').inputValue()) === '60' &&
      (await page.locator('[data-app-follow-redirects]').isChecked()) &&
      (await page.locator('[data-app-max-response]').inputValue()) === String(8 * 1024 * 1024),
    `应用设置恢复默认（${resetAppearance.menubarFontSize} / 编辑器 ${resetAppearance.editorFontSizeVar}px / 60 秒 / 8 MB）`,
  );
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);

  // Restore the original workspace so the final screenshot stays representative.
  await page.locator('.workspace-switch').click();
  await page.locator('.workspace-menu .dropdown-item', { hasText: '默认工作区' }).first().click();
  await page.waitForTimeout(350);
  await page.locator('.app-menubar .menubar-btn[data-menu="workspace-settings"]').click();
  await page.locator('[data-workspace-action="reset-settings"]').click();
  await page.waitForTimeout(250);
  await page.locator('.tree-request-row', { hasText: 'Mock 详情' }).click();
  await page.waitForTimeout(250);

  await page.screenshot({ path: join(shotsDir, '09-final.png') });

  /* ---------------- Advanced → storage settings (v0.0.9-storage.1) - */
  await page.locator('.app-menubar .menubar-btn[data-menu="advanced"]').click();
  await page.waitForSelector('[data-advanced-menu]');
  const advancedMenuText = await page.locator('[data-advanced-menu]').innerText();
  check(advancedMenuText.includes('存储设置'), '高级菜单提供存储设置入口');
  await page.locator('[data-advanced-action="storage"]').click();
  await page.waitForSelector('.storage-dialog [data-storage-panel]');
  await page.waitForFunction(
    () => {
      const el = document.querySelector('[data-storage-total]');
      return Boolean(el?.textContent && !el.textContent.includes('测量中'));
    },
    undefined,
    { timeout: 8000 },
  );
  const storageDialogText = await page.locator('.storage-dialog').innerText();
  const storageTotal = (await page.locator('[data-storage-total]').innerText()).trim();
  const storageEntries = await page.locator('[data-storage-entry]').count();
  check(
    storageDialogText.includes('本地存储总占用') &&
      storageDialogText.includes('chrome.storage.local') &&
      storageDialogText.includes('localStorage') &&
      storageDialogText.includes('扩展配额') &&
      storageDialogText.includes('存储明细') &&
      storageDialogText.includes('危险操作') &&
      storageEntries >= 1 &&
      storageTotal !== '—' &&
      storageTotal !== '0 B',
    `高级 → 存储设置展示占用与逐项明细（${storageTotal} / ${storageEntries} 项）`,
  );
  check(
    (await page.locator('[data-storage-entry="egret-api-studio-v1"]').count()) === 1,
    '存储明细包含工作区与设置数据项',
  );
  await page.waitForTimeout(220);
  await page.screenshot({ path: join(shotsDir, '19-storage-settings.png') });

  await page.locator('[data-storage-clear]').click();
  await page.waitForSelector('[data-storage-confirm]');
  await page.waitForTimeout(220);
  const confirmInitiallyDisabled = await page.locator('[data-storage-confirm]').isDisabled();
  const countdownText = (await page.locator('[data-storage-countdown]').innerText()).replace(/\s+/g, ' ').trim();
  check(
    confirmInitiallyDisabled && countdownText.includes('10'),
    `清空存储需要二次确认并进入 10 秒等待（${countdownText.slice(0, 36)}）`,
  );
  await page.screenshot({ path: join(shotsDir, '20-storage-confirm.png') });
  await page.locator('[data-storage-cancel]').click();
  await page.waitForTimeout(200);
  check(
    (await page.locator('.storage-confirm-dialog').count()) === 0 &&
      (await page.locator('.storage-dialog [data-storage-panel]').count()) === 1,
    '存储清空确认弹窗可取消并返回存储设置',
  );

  await page.locator('[data-storage-clear]').click();
  await page.waitForSelector('[data-storage-confirm]');
  const countdownStarted = Date.now();
  await page.waitForFunction(
    () => {
      const button = document.querySelector('[data-storage-confirm]');
      return button instanceof HTMLButtonElement && !button.disabled;
    },
    undefined,
    { timeout: 15000 },
  );
  const countdownElapsed = Date.now() - countdownStarted;
  check(
    countdownElapsed >= 9500 && countdownElapsed < 13000,
    `删除按钮等待约 10 秒后才解锁（${countdownElapsed}ms）`,
  );

  const navigationPromise = page
    .waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 15000 })
    .catch(() => null);
  await page.locator('[data-storage-confirm]').click();
  await navigationPromise;
  await page.waitForSelector('.workbench');
  await page.waitForTimeout(800);
  const afterWipeTheme = await page.evaluate(() => document.documentElement.dataset.theme);
  check(
    afterWipeTheme === 'dark' &&
      (await page.locator('.tree-request-row', { hasText: '待办详情' }).count()) === 1 &&
      (await page.locator('.tree-request-row', { hasText: 'Mock 详情' }).count()) === 0 &&
      (await page.locator('.workspace-switch .titlebar-btn-label').innerText()).includes('默认工作区'),
    '清空所有本地存储后应用自动重启并恢复初始状态',
  );
  await page.screenshot({ path: join(shotsDir, '21-storage-cleared.png') });

  // The HTML preview iframe is sandboxed without allow-scripts, so the browser
  // logs a "Blocked script execution" error for the mock page's inline script.
  // That error is expected and proves the sandbox is working.
  const expectedSandboxBlocks = errors.filter((message) => message.includes("Blocked script execution in 'about:srcdoc'"));
  const unexpectedErrors = errors.filter((message) => !message.includes("Blocked script execution in 'about:srcdoc'"));
  check(expectedSandboxBlocks.length > 0, 'HTML 预览沙箱阻止了响应内联脚本执行');
  check(unexpectedErrors.length === 0, `页面控制台无其他错误（${unexpectedErrors.slice(0, 3).join(' ; ') || '无'}）`);

  /* ---------------- Service worker sanity ------------------------ */
  const workerErrors = [];
  worker.on('console', (msg) => {
    if (msg.type() === 'error') workerErrors.push(msg.text());
  });
  const swTargets = context.serviceWorkers().map((w) => w.url());
  check(swTargets.some((u) => u.endsWith('/background.js')), `MV3 service worker 运行中（${swTargets.join(', ')}）`);
  check(workerErrors.length === 0, 'service worker 控制台无错误');
} finally {
  await context.close().catch(() => {});
  await new Promise((r) => server.close(r));
  await rm(userDataDir, { recursive: true, force: true }).catch(() => {});
}

if (failures.length > 0) {
  console.error(`\n${failures.length} 项检查失败:`);
  for (const failure of failures) console.error(' -', failure);
  process.exit(1);
}
console.log('\n全部 E2E 检查通过。截图目录:', shotsDir);
