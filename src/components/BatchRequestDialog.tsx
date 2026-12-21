import { useMemo, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, ListChecks, RefreshCw, Send, XCircle } from 'lucide-react';
import { formatBytes, formatDuration, statusTextFor } from '../lib/format';
import { newId } from '../lib/id';
import { prepareRequest } from '../lib/request';
import { resolveEffectiveNetwork } from '../lib/settings';
import { collectWorkspaceRequests, runBatchRequests, type BatchRequestResult } from '../lib/tools';
import { sendWireRequest } from '../lib/transport';
import type { RequestHistoryEntry } from '../types';
import { useAppStore } from '../store/useAppStore';
import { useActiveWorkspace } from '../store/selectors';
import { MethodBadge } from './MethodBadge';
import { Modal } from './Modal';
import { Select } from './Select';

export function BatchRequestDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const workspace = useActiveWorkspace();
  const appSettings = useAppStore((state) => state.appSettings);
  const toast = useAppStore((state) => state.toast);
  const openRequest = useAppStore((state) => state.openRequest);
  const recordHistoryEntries = useAppStore((state) => state.recordHistoryEntries);

  const ordered = useMemo(() => (workspace ? collectWorkspaceRequests(workspace) : []), [workspace]);
  const [selectedIds, setSelectedIds] = useState<Set<string> | null>(null);
  const [concurrency, setConcurrency] = useState(3);
  const [results, setResults] = useState<BatchRequestResult[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ completed: 0, total: 0 });
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const runLock = useRef(false);

  const selected = useMemo(() => {
    if (selectedIds === null) return new Set(ordered.map((request) => request.id));
    return new Set(ordered.filter((request) => selectedIds.has(request.id)).map((request) => request.id));
  }, [ordered, selectedIds]);
  const selectedRequests = useMemo(() => ordered.filter((request) => selected.has(request.id)), [ordered, selected]);

  const toggleRequest = (id: string, checked: boolean) => {
    const next = new Set(selected);
    if (checked) next.add(id);
    else next.delete(id);
    setSelectedIds(next);
  };

  const selectAll = () => {
    setSelectedIds(new Set(ordered.map((request) => request.id)));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const handleRun = async () => {
    if (!workspace || running || runLock.current) return;
    if (selectedRequests.length === 0) {
      toast('请先选择要发送的请求', 'warning');
      return;
    }
    runLock.current = true;
    const runWorkspace = workspace;
    const ids = selectedRequests.map((request) => request.id);
    setRunning(true);
    setResults([]);
    setElapsedMs(null);
    setProgress({ completed: 0, total: ids.length });
    const network = resolveEffectiveNetwork(appSettings, runWorkspace.settings);
    const startedAt = performance.now();
    try {
      const finalResults = await runBatchRequests(runWorkspace, ids, sendWireRequest, {
        concurrency,
        resolveVariables: true,
        network,
        onProgress: (completed, total, result) => {
          setProgress({ completed, total });
          setResults((previous) => [...previous, result]);
        },
      });
      setResults(finalResults);
      setElapsedMs(performance.now() - startedAt);
      const okCount = finalResults.filter((result) => result.ok).length;
      const failCount = finalResults.length - okCount;
      if (finalResults.length > 0) {
        const entries: RequestHistoryEntry[] = finalResults.map((result) => ({
          id: newId('hist'),
          workspaceId: runWorkspace.id,
          requestId: result.requestId,
          requestName: result.name,
          method: result.method,
          url: result.url,
          status: result.status,
          statusText: result.statusText,
          durationMs: result.durationMs,
          size: result.size,
          mimeType: result.mimeType,
          ok: result.ok,
          error: result.error,
          createdAt: result.startedAt,
        }));
        recordHistoryEntries(entries);
        toast(
          `批量请求完成：成功 ${okCount} 个${failCount > 0 ? `，失败 ${failCount} 个` : ''}`,
          failCount > 0 ? 'warning' : 'success',
        );
      }
    } finally {
      runLock.current = false;
      setRunning(false);
    }
  };

  const okCount = results.filter((result) => result.ok).length;
  const failCount = results.length - okCount;
  const summaryText = running
    ? `正在发送 ${progress.completed} / ${progress.total}…`
    : results.length > 0
      ? `已完成：成功 ${okCount} · 失败 ${failCount}${elapsedMs !== null ? ` · 总耗时 ${formatDuration(elapsedMs)}` : ''}`
      : '尚未执行';

  const previewUrl = (requestId: string): string => {
    if (!workspace) return '';
    const request = workspace.requests[requestId];
    if (!request) return '';
    try {
      return (
        prepareRequest(request, workspace, {
          resolveVariables: true,
          network: resolveEffectiveNetwork(appSettings, workspace.settings),
        }).request.url || '（空 URL）'
      );
    } catch {
      return request.url;
    }
  };

  const openResultRequest = (result: BatchRequestResult) => {
    if (!workspace?.requests[result.requestId]) {
      toast('该请求已不在当前工作区中', 'warning');
      return;
    }
    openRequest(result.requestId);
    onClose();
  };

  return (
    <Modal
      open={open}
      title="批量请求"
      subtitle="选择当前工作区中的请求并发发送，汇总状态码、耗时与错误"
      icon={<ListChecks size={15} />}
      onClose={onClose}
      width={1000}
      height="min(700px, calc(100vh - 64px))"
      className="tool-dialog batch-tool-dialog"
      footer={
        <>
          <span className="modal-footer-hint">
            <Send size={12} /> 批量请求通过后台 Service Worker 发送，并写入当前工作区的调用历史。
          </span>
          <div className="toolbar-spacer" />
          <button type="button" className="btn" onClick={onClose}>
            关闭
          </button>
        </>
      }
    >
      <div className="tool-toolbar batch-toolbar">
        <button type="button" className="btn btn-sm" data-batch-select-all onClick={selectAll} disabled={running || ordered.length === 0}>
          全选
        </button>
        <button type="button" className="btn btn-sm" data-batch-clear onClick={clearSelection} disabled={running || ordered.length === 0}>
          清空
        </button>
        <span className="tool-count" data-batch-selected>
          已选 {selectedRequests.length} / {ordered.length}
        </span>
        <div className="toolbar-spacer" />
        <div className="tool-field-inline">
          <span className="toolbar-label">并发数</span>
          <Select
            className="select-compact"
            data-batch-concurrency
            value={String(concurrency)}
            disabled={running}
            onChange={(event) => setConcurrency(Number(event.target.value) || 1)}
            aria-label="并发数"
          >
            <option value="1">1（串行）</option>
            <option value="2">2</option>
            <option value="3">3</option>
            <option value="5">5</option>
          </Select>
        </div>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          data-batch-run
          disabled={running || selectedRequests.length === 0}
          onClick={() => void handleRun()}
        >
          {running ? <RefreshCw size={12} className="spin" /> : <Send size={12} />}
          {running ? `发送中 ${progress.completed}/${progress.total}` : `发送 ${selectedRequests.length} 个请求`}
        </button>
      </div>

      <div className="batch-body">
        <section className="batch-pane">
          <div className="batch-pane-head">
            <span>选择请求</span>
            <span className="tool-count">{ordered.length} 个请求</span>
          </div>
          <div className="batch-list" data-batch-list>
            {ordered.length === 0 && (
              <div className="tool-empty">
                <div className="tool-empty-title">当前工作区没有请求</div>
                <div className="tool-empty-hint">先在资源管理器中创建请求，再回到这里批量发送。</div>
              </div>
            )}
            {ordered.map((request) => {
              const isSelected = selected.has(request.id);
              const url = previewUrl(request.id);
              return (
                <label
                  key={request.id}
                  className={`batch-row ${isSelected ? 'selected' : ''}`}
                  data-batch-request={request.id}
                >
                  <input
                    type="checkbox"
                    className="checkbox"
                    data-batch-check
                    checked={isSelected}
                    disabled={running}
                    onChange={(event) => toggleRequest(request.id, event.target.checked)}
                  />
                  <MethodBadge method={request.method} />
                  <span className="batch-row-main">
                    <span className="batch-row-name ellipsis">{request.name}</span>
                    <span className="batch-row-url mono ellipsis" title={url}>
                      {url}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </section>

        <section className="batch-pane batch-results-pane">
          <div className="batch-pane-head">
            <span>执行结果</span>
            <span className={`batch-summary ${running ? 'running' : ''}`} data-batch-summary>
              {summaryText}
            </span>
          </div>
          {running && (
            <div className="batch-progress-row">
              <div className="alarm-progress" aria-hidden="true">
                <div
                  className="alarm-progress-bar"
                  style={{ width: `${progress.total > 0 ? (progress.completed / progress.total) * 100 : 0}%` }}
                />
              </div>
            </div>
          )}
          <div className="batch-results" data-batch-results>
            {!running && results.length === 0 && (
              <div className="tool-empty">
                <div className="tool-empty-title">选择请求并点击「发送」</div>
                <div className="tool-empty-hint">结果会按请求顺序显示状态码、耗时、响应大小与错误信息。</div>
              </div>
            )}
            {results.map((result, index) => {
              const status = result.ok ? `${result.status} ${statusTextFor(result.status ?? 0, result.statusText)}`.trim() : '失败';
              const unresolved = result.unresolved.length > 0 ? `未定义变量：${result.unresolved.map((name) => `{{${name}}}`).join('、')}` : '';
              const meta = result.ok
                ? [result.durationMs !== null ? formatDuration(result.durationMs) : null, result.size !== null ? formatBytes(result.size) : null]
                    .filter(Boolean)
                    .join(' · ')
                : '';
              return (
                <div
                  key={`${result.requestId}-${result.startedAt}-${index}`}
                  className={`batch-result-row ${result.ok ? 'ok' : 'fail'}`}
                  data-batch-row
                  data-batch-request-id={result.requestId}
                  data-batch-status={result.ok ? String(result.status ?? 'ok') : 'error'}
                >
                  <span className="batch-result-icon">
                    {result.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                  </span>
                  <div className="batch-result-main">
                    <div className="batch-result-top">
                      <MethodBadge method={result.method} />
                      <span className="batch-result-name ellipsis">{result.name}</span>
                      <span className={`batch-result-status ${result.ok ? 'ok' : 'fail'}`}>{status}</span>
                      {meta && <span className="batch-result-meta">{meta}</span>}
                    </div>
                    <div className="batch-result-url mono ellipsis" title={result.url}>
                      {result.url}
                    </div>
                    {!result.ok && result.error && <div className="batch-result-error">{result.error}</div>}
                    {unresolved && <div className="batch-result-warn">{unresolved}</div>}
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost batch-open-btn"
                    data-batch-open
                    title="打开该请求"
                    onClick={() => openResultRequest(result)}
                  >
                    打开 <ArrowRight size={11} />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </Modal>
  );
}
