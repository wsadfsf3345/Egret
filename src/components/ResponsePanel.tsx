import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clock,
  Code2,
  Copy,
  Download,
  Eraser,
  Eye,
  FileCode2,
  Hash,
  Image as ImageIcon,
  Loader2,
  Server,
  WrapText,
} from 'lucide-react';
import type { WireSuccess } from '../types';
import { CODEGEN_GROUPS, codeGenerators, generatorsInGroup } from '../lib/codegen';
import { base64ToBlob, downloadBlob, downloadText, safeFilename } from '../lib/download';
import {
  base64Size,
  copyText,
  formatBytes,
  formatDuration,
  hexDumpFromBase64,
  prettyJson,
  responseFileExtension,
  responseLanguage,
  statusTextFor,
  statusTone,
} from '../lib/format';
import type { EditorLanguage } from '../lib/editorExtensions';
import { useAppStore } from '../store/useAppStore';
import { useActiveWorkspace, useEffectiveNetwork, useResponse } from '../store/selectors';
import { ReadonlyCode } from './CodeEditor';

type ResponseTab = 'body' | 'headers' | 'code';
type BodyView = 'pretty' | 'raw';

const LARGE_TEXT_LIMIT = 300_000;
const HUGE_TEXT_LIMIT = 1_500_000;

const RESPONSE_LANG_MAP: Record<string, EditorLanguage> = {
  json: 'json',
  html: 'html',
  xml: 'xml',
  javascript: 'javascript',
  css: 'css',
  markdown: 'markdown',
  text: 'text',
};

function useElapsed(startedAt: number | null, running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running || !startedAt) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [running, startedAt]);
  return running && startedAt ? Math.max(0, now - startedAt) : 0;
}

export function ResponsePanel({ requestId }: { requestId: string }) {
  const workspace = useActiveWorkspace();
  const response = useResponse(requestId);
  const clearResponse = useAppStore((state) => state.clearResponse);
  const toast = useAppStore((state) => state.toast);
  const wordWrap = useAppStore((state) => state.wordWrap);
  const toggleWordWrap = useAppStore((state) => state.toggleWordWrap);
  const request = workspace?.requests[requestId];
  const effectiveNetwork = useEffectiveNetwork();

  const [tab, setTab] = useState<ResponseTab>('body');
  const [bodyView, setBodyView] = useState<BodyView>('pretty');
  const [htmlPreview, setHtmlPreview] = useState(true);
  const [generatorId, setGeneratorId] = useState(codeGenerators[0].id);
  const [resolveVariables, setResolveVariables] = useState(true);
  const elapsed = useElapsed(response.startedAt, response.loading);

  // Reset local view state when the panel is pointed at another request.
  useEffect(() => {
    setBodyView('pretty');
    setHtmlPreview(true);
  }, [requestId]);

  const data = response.data;
  const generator = codeGenerators.find((item) => item.id === generatorId) ?? codeGenerators[0];

  const generatedCode = useMemo(() => {
    if (!request || !workspace) return '';
    try {
      return generator.generate({ request, workspace, resolveVariables, network: effectiveNetwork });
    } catch (error) {
      return `# 生成失败：${error instanceof Error ? error.message : String(error)}`;
    }
  }, [request, workspace, generator, resolveVariables, effectiveNetwork]);

  const groupGenerators = generatorsInGroup(generator.group);
  const generatedLanguage: EditorLanguage = generator.highlight === 'plain' ? 'text' : generator.highlight;

  const selectGeneratorGroup = (groupId: string) => {
    if (generator.group === groupId) return;
    const first = generatorsInGroup(groupId)[0];
    if (first) setGeneratorId(first.id);
  };

  const copy = useCallback(
    async (text: string, okMessage: string) => {
      const ok = await copyText(text);
      toast(ok ? okMessage : '复制失败：浏览器拒绝了剪贴板访问', ok ? 'success' : 'error');
    },
    [toast],
  );

  const headers = data?.headers ?? [];
  const bodyText = data?.text ?? '';
  const pretty = useMemo(() => {
    if (!data || data.bodyKind !== 'json') return null;
    return prettyJson(bodyText);
  }, [data, bodyText]);

  const loading = response.loading;
  const tabs: { id: ResponseTab; label: string; icon: typeof Server; badge?: string }[] = [
    { id: 'body', label: '响应体', icon: FileCode2 },
    { id: 'headers', label: '响应头', icon: Server, badge: data && headers.length > 0 ? String(headers.length) : undefined },
    { id: 'code', label: '生成代码', icon: Code2 },
  ];

  const hasResponse = Boolean(data || response.error);

  const handleDownload = () => {
    if (!data) return;
    const ext = responseFileExtension(data.mimeType, data.bodyKind, data.text);
    const base = safeFilename(request?.name ?? 'response');
    if (data.base64 && (data.bodyKind === 'image' || data.bodyKind === 'binary')) {
      downloadBlob(`${base}.${ext}`, base64ToBlob(data.base64, data.mimeType || 'application/octet-stream'));
    } else {
      downloadText(`${base}.${ext}`, data.text ?? '', `${data.mimeType || 'text/plain'};charset=utf-8`);
    }
    toast('已下载响应体', 'success');
  };

  return (
    <section className="response-panel" id="egret-response-panel">
      <div className="response-header">
        <span className="panel-title">响应</span>
        {data && !loading && (
          <div className="response-summary">
            <span className={`status-pill tone-${statusTone(data.status)}`} title="HTTP 状态码">
              <span className="status-dot" />
              {data.status} {statusTextFor(data.status, data.statusText)}
            </span>
            <span className="response-meta" title="请求耗时">
              <Clock size={11} /> {formatDuration(data.durationMs)}
            </span>
            <span className="response-meta" title={data.truncated ? '响应超过最大响应大小，已截断' : '响应体大小'}>
              <Hash size={11} /> {formatBytes(data.size)}
              {data.truncated && <span className="truncate-flag">已截断</span>}
            </span>
            {data.mimeType && (
              <span className="response-meta response-mime ellipsis" title={`Content-Type: ${data.mimeType}`}>
                {data.mimeType.split(';')[0]}
              </span>
            )}
          </div>
        )}
        {loading && (
          <div className="response-summary">
            <span className="response-meta loading">
              <Loader2 size={12} className="spin" /> 等待响应 · {formatDuration(elapsed)}
            </span>
          </div>
        )}
        <div className="toolbar-spacer" />
        {hasResponse && !loading && (
          <button type="button" className="icon-btn" title="清除当前响应" onClick={() => clearResponse(requestId)}>
            <Eraser size={14} />
          </button>
        )}
      </div>

      <div className="response-tabs" role="tablist" aria-label="响应内容">
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={clsx('request-tab', tab === item.id && 'active')}
              onClick={() => setTab(item.id)}
            >
              <Icon size={12} />
              <span>{item.label}</span>
              {item.badge && <span className="tab-badge">{item.badge}</span>}
            </button>
          );
        })}
      </div>

      {tab === 'body' && (
        <div className="response-toolbar">
          <button
            type="button"
            className={clsx('btn btn-sm word-wrap-toggle', wordWrap && 'active')}
            onClick={toggleWordWrap}
            title={`自动换行：${wordWrap ? '开' : '关'}（Alt+Z 切换）`}
            aria-pressed={wordWrap}
          >
            <WrapText size={12} /> 自动换行
          </button>
          {data && data.bodyKind === 'json' && bodyText.length <= HUGE_TEXT_LIMIT && (
            <div className="segmented" title="切换 JSON 显示方式">
              <button type="button" className={clsx(bodyView === 'pretty' && 'active')} onClick={() => setBodyView('pretty')}>
                美化
              </button>
              <button type="button" className={clsx(bodyView === 'raw' && 'active')} onClick={() => setBodyView('raw')}>
                原始
              </button>
            </div>
          )}
          {data && data.bodyKind === 'text' && /html/i.test(data.mimeType) && bodyText.length > 0 && bodyText.length <= LARGE_TEXT_LIMIT && (
            <div className="segmented">
              <button type="button" className={clsx(htmlPreview && 'active')} onClick={() => setHtmlPreview(true)}>
                <Eye size={11} /> 预览
              </button>
              <button type="button" className={clsx(!htmlPreview && 'active')} onClick={() => setHtmlPreview(false)}>
                <FileCode2 size={11} /> 源码
              </button>
            </div>
          )}
          <div className="toolbar-spacer" />
          {data && data.text !== undefined && data.text !== '' && (
            <div className="response-actions">
              <button type="button" className="btn btn-sm" onClick={() => void copy(data.text ?? '', '已复制响应体')} title="复制响应体">
                <Copy size={12} /> 复制
              </button>
              <button type="button" className="btn btn-sm" onClick={handleDownload} title="下载响应体">
                <Download size={12} /> 下载
              </button>
            </div>
          )}
        </div>
      )}

      <div className="response-content">
        {tab === 'body' && (
          <ResponseBodyView
            loading={loading}
            error={response.error}
            data={data}
            bodyView={bodyView}
            htmlPreview={htmlPreview}
            pretty={pretty}
            bodyText={bodyText}
            wordWrap={wordWrap}
          />
        )}

        {tab === 'headers' &&
          (!data ? (
            <ResponsePlaceholder
              icon={<Server size={26} strokeWidth={1.4} />}
              title="暂无响应头"
              desc="发送请求后，这里会显示最终 URL 与所有响应头。"
            />
          ) : (
            <div className="response-headers scroll-pane">
              {data.finalUrl && (
                <div className="response-final-url" title="最终请求地址（可能经过重定向）">
                  <span className="muted">最终 URL</span>
                  <code>{data.finalUrl}</code>
                </div>
              )}
              <table className="headers-table">
                <thead>
                  <tr>
                    <th>Header</th>
                    <th>Value</th>
                  </tr>
                </thead>
                <tbody>
                  {headers.map(([key, value], index) => (
                    <tr key={`${key}-${index}`}>
                      <td className="header-key">{key}</td>
                      <td className="header-value">{value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {headers.length === 0 && <div className="muted pad">服务器没有返回任何响应头。</div>}
            </div>
          ))}

        {tab === 'code' && (
          <div className="codegen-pane" data-codegen-id={generator.id}>
            <div className="codegen-toolbar">
              <span className="toolbar-label">语言</span>
              <div className="codegen-select-wrap">
                <select
                  className="codegen-select codegen-group-select"
                  value={generator.group}
                  aria-label="生成语言"
                  data-codegen-group-select
                  onChange={(event) => selectGeneratorGroup(event.target.value)}
                >
                  {CODEGEN_GROUPS.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.label}
                    </option>
                  ))}
                </select>
                <ChevronDown size={12} className="codegen-select-chevron" aria-hidden="true" />
              </div>
              {groupGenerators.length > 1 && (
                <>
                  <span className="toolbar-label">常用库</span>
                  <div className="codegen-select-wrap">
                    <select
                      className="codegen-select codegen-lib-select"
                      value={generator.id}
                      aria-label="常用库"
                      data-codegen-generator-select
                      onChange={(event) => setGeneratorId(event.target.value)}
                    >
                      {groupGenerators.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={12} className="codegen-select-chevron" aria-hidden="true" />
                  </div>
                </>
              )}
              <label className="check-label" title="使用当前环境的变量值替换 {{变量}}；关闭则保留占位符，便于分享">
                <input type="checkbox" className="checkbox" checked={resolveVariables} onChange={(event) => setResolveVariables(event.target.checked)} />
                解析环境变量
              </label>
              <div className="toolbar-spacer" />
              <button
                type="button"
                className={clsx('btn btn-sm word-wrap-toggle', wordWrap && 'active')}
                onClick={toggleWordWrap}
                title={`自动换行：${wordWrap ? '开' : '关'}（Alt+Z 切换）`}
                aria-pressed={wordWrap}
              >
                <WrapText size={12} /> 自动换行
              </button>
              <button type="button" className="btn btn-sm" onClick={() => void copy(generatedCode, `已复制 ${generator.language} 代码`)} disabled={!request}>
                <Copy size={12} /> 复制代码
              </button>
            </div>
            {!request ? (
              <ResponsePlaceholder icon={<Code2 size={26} strokeWidth={1.4} />} title="没有可生成的请求" desc="打开或新建一个请求后即可生成等效代码。" />
            ) : (
              <ReadonlyCode value={generatedCode} language={generatedLanguage} ariaLabel={`${generator.language} 代码`} fold={false} />
            )}
            <div className="codegen-footer">
              <span>
                {generator.language} · 由 <code>{request?.method}</code> 请求生成的代码片段（不含依赖导入与入口包装），与真实发送共用同一套准备逻辑（变量、认证、Content-Type 自动补全）。
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Response body views                                                 */
/* ------------------------------------------------------------------ */

function ResponsePlaceholder({ icon, title, desc }: { icon: ReactNode; title: string; desc: string }) {
  return (
    <div className="response-placeholder">
      <div className="response-placeholder-icon">{icon}</div>
      <div className="response-placeholder-title">{title}</div>
      <div className="response-placeholder-desc">{desc}</div>
    </div>
  );
}

function ResponseBodyView({
  loading,
  error,
  data,
  bodyView,
  htmlPreview,
  pretty,
  bodyText,
  wordWrap,
}: {
  loading: boolean;
  error: string | null;
  data: WireSuccess | null;
  bodyView: BodyView;
  htmlPreview: boolean;
  pretty: string | null;
  bodyText: string;
  wordWrap: boolean;
}) {
  const network = useEffectiveNetwork();
  const timeoutSeconds = Math.round(network.timeoutMs / 1000);
  if (loading) {
    return (
      <div className="response-placeholder">
        <Loader2 size={26} className="spin" />
        <div className="response-placeholder-title">正在发送请求…</div>
        <div className="response-placeholder-desc">
          正在等待服务器响应（当前超时 {timeoutSeconds} 秒）。
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="response-error-wrap">
        <div className="response-error">
          <div className="response-error-head">
            <AlertTriangle size={15} />
            <span>请求失败</span>
          </div>
          <pre className="response-error-text">{error}</pre>
          <div className="response-error-hint">
            常见原因：目标地址无法访问、DNS 解析失败、HTTPS 证书无效、请求超时（{timeoutSeconds} 秒），或 URL 中仍包含未解析的{' '}
            <code>{'{{变量}}'}</code>。
          </div>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <ResponsePlaceholder
        icon={<Server size={26} strokeWidth={1.4} />}
        title="还没有响应"
        desc="填写请求地址后点击「发送」或按 Ctrl + Enter。响应会按 JSON / HTML / XML / 图片 / 二进制自动识别并高亮显示。"
      />
    );
  }

  if (data.bodyKind === 'empty') {
    return (
      <ResponsePlaceholder
        icon={<Check size={26} strokeWidth={1.4} />}
        title="响应体为空"
        desc={`服务器返回 ${data.status} ${statusTextFor(data.status, data.statusText)}，没有响应体内容。`}
      />
    );
  }

  if (data.bodyKind === 'image' && data.base64) {
    const src = `data:${data.mimeType || 'application/octet-stream'};base64,${data.base64}`;
    return (
      <div className="response-image-wrap scroll-pane">
        <div className="response-image-card">
          <img src={src} alt="响应图片预览" className="response-image" />
          <div className="response-image-meta">
            <ImageIcon size={12} /> {data.mimeType || 'image'} · {formatBytes(base64Size(data.base64))}
            {data.truncated && <span className="truncate-flag">已截断（超过最大响应大小）</span>}
          </div>
        </div>
      </div>
    );
  }

  if (data.bodyKind === 'binary') {
    const dump = data.base64 ? hexDumpFromBase64(data.base64, 1024) : '';
    return (
      <div className="response-binary scroll-pane">
        <div className="tab-hint">
          <AlertTriangle size={12} /> 无法作为文本显示的二进制响应（{data.mimeType || 'application/octet-stream'} · {formatBytes(data.size)}）。下方为前 1024 字节的十六进制预览，可点击「下载」保存完整内容。
        </div>
        <pre className="hex-dump">{dump || '（空）'}</pre>
      </div>
    );
  }

  const textSize = bodyText.length;

  if (textSize > HUGE_TEXT_LIMIT) {
    return (
      <div className="response-large scroll-pane">
        <div className="tab-hint">
          <AlertTriangle size={12} /> 响应体较大（{formatBytes(data.size)}），已停用代码高亮以保证性能，显示原始文本。
        </div>
        <pre className={clsx('response-pre', wordWrap && 'wrap')}>{bodyText}</pre>
      </div>
    );
  }

  if (data.bodyKind === 'json') {
    const parseFailed = pretty === null;
    const showPretty = bodyView === 'pretty' && !parseFailed;
    const content = showPretty ? (pretty as string) : bodyText;
    return (
      <div className="response-code-wrap">
        {parseFailed && (
          <div className="response-inline-warn">
            <AlertTriangle size={12} /> 响应声明为 JSON 但内容无法解析，已按纯文本显示。
          </div>
        )}
        {textSize > LARGE_TEXT_LIMIT ? (
          <div className="response-large scroll-pane">
            <pre className={clsx('response-pre', wordWrap && 'wrap')}>{content}</pre>
          </div>
        ) : (
          <ReadonlyCode value={content} language={parseFailed ? 'text' : 'json'} ariaLabel="JSON 响应" />
        )}
      </div>
    );
  }

  if (/html/i.test(data.mimeType) && htmlPreview && textSize <= LARGE_TEXT_LIMIT) {
    return <iframe className="response-html-frame" title="HTML 响应预览" sandbox="" srcDoc={bodyText} />;
  }

  const language = RESPONSE_LANG_MAP[responseLanguage(data.mimeType, data.bodyKind)] ?? 'text';
  if (textSize > LARGE_TEXT_LIMIT && language !== 'html') {
    return (
      <div className="response-large scroll-pane">
        <pre className={clsx('response-pre', wordWrap && 'wrap')}>{bodyText}</pre>
      </div>
    );
  }
  return (
    <div className="response-code-wrap">
      <ReadonlyCode value={bodyText} language={language} ariaLabel="响应内容" />
    </div>
  );
}
