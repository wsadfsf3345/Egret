import { useCallback, useMemo, useRef, useState, type ChangeEvent } from 'react';
import clsx from 'clsx';
import {
  Braces,
  CheckCircle2,
  File as FileIcon,
  FileUp,
  Plus,
  WrapText,
  X,
  XCircle,
} from 'lucide-react';
import type { ApiRequest, BodyType, KeyValueItem, RequestBody } from '../types';
import { fileToBase64 } from '../lib/download';
import { formatBytes } from '../lib/format';
import { makeKeyValue } from '../lib/defaults';
import { extractResponseKeyHints, type JsonKeyHint } from '../lib/jsonCompletion';
import { prettyJson } from '../lib/format';
import { useAppStore, type AppState } from '../store/useAppStore';
import { useResponse } from '../store/selectors';
import { CodeEditor } from './CodeEditor';
import { KeyValueEditor } from './KeyValueEditor';
import { Select } from './Select';

const BODY_TYPE_OPTIONS: { value: BodyType; label: string; hint: string }[] = [
  { value: 'none', label: '无', hint: '不发送请求体' },
  { value: 'json', label: 'JSON', hint: 'application/json' },
  { value: 'xml', label: 'XML', hint: 'application/xml' },
  { value: 'html', label: 'HTML', hint: 'text/html' },
  { value: 'text', label: '纯文本', hint: 'text/plain' },
  { value: 'form-urlencoded', label: '表单 URL Encoded', hint: 'application/x-www-form-urlencoded' },
  { value: 'form-data', label: '表单 Form Data', hint: 'multipart/form-data' },
  { value: 'binary', label: '二进制文件', hint: 'application/octet-stream' },
];

const RAW_PLACEHOLDER: Partial<Record<BodyType, string>> = {
  json: '{\n  "name": "egret",\n  "enabled": true\n}',
  xml: '<?xml version="1.0" encoding="UTF-8"?>\n<note>\n  <body>Hello Egret</body>\n</note>',
  html: '<div class="card">Hello Egret</div>',
  text: '在这里输入纯文本请求体…',
};

const FORM_DATA_HINT = '文本字段与文件字段会以 multipart/form-data 发送，Content-Type 与 boundary 由浏览器自动生成。';

export interface BodyTabProps {
  request: ApiRequest;
  requestId: string;
}

export function BodyTab({ request, requestId }: BodyTabProps) {
  const setBodyType = useAppStore((state) => state.setBodyType);
  const setRequestBody = useAppStore((state) => state.setRequestBody);
  const toast = useAppStore((state) => state.toast);
  const wordWrap = useAppStore((state) => state.wordWrap);
  const toggleWordWrap = useAppStore((state) => state.toggleWordWrap);
  const response = useResponse(requestId);
  const body = request.body;

  const responseHints = useMemo<JsonKeyHint[]>(() => extractResponseKeyHints(response.data), [response.data]);
  const hintsRef = useRef<JsonKeyHint[]>(responseHints);
  hintsRef.current = responseHints;
  const getJsonHints = useCallback(() => hintsRef.current, []);

  const jsonState = useMemo(() => {
    if (body.type !== 'json' || body.raw.trim() === '') return null;
    try {
      JSON.parse(body.raw);
      return { valid: true, message: '' };
    } catch (error) {
      return { valid: false, message: error instanceof Error ? error.message : '无效的 JSON' };
    }
  }, [body.type, body.raw]);

  const update = (patch: Partial<RequestBody>) => setRequestBody(requestId, { ...body, ...patch });

  const changeType = (type: BodyType) => {
    if (type === body.type) return;
    const needsForm = type === 'form-urlencoded' || type === 'form-data';
    let nextForm = body.form;
    if (needsForm) {
      if (body.form.length === 0) {
        nextForm = [makeKeyValue({ key: '', value: '', enabled: true, kind: 'text' })];
      } else if (type === 'form-data') {
        nextForm = body.form.map((row) => ({ ...row, kind: row.kind ?? 'text' }));
      }
    }
    setBodyType(requestId, type);
    if (needsForm && nextForm !== body.form) {
      setRequestBody(requestId, { ...body, type, form: nextForm });
    }
  };

  const formatJson = () => {
    const formatted = prettyJson(body.raw);
    if (formatted === null) {
      toast('JSON 无法格式化：请先修正语法错误', 'warning');
      return;
    }
    update({ raw: formatted });
  };

  const currentOption = BODY_TYPE_OPTIONS.find((option) => option.value === body.type) ?? BODY_TYPE_OPTIONS[0];
  const rawLanguage = body.type === 'json' || body.type === 'xml' || body.type === 'html' ? body.type : 'text';

  return (
    <div className="body-tab">
      <div className="body-toolbar">
        <div className="body-type-select">
          <span className="toolbar-label">类型</span>
          <Select value={body.type} onChange={(event) => changeType(event.target.value as BodyType)} aria-label="请求体类型">
            {BODY_TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
        <span className="body-type-hint">{currentOption.hint}</span>
        <div className="toolbar-spacer" />
        {(body.type === 'json' || body.type === 'xml' || body.type === 'html' || body.type === 'text') && (
          <button
            type="button"
            className={clsx('btn btn-sm word-wrap-toggle', wordWrap && 'active')}
            onClick={toggleWordWrap}
            title={`自动换行：${wordWrap ? '开' : '关'}（Alt+Z 切换）`}
            aria-pressed={wordWrap}
          >
            <WrapText size={12} /> 自动换行
          </button>
        )}
        {body.type === 'json' && (
          <>
            {jsonState &&
              (jsonState.valid ? (
                <span className="body-status valid" title="JSON 语法检查通过">
                  <CheckCircle2 size={12} /> JSON 有效
                </span>
              ) : (
                <span className="body-status invalid" title={jsonState.message}>
                  <XCircle size={12} /> JSON 语法错误
                </span>
              ))}
            <button type="button" className="btn btn-sm" onClick={formatJson} disabled={!jsonState?.valid} title="格式化 JSON（2 空格缩进）">
              格式化
            </button>
            <span className="body-completion-hint" title="在字段名位置按 Ctrl+Space 可手动触发补全；补全来源：当前 JSON、最近一次 JSON 响应与常用字段">
              <Braces size={12} />
              {responseHints.length > 0 ? `${responseHints.length} 个响应字段可补全` : 'Ctrl+Space 补全字段'}
            </span>
          </>
        )}
      </div>

      {body.type === 'none' && (
        <div className="body-empty">
          <div className="body-empty-icon">
            <Braces size={28} strokeWidth={1.4} />
          </div>
          <div className="body-empty-title">此请求没有请求体</div>
          <div className="body-empty-desc">选择一个请求体类型开始编辑，Content-Type 会自动写入请求头。</div>
          <div className="body-empty-actions">
            <button type="button" className="btn btn-sm" onClick={() => changeType('json')}>
              <Braces size={12} /> JSON
            </button>
            <button type="button" className="btn btn-sm" onClick={() => changeType('form-urlencoded')}>
              表单
            </button>
            <button type="button" className="btn btn-sm" onClick={() => changeType('text')}>
              纯文本
            </button>
          </div>
        </div>
      )}

      {(body.type === 'json' || body.type === 'xml' || body.type === 'html' || body.type === 'text') && (
        <div className="body-raw-wrap">
          <CodeEditor
            value={body.raw}
            language={rawLanguage}
            onChange={(raw) => update({ raw })}
            lint={body.type === 'json'}
            getJsonHints={body.type === 'json' ? getJsonHints : undefined}
            placeholder={RAW_PLACEHOLDER[body.type]}
            ariaLabel="请求体编辑器"
            autoFocus
          />
        </div>
      )}

      {body.type === 'form-urlencoded' && (
        <div className="tab-pane scroll-pane">
          <div className="tab-hint">字段会按 application/x-www-form-urlencoded 编码发送；取消勾选可临时禁用某一行。</div>
          <KeyValueEditor
            items={body.form}
            onChange={(form) => update({ form })}
            keyLabel="字段"
            valueLabel="值"
            addLabel="添加字段"
            keyPlaceholder="字段名"
            valuePlaceholder="字段值"
            emptyHint="暂无表单字段"
          />
        </div>
      )}

      {body.type === 'form-data' && (
        <div className="tab-pane scroll-pane">
          <div className="tab-hint">{FORM_DATA_HINT}</div>
          <FormDataEditor items={body.form} onChange={(form) => update({ form })} />
        </div>
      )}

      {body.type === 'binary' && (
        <div className="tab-pane scroll-pane">
          <BinaryBodyEditor binary={body.binary} onChange={(binary) => update({ binary })} />
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* form-data editor                                                    */
/* ------------------------------------------------------------------ */

function FormDataEditor({ items, onChange }: { items: KeyValueItem[]; onChange: (items: KeyValueItem[]) => void }) {
  const toast = useAppStore((state) => state.toast);
  const patch = (id: string, changes: Partial<KeyValueItem>) => {
    onChange(items.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  };
  const remove = (id: string) => onChange(items.filter((item) => item.id !== id));
  const add = () => onChange([...items, makeKeyValue({ key: '', value: '', enabled: true, kind: 'text' })]);

  return (
    <div className="kv-editor form-data-editor">
      <div className="form-row form-head">
        <span className="kv-col-check" />
        <span className="form-col-key">字段</span>
        <span className="form-col-kind">类型</span>
        <span className="form-col-value">值 / 文件</span>
        <span className="kv-col-remove" />
      </div>
      {items.length === 0 && <div className="kv-empty">暂无表单字段</div>}
      {items.map((item) => {
        const isFile = item.kind === 'file';
        return (
          <div key={item.id} className={clsx('form-row', !item.enabled && 'disabled')}>
            <span className="kv-col-check">
              <input
                type="checkbox"
                className="checkbox"
                checked={item.enabled}
                onChange={(event) => patch(item.id, { enabled: event.target.checked })}
                aria-label="启用此行"
              />
            </span>
            <span className="form-col-key">
              <input
                className="kv-input"
                value={item.key}
                placeholder="字段名"
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => patch(item.id, { key: event.target.value })}
              />
            </span>
            <span className="form-col-kind">
              <Select
                value={isFile ? 'file' : 'text'}
                onChange={(event) => {
                  const kind = event.target.value as 'text' | 'file';
                  if (kind === 'file') {
                    patch(item.id, { kind: 'file', fileName: undefined, mimeType: undefined, fileBase64: undefined, fileSize: undefined });
                  } else {
                    patch(item.id, { kind: 'text', value: item.value ?? '', fileName: undefined, mimeType: undefined, fileBase64: undefined, fileSize: undefined });
                  }
                }}
                aria-label="字段类型"
              >
                <option value="text">文本</option>
                <option value="file">文件</option>
              </Select>
            </span>
            <span className="form-col-value">
              {isFile ? (
                <FormFilePicker
                  item={item}
                  onPick={(patchItem) => patch(item.id, patchItem)}
                  onError={(message) => toast(`读取文件失败：${message}`, 'error')}
                />
              ) : (
                <input
                  className="kv-input"
                  value={item.value}
                  placeholder="字段值"
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(event) => patch(item.id, { value: event.target.value })}
                />
              )}
            </span>
            <span className="kv-col-remove">
              <button type="button" className="kv-remove" title="删除此行" onClick={() => remove(item.id)}>
                <X size={13} />
              </button>
            </span>
          </div>
        );
      })}
      <button type="button" className="kv-add" onClick={add}>
        <Plus size={13} /> 添加字段
      </button>
    </div>
  );
}

function FormFilePicker({
  item,
  onPick,
  onError,
}: {
  item: KeyValueItem;
  onPick: (patch: Partial<KeyValueItem>) => void;
  onError: (message: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const base64 = await fileToBase64(file);
      onPick({ fileName: file.name, mimeType: file.type || 'application/octet-stream', fileBase64: base64, fileSize: file.size });
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="file-picker">
      <input ref={inputRef} type="file" className="visually-hidden" onChange={handleFile} tabIndex={-1} />
      <button type="button" className="file-picker-btn" onClick={() => inputRef.current?.click()} title={item.fileName ? `${item.fileName} · 点击更换文件` : '选择文件'}>
        <FileUp size={12} />
        <span className="ellipsis">{busy ? '读取中…' : item.fileName ? item.fileName : '选择文件…'}</span>
        {item.fileName && item.fileSize !== undefined && <span className="file-picker-size">{formatBytes(item.fileSize)}</span>}
      </button>
      {item.fileName && (
        <button
          type="button"
          className="kv-remove"
          title="移除文件"
          onClick={() => onPick({ fileName: undefined, mimeType: undefined, fileBase64: undefined, fileSize: undefined })}
        >
          <X size={12} />
        </button>
      )}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* binary body                                                         */
/* ------------------------------------------------------------------ */

function BinaryBodyEditor({
  binary,
  onChange,
}: {
  binary: RequestBody['binary'];
  onChange: (binary: RequestBody['binary']) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const base64 = await fileToBase64(file);
      onChange({ fileName: file.name, mimeType: file.type || 'application/octet-stream', base64, size: file.size });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="binary-editor">
      <input ref={inputRef} type="file" className="visually-hidden" onChange={handleFile} tabIndex={-1} />
      {binary ? (
        <div className="binary-card">
          <div className="binary-card-icon">
            <FileIcon size={22} />
          </div>
          <div className="binary-card-info">
            <div className="binary-card-name ellipsis" title={binary.fileName}>
              {binary.fileName}
            </div>
            <div className="binary-card-meta">
              {binary.mimeType || 'application/octet-stream'} · {formatBytes(binary.size)} · 已缓存，可直接发送
            </div>
          </div>
          <div className="binary-card-actions">
            <button type="button" className="btn btn-sm" onClick={() => inputRef.current?.click()}>
              更换文件
            </button>
            <button type="button" className="btn btn-sm btn-danger-ghost" onClick={() => onChange(null)}>
              移除
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="binary-drop" onClick={() => inputRef.current?.click()}>
          <FileUp size={22} strokeWidth={1.5} />
          <span className="binary-drop-title">{busy ? '正在读取文件…' : '点击选择要发送的二进制文件'}</span>
          <span className="binary-drop-hint">文件内容会存入工作区并原样作为请求体发送；Content-Type 默认为文件 MIME 类型。</span>
        </button>
      )}
    </div>
  );
}
