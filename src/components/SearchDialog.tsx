import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import {
  ArrowUpRight,
  CaseSensitive,
  Clock,
  Globe,
  Regex,
  Replace,
  ReplaceAll,
  Search,
  X,
} from 'lucide-react';
import { HTTP_METHODS, type HttpMethod } from '../types';
import { formatRelativeTime } from '../lib/format';
import {
  ALL_SEARCH_FIELDS,
  EMPTY_REPLACE_SUMMARY,
  SEARCH_FIELDS,
  SEARCH_TIME_RANGES,
  compileSearchPattern,
  previewReplace,
  searchWorkspace,
  type ReplaceOptions,
  type ReplaceSummary,
  type SearchField,
  type SearchHit,
  type SearchOptions,
  type SearchTimeRange,
} from '../lib/search';
import { focusRequestSection, type RequestEditorSection } from '../lib/uiEvents';
import { useAppStore } from '../store/useAppStore';
import { useActiveWorkspace } from '../store/selectors';
import { MethodBadge } from './MethodBadge';
import { Modal } from './Modal';
import { Select } from './Select';

export type SearchDialogMode = 'search' | 'replace';

export interface SearchDialogProps {
  open: boolean;
  initialMode?: SearchDialogMode;
  onClose: () => void;
}

const SECTION_FOR_FIELD: Record<SearchField, RequestEditorSection | null> = {
  name: 'params',
  url: 'params',
  params: 'params',
  headers: 'headers',
  body: 'body',
  auth: 'auth',
  description: 'docs',
  environment: null,
};

function toggleField(list: SearchField[], field: SearchField): SearchField[] {
  const next = new Set(list);
  if (next.has(field)) next.delete(field);
  else next.add(field);
  return ALL_SEARCH_FIELDS.filter((item) => next.has(item));
}

export function SearchDialog({ open, initialMode = 'search', onClose }: SearchDialogProps) {
  const workspace = useActiveWorkspace();
  const openRequest = useAppStore((state) => state.openRequest);
  const openDialog = useAppStore((state) => state.openDialog);
  const applySearchReplace = useAppStore((state) => state.applySearchReplace);
  const toast = useAppStore((state) => state.toast);

  const [mode, setMode] = useState<SearchDialogMode>(initialMode);
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [fields, setFields] = useState<SearchField[]>(ALL_SEARCH_FIELDS);
  const [targets, setTargets] = useState<SearchField[]>(ALL_SEARCH_FIELDS);
  const [method, setMethod] = useState<HttpMethod | 'all'>('all');
  const [timeRange, setTimeRange] = useState<SearchTimeRange>('all');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [regex, setRegex] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    const timer = globalThis.setTimeout(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }, 0);
    return () => globalThis.clearTimeout(timer);
  }, [open, initialMode]);

  const options = useMemo<SearchOptions>(
    () => ({ query, fields, method, timeRange, caseSensitive, regex }),
    [query, fields, method, timeRange, caseSensitive, regex],
  );
  const pattern = useMemo(
    () => compileSearchPattern(query, { caseSensitive, regex }),
    [query, caseSensitive, regex],
  );
  const hits = useMemo(() => searchWorkspace(workspace, options), [workspace, options]);
  const replaceOptions = useMemo<ReplaceOptions>(
    () => ({ ...options, replacement, targets }),
    [options, replacement, targets],
  );
  const preview = useMemo<ReplaceSummary>(() => {
    if (!query.trim() || pattern.error) return { ...EMPTY_REPLACE_SUMMARY };
    return previewReplace(workspace, replaceOptions);
  }, [workspace, replaceOptions, query, pattern.error]);

  const totalMatches = hits.reduce((sum, hit) => sum + hit.matchCount, 0);
  const requestCount = new Set(hits.filter((hit) => hit.kind === 'request').map((hit) => hit.requestId)).size;
  const environmentCount = new Set(
    hits.filter((hit) => hit.kind === 'environment').map((hit) => hit.environmentId),
  ).size;

  const openHit = (hit: SearchHit) => {
    if (hit.kind === 'environment' && hit.environmentId) {
      const envId = hit.environmentId;
      onClose();
      openDialog({ type: 'environments', envId });
      return;
    }
    if (!hit.requestId) return;
    const requestId = hit.requestId;
    const section = SECTION_FOR_FIELD[hit.field];
    onClose();
    openRequest(requestId);
    if (section) {
      globalThis.setTimeout(() => focusRequestSection(requestId, section), 0);
    }
  };

  const handleReplace = () => {
    if (preview.occurrences <= 0) return;
    const summary = applySearchReplace(replaceOptions);
    if (summary.occurrences > 0) {
      toast(
        `已替换 ${summary.occurrences} 处（${summary.requests} 个请求，${summary.environments} 个环境）`,
        'success',
      );
    } else {
      toast('没有可替换的内容', 'warning');
    }
  };

  const clearFilters = () => {
    setFields(ALL_SEARCH_FIELDS);
    setMethod('all');
    setTimeRange('all');
    setCaseSensitive(false);
    setRegex(false);
  };

  return (
    <Modal
      open={open}
      title={mode === 'replace' ? '搜索并替换' : '搜索'}
      subtitle="在当前工作区中搜索请求标题、URL、参数、请求头、认证与环境变量"
      icon={<Search size={15} />}
      onClose={onClose}
      width={940}
      height="min(680px, calc(100vh - 64px))"
      className="search-dialog"
      footer={
        <>
          <span className="modal-footer-hint">
            点击结果打开请求并定位到对应标签 · <kbd>Esc</kbd> 关闭
          </span>
          <div className="flex-1" />
          <button type="button" className="btn" onClick={onClose}>
            关闭
          </button>
        </>
      }
    >
      <div className="search-workbench">
        <div className="search-query-row">
          <span className="search-query-icon" aria-hidden="true">
            <Search size={14} />
          </span>
          <input
            ref={searchInputRef}
            className="search-query-input"
            data-search-input
            value={query}
            placeholder="搜索请求标题、URL、参数、请求头、认证 Token…"
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && mode === 'replace' && preview.occurrences > 0) {
                event.preventDefault();
                handleReplace();
              }
            }}
          />
          {query && (
            <button
              type="button"
              className="icon-btn search-clear-btn"
              title="清空关键词"
              aria-label="清空关键词"
              onClick={() => {
                setQuery('');
                searchInputRef.current?.focus();
              }}
            >
              <X size={13} />
            </button>
          )}
          <kbd className="search-kbd">Ctrl+Shift+F</kbd>
        </div>

        <div className="search-mode-row">
          <div className="search-mode-tabs" role="tablist" aria-label="搜索模式">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'search'}
              data-mode="search"
              className={clsx('search-mode-tab', mode === 'search' && 'active')}
              onClick={() => setMode('search')}
            >
              <Search size={12} />
              搜索
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'replace'}
              data-mode="replace"
              className={clsx('search-mode-tab', mode === 'replace' && 'active')}
              onClick={() => setMode('replace')}
            >
              <Replace size={12} />
              搜索并替换
            </button>
          </div>
          <div className="flex-1" />
          <span className="search-summary" data-search-summary>
            {query.trim()
              ? pattern.error
                ? '匹配模式无效'
                : `找到 ${hits.length} 个结果 · ${totalMatches} 处匹配`
              : '输入关键词开始搜索'}
          </span>
          <button type="button" className="search-link-btn" onClick={clearFilters} title="重置范围与筛选条件">
            重置筛选
          </button>
        </div>

        <div className="search-filters">
          <div className="search-filter-row">
            <span className="search-filter-label">搜索范围</span>
            <div className="search-chips search-scope-chips" role="group" aria-label="搜索范围">
              {SEARCH_FIELDS.map((field) => {
                const active = fields.includes(field.id);
                return (
                  <button
                    key={field.id}
                    type="button"
                    className={clsx('search-chip', active && 'active')}
                    aria-pressed={active}
                    title={field.label}
                    data-field={field.id}
                    data-search-field={field.id}
                    onClick={() => setFields((prev) => toggleField(prev, field.id))}
                  >
                    {field.shortLabel}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="search-link-btn"
              onClick={() => setFields(ALL_SEARCH_FIELDS)}
              disabled={fields.length === ALL_SEARCH_FIELDS.length}
            >
              全选
            </button>
          </div>
          <div className="search-filter-row">
            <span className="search-filter-label">筛选</span>
            <label className="search-filter-control" title="按请求最后修改时间筛选">
              <Clock size={12} />
              <Select
                value={timeRange}
                data-search-time
                aria-label="时间范围"
                wrapperClassName="search-select-wrap"
                onChange={(event) => setTimeRange(event.target.value as SearchTimeRange)}
              >
                {SEARCH_TIME_RANGES.map((range) => (
                  <option key={range.id} value={range.id}>
                    {range.label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="search-filter-control" title="按 HTTP 方法筛选请求">
              <Select
                value={method}
                data-search-method
                aria-label="请求方法"
                wrapperClassName="search-select-wrap"
                onChange={(event) => setMethod(event.target.value as HttpMethod | 'all')}
              >
                <option value="all">全部方法</option>
                {HTTP_METHODS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </Select>
            </label>
            <label className="check-label" title="区分大小写">
              <input
                type="checkbox"
                className="checkbox"
                data-search-case
                checked={caseSensitive}
                onChange={(event) => setCaseSensitive(event.target.checked)}
              />
              <CaseSensitive size={12} />
              区分大小写
            </label>
            <label className="check-label" title="使用 JavaScript 正则表达式">
              <input
                type="checkbox"
                className="checkbox"
                data-search-regex
                checked={regex}
                onChange={(event) => setRegex(event.target.checked)}
              />
              <Regex size={12} />
              正则
            </label>
          </div>
        </div>

        {mode === 'replace' && (
          <div className="search-replace-panel">
            <div className="search-query-row search-replace-row">
              <span className="search-query-icon" aria-hidden="true">
                <Replace size={14} />
              </span>
              <input
                className="search-query-input search-replace-input"
                data-search-replace-input
                value={replacement}
                placeholder="替换为…（支持正则捕获组 $1）"
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => setReplacement(event.target.value)}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm search-replace-run"
                data-search-replace-run
                disabled={preview.occurrences <= 0}
                title={
                  preview.occurrences > 0
                    ? `将替换 ${preview.occurrences} 处匹配`
                    : '当前没有可替换的内容'
                }
                onClick={handleReplace}
              >
                <ReplaceAll size={13} />
                全部替换{preview.occurrences > 0 ? `（${preview.occurrences} 处）` : ''}
              </button>
            </div>
            <div className="search-filter-row">
              <span className="search-filter-label">替换范围</span>
              <div className="search-chips search-target-chips" role="group" aria-label="替换范围">
                {SEARCH_FIELDS.map((field) => {
                  const active = targets.includes(field.id);
                  return (
                    <button
                      key={field.id}
                      type="button"
                      className={clsx('search-chip', active && 'active')}
                      aria-pressed={active}
                      title={field.label}
                      data-field={field.id}
                      data-replace-target={field.id}
                      onClick={() => setTargets((prev) => toggleField(prev, field.id))}
                    >
                      {field.shortLabel}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="search-link-btn"
                onClick={() => setTargets(ALL_SEARCH_FIELDS)}
                disabled={targets.length === ALL_SEARCH_FIELDS.length}
              >
                全选
              </button>
            </div>
            <div className="search-replace-hint">
              <span>将替换 {preview.occurrences} 处（{preview.requests} 个请求，{preview.environments} 个环境）</span>
              <span className="search-replace-hint-sep">·</span>
              <span>{'环境变量改名时会同步更新工作区中的 {{变量}} 引用'}</span>
              <span className="search-replace-hint-sep">·</span>
              <span>认证范围包含 Bearer Token、Basic 用户名/密码与 API Key</span>
            </div>
          </div>
        )}

        {pattern.error && (
          <div className="search-error" role="alert">
            {pattern.error}
          </div>
        )}

        <div className="search-results-head">
          <span className="search-results-title">搜索结果</span>
          {hits.length > 0 && (
            <span className="search-results-meta">
              {requestCount > 0 ? `${requestCount} 个请求` : ''}
              {requestCount > 0 && environmentCount > 0 ? ' · ' : ''}
              {environmentCount > 0 ? `${environmentCount} 个环境` : ''}
              {` · ${totalMatches} 处匹配`}
            </span>
          )}
        </div>

        <div className="search-results" data-search-results>
          {!query.trim() ? (
            <div className="search-empty">
              <Search size={22} />
              <div className="search-empty-title">搜索当前工作区</div>
              <div className="search-empty-hint">
                支持请求标题、URL、Query 参数、请求头、请求体、认证 Token、请求描述与环境变量；
                可按字段范围、时间与方法筛选。
              </div>
            </div>
          ) : pattern.error ? (
            <div className="search-empty">
              <Regex size={22} />
              <div className="search-empty-title">匹配模式无效</div>
              <div className="search-empty-hint">请检查正则表达式语法，或取消勾选「正则」按普通文本搜索。</div>
            </div>
          ) : hits.length === 0 ? (
            <div className="search-empty">
              <Search size={22} />
              <div className="search-empty-title">没有找到匹配「{query}」的条目</div>
              <div className="search-empty-hint">尝试扩大搜索范围、调整时间或方法筛选，或关闭「区分大小写」。</div>
            </div>
          ) : (
            hits.map((hit) => (
              <button
                key={hit.id}
                type="button"
                className="search-hit"
                data-kind={hit.kind}
                data-field={hit.field}
                title="打开"
                onClick={() => openHit(hit)}
              >
                <span className="search-hit-icon">
                  {hit.kind === 'request' && hit.method ? (
                    <MethodBadge method={hit.method} />
                  ) : (
                    <Globe size={13} />
                  )}
                </span>
                <span className="search-hit-main">
                  <span className="search-hit-top">
                    <span className="search-hit-title ellipsis">{hit.title}</span>
                    <span className="search-hit-field">{hit.fieldLabel}</span>
                  </span>
                  <span className="search-hit-snippet">
                    {hit.before}
                    <mark>{hit.match}</mark>
                    {hit.after}
                  </span>
                </span>
                <span className="search-hit-side">
                  {hit.matchCount > 1 && <span className="search-hit-count">{hit.matchCount} 处</span>}
                  <span className="search-hit-time">{formatRelativeTime(hit.updatedAt)}</span>
                  <ArrowUpRight size={12} className="search-hit-open" />
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}
