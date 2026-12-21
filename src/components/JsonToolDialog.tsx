import { useState } from 'react';
import { Braces, Check, Copy, Eraser, FileJson2, Minimize2, Sparkles, Wand2 } from 'lucide-react';
import { copyText } from '../lib/format';
import { formatJson, type JsonFormatResult, type JsonIndent } from '../lib/tools';
import { useAppStore } from '../store/useAppStore';
import { Modal } from './Modal';
import { Select } from './Select';

const SAMPLE_JSON = `{"name":"Egret API Studio","version":"0.0.8","features":["json","regex","batch"],"nested":{"ok":true,"count":3}}`;

export function JsonToolDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useAppStore((state) => state.toast);
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [indent, setIndent] = useState<JsonIndent>(2);
  const [sortKeys, setSortKeys] = useState(false);
  const [result, setResult] = useState<JsonFormatResult | null>(null);

  const runFormat = (minify: boolean) => {
    const next = formatJson(input, { indent, sortKeys, minify });
    setResult(next);
    if (next.ok) {
      setOutput(next.text);
    } else {
      setOutput('');
    }
  };

  const handleCopy = async () => {
    if (!output) return;
    const ok = await copyText(output);
    toast(ok ? '已复制格式化结果到剪贴板' : '复制失败：浏览器拒绝了剪贴板访问', ok ? 'success' : 'error');
  };

  const handleClear = () => {
    setInput('');
    setOutput('');
    setResult(null);
  };

  const handleSample = () => {
    setInput(SAMPLE_JSON);
    setOutput('');
    setResult(null);
  };

  return (
    <Modal
      open={open}
      title="JSON 格式化"
      subtitle="格式化、压缩与校验 JSON · 全部在本地完成"
      icon={<Braces size={15} />}
      onClose={onClose}
      width={920}
      height="min(690px, calc(100vh - 64px))"
      className="tool-dialog json-tool-dialog"
      footer={
        <>
          <span className="modal-footer-hint">
            <FileJson2 size={12} /> 输入内容不会上传或保存；支持对象、数组与基础值。
          </span>
          <div className="toolbar-spacer" />
          <button type="button" className="btn" onClick={onClose}>
            关闭
          </button>
        </>
      }
    >
      <div className="tool-toolbar">
        <div className="tool-field-inline">
          <span className="toolbar-label">缩进</span>
          <Select
            className="select-compact"
            data-json-indent
            value={String(indent)}
            onChange={(event) => {
              const value = event.target.value;
              setIndent(value === 'tab' ? 'tab' : value === '4' ? 4 : 2);
            }}
            aria-label="缩进方式"
          >
            <option value="2">2 个空格</option>
            <option value="4">4 个空格</option>
            <option value="tab">Tab</option>
          </Select>
        </div>
        <label className="check-label" title="递归按键名排序对象属性，数组顺序保持不变">
          <input
            type="checkbox"
            className="checkbox"
            data-json-sort
            checked={sortKeys}
            onChange={(event) => setSortKeys(event.target.checked)}
          />
          键名排序
        </label>
        <div className="toolbar-spacer" />
        <button type="button" className="btn btn-sm" data-json-sample onClick={handleSample} title="填入一段示例 JSON">
          <Sparkles size={12} /> 填入示例
        </button>
        <button type="button" className="btn btn-sm btn-primary-ghost" data-json-format onClick={() => runFormat(false)}>
          <Wand2 size={12} /> 格式化
        </button>
        <button type="button" className="btn btn-sm" data-json-minify onClick={() => runFormat(true)}>
          <Minimize2 size={12} /> 压缩
        </button>
        <button type="button" className="btn btn-sm" data-json-copy onClick={() => void handleCopy()} disabled={!output}>
          <Copy size={12} /> 复制结果
        </button>
        <button type="button" className="btn btn-sm btn-ghost" data-json-clear onClick={handleClear} disabled={!input && !output}>
          <Eraser size={12} /> 清空
        </button>
      </div>

      <div className="json-workbench">
        <section className="json-pane">
          <div className="json-pane-head">
            <span>输入 JSON</span>
            <span className="tool-count">{input.length.toLocaleString()} 字符</span>
          </div>
          <textarea
            className="json-textarea"
            data-json-input
            value={input}
            spellCheck={false}
            placeholder={'在此粘贴或输入 JSON，例如：\n{"name":"Egret","items":[1,2,3]}'}
            onChange={(event) => {
              setInput(event.target.value);
              if (result && !result.ok) setResult(null);
            }}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                event.preventDefault();
                runFormat(false);
              }
            }}
          />
        </section>
        <section className="json-pane json-output-pane">
          <div className="json-pane-head">
            <span>格式化结果</span>
            {result?.ok && (
              <span className="tool-ok-badge" data-json-status>
                <Check size={11} /> {result.lines} 行 · {result.keys} 个键
              </span>
            )}
          </div>
          <textarea
            className="json-textarea"
            data-json-output
            value={output}
            readOnly
            spellCheck={false}
            placeholder="结果会显示在这里"
            aria-label="JSON 格式化结果"
          />
        </section>
      </div>

      {result && !result.ok && (
        <div className="tool-error" role="alert" data-json-error>
          {result.error}
        </div>
      )}
      {result?.ok && (
        <div className="tool-status" data-json-summary>
          {result.text.includes('\n') ? '格式化' : '已压缩'}完成 · {result.lines} 行 · {result.characters.toLocaleString()} 字符
          {sortKeys ? ' · 键名已排序' : ''}
        </div>
      )}
    </Modal>
  );
}
