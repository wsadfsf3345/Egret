import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Database,
  HardDrive,
  Loader2,
  Power,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { formatBytes } from '../lib/format';
import {
  clearAllExtensionStorage,
  getStorageUsage,
  restartApplication,
  type StorageUsage,
} from '../lib/storageInfo';
import { Modal } from './Modal';

/** Seconds the destructive action stays locked after the confirmation opens. */
export const STORAGE_WIPE_COUNTDOWN = 10;

function shareOfTotal(bytes: number, total: number): number {
  if (total <= 0 || bytes <= 0) return 0;
  return Math.min(100, Math.max(2, (bytes / total) * 100));
}

export function StorageSettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [remaining, setRemaining] = useState(STORAGE_WIPE_COUNTDOWN);
  const [clearing, setClearing] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setUsage(await getStorageUsage());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setConfirming(false);
    setClearing(false);
    setRemaining(STORAGE_WIPE_COUNTDOWN);
    void refresh();
  }, [open, refresh]);

  useEffect(() => {
    if (!confirming) return;
    setRemaining(STORAGE_WIPE_COUNTDOWN);
    const timer = window.setInterval(() => {
      setRemaining((previous) => {
        if (previous <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return previous - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [confirming]);

  const handleClose = () => {
    if (confirming) {
      if (!clearing) setConfirming(false);
      return;
    }
    onClose();
  };

  const wipeAndRestart = async () => {
    if (remaining > 0 || clearing) return;
    setClearing(true);
    setError(null);
    try {
      await clearAllExtensionStorage();
      window.setTimeout(restartApplication, 700);
    } catch (cause) {
      setClearing(false);
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const entries = usage?.entries ?? [];
  const quotaPercent =
    usage && usage.quotaBytes && usage.quotaBytes > 0
      ? Math.min(100, (usage.extensionBytes / usage.quotaBytes) * 100)
      : null;

  return (
    <>
      <Modal
        open={open}
        title="存储设置"
        subtitle="高级 · 浏览器扩展本地存储占用与清理"
        icon={<HardDrive size={15} />}
        onClose={handleClose}
        width={720}
        height="min(680px, calc(100vh - 64px))"
        className="storage-dialog"
        footer={
          <>
            <span className="modal-footer-hint">
              <ShieldAlert size={12} /> 清空会删除工作区、请求、环境、调用历史、主题与布局，且无法撤销。
            </span>
            <div className="toolbar-spacer" />
            <button type="button" className="btn" data-storage-close onClick={handleClose}>
              关闭
            </button>
            <button
              type="button"
              className="btn btn-danger-ghost"
              data-storage-clear
              onClick={() => setConfirming(true)}
            >
              <Trash2 size={13} /> 清空所有本地存储…
            </button>
          </>
        }
      >
        <div className="storage-body" data-storage-panel>
          <div className="storage-summary">
            <div className="storage-summary-main">
              <span className="storage-summary-icon">
                <Database size={17} />
              </span>
              <div>
                <div className="storage-summary-label">本地存储总占用</div>
                <div className="storage-summary-value" data-storage-total>
                  {usage ? formatBytes(usage.totalBytes) : loading ? '测量中…' : '—'}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              data-storage-refresh
              onClick={() => void refresh()}
              disabled={loading}
              title="重新测量本地存储占用"
            >
              {loading ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />}
              刷新
            </button>
          </div>

          {error && (
            <div className="storage-error" role="alert" data-storage-error>
              <AlertTriangle size={13} /> 无法读取本地存储：{error}
            </div>
          )}

          <div className="storage-metrics">
            <div className="storage-metric" data-storage-extension-bytes>
              <span className="storage-metric-label">chrome.storage.local</span>
              <span className="storage-metric-value">
                {usage ? formatBytes(usage.extensionBytes) : '—'}
              </span>
              <span className="storage-metric-note">
                {usage?.extensionAvailable ? '扩展持久化数据' : '当前环境不可用'}
              </span>
            </div>
            <div className="storage-metric" data-storage-page-bytes>
              <span className="storage-metric-label">localStorage / sessionStorage</span>
              <span className="storage-metric-value">{usage ? formatBytes(usage.pageBytes) : '—'}</span>
              <span className="storage-metric-note">面板布局等页面级数据</span>
            </div>
            <div className="storage-metric">
              <span className="storage-metric-label">扩展配额</span>
              <span className="storage-metric-value">
                {usage?.quotaBytes ? formatBytes(usage.quotaBytes) : '—'}
              </span>
              <span className="storage-metric-note">
                {quotaPercent === null ? '已申请 unlimitedStorage' : `已使用 ${quotaPercent.toFixed(1)}%`}
              </span>
            </div>
          </div>

          <div className="storage-section">
            <div className="storage-section-head">
              <span className="storage-section-title">存储明细</span>
              <span className="storage-section-meta">
                {entries.length} 项 · 测量于{' '}
                {usage ? new Date(usage.measuredAt).toLocaleTimeString('zh-CN', { hour12: false }) : '—'}
              </span>
            </div>
            {entries.length === 0 ? (
              <div className="storage-empty" data-storage-empty>
                <HardDrive size={16} /> 未发现本地存储数据。
              </div>
            ) : (
              <div className="storage-entries">
                {entries.map((entry) => (
                  <div
                    className="storage-entry"
                    key={`${entry.scope}:${entry.key}`}
                    data-storage-entry={entry.key}
                    data-storage-scope={entry.scope}
                  >
                    <span className={`storage-scope storage-scope-${entry.scope}`}>
                      {entry.scope === 'extension' ? '扩展' : '页面'}
                    </span>
                    <div className="storage-entry-main">
                      <div className="storage-entry-key">{entry.key}</div>
                      <div className="storage-entry-label">{entry.label}</div>
                    </div>
                    <div className="storage-entry-size">{formatBytes(entry.bytes)}</div>
                    <div className="storage-entry-bar" aria-hidden="true">
                      <span style={{ width: `${shareOfTotal(entry.bytes, usage?.totalBytes ?? 0)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="storage-danger">
            <div className="storage-danger-copy">
              <div className="storage-danger-title">
                <AlertTriangle size={13} /> 危险操作
              </div>
              <div className="storage-danger-text">
                清空所有本地存储会删除全部工作区与请求、环境变量、调用历史、主题、设置与面板布局，随后应用会自动重启并恢复为初始状态。该操作需要二次确认，并强制等待 {STORAGE_WIPE_COUNTDOWN} 秒。
              </div>
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={open && confirming}
        title="清空所有本地存储？"
        subtitle="此操作不可撤销，应用将在清空后自动重启"
        icon={<AlertTriangle size={15} />}
        onClose={() => {
          if (!clearing) setConfirming(false);
        }}
        width={460}
        className="storage-confirm-dialog"
        footer={
          <>
            <span className="modal-footer-hint">
              {clearing ? '正在清空并重启…' : remaining > 0 ? `安全等待 ${remaining} 秒` : '等待结束，可以确认'}
            </span>
            <div className="toolbar-spacer" />
            <button
              type="button"
              className="btn"
              data-storage-cancel
              onClick={() => setConfirming(false)}
              disabled={clearing}
            >
              取消
            </button>
            <button
              type="button"
              className="btn btn-danger"
              data-storage-confirm
              onClick={() => void wipeAndRestart()}
              disabled={remaining > 0 || clearing}
            >
              {clearing ? (
                <Loader2 size={13} className="spin" />
              ) : remaining > 0 ? (
                <Power size={13} />
              ) : (
                <Trash2 size={13} />
              )}
              {clearing
                ? '正在清空…'
                : remaining > 0
                  ? `确认删除并重启（${remaining}s）`
                  : '确认删除并重启'}
            </button>
          </>
        }
      >
        <div className="storage-confirm-body" data-storage-confirm-panel>
          <div className="storage-confirm-warning">
            <AlertTriangle size={18} />
            <div>
              <div className="storage-confirm-warning-title">将永久删除以下内容</div>
              <ul className="storage-confirm-list">
                <li>全部工作区、请求、文件夹与环境变量</li>
                <li>调用历史、搜索结果缓存与面板布局</li>
                <li>主题、字体、字号、网络默认值与工作区设置</li>
              </ul>
            </div>
          </div>
          <div className="storage-confirm-countdown" data-storage-countdown>
            {clearing ? (
              <span data-storage-restarting>存储已清空，正在重启应用…</span>
            ) : remaining > 0 ? (
              <>
                <span className="storage-confirm-countdown-value">{remaining}</span>
                <span>秒后解锁删除按钮，请确认这不是误操作。</span>
              </>
            ) : (
              <span className="storage-confirm-ready">等待结束，确认后将立即清空并重启。</span>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}
