import { useEffect } from 'react';
import { Feather, Settings2, X } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

function AboutFolderGraphic() {
  return (
    <svg
      className="about-folder-art"
      viewBox="0 0 180 116"
      role="img"
      aria-label="灰色文件夹图示"
    >
      <path
        d="M12 18h46l10 12h102a8 8 0 0 1 8 8v58a8 8 0 0 1-8 8H12a8 8 0 0 1-8-8V26a8 8 0 0 1 8-8Z"
        fill="#2b2e33"
        stroke="#4c5058"
        strokeWidth="2"
      />
      <rect x="38" y="42" width="108" height="58" rx="3" fill="#24272b" stroke="#3f434a" strokeWidth="2" />
      <rect x="50" y="54" width="54" height="5" rx="2" fill="#5a5f68" />
      <rect x="50" y="66" width="82" height="4" rx="2" fill="#444850" />
      <rect x="50" y="76" width="70" height="4" rx="2" fill="#444850" />
      <rect x="50" y="86" width="42" height="4" rx="2" fill="#444850" />
      <path
        d="M12 44h156a8 8 0 0 1 8 8l-6 44a8 8 0 0 1-8 8H18a8 8 0 0 1-8-8L4 52a8 8 0 0 1 8-8Z"
        fill="#34383f"
        stroke="#565b65"
        strokeWidth="2"
      />
      <path d="M12 44h156" stroke="#6a707a" strokeWidth="2" opacity="0.55" />
    </svg>
  );
}

function AboutPanel() {
  return (
    <div className="about-panel">
      <AboutFolderGraphic />

      <div className="about-brand">
        <span className="about-logo">
          <Feather size={17} strokeWidth={2.1} />
        </span>
        <div>
          <div className="about-name">Egret API Studio</div>
          <div className="about-version">v{__APP_VERSION__}</div>
        </div>
      </div>

      <p className="about-tagline">硬核 IDE 风格的浏览器 API 调试工作台，在浏览器中管理、发送、调试 HTTP 请求并生成 API 文档。</p>

      <div className="about-section">
        <div className="about-section-title">应用信息</div>
        <dl className="about-meta">
          <div className="about-meta-row">
            <dt>版本</dt>
            <dd>v{__APP_VERSION__}</dd>
          </div>
          <div className="about-meta-row">
            <dt>运行环境</dt>
            <dd>Manifest V3 浏览器扩展（Chrome / Edge）</dd>
          </div>
          <div className="about-meta-row">
            <dt>数据存储</dt>
            <dd>仅保存在本机浏览器存储中</dd>
          </div>
          <div className="about-meta-row">
            <dt>请求通道</dt>
            <dd>后台 Service Worker 跨域代理</dd>
          </div>
          <div className="about-meta-row">
            <dt>技术栈</dt>
            <dd>React 19 · TypeScript · CodeMirror 6</dd>
          </div>
        </dl>
      </div>

      <div className="about-section">
        <div className="about-section-title">核心能力</div>
        <ul className="about-list">
          <li>多工作区、集合树与多标签工作台</li>
          <li>环境变量替换与 Secret 敏感标记</li>
          <li>等效 cURL 生成与 Markdown API 文档</li>
          <li>Egret / Postman 集合与环境导入导出</li>
        </ul>
      </div>

      <p className="about-footnote">本地优先：所有工作区、环境变量与请求数据不会上传到第三方服务器。</p>
    </div>
  );
}

function SettingsPanel() {
  return (
    <div className="side-empty">
      <Settings2 size={26} strokeWidth={1.4} />
      <div className="side-empty-title">设置暂未实现</div>
      <div className="side-empty-desc">当前版本仅保留设置入口占位。后续版本将支持主题、编辑器与请求默认行为等配置。</div>
    </div>
  );
}

export function SidePanel() {
  const panel = useAppStore((state) => state.sidePanel);
  const closeSidePanel = useAppStore((state) => state.closeSidePanel);

  useEffect(() => {
    if (!panel) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (useAppStore.getState().dialog) return;
      if (document.querySelector('.dropdown, .ctx-menu')) return;
      event.preventDefault();
      closeSidePanel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [panel, closeSidePanel]);

  if (!panel) return null;

  return (
    <aside
      className="side-panel"
      role="complementary"
      aria-label={panel === 'about' ? '关于' : '设置'}
      data-panel={panel}
    >
      <div className="side-panel-header">
        <span className="side-panel-title">{panel === 'about' ? '关于' : '设置'}</span>
        <button type="button" className="icon-btn" onClick={closeSidePanel} title="关闭 (Esc)" aria-label="关闭侧边栏">
          <X size={14} />
        </button>
      </div>
      <div className="side-panel-body">{panel === 'about' ? <AboutPanel /> : <SettingsPanel />}</div>
    </aside>
  );
}
