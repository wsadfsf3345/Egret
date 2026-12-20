import { useState } from 'react';
import clsx from 'clsx';
import { AlertTriangle, ChevronRight, ExternalLink, History } from 'lucide-react';
import { formatBytes, formatClock, formatDuration, statusTextFor, statusTone } from '../lib/format';
import { useAppStore } from '../store/useAppStore';
import { useActiveWorkspace } from '../store/selectors';
import { MethodBadge } from './MethodBadge';

/** Sidebar view listing persisted call history for the active workspace. */
export function SidebarHistory() {
  const workspace = useActiveWorkspace();
  const history = useAppStore((state) => state.history);
  const openRequest = useAppStore((state) => state.openRequest);
  const toast = useAppStore((state) => state.toast);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (!workspace) return null;

  const entries = history.filter((entry) => entry.workspaceId === workspace.id);

  return (
    <>
      <div className="tree-scroll history-list-scroll">
        {entries.length === 0 ? (
          <div className="tree-empty sidebar-empty">
            <div className="tree-empty-icon">
              <History size={26} strokeWidth={1.4} />
            </div>
            <div className="tree-empty-title">暂无调用历史</div>
            <div className="tree-empty-desc">发送请求后，这里会记录调用时间、状态码、耗时与请求地址。</div>
          </div>
        ) : (
          entries.map((entry) => {
            const expanded = expandedId === entry.id;
            const hasRequest = Boolean(workspace.requests[entry.requestId]);
            const tone = entry.ok && entry.status !== null ? statusTone(entry.status) : 'server';
            const statusLabel =
              entry.ok && entry.status !== null
                ? `${entry.status} ${statusTextFor(entry.status, entry.statusText)}`.trim()
                : '请求失败';
            return (
              <div key={entry.id} className={clsx('history-row', expanded && 'expanded')}>
                <button
                  type="button"
                  className="history-row-main"
                  title={`${entry.method} ${entry.url}`}
                  aria-expanded={expanded}
                  onClick={() => setExpandedId((current) => (current === entry.id ? null : entry.id))}
                >
                  <ChevronRight size={12} className={clsx('history-chevron', expanded && 'rotated')} />
                  <span className={clsx('history-status-dot', `tone-${tone}`)} />
                  <MethodBadge method={entry.method} />
                  <span className="history-name ellipsis">{entry.requestName || '未命名请求'}</span>
                  <span className={clsx('history-status-code', `tone-${tone}`)}>
                    {entry.ok && entry.status !== null ? entry.status : '错误'}
                  </span>
                  <span className="history-time">{formatClock(entry.createdAt)}</span>
                </button>
                {expanded && (
                  <div className="history-detail">
                    <div className="history-url mono">{entry.url || '（空 URL）'}</div>
                    <dl className="history-meta">
                      <div>
                        <dt>时间</dt>
                        <dd>{new Date(entry.createdAt).toLocaleString('zh-CN', { hour12: false })}</dd>
                      </div>
                      <div>
                        <dt>状态</dt>
                        <dd className={clsx(`tone-${tone}`)}>{statusLabel}</dd>
                      </div>
                      <div>
                        <dt>耗时</dt>
                        <dd>{entry.durationMs !== null ? formatDuration(entry.durationMs) : '—'}</dd>
                      </div>
                      <div>
                        <dt>大小</dt>
                        <dd>{entry.size !== null ? formatBytes(entry.size) : '—'}</dd>
                      </div>
                      <div>
                        <dt>类型</dt>
                        <dd className="ellipsis">{entry.mimeType ? entry.mimeType.split(';')[0] : '—'}</dd>
                      </div>
                    </dl>
                    {entry.error && (
                      <div className="history-error">
                        <AlertTriangle size={11} />
                        <span>{entry.error}</span>
                      </div>
                    )}
                    <div className="history-detail-actions">
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={!hasRequest}
                        title={hasRequest ? '在编辑器中打开原请求' : '原请求已不存在'}
                        onClick={() => {
                          if (!hasRequest) {
                            toast('原请求已不存在', 'warning');
                            return;
                          }
                          openRequest(entry.requestId);
                        }}
                      >
                        <ExternalLink size={11} /> 打开请求
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="explorer-footer">
        <span>{entries.length} 条记录</span>
        <span className="explorer-footer-hint">最近调用</span>
      </div>
    </>
  );
}
