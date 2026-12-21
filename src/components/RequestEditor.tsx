import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Info, Loader2, Send, Terminal } from 'lucide-react';
import { HTTP_METHODS, type ApiRequest, type HttpMethod, type KeyValueItem } from '../types';
import { curlGenerator } from '../lib/codegen';
import { copyText, formatClock } from '../lib/format';
import { buildRequestUrl } from '../lib/request';
import { FOCUS_REQUEST_SECTION_EVENT, type RequestEditorSection } from '../lib/uiEvents';
import { useAppStore } from '../store/useAppStore';
import { useActiveWorkspace, useResponse } from '../store/selectors';
import { AuthTab } from './AuthTab';
import { BodyTab } from './BodyTab';
import { CodeEditor } from './CodeEditor';
import { DismissibleHint } from './DismissibleHint';
import { KeyValueEditor } from './KeyValueEditor';

type RequestTab = 'params' | 'headers' | 'body' | 'auth' | 'docs';

const HEADER_SUGGESTIONS = [
  'Accept',
  'Accept-Language',
  'Authorization',
  'Cache-Control',
  'Content-Type',
  'Origin',
  'Referer',
  'User-Agent',
  'X-Request-Id',
  'X-API-Key',
];

const BODY_BADGE: Record<ApiRequest['body']['type'], string> = {
  none: '',
  json: 'JSON',
  xml: 'XML',
  html: 'HTML',
  text: 'TEXT',
  'form-urlencoded': 'FORM',
  'form-data': 'MULTIPART',
  binary: 'BIN',
};

const PARAMS_HINT_KEY = 'request-editor.params';
const HEADERS_HINT_KEY = 'request-editor.headers';

export function RequestEditor({
  requestId,
  responseCollapsed = false,
  onToggleResponse,
}: {
  requestId: string;
  responseCollapsed?: boolean;
  onToggleResponse?: () => void;
}) {
  const workspace = useActiveWorkspace();
  const response = useResponse(requestId);
  const renameRequest = useAppStore((state) => state.renameRequest);
  const setRequestUrl = useAppStore((state) => state.setRequestUrl);
  const setRequestParams = useAppStore((state) => state.setRequestParams);
  const updateRequest = useAppStore((state) => state.updateRequest);
  const setRequestDescription = useAppStore((state) => state.setRequestDescription);
  const sendRequest = useAppStore((state) => state.sendRequest);
  const toast = useAppStore((state) => state.toast);

  const request = workspace?.requests[requestId];
  const [activeTab, setActiveTab] = useState<RequestTab>('params');
  const [urlDraft, setUrlDraft] = useState(() => (request ? buildRequestUrl(request.url, request.params) : ''));
  const editingUrlRef = useRef(false);

  // Reflect external URL rewrites (e.g. global variable rename) unless the user is typing.
  useEffect(() => {
    if (editingUrlRef.current || !request) return;
    setUrlDraft(buildRequestUrl(request.url, request.params));
  }, [request?.url, request?.params]);

  useEffect(() => {
    const onFocusSection = (event: Event) => {
      const detail = (event as CustomEvent<{ requestId: string; section: RequestEditorSection }>).detail;
      if (!detail || detail.requestId !== requestId) return;
      setActiveTab(detail.section);
    };
    window.addEventListener(FOCUS_REQUEST_SECTION_EVENT, onFocusSection);
    return () => window.removeEventListener(FOCUS_REQUEST_SECTION_EVENT, onFocusSection);
  }, [requestId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!((event.ctrlKey || event.metaKey) && event.key === 'Enter')) return;
      const state = useAppStore.getState();
      if (state.dialog) return;
      if (state.responses[requestId]?.loading) return;
      event.preventDefault();
      void state.sendRequest(requestId);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [requestId]);

  if (!workspace || !request) return null;

  const loading = response.loading;

  const handleUrlChange = (value: string) => {
    setUrlDraft(value);
    setRequestUrl(requestId, value);
  };

  const normalizeUrlDraft = () => {
    // Read the latest request from the store in case blur fires before React re-renders.
    const state = useAppStore.getState();
    const ws = state.workspaces.find((item) => item.id === state.activeWorkspaceId);
    const current = ws?.requests[requestId];
    if (current) setUrlDraft(buildRequestUrl(current.url, current.params));
  };

  const handleParamsChange = (params: KeyValueItem[]) => {
    setRequestParams(requestId, params);
    setUrlDraft(buildRequestUrl(request.url, params));
  };

  const handleSend = () => {
    void sendRequest(requestId);
  };

  const handleCopyCurl = async () => {
    const curl = curlGenerator.generate({ request, workspace, resolveVariables: true });
    const ok = await copyText(curl);
    toast(ok ? '已复制等效 cURL 到剪贴板' : '复制失败：浏览器拒绝了剪贴板访问', ok ? 'success' : 'error');
  };

  const paramCount = request.params.filter((item) => item.enabled && item.key.trim() !== '').length;
  const headerCount = request.headers.filter((item) => item.enabled && item.key.trim() !== '').length;

  const tabs: { id: RequestTab; label: string; badge?: string; dot?: boolean }[] = [
    { id: 'params', label: '参数', badge: paramCount > 0 ? String(paramCount) : undefined },
    { id: 'headers', label: '请求头', badge: headerCount > 0 ? String(headerCount) : undefined },
    { id: 'body', label: '请求体', badge: BODY_BADGE[request.body.type] || undefined },
    { id: 'auth', label: '认证', dot: request.auth.type !== 'none' },
    { id: 'docs', label: '文档' },
  ];

  return (
    <section className="request-editor">
      <div className="request-titlebar">
        <span className="request-kind-label">REQUEST</span>
        <input
          className="request-name-input"
          value={request.name}
          placeholder="请求名称"
          spellCheck={false}
          aria-label="请求名称"
          onChange={(event) => renameRequest(requestId, event.target.value)}
          onBlur={() => {
            const next = request.name.trim() || '未命名请求';
            if (next !== request.name) renameRequest(requestId, next);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
        />
        <span className="request-autosave" title="所有修改都会自动保存到本地存储">
          <Check size={11} /> 自动保存
        </span>
        <span className="toolbar-spacer" />
        <span className="request-updated" title="最后修改时间">
          更新于 {formatClock(request.updatedAt)}
        </span>
        {onToggleResponse && (
          <button
            type="button"
            className="response-toggle-btn"
            title={responseCollapsed ? '打开响应面板' : '关闭响应面板'}
            aria-label={responseCollapsed ? '打开响应面板' : '关闭响应面板'}
            aria-expanded={!responseCollapsed}
            aria-controls="egret-response-panel"
            onClick={onToggleResponse}
          >
            {responseCollapsed ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
          </button>
        )}
      </div>

      <div className="url-bar">
        <div className={clsx('method-select-wrap', `method-${request.method.toLowerCase()}`)}>
          <select
            className="method-select"
            value={request.method}
            aria-label="请求方法"
            onChange={(event) => updateRequest(requestId, { method: event.target.value as HttpMethod })}
          >
            {HTTP_METHODS.map((method) => (
              <option key={method} value={method}>
                {method}
              </option>
            ))}
          </select>
          <ChevronDown size={12} className="method-select-chevron" aria-hidden="true" />
        </div>

        <div className="url-input-wrap">
          <input
            className="url-input"
            value={urlDraft}
            placeholder="输入请求 URL，例如 {{baseUrl}}/todos/1"
            spellCheck={false}
            autoComplete="off"
            aria-label="请求 URL"
            onFocus={() => {
              editingUrlRef.current = true;
            }}
            onChange={(event) => handleUrlChange(event.target.value)}
            onBlur={() => {
              editingUrlRef.current = false;
              normalizeUrlDraft();
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                if (!loading) handleSend();
              }
            }}
          />
        </div>

        <button
          type="button"
          className="btn btn-primary send-btn"
          onClick={handleSend}
          disabled={loading}
          title="发送请求 (Ctrl + Enter)"
        >
          {loading ? <Loader2 size={14} className="spin" /> : <Send size={13} />}
          <span>{loading ? '发送中' : '发送'}</span>
          <kbd>Ctrl ↵</kbd>
        </button>
        <button type="button" className="btn btn-square" title="复制为 cURL" onClick={handleCopyCurl} aria-label="复制为 cURL">
          <Terminal size={14} />
        </button>
      </div>

      <div className="request-tabs" role="tablist" aria-label="请求配置">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={clsx('request-tab', activeTab === tab.id && 'active')}
            onClick={() => setActiveTab(tab.id)}
          >
            <span>{tab.label}</span>
            {tab.badge && <span className="tab-badge">{tab.badge}</span>}
            {tab.dot && <span className="tab-dot" title="已配置认证" />}
          </button>
        ))}
      </div>

      <div className="request-tab-content">
        {activeTab === 'params' && (
          <div className="tab-pane scroll-pane">
            <DismissibleHint hintKey={PARAMS_HINT_KEY}>
              查询参数与 URL 中的 <code>?query</code> 实时同步；取消勾选可临时禁用某一行而不丢失内容。
            </DismissibleHint>
            <KeyValueEditor
              items={request.params}
              onChange={handleParamsChange}
              keyLabel="参数名"
              valueLabel="值"
              keyPlaceholder="参数名"
              valuePlaceholder="参数值，可使用 {{变量}}"
              addLabel="添加参数"
              emptyHint="暂无查询参数。在 URL 中输入 ?key=value 也会自动同步到这里。"
            />
          </div>
        )}

        {activeTab === 'headers' && (
          <div className="tab-pane scroll-pane">
            <DismissibleHint hintKey={HEADERS_HINT_KEY}>
              同名情况下显式请求头优先于认证助手。浏览器禁止脚本设置 <code>Cookie</code>、<code>Host</code>、<code>Content-Length</code> 等受限请求头。
            </DismissibleHint>
            <KeyValueEditor
              items={request.headers}
              onChange={(headers) => updateRequest(requestId, { headers })}
              keyLabel="请求头"
              valueLabel="值"
              keyPlaceholder="Header 名称"
              valuePlaceholder="Header 值，可使用 {{变量}}"
              addLabel="添加请求头"
              keySuggestions={HEADER_SUGGESTIONS}
              emptyHint="暂无请求头。切换 JSON / XML 等请求体类型时会自动维护 Content-Type。"
            />
          </div>
        )}

        {activeTab === 'body' && <BodyTab request={request} requestId={requestId} />}

        {activeTab === 'auth' && <AuthTab request={request} requestId={requestId} />}

        {activeTab === 'docs' && (
          <div className="tab-pane docs-pane">
            <div className="tab-hint">
              <Info size={12} /> 使用 Markdown 记录接口用途、参数说明或返回示例；保存后会自动写入生成的 API 文档。
            </div>
            <div className="docs-editor-wrap">
              <CodeEditor
                value={request.description}
                language="markdown"
                onChange={(description) => setRequestDescription(requestId, description)}
                placeholder={'使用 Markdown 描述这个接口…\n\n例如：\n- 需要先获取 Token\n- 返回字段说明\n- 错误码约定'}
                ariaLabel="请求说明"
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
