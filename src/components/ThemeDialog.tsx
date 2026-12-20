import { Palette, RotateCcw } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import type { CustomThemeColorKey } from '../lib/theme';
import { Modal } from './Modal';

const FIELDS: Array<{ key: CustomThemeColorKey; label: string; hint: string }> = [
  { key: 'background', label: '背景色', hint: '主工作区与响应区背景' },
  { key: 'surface', label: '面板色', hint: '侧栏、弹窗与编辑器底色' },
  { key: 'text', label: '文字色', hint: '主要文字与图标颜色' },
  { key: 'accent', label: '强调色', hint: '按钮、选中与焦点高亮' },
];

export interface ThemeDialogProps {
  open: boolean;
  onClose: () => void;
}

export function ThemeDialog({ open, onClose }: ThemeDialogProps) {
  const custom = useAppStore((state) => state.theme.custom);
  const setCustomThemeColor = useAppStore((state) => state.setCustomThemeColor);
  const resetCustomTheme = useAppStore((state) => state.resetCustomTheme);

  return (
    <Modal
      open={open}
      title="自定义主题"
      subtitle="修改任意颜色会立即应用到整个界面并保存"
      icon={<Palette size={15} />}
      onClose={onClose}
      width={520}
      className="theme-dialog"
      footer={
        <>
          <button type="button" className="btn" onClick={resetCustomTheme}>
            <RotateCcw size={13} />
            恢复默认
          </button>
          <div className="flex-1" />
          <button type="button" className="btn btn-primary" onClick={onClose}>
            完成
          </button>
        </>
      }
    >
      <div className="theme-customizer">
        <div className="theme-customizer-fields">
          {FIELDS.map((field) => (
            <div key={field.key} className="theme-color-row">
              <div className="theme-color-meta">
                <span className="field-label">{field.label}</span>
                <span className="theme-color-hint">{field.hint}</span>
              </div>
              <label className="theme-color-picker" title={`选择${field.label}`}>
                <input
                  type="color"
                  value={custom[field.key]}
                  data-theme-color={field.key}
                  aria-label={field.label}
                  onChange={(event) => setCustomThemeColor(field.key, event.target.value)}
                />
                <span className="theme-color-value">{custom[field.key].toUpperCase()}</span>
              </label>
            </div>
          ))}
        </div>
        <div
          className="theme-custom-preview"
          style={{ background: custom.background, color: custom.text, borderColor: `${custom.text}33` }}
          aria-label="自定义主题预览"
        >
          <div className="theme-preview-titlebar" style={{ background: custom.background, borderColor: `${custom.text}26` }}>
            <span className="theme-preview-dot" style={{ background: custom.accent }} />
            <span>Egret API Studio</span>
          </div>
          <div className="theme-preview-body">
            <div className="theme-preview-sidebar" style={{ background: custom.surface, borderColor: `${custom.text}26` }}>
              <span className="theme-preview-line" style={{ background: custom.accent }} />
              <span className="theme-preview-line" style={{ background: `${custom.text}44` }} />
              <span className="theme-preview-line" style={{ background: `${custom.text}44` }} />
            </div>
            <div className="theme-preview-main" style={{ background: custom.surface }}>
              <div className="theme-preview-heading">GET /todos/1</div>
              <div className="theme-preview-text" style={{ color: `${custom.text}b3` }}>
                主题色板实时预览
              </div>
              <button type="button" className="theme-preview-button" style={{ background: custom.accent }} tabIndex={-1}>
                发送请求
              </button>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
