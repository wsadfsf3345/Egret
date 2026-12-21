import { Blocks, Globe2, Palette, Puzzle, Server, ShieldAlert, Sparkles } from 'lucide-react';
import { Modal } from './Modal';

const PREVIEW_EXTENSIONS = [
  {
    id: 'graphql',
    name: 'GraphQL 调试',
    description: '查询语句补全、Schema 浏览与响应字段提示，适合 GraphQL 接口调试。',
    tag: '开发工具',
    icon: Globe2,
  },
  {
    id: 'openapi',
    name: 'OpenAPI 导入',
    description: '从 Swagger / OpenAPI 规范文件一键生成请求集合、参数说明与环境变量。',
    tag: '导入导出',
    icon: Blocks,
  },
  {
    id: 'mock',
    name: 'Mock 服务器',
    description: '在本地模拟接口响应、延迟与状态码，离线也能联调前端流程。',
    tag: '调试增强',
    icon: Server,
  },
  {
    id: 'themes',
    name: '主题市场',
    description: '浏览并安装社区贡献的 IDE 配色与编辑器主题，一键切换工作台风格。',
    tag: '外观',
    icon: Palette,
  },
];

export function ExtensionsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal
      open={open}
      title="扩展"
      subtitle="扩展中心 · 界面样式预览"
      icon={<Puzzle size={15} />}
      onClose={onClose}
      width={780}
      className="tool-dialog extensions-dialog"
      footer={
        <>
          <span className="modal-footer-hint">
            <Sparkles size={12} /> 扩展中心不会加载或执行任何外部扩展代码，当前仅提供前端样式预览。
          </span>
          <div className="toolbar-spacer" />
          <button type="button" className="btn btn-primary-ghost" data-extensions-close onClick={onClose}>
            知道了
          </button>
        </>
      }
    >
      <div className="extensions-body">
        <div className="extensions-notice" data-extensions-notice role="status">
          <span className="extensions-notice-icon">
            <ShieldAlert size={18} />
          </span>
          <div className="extensions-notice-copy">
            <div className="extensions-notice-title">
              当前以浏览器扩展方式运行，暂不支持扩展
              <span className="extensions-badge">仅前端样式</span>
            </div>
            <div className="extensions-notice-text">
              Egret API Studio 运行在浏览器扩展（Manifest V3）环境中，受运行时限制，暂不支持安装、启用或管理第三方扩展。
              下方的扩展中心仅用于界面样式预览，不会下载或执行任何外部代码。
            </div>
          </div>
        </div>

        <div>
          <div className="extensions-section-title">预览扩展</div>
          <div className="extensions-grid">
            {PREVIEW_EXTENSIONS.map((extension) => {
              const Icon = extension.icon;
              return (
                <div key={extension.id} className="extension-card" data-extension-card={extension.id}>
                  <div className="extension-card-head">
                    <span className="extension-icon">
                      <Icon size={15} />
                    </span>
                    <span className="extension-card-name">{extension.name}</span>
                    <span className="extensions-badge">{extension.tag}</span>
                  </div>
                  <div className="extension-card-desc">{extension.description}</div>
                  <div className="extension-card-foot">
                    <span className="extension-card-state">暂不可用 · 等待运行时支持</span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      data-extension-install
                      disabled
                      title="当前以浏览器扩展方式运行，不支持安装扩展"
                    >
                      安装
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
}
