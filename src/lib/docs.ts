import GithubSlugger from 'github-slugger';
import type { ApiRequest, DocsScope, FolderNode, KeyValueItem, TreeNode, Workspace } from '../types';
import { curlGenerator, isSensitiveHeaderName } from './codegen';
import { buildRequestUrl, getActiveEnvironment } from './request';
import { findNode, orderedRequests } from './tree';

export interface DocsOptions {
  scope: DocsScope;
  includeCurl?: boolean;
  /** Resolve `{{variables}}` in cURL examples using the active environment. Default false. */
  resolveVariables?: boolean;
  /**
   * Mask literal auth credentials (Bearer tokens, Basic passwords, API keys)
   * inside generated cURL examples. Defaults to `true` unless variables are
   * resolved, in which case the caller explicitly asked for real values.
   */
  maskSecrets?: boolean;
  generatedAt?: number;
}

interface TocEntry {
  title: string;
  anchor: string;
  indent: number;
}

const BODY_TYPE_LABEL: Record<string, string> = {
  json: 'JSON',
  xml: 'XML',
  html: 'HTML',
  text: '文本',
  'form-urlencoded': '表单（URL Encoded）',
  'form-data': '表单（multipart/form-data）',
  binary: '二进制文件',
};

const RAW_LANG: Record<string, string> = {
  json: 'json',
  xml: 'xml',
  html: 'html',
  text: 'text',
};

interface RenderOptions {
  includeCurl: boolean;
  resolveVariables: boolean;
  maskSecrets: boolean;
}

/** Registers a TOC heading and returns a transient marker placed before the heading line. */
type EmitHeading = (title: string, indent: number) => string;

const TOC_PLACEHOLDER = '<!--egret-toc-placeholder-->';
const TOC_MARKER_RE = /^<!--egret-toc:(\d+)-->$/;

function formatTimestamp(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function singleLine(text: string): string {
  return text.replace(/\r?\n/g, ' ').trim();
}

/** Inline code span safe for backticks and table pipes. */
function codeSpan(value: string): string {
  const text = singleLine(value);
  if (text === '') return '';
  if (!text.includes('`')) return `\`${text.replace(/\|/g, '\\|')}\``;
  const backtickRuns = text.match(/`+/g) ?? [];
  const ticks = '`'.repeat(Math.max(2, ...backtickRuns.map((run) => run.length + 1)));
  return `${ticks} ${text.replace(/\|/g, '\\|')} ${ticks}`;
}

function tableCell(text: string): string {
  return singleLine(text).replace(/\|/g, '\\|');
}

function fence(content: string, lang: string): string {
  const runs = content.match(/`+/g) ?? [];
  const ticks = '`'.repeat(Math.max(3, ...runs.map((run) => run.length + 1)));
  return `${ticks}${lang}\n${content.replace(/\s+$/, '')}\n${ticks}`;
}

function maskSecret(value: string): string {
  const trimmed = value.trim();
  if (trimmed === '') return '（空）';
  if (/\{\{[^{}]+\}\}/.test(trimmed)) return codeSpan(trimmed);
  return '`••••••••`';
}

function keyValueTable(rows: KeyValueItem[], firstColumn: string): string[] {
  const withDescription = rows.some((row) => (row.description ?? '').trim() !== '');
  const lines = withDescription
    ? [`| ${firstColumn} | 值 | 说明 |`, '| --- | --- | --- |']
    : [`| ${firstColumn} | 值 |`, '| --- | --- |'];
  for (const row of rows) {
    lines.push(
      withDescription
        ? `| ${codeSpan(row.key)} | ${codeSpan(row.value)} | ${tableCell(row.description ?? '')} |`
        : `| ${codeSpan(row.key)} | ${codeSpan(row.value)} |`,
    );
  }
  return lines;
}

function renderRequest(
  req: ApiRequest,
  headingLevel: number,
  options: RenderOptions,
  workspace: Workspace,
  emit: EmitHeading | null,
  out: string[],
): void {
  if (emit) {
    const heading = `${req.method} ${singleLine(req.name)}`;
    out.push(emit(heading, 0), `${'#'.repeat(headingLevel)} ${heading}`, '');
  }
  const section = '#'.repeat(Math.min(headingLevel + 1, 6));

  const displayUrl = buildRequestUrl(req.url, req.params) || '（未填写 URL）';
  out.push(`**接口地址**：${codeSpan(displayUrl)}`, '');

  if (req.description.trim()) out.push(req.description.trim(), '');

  const params = req.params.filter((item) => item.enabled && item.key.trim() !== '');
  if (params.length > 0) {
    out.push(`${section} Query 参数`, '', ...keyValueTable(params, '参数名'), '');
  }

  const headers = req.headers
    .filter((item) => item.enabled && item.key.trim() !== '')
    .map((item) =>
      options.maskSecrets && isSensitiveHeaderName(item.key) && !/\{\{[^{}]+\}\}/.test(item.value)
        ? { ...item, value: '••••••••' }
        : item,
    );
  if (headers.length > 0) {
    out.push(`${section} 请求头`, '', ...keyValueTable(headers, '请求头'), '');
  }

  const body = req.body;
  if (body.type !== 'none') {
    out.push(`${section} 请求体（${BODY_TYPE_LABEL[body.type] ?? body.type}）`, '');
    if (body.type === 'json' || body.type === 'xml' || body.type === 'html' || body.type === 'text') {
      out.push(body.raw.trim() ? fence(body.raw, RAW_LANG[body.type] ?? 'text') : '_（空）_', '');
    } else if (body.type === 'form-urlencoded' || body.type === 'form-data') {
      const rows = body.form.filter((item) => item.enabled && item.key.trim() !== '');
      if (rows.length === 0) {
        out.push('_（空）_', '');
      } else if (body.type === 'form-data') {
        const withDescription = rows.some((row) => (row.description ?? '').trim() !== '');
        out.push(
          withDescription ? '| 字段 | 类型 | 值 | 说明 |' : '| 字段 | 类型 | 值 |',
          withDescription ? '| --- | --- | --- | --- |' : '| --- | --- | --- |',
        );
        for (const row of rows) {
          const isFile = row.kind === 'file';
          const value = isFile
            ? row.fileName
              ? `${codeSpan(row.fileName)}（文件${row.mimeType ? ` · ${codeSpan(row.mimeType)}` : ''}）`
              : '_（未选择文件）_'
            : codeSpan(row.value);
          out.push(
            withDescription
              ? `| ${codeSpan(row.key)} | ${isFile ? '文件' : '文本'} | ${value} | ${tableCell(row.description ?? '')} |`
              : `| ${codeSpan(row.key)} | ${isFile ? '文件' : '文本'} | ${value} |`,
          );
        }
        out.push('');
      } else {
        const withDescription = rows.some((row) => (row.description ?? '').trim() !== '');
        out.push(
          withDescription ? '| 字段 | 值 | 说明 |' : '| 字段 | 值 |',
          withDescription ? '| --- | --- | --- |' : '| --- | --- |',
        );
        for (const row of rows) {
          out.push(
            withDescription
              ? `| ${codeSpan(row.key)} | ${codeSpan(row.value)} | ${tableCell(row.description ?? '')} |`
              : `| ${codeSpan(row.key)} | ${codeSpan(row.value)} |`,
          );
        }
        out.push('');
      }
    } else if (body.type === 'binary') {
      out.push(
        body.binary
          ? `- 文件：${codeSpan(body.binary.fileName)}\n- 类型：${codeSpan(body.binary.mimeType || 'application/octet-stream')}\n- 大小：${body.binary.size} 字节`
          : '_（未选择文件）_',
        '',
      );
    }
  }

  const auth = req.auth;
  if (auth.type !== 'none') {
    out.push(`${section} 认证`, '');
    if (auth.type === 'bearer') {
      out.push('- 类型：Bearer Token', `- Token：${maskSecret(auth.bearerToken)}`);
    } else if (auth.type === 'basic') {
      out.push(
        '- 类型：Basic Auth',
        `- 用户名：${auth.basicUsername.trim() === '' ? '（空）' : maskSecret(auth.basicUsername)}`,
        `- 密码：${maskSecret(auth.basicPassword)}`,
      );
    } else {
      out.push(
        '- 类型：API Key',
        `- 位置：${auth.apiKeyIn === 'header' ? '请求头' : 'Query 参数'}`,
        `- 名称：${codeSpan(auth.apiKeyKey || '（未设置）')}`,
        `- 值：${maskSecret(auth.apiKeyValue)}`,
      );
    }
    out.push('');
  }

  if (options.includeCurl) {
    const curl = curlGenerator.generate({
      request: req,
      workspace,
      resolveVariables: options.resolveVariables,
      maskSecrets: options.maskSecrets,
    });
    out.push(`${section} 调用示例（cURL）`, '', fence(curl, 'bash'), '');
    if (!options.resolveVariables && /\{\{[^{}]+\}\}/.test(curl)) {
      out.push('_示例中的 `{{变量}}` 需替换为实际值后执行。_', '');
    }
  }
}

function renderFolder(
  folder: FolderNode,
  depth: number,
  headingLevel: number,
  options: RenderOptions,
  workspace: Workspace,
  emit: EmitHeading,
  out: string[],
): void {
  const title = singleLine(folder.name) || '未命名文件夹';
  out.push(emit(title, depth), `${'#'.repeat(headingLevel)} ${title}`, '');
  if (folder.description?.trim()) out.push(folder.description.trim(), '');

  for (const child of folder.children) {
    if (child.kind === 'folder') {
      renderFolder(child, depth + 1, Math.min(headingLevel + 1, 4), options, workspace, emit, out);
    } else {
      const req = workspace.requests[child.requestId];
      if (!req) continue;
      renderRequest(
        req,
        Math.min(headingLevel + 1, 5),
        options,
        workspace,
        (heading) => emit(heading, depth + 1),
        out,
      );
    }
  }
}

function renderEnvironmentAppendix(workspace: Workspace, headingLevel: number): string[] {
  const active = getActiveEnvironment(workspace);
  const envsWithVars = workspace.environments.filter((env) => env.variables.some((v) => v.enabled && v.key.trim() !== ''));
  if (envsWithVars.length === 0) return [];
  const title = '环境变量';
  const lines = [`${'#'.repeat(headingLevel)} ${title}`, '', '| 环境 | 变量 | 值 |', '| --- | --- | --- |'];
  for (const env of envsWithVars) {
    for (const variable of env.variables) {
      if (!variable.enabled || variable.key.trim() === '') continue;
      const envName = `${tableCell(env.name)}${active?.id === env.id ? '（当前）' : ''}`;
      const value = variable.secret ? '`••••••••`' : codeSpan(variable.value);
      lines.push(`| ${envName} | ${codeSpan(variable.key)} | ${value} |`);
    }
  }
  lines.push('');
  return lines;
}

/**
 * Assigns TOC anchors by running github-slugger over the final document in
 * order — exactly what rehype-slug does in the preview, so TOC links work in
 * the preview, on GitHub and in any slugger-compatible Markdown renderer.
 */
function finalizeWithToc(draft: string[], toc: TocEntry[]): string {
  // Draft entries may contain multi-line blocks (code fences, descriptions);
  // flatten everything into physical lines so fence detection and heading
  // slugs behave exactly like the Markdown renderer will.
  const lines = draft.flatMap((chunk) => chunk.split('\n'));
  const slugger = new GithubSlugger();
  let fenceChar: string | null = null;
  let fenceLength = 0;
  let pending: number | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    const fenceMatch = /^(`{3,}|~{3,})/.exec(trimmed);
    if (fenceChar) {
      if (fenceMatch && fenceMatch[1][0] === fenceChar && fenceMatch[1].length >= fenceLength && trimmed === fenceMatch[1]) {
        fenceChar = null;
      }
      continue;
    }
    if (fenceMatch) {
      fenceChar = fenceMatch[1][0];
      fenceLength = fenceMatch[1].length;
      continue;
    }
    const marker = TOC_MARKER_RE.exec(line);
    if (marker) {
      pending = Number(marker[1]);
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const anchor = slugger.slug(heading[2].trim());
      if (pending !== null) {
        toc[pending].anchor = anchor;
        pending = null;
      }
    }
  }

  const tocLines = toc.map((entry) => `${'  '.repeat(Math.max(entry.indent, 0))}- [${singleLine(entry.title)}](#${entry.anchor})`);
  const result: string[] = [];
  for (const line of lines) {
    if (line === TOC_PLACEHOLDER) {
      result.push(...tocLines);
    } else if (!TOC_MARKER_RE.test(line)) {
      result.push(line);
    }
  }
  return result.join('\n');
}

/**
 * Generates a Markdown API document for a workspace, a folder subtree or a
 * single request.
 */
export function generateDocs(workspace: Workspace, options: DocsOptions): string {
  const includeCurl = options.includeCurl ?? true;
  const resolveVariables = options.resolveVariables ?? false;
  const maskSecrets = options.maskSecrets ?? !resolveVariables;
  const generatedAt = options.generatedAt ?? Date.now();
  const renderOptions: RenderOptions = { includeCurl, resolveVariables, maskSecrets };
  const scope = options.scope;

  // Single request scope -------------------------------------------------
  if (scope.type === 'request') {
    const req = scope.id ? workspace.requests[scope.id] : undefined;
    if (req) {
      const title = `${req.method} ${singleLine(req.name)}`;
      const lines: string[] = [
        `# ${title}`,
        '',
        `> 由 Egret API Studio 自动生成 · ${formatTimestamp(generatedAt)} · 工作区：${singleLine(workspace.name)}`,
        '',
      ];
      renderRequest(req, 2, renderOptions, workspace, null, lines);
      lines.push(...renderEnvironmentAppendix(workspace, 2), '---', '', '_本文档由 Egret API Studio 自动生成。_', '');
      return lines.join('\n');
    }
  }

  // Workspace / folder scope ---------------------------------------------
  let rootNodes: TreeNode[];
  let folderRoot: FolderNode | null = null;
  let title = `${singleLine(workspace.name)} API 文档`;
  let intro: string | null = workspace.description.trim() || null;

  if (scope.type === 'folder' && scope.id) {
    const node = findNode(workspace.tree, scope.id);
    if (node && node.kind === 'folder') {
      folderRoot = node;
      rootNodes = node.children;
      title = `${singleLine(node.name)} API 文档`;
      intro = node.description?.trim() || null;
    } else {
      rootNodes = workspace.tree;
    }
  } else {
    rootNodes = workspace.tree;
  }

  const requestCount = orderedRequests(folderRoot ? folderRoot.children : workspace.tree, workspace.requests).length;
  const hasTocContent = rootNodes.some((node) => node.kind === 'folder' || Boolean(workspace.requests[node.requestId]));

  const toc: TocEntry[] = [];
  const body: string[] = [];
  const emit: EmitHeading = (heading, indent) => {
    toc.push({ title: heading, anchor: '', indent });
    return `<!--egret-toc:${toc.length - 1}-->`;
  };

  for (const node of rootNodes) {
    if (node.kind === 'folder') {
      renderFolder(node, 0, 2, renderOptions, workspace, emit, body);
    } else {
      const req = workspace.requests[node.requestId];
      if (!req) continue;
      renderRequest(req, 2, renderOptions, workspace, (heading) => emit(heading, 0), body);
    }
  }

  if (requestCount === 0 && toc.length === 0) body.push('_当前范围还没有接口。_', '');

  const draft: string[] = [
    `# ${title}`,
    '',
    `> 由 Egret API Studio 自动生成 · ${formatTimestamp(generatedAt)} · 共 ${requestCount} 个接口`,
    '',
  ];
  if (intro) draft.push(intro, '');
  if (hasTocContent) draft.push('## 目录', '', TOC_PLACEHOLDER, '');
  draft.push(...body, ...renderEnvironmentAppendix(workspace, 2), '---', '', '_本文档由 Egret API Studio 自动生成。_', '');

  return finalizeWithToc(draft, toc);
}
