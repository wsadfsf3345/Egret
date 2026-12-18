import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import rehypeSlug from 'rehype-slug';
import remarkGfm from 'remark-gfm';
import clsx from 'clsx';
import { BookOpen, Code2, Copy, Download, Eye, Info, WrapText } from 'lucide-react';
import type { DocsScope } from '../types';
import { generateDocs } from '../lib/docs';
import { downloadText, fileStamp, safeFilename } from '../lib/download';
import { copyText } from '../lib/format';
import { useAppStore } from '../store/useAppStore';
import { useActiveWorkspace } from '../store/selectors';
import { Modal } from './Modal';
import { ReadonlyCode } from './CodeEditor';

function scopeTitle(workspaceName: string | undefined, scope: DocsScope | undefined, requestName?: string, folderName?: string): string {
  if (!scope) return '';
  if (scope.type === 'request') return requestName ? `请求 · ${requestName}` : '单个请求';
  if (scope.type === 'folder') return folderName ? `文件夹 · ${folderName}` : '文件夹';
  return `工作区 · ${workspaceName ?? ''}`;
}

export function DocsModal() {
  const workspace = useActiveWorkspace();
  const dialog = useAppStore((state) => state.dialog);
  const closeDialog = useAppStore((state) => state.closeDialog);
  const toast = useAppStore((state) => state.toast);

  const open = dialog?.type === 'docs';
  const scope: DocsScope | null = dialog?.type === 'docs' ? dialog.scope : null;
  const wordWrap = useAppStore((state) => state.wordWrap);
  const toggleWordWrap = useAppStore((state) => state.toggleWordWrap);

  const [includeCurl, setIncludeCurl] = useState(true);
  const [resolveVariables, setResolveVariables] = useState(false);
  const [tab, setTab] = useState<'preview' | 'source'>('preview');
  const [generatedAt, setGeneratedAt] = useState(() => Date.now());

  // Reset controls and freeze the timestamp whenever the dialog is opened.
  useEffect(() => {
    if (!open) return;
    setGeneratedAt(Date.now());
    setIncludeCurl(true);
    setResolveVariables(false);
    setTab('preview');
  }, [open, scope?.type, scope?.id]);

  const markdown = useMemo(() => {
    if (!workspace || !scope) return '';
    return generateDocs(workspace, { scope, includeCurl, resolveVariables, generatedAt });
  }, [workspace, scope, includeCurl, resolveVariables, generatedAt]);

  if (!workspace) return null;

  const request = scope?.type === 'request' && scope.id ? workspace.requests[scope.id] : undefined;
  const folder =
    scope?.type === 'folder' && scope.id
      ? (function find(nodes: typeof workspace.tree): { name: string } | undefined {
          for (const node of nodes) {
            if (node.kind === 'folder') {
              if (node.id === scope.id) return node;
              const found = find(node.children);
              if (found) return found;
            }
          }
          return undefined;
        })(workspace.tree)
      : undefined;

  const title = scopeTitle(workspace.name, scope ?? undefined, request?.name, folder?.name);
  const lines = markdown ? markdown.split('\n').length : 0;

  const handleCopy = async () => {
    const ok = await copyText(markdown);
    toast(ok ? '已复制 Markdown 文档到剪贴板' : '复制失败：浏览器拒绝了剪贴板访问', ok ? 'success' : 'error');
  };

  const handleDownload = () => {
    const base = request ? safeFilename(request.name, 'api') : safeFilename(workspace.name, 'egret');
    const filename = `${base}-api-doc-${fileStamp()}.md`;
    downloadText(filename, markdown, 'text/markdown;charset=utf-8');
    toast(`已下载 ${filename}`, 'success');
  };

  const onPreviewClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const anchor = target.closest('a');
    if (!anchor) return;
    const href = anchor.getAttribute('href') ?? '';
    if (href.startsWith('#')) {
      event.preventDefault();
      const id = decodeURIComponent(href.slice(1));
      const heading = document.getElementById(id);
      heading?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <Modal
      open={open}
      title="API 文档"
      subtitle={`根据接口定义自动生成 Markdown · ${title}`}
      icon={<BookOpen size={15} />}
      onClose={closeDialog}
      width={1060}
      height="min(800px, 92vh)"
      className="docs-modal"
      footer={
        <>
          <span className="modal-footer-hint">
            <Info size={12} /> 文档会根据工作区内容自动更新；请求「文档」标签页中的说明会作为接口描述写入。
          </span>
          <div className="toolbar-spacer" />
          <span className="docs-stats">{lines} 行 · {markdown.length.toLocaleString()} 字符</span>
          <button type="button" className="btn" onClick={closeDialog}>
            关闭
          </button>
        </>
      }
    >
      <div className="docs-toolbar">
        <div className="segmented">
          <button type="button" className={clsx(tab === 'preview' && 'active')} onClick={() => setTab('preview')}>
            <Eye size={12} /> 预览
          </button>
          <button type="button" className={clsx(tab === 'source' && 'active')} onClick={() => setTab('source')}>
            <Code2 size={12} /> Markdown 源码
          </button>
        </div>
        <div className="docs-toolbar-sep" />
        <label className="check-label" title="在每个接口下附带等效的 cURL 调用示例">
          <input type="checkbox" className="checkbox" checked={includeCurl} onChange={(event) => setIncludeCurl(event.target.checked)} />
          包含 cURL 示例
        </label>
        <label
          className={clsx('check-label', !includeCurl && 'disabled')}
          title="使用当前环境的变量值替换 cURL 中的 {{变量}}。默认关闭，避免把内部地址或密钥写进文档。"
        >
          <input
            type="checkbox"
            className="checkbox"
            checked={resolveVariables}
            disabled={!includeCurl}
            onChange={(event) => setResolveVariables(event.target.checked)}
          />
          在 cURL 中解析环境变量
          {resolveVariables && <span className="warn-text">（将写入实际变量值）</span>}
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
        <button type="button" className="btn btn-sm" onClick={() => void handleCopy()}>
          <Copy size={12} /> 复制 Markdown
        </button>
        <button type="button" className="btn btn-sm btn-primary-ghost" onClick={handleDownload}>
          <Download size={12} /> 下载 .md
        </button>
      </div>

      <div className="docs-content">
        {tab === 'preview' ? (
          <div className={clsx('md-preview scroll-pane', wordWrap && 'wrap')} onClick={onPreviewClick}>
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              rehypePlugins={[rehypeSlug, [rehypeHighlight, { detect: false, ignoreMissing: true }]]}
              components={{
                a({ href, children, ...rest }) {
                  const external = href !== undefined && !href.startsWith('#');
                  return (
                    <a href={href} {...rest} {...(external ? { target: '_blank', rel: 'noreferrer noopener' } : {})}>
                      {children}
                    </a>
                  );
                },
              }}
            >
              {markdown}
            </ReactMarkdown>
          </div>
        ) : (
          <div className="docs-source">
            <ReadonlyCode value={markdown} language="markdown" ariaLabel="Markdown 源码" />
          </div>
        )}
      </div>
    </Modal>
  );
}
