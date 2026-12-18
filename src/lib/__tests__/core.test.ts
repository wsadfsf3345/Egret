import { describe, expect, it } from 'vitest';
import GithubSlugger from 'github-slugger';
import type { CompletionContext } from '@codemirror/autocomplete';
import { EditorView } from '@codemirror/view';
import {
  createInitialState,
  createRequest,
  createWorkspace,
  emptyAuth,
  emptyBody,
  makeKeyValue,
} from '../defaults';
import { curlGenerator } from '../codegen';
import { generateDocs } from '../docs';
import { buildEditorExtensions } from '../editorExtensions';
import {
  buildCollectionExport,
  buildRequestExport,
  buildWorkspaceExport,
  parseImportText,
} from '../importExport';
import {
  analyzeJsonContext,
  collectJsonKeyHints,
  createJsonCompletionSource,
  documentKeyHints,
  extractResponseKeyHints,
  type JsonKeyHint,
} from '../jsonCompletion';
import {
  buildQueryString,
  buildRequestUrl,
  encodeQueryPart,
  prepareRequest,
  substituteVariables,
  syncParamsFromUrlInput,
} from '../request';
import type { ApiRequest, WireSuccess, Workspace } from '../../types';
import {
  DEFAULT_WORKSPACE_COLOR,
  contrastTextColor,
  normalizeWorkspaceColor,
} from '../workspaceColors';

function simpleWorkspace(overrides: Partial<Workspace> = {}): Workspace {
  const ws = createWorkspace('测试工作区', '用于单元测试');
  return {
    ...ws,
    environments: [
      {
        id: 'env-1',
        name: '测试环境',
        variables: [
          { id: 'v1', key: 'baseUrl', value: 'https://api.example.com', enabled: true },
          { id: 'v2', key: 'token', value: 'secret-token', enabled: true, secret: true },
          { id: 'v3', key: 'username', value: 'alice', enabled: true },
          { id: 'v4', key: 'password', value: 'p@ss:word', enabled: true, secret: true },
          { id: 'v5', key: 'disabledVar', value: 'nope', enabled: false },
          { id: 'v6', key: 'suffix', value: 'v2', enabled: true },
        ],
      },
    ],
    activeEnvironmentId: 'env-1',
    ...overrides,
  };
}

function makeRequest(overrides: Partial<ApiRequest> = {}, _workspace?: Workspace): ApiRequest {
  return createRequest({
    name: '测试请求',
    method: 'GET',
    url: '{{baseUrl}}/items',
    ...overrides,
  });
}

describe('URL 与 Query 参数同步', () => {
  it('从 URL 输入解析 query，并保留已禁用的参数行', () => {
    const previous = [
      makeKeyValue({ id: 'p1', key: 'old', value: '1', enabled: true }),
      makeKeyValue({ id: 'p2', key: 'keep', value: 'x', enabled: false }),
    ];
    const { base, params } = syncParamsFromUrlInput('{{baseUrl}}/search?q=hello%20world&tag=a+b&flag', previous);
    expect(base).toBe('{{baseUrl}}/search');
    expect(params.map((p) => [p.key, p.value, p.enabled])).toEqual([
      ['q', 'hello world', true],
      ['tag', 'a b', true],
      ['flag', '', true],
      ['keep', 'x', false],
    ]);
    // enabled rows reuse existing ids where possible
    expect(params[0].id).toBe('p1');
    expect(params[3].id).toBe('p2');
  });

  it('删除 URL 中所有 query 后，禁用参数仍然保留', () => {
    const previous = [
      makeKeyValue({ key: 'a', value: '1', enabled: true }),
      makeKeyValue({ key: 'b', value: '2', enabled: false }),
    ];
    const { base, params } = syncParamsFromUrlInput('https://example.com/path', previous);
    expect(base).toBe('https://example.com/path');
    expect(params).toHaveLength(1);
    expect(params[0].key).toBe('b');
    expect(params[0].enabled).toBe(false);
  });

  it('buildRequestUrl 跳过禁用与空 key 的行，并保留变量占位符不编码', () => {
    const url = buildRequestUrl('{{baseUrl}}/todos', [
      makeKeyValue({ key: '_limit', value: '5', enabled: true }),
      makeKeyValue({ key: 'skip', value: '1', enabled: false }),
      makeKeyValue({ key: '', value: 'x', enabled: true }),
      makeKeyValue({ key: 'q', value: '{{suffix}} & more', enabled: true }),
    ]);
    expect(url).toBe('{{baseUrl}}/todos?_limit=5&q={{suffix}}%20%26%20more');
  });

  it('encodeQueryPart 保留 {{变量}} 并编码其他字符', () => {
    expect(encodeQueryPart('a b/{{x}}')).toBe('a%20b%2F{{x}}');
    expect(buildQueryString([])).toBe('');
    expect(buildRequestUrl('', [makeKeyValue({ key: 'a', value: 'b' })])).toBe('?a=b');
  });
});

describe('变量替换', () => {
  it('替换已定义变量并收集未解析变量', () => {
    const result = substituteVariables('{{ baseUrl }}/{{missing}}/{{missing}}', { baseUrl: 'https://x.dev' });
    expect(result.text).toBe('https://x.dev/{{missing}}/{{missing}}');
    expect(result.unresolved).toEqual(['missing']);
  });

  it('没有占位符时原样返回', () => {
    const input = 'plain text';
    expect(substituteVariables(input, {})).toEqual({ text: input, unresolved: [] });
  });
});

describe('prepareRequest', () => {
  it('解析 URL 变量、参数、显式请求头与 Bearer 认证', () => {
    const ws = simpleWorkspace();
    const req = makeRequest(
      {
        url: '{{baseUrl}}/users/{{suffix}}',
        params: [makeKeyValue({ key: 'q', value: '{{suffix}}' }), makeKeyValue({ key: 'off', value: '1', enabled: false })],
        headers: [makeKeyValue({ key: 'Accept', value: 'application/json' }), makeKeyValue({ key: 'X-Off', value: '1', enabled: false })],
        auth: { ...emptyAuth(), type: 'bearer', bearerToken: '{{token}}' },
      },
      ws,
    );
    const prepared = prepareRequest(req, ws, { resolveVariables: true });
    expect(prepared.unresolved).toEqual([]);
    expect(prepared.sendError).toBeUndefined();
    expect(prepared.request.url).toBe('https://api.example.com/users/v2?q=v2');
    expect(prepared.request.headers).toEqual([
      ['Accept', 'application/json'],
      ['Authorization', 'Bearer secret-token'],
    ]);
    expect(prepared.request.body).toEqual({ kind: 'none' });
  });

  it('显式 Authorization 头优先于认证助手', () => {
    const ws = simpleWorkspace();
    const req = makeRequest(
      {
        headers: [makeKeyValue({ key: 'authorization', value: 'Custom xyz' })],
        auth: { ...emptyAuth(), type: 'bearer', bearerToken: '{{token}}' },
      },
      ws,
    );
    const prepared = prepareRequest(req, ws);
    expect(prepared.request.headers).toEqual([['authorization', 'Custom xyz']]);
  });

  it('Basic Auth：发送时 base64 编码；不解析变量时返回 curlBasicAuth', () => {
    const ws = simpleWorkspace();
    const req = makeRequest(
      {
        auth: { ...emptyAuth(), type: 'basic', basicUsername: '{{username}}', basicPassword: '{{password}}' },
      },
      ws,
    );
    const resolved = prepareRequest(req, ws, { resolveVariables: true });
    expect(resolved.request.headers).toEqual([['Authorization', `Basic ${btoa('alice:p@ss:word')}`]]);
    expect(resolved.curlBasicAuth).toBeUndefined();

    const unresolved = prepareRequest(req, ws, { resolveVariables: false });
    expect(unresolved.request.headers).toEqual([]);
    expect(unresolved.curlBasicAuth).toEqual({ username: '{{username}}', password: '{{password}}' });
    const curl = curlGenerator.generate({ request: req, workspace: ws, resolveVariables: false });
    expect(curl).toContain("--user '{{username}}:{{password}}'");
    expect(curl).not.toContain('Authorization');
  });

  it('API Key 支持 header 与 query 两种位置，query 模式会替换同名参数', () => {
    const ws = simpleWorkspace();
    const headerReq = makeRequest(
      {
        auth: { ...emptyAuth(), type: 'apikey', apiKeyKey: 'X-API-Key', apiKeyValue: '{{token}}', apiKeyIn: 'header' },
      },
      ws,
    );
    expect(prepareRequest(headerReq, ws).request.headers).toContainEqual(['X-API-Key', 'secret-token']);

    const queryReq = makeRequest(
      {
        params: [makeKeyValue({ key: 'api_key', value: 'old' }), makeKeyValue({ key: 'page', value: '2' })],
        auth: { ...emptyAuth(), type: 'apikey', apiKeyKey: 'api_key', apiKeyValue: '{{token}}', apiKeyIn: 'query' },
      },
      ws,
    );
    expect(prepareRequest(queryReq, ws).request.url).toBe('https://api.example.com/items?page=2&api_key=secret-token');
  });

  it('raw JSON 自动补 Content-Type，但不会覆盖用户自定义的 Content-Type', () => {
    const ws = simpleWorkspace();
    const jsonReq = makeRequest(
      {
        method: 'POST',
        body: { ...emptyBody(), type: 'json', raw: '{"name":"{{username}}"}' },
      },
      ws,
    );
    const prepared = prepareRequest(jsonReq, ws);
    expect(prepared.request.headers).toContainEqual(['Content-Type', 'application/json']);
    expect(prepared.request.body).toEqual({ kind: 'text', text: '{"name":"alice"}' });

    const customReq = makeRequest(
      {
        method: 'POST',
        headers: [makeKeyValue({ key: 'Content-Type', value: 'application/vnd.api+json' })],
        body: { ...emptyBody(), type: 'json', raw: '{}' },
      },
      ws,
    );
    const custom = prepareRequest(customReq, ws);
    expect(custom.request.headers.filter(([key]) => key.toLowerCase() === 'content-type')).toEqual([
      ['Content-Type', 'application/vnd.api+json'],
    ]);
  });

  it('form-urlencoded 正确 URL 编码，form-data 保留文本与文件条目', () => {
    const ws = simpleWorkspace();
    const urlencoded = makeRequest(
      {
        method: 'POST',
        body: {
          ...emptyBody(),
          type: 'form-urlencoded',
          form: [makeKeyValue({ key: 'name', value: 'a b&c' }), makeKeyValue({ key: 'off', value: 'x', enabled: false })],
        },
      },
      ws,
    );
    const preparedUrl = prepareRequest(urlencoded, ws);
    expect(preparedUrl.request.body).toEqual({ kind: 'text', text: 'name=a+b%26c' });
    expect(preparedUrl.request.headers).toContainEqual(['Content-Type', 'application/x-www-form-urlencoded;charset=UTF-8']);

    const formData = makeRequest(
      {
        method: 'POST',
        body: {
          ...emptyBody(),
          type: 'form-data',
          form: [
            makeKeyValue({ key: 'title', value: 'Hello {{username}}' }),
            makeKeyValue({ key: 'file', value: '', kind: 'file', fileName: 'a.txt', mimeType: 'text/plain', fileBase64: btoa('abc') }),
          ],
        },
      },
      ws,
    );
    const preparedForm = prepareRequest(formData, ws);
    expect(preparedForm.sendError).toBeUndefined();
    expect(preparedForm.request.headers.some(([key]) => key.toLowerCase() === 'content-type')).toBe(false);
    expect(preparedForm.request.body).toEqual({
      kind: 'formdata',
      entries: [
        { kind: 'text', key: 'title', value: 'Hello alice' },
        { kind: 'file', key: 'file', fileName: 'a.txt', mimeType: 'text/plain', base64: btoa('abc') },
      ],
    });
  });

  it('form-data 文件字段缺少文件、binary 缺少文件、GET 带 body 会返回 sendError', () => {
    const ws = simpleWorkspace();
    const missingForm = prepareRequest(
      makeRequest({ method: 'POST', body: { ...emptyBody(), type: 'form-data', form: [makeKeyValue({ key: 'f', kind: 'file' })] } }, ws),
      ws,
    );
    expect(missingForm.sendError).toContain('尚未选择文件');

    const missingBinary = prepareRequest(makeRequest({ method: 'POST', body: { ...emptyBody(), type: 'binary', binary: null } }, ws), ws);
    expect(missingBinary.sendError).toContain('二进制文件');

    const getWithBody = prepareRequest(makeRequest({ method: 'GET', body: { ...emptyBody(), type: 'text', raw: 'hi' } }, ws), ws);
    expect(getWithBody.sendError).toContain('GET 请求不能携带请求体');
  });

  it('binary 请求体自动使用文件 MIME', () => {
    const ws = simpleWorkspace();
    const req = makeRequest(
      {
        method: 'POST',
        body: {
          ...emptyBody(),
          type: 'binary',
          binary: { fileName: 'a.bin', mimeType: 'application/x-custom', base64: btoa('123'), size: 3 },
        },
      },
      ws,
    );
    const prepared = prepareRequest(req, ws);
    expect(prepared.request.headers).toContainEqual(['Content-Type', 'application/x-custom']);
    expect(prepared.request.body).toEqual({ kind: 'binary', fileName: 'a.bin', mimeType: 'application/x-custom', base64: btoa('123') });
  });

  it('未解析变量会被收集', () => {
    const ws = simpleWorkspace();
    const req = makeRequest({ url: '{{baseUrl}}/{{nope}}' }, ws);
    const prepared = prepareRequest(req, ws);
    expect(prepared.unresolved).toEqual(['nope']);
    expect(prepared.request.url).toBe('https://api.example.com/{{nope}}');
  });
});

describe('cURL 生成器', () => {
  it('生成与 prepareRequest 等效的命令，并正确转义单引号', () => {
    const ws = simpleWorkspace();
    const req = makeRequest(
      {
        method: 'POST',
        url: '{{baseUrl}}/posts',
        headers: [makeKeyValue({ key: 'X-Note', value: "it's ok" })],
        body: { ...emptyBody(), type: 'json', raw: '{"a":1}' },
      },
      ws,
    );
    const curl = curlGenerator.generate({ request: req, workspace: ws, resolveVariables: true });
    expect(curl).toContain('curl --request POST \\');
    expect(curl).toContain("--url 'https://api.example.com/posts'");
    expect(curl).toContain(`--header 'X-Note: it'\\''s ok'`);
    expect(curl).toContain("--header 'Content-Type: application/json'");
    expect(curl).toContain(`--data-raw '{"a":1}'`);

    const unresolved = curlGenerator.generate({ request: req, workspace: ws, resolveVariables: false });
    expect(unresolved).toContain("--url '{{baseUrl}}/posts'");
  });

  it('form-data 与 binary 使用 --form / --data-binary', () => {
    const ws = simpleWorkspace();
    const formReq = makeRequest(
      {
        method: 'POST',
        body: {
          ...emptyBody(),
          type: 'form-data',
          form: [
            makeKeyValue({ key: 'name', value: 'egret' }),
            makeKeyValue({ key: 'avatar', value: '', kind: 'file', fileName: 'a.png', mimeType: 'image/png' }),
          ],
        },
      },
      ws,
    );
    const formCurl = curlGenerator.generate({ request: formReq, workspace: ws, resolveVariables: true });
    expect(formCurl).toContain("--form 'name=egret'");
    expect(formCurl).toContain("--form 'avatar=@a.png;type=image/png'");

    const binReq = makeRequest(
      {
        method: 'POST',
        body: { ...emptyBody(), type: 'binary', binary: { fileName: 'data.bin', mimeType: 'application/octet-stream', base64: 'AA==', size: 1 } },
      },
      ws,
    );
    expect(curlGenerator.generate({ request: binReq, workspace: ws, resolveVariables: true })).toContain(
      "--data-binary '@data.bin'",
    );
  });
});

describe('Markdown 文档生成', () => {
  const { workspaces } = createInitialState();
  const ws = workspaces[0];

  it('工作区文档包含标题、目录、全部请求与 cURL，且没有残留占位标记', () => {
    const md = generateDocs(ws, {
      scope: { type: 'workspace' },
      generatedAt: new Date('2026-01-02T03:04:05Z').getTime(),
    });
    expect(md).toContain('# 默认工作区 API 文档');
    expect(md).toContain('## 目录');
    expect(md).toContain('### GET 获取待办详情');
    expect(md).toContain('### POST 创建文章');
    expect(md).toContain('### 用户');
    expect(md).toContain('#### GET 获取用户');
    expect(md).toContain('#### PUT 更新用户信息');
    expect(md).toContain('```bash');
    expect(md).toContain("curl --request GET");
    expect(md).toContain('{{baseUrl}}/todos/1');
    expect(md).toContain('## 环境变量');
    expect(md).not.toContain('egret-toc');
    expect(md).not.toContain('egret-toc-placeholder');
  });

  it('目录锚点与按顺序运行 github-slugger 的结果一致（与 rehype-slug 预览一致）', () => {
    const md = generateDocs(ws, { scope: { type: 'workspace' }, includeCurl: false });
    const lines = md.split('\n');
    const tocLinks = lines
      .filter((line) => /^\s*-\s+\[.+\]\(#[^)]+\)$/.test(line))
      .map((line) => /\]\(#([^)]+)\)$/.exec(line)![1]);
    expect(tocLinks.length).toBe(7); // 示例集合 + 3 个请求 + 用户 + 2 个请求

    // Compute heading anchors the same way rehype-slug does: in document order, outside code fences.
    const slugger = new GithubSlugger();
    const anchors: string[] = [];
    let fence: string | null = null;
    for (const line of lines) {
      const fenceMatch = /^(`{3,}|~{3,})/.exec(line.trim());
      if (fence) {
        if (fenceMatch && fenceMatch[1][0] === fence && line.trim() === fenceMatch[1]) fence = null;
        continue;
      }
      if (fenceMatch) {
        fence = fenceMatch[1][0];
        continue;
      }
      const heading = /^#{1,6}\s+(.+)$/.exec(line);
      if (heading) anchors.push(slugger.slug(heading[1].trim()));
    }
    for (const link of tocLinks) expect(anchors).toContain(link);
  });

  it('文件夹范围与单请求范围', () => {
    const folder = ws.tree[0];
    expect(folder.kind).toBe('folder');
    if (folder.kind !== 'folder') return;
    const userFolder = folder.children.find((child) => child.kind === 'folder' && child.name === '用户');
    expect(userFolder).toBeTruthy();
    const folderMd = generateDocs(ws, { scope: { type: 'folder', id: userFolder!.id }, includeCurl: false });
    expect(folderMd).toContain('# 用户 API 文档');
    expect(folderMd).toContain('共 2 个接口');
    expect(folderMd).toContain('GET 获取用户');
    expect(folderMd).not.toContain('GET 获取待办详情');

    const listTodos = Object.values(ws.requests).find((r) => r.name === '待办列表')!;
    const reqMd = generateDocs(ws, { scope: { type: 'request', id: listTodos.id }, includeCurl: false });
    expect(reqMd).toContain('# GET 待办列表');
    expect(reqMd).toContain('| `_limit` | `5` |');
    expect(reqMd).not.toContain('## 目录');
  });

  it('cURL 默认保留变量；开启 resolveVariables 后写入实际环境变量值', () => {
    const unresolved = generateDocs(ws, { scope: { type: 'workspace' } });
    const unresolvedCurl = [...unresolved.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]);
    expect(unresolvedCurl).toHaveLength(5);
    expect(unresolvedCurl.join('\n')).toContain('{{baseUrl}}/todos/1');
    expect(unresolvedCurl.join('\n')).not.toContain('https://jsonplaceholder.typicode.com');

    const resolved = generateDocs(ws, { scope: { type: 'workspace' }, resolveVariables: true });
    const resolvedCurl = [...resolved.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]);
    expect(resolvedCurl).toHaveLength(5);
    expect(resolvedCurl.join('\n')).toContain('https://jsonplaceholder.typicode.com/todos/1');
    expect(resolvedCurl.join('\n')).not.toContain('{{baseUrl}}');
  });

  it('认证信息与 secret 环境变量默认脱敏，cURL 中的字面量凭据也会被遮蔽', () => {
    const custom = simpleWorkspace();
    const placeholderReq = createRequest({
      name: '占位符认证',
      method: 'GET',
      url: '{{baseUrl}}/secure',
      auth: { ...emptyAuth(), type: 'bearer', bearerToken: '{{token}}' },
    });
    const literalReq = createRequest({
      name: '字面量认证',
      method: 'GET',
      url: '{{baseUrl}}/secure',
      headers: [makeKeyValue({ key: 'X-API-Key', value: 'literal-header-key' })],
      auth: { ...emptyAuth(), type: 'basic', basicUsername: 'admin', basicPassword: 'super-secret-password' },
    });
    custom.tree = [
      { id: 'node-1', kind: 'request', requestId: placeholderReq.id },
      { id: 'node-2', kind: 'request', requestId: literalReq.id },
    ];
    custom.requests = { [placeholderReq.id]: placeholderReq, [literalReq.id]: literalReq };
    const md = generateDocs(custom, { scope: { type: 'workspace' } });
    // Environment appendix masks secret variable values.
    expect(md).not.toContain('secret-token');
    expect(md).toContain('••••••••');
    expect(md).toContain('`baseUrl`');
    // cURL keeps {{variables}} as placeholders by default instead of resolving secrets.
    expect(md).toContain('{{token}}');
    // Bearer tokens / Basic credentials / API-key headers written literally are masked in cURL examples too.
    expect(md).not.toContain('super-secret-password');
    expect(md).not.toContain('literal-header-key');
    expect(md).toContain("--user '••••••••:••••••••'");
    // Explicitly opting into resolved values writes real credentials.
    const resolved = generateDocs(custom, { scope: { type: 'workspace' }, resolveVariables: true });
    expect(resolved).toContain('Bearer secret-token');
    expect(resolved).toContain(`Basic ${btoa('admin:super-secret-password')}`);
  });
});

describe('JSON 补全', () => {
  it('analyzeJsonContext 识别键位置与值位置', () => {
    expect(analyzeJsonContext('{}', 1)).toMatchObject({ kind: 'key', inString: false });
    expect(analyzeJsonContext('{"na', 4)).toMatchObject({ kind: 'key', inString: true, word: 'na', wordFrom: 2 });
    expect(analyzeJsonContext('{"name": "', 10)).toMatchObject({ kind: 'value', inString: true });
    expect(analyzeJsonContext('{"name": tr', 11)).toMatchObject({ kind: 'value', inString: false, word: 'tr' });
    expect(analyzeJsonContext('{\n  "a": 1,\n  "', 15)).toMatchObject({ kind: 'key', inString: true });
    expect(analyzeJsonContext('[1, ', 4)).toMatchObject({ kind: 'value', container: 'array' });
  });

  it('collectJsonKeyHints 广度优先提取嵌套字段与类型', () => {
    const hints = collectJsonKeyHints(
      { id: 1, user: { name: 'a', profile: { city: 'x' } }, tags: [{ label: 't' }] },
      'response',
    );
    expect(hints.map((h) => h.name)).toEqual(['id', 'user', 'tags', 'name', 'profile', 'label', 'city']);
    expect(hints[0]).toMatchObject({ name: 'id', type: 'number', source: 'response' });
    expect(hints.find((h) => h.name === 'tags')?.type).toBe('array');
  });

  it('extractResponseKeyHints 只处理 JSON 响应', () => {
    const ok: WireSuccess = {
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: [],
      durationMs: 1,
      size: 1,
      truncated: false,
      bodyKind: 'json',
      mimeType: 'application/json',
      text: '{"userId":1,"title":"x"}',
      finalUrl: 'https://example.com',
    };
    expect(extractResponseKeyHints(ok).map((h) => h.name)).toEqual(['userId', 'title']);
    expect(extractResponseKeyHints({ ...ok, bodyKind: 'text', mimeType: 'text/plain', text: 'not json' })).toEqual([]);
    expect(extractResponseKeyHints({ ok: false, error: 'x', errorKind: 'network' })).toEqual([]);
  });

  it('documentKeyHints 解析当前文档字段', () => {
    expect(documentKeyHints('{"a":1,"nested":{"b":2}}').map((h) => h.name)).toEqual(['a', 'nested', 'b']);
    expect(documentKeyHints('{invalid')).toEqual([]);
  });

  it('补全源：键位置合并响应/文档/常用字段，值位置提供 true/false/null', () => {
    const responseHints: JsonKeyHint[] = [{ name: 'userId', type: 'number', source: 'response' }];
    const source = createJsonCompletionSource(() => responseHints);
    type FakeResult = { from: number; options: { label: string; detail?: string; boost?: number; apply?: unknown }[] };
    const run = (doc: string, pos: number): FakeResult =>
      source({ state: { doc: { toString: () => doc } }, pos } as unknown as CompletionContext) as unknown as FakeResult;

    const keyDoc = '{"na';
    const keyResult = run(keyDoc, keyDoc.length);
    expect(keyResult.from).toBe(2);
    const labels = keyResult.options.map((o) => o.label);
    expect(labels[0]).toBe('userId');
    expect(labels).toContain('name'); // common
    expect(labels).toContain('userId');
    expect(typeof keyResult.options[0].apply).toBe('function'); // inside string → dispatch apply

    const emptyDoc = '{';
    const emptyResult = run(emptyDoc, 1);
    expect(emptyResult.options.find((o) => o.label === 'userId')?.apply).toBe('"userId": ');
    expect(emptyResult.options.find((o) => o.label === 'name')?.detail).toContain('常用字段');

    const docKey = '{"custom": 1, "c';
    const docResult = run(docKey, docKey.length);
    const custom = docResult.options.find((o) => o.label === 'custom');
    expect(custom?.detail).toContain('当前文档');
    expect(docResult.options[0].label).toBe('userId'); // response hints have highest boost

    const valDoc = '{"flag": tr';
    const valResult = run(valDoc, valDoc.length);
    expect(valResult.from).toBe(valDoc.length - 2);
    expect(valResult.options.map((o) => o.label)).toEqual(['true', 'false', 'null']);
  });
});

describe('自动换行', () => {
  it('按开关启用或移除 CodeMirror lineWrapping 扩展', () => {
    for (const language of ['json', 'xml', 'html', 'markdown', 'text'] as const) {
      expect(buildEditorExtensions(language, { wordWrap: true })).toContain(EditorView.lineWrapping);
      expect(buildEditorExtensions(language, { wordWrap: false })).not.toContain(EditorView.lineWrapping);
      expect(buildEditorExtensions(language)).not.toContain(EditorView.lineWrapping);
    }
    expect(buildEditorExtensions('json', { readOnly: true, wordWrap: true })).toContain(EditorView.lineWrapping);
    expect(buildEditorExtensions('json', { readOnly: true })).not.toContain(EditorView.lineWrapping);
  });
});

describe('工作区主题颜色', () => {
  it('默认工作区使用 v0.0.1 经典蓝，新建工作区可指定颜色并规范化', () => {
    const { workspaces } = createInitialState();
    expect(workspaces[0].color).toBe(DEFAULT_WORKSPACE_COLOR);
    expect(createWorkspace('自定义色', '', '#2F7D4A').color).toBe('#2f7d4a');
    expect(createWorkspace('非法色', '', 'red').color).toBe(DEFAULT_WORKSPACE_COLOR);
    expect(normalizeWorkspaceColor('#abc')).toBe('#aabbcc');
    expect(normalizeWorkspaceColor(undefined)).toBe(DEFAULT_WORKSPACE_COLOR);
  });

  it('根据背景亮度选择可读的前景色', () => {
    expect(contrastTextColor('#3574f0')).toBe('#ffffff');
    expect(contrastTextColor('#b33a44')).toBe('#ffffff');
    expect(contrastTextColor('#ffffff')).toBe('#14171c');
    expect(contrastTextColor('#ffe066')).toBe('#14171c');
  });
});

describe('导入导出与 Postman 兼容', () => {
  const { workspaces } = createInitialState();
  const ws = workspaces[0];

  it('工作区导出 → 导入可往返，所有 ID 均被重建且请求内容保持', () => {
    const exported = buildWorkspaceExport(ws);
    expect(exported.workspace.color).toBe(DEFAULT_WORKSPACE_COLOR);
    const parsed = parseImportText(JSON.stringify(exported));
    expect(parsed.kind).toBe('workspace');
    if (parsed.kind !== 'workspace') return;
    const imported = parsed.workspace;
    expect(imported.name).toBe(ws.name);
    expect(imported.color).toBe(DEFAULT_WORKSPACE_COLOR);
    expect(Object.keys(imported.requests)).toHaveLength(5);
    expect(imported.tree).toHaveLength(1);
    const oldIds = new Set(Object.keys(ws.requests));
    for (const id of Object.keys(imported.requests)) expect(oldIds.has(id)).toBe(false);
    const importedNames = Object.values(imported.requests).map((r) => r.name).sort();
    expect(importedNames).toEqual(Object.values(ws.requests).map((r) => r.name).sort());
    expect(imported.environments).toHaveLength(ws.environments.length);
    const importedEnvIds = new Set(imported.environments.map((e) => e.id));
    expect(imported.activeEnvironmentId && importedEnvIds.has(imported.activeEnvironmentId)).toBe(true);
    const oldFolderIds = new Set([ws.tree[0].id]);
    expect(imported.tree[0].kind === 'folder' && imported.tree[0].id).not.toBe([...oldFolderIds][0]);
    // Request references in tree point at imported requests
    const folder = imported.tree[0];
    if (folder.kind === 'folder') {
      for (const child of folder.children) {
        if (child.kind === 'request') expect(imported.requests[child.requestId]).toBeTruthy();
      }
    }
  });

  it('工作区主题颜色往返保留，旧版导出缺少颜色时回落到默认色', () => {
    const colored = createWorkspace('带主题色', '', '#2f7d4a');
    const exported = buildWorkspaceExport(colored);
    expect(exported.workspace.color).toBe('#2f7d4a');
    const parsed = parseImportText(JSON.stringify(exported));
    expect(parsed.kind === 'workspace' && parsed.workspace.color).toBe('#2f7d4a');

    const legacy = buildWorkspaceExport(colored) as unknown as { workspace: Record<string, unknown> };
    delete legacy.workspace.color;
    const legacyParsed = parseImportText(JSON.stringify(legacy));
    expect(legacyParsed.kind === 'workspace' && legacyParsed.workspace.color).toBe(DEFAULT_WORKSPACE_COLOR);
  });

  it('集合与单请求导出可导入', () => {
    const folder = ws.tree[0];
    if (folder.kind !== 'folder') throw new Error('expected folder');
    const collection = buildCollectionExport('示例集合副本', [folder], ws.requests);
    const parsedCollection = parseImportText(JSON.stringify(collection));
    expect(parsedCollection.kind).toBe('collection');
    if (parsedCollection.kind === 'collection') {
      expect(parsedCollection.collection.name).toBe('示例集合副本');
      expect(Object.keys(parsedCollection.collection.requests)).toHaveLength(5);
      expect(Object.keys(parsedCollection.collection.requests).some((id) => id in ws.requests)).toBe(false);
    }

    const req = Object.values(ws.requests)[0];
    const parsedRequest = parseImportText(JSON.stringify(buildRequestExport(req)));
    expect(parsedRequest.kind).toBe('request');
    if (parsedRequest.kind === 'request') {
      expect(parsedRequest.request.id).not.toBe(req.id);
      expect(parsedRequest.request.name).toBe(req.name);
      expect(parsedRequest.request.url).toBe(req.url);
    }
  });

  it('导入 Postman Collection v2.1：嵌套文件夹、URL、query、headers、auth 与 body', () => {
    const postman = {
      info: { name: 'Postman 示例', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
      item: [
        {
          name: '用户模块',
          item: [
            {
              name: '创建用户',
              request: {
                method: 'POST',
                header: [
                  { key: 'Accept', value: 'application/json' },
                  { key: 'X-Off', value: '1', disabled: true },
                ],
                auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}' }] },
                body: { mode: 'raw', raw: '{"name":"Egret"}', options: { raw: { language: 'json' } } },
                url: {
                  raw: 'https://api.example.com/users?source=postman',
                  query: [
                    { key: 'source', value: 'postman' },
                    { key: 'off', value: '1', disabled: true },
                  ],
                },
                description: '创建用户说明',
              },
            },
          ],
        },
        {
          name: '根请求',
          request: { method: 'GET', url: 'https://api.example.com/health', header: [] },
        },
      ],
    };
    const parsed = parseImportText(JSON.stringify(postman));
    expect(parsed.kind).toBe('collection');
    if (parsed.kind !== 'collection') return;
    const { collection } = parsed;
    expect(collection.name).toBe('Postman 示例');
    expect(collection.tree).toHaveLength(2);
    const folder = collection.tree[0];
    expect(folder.kind).toBe('folder');
    if (folder.kind === 'folder') expect(folder.name).toBe('用户模块');
    const requests = Object.values(collection.requests);
    expect(requests).toHaveLength(2);
    const createReq = requests.find((r) => r.name === '创建用户')!;
    expect(createReq.method).toBe('POST');
    expect(createReq.url).toBe('https://api.example.com/users');
    expect(createReq.params.map((p) => [p.key, p.value, p.enabled])).toEqual([
      ['source', 'postman', true],
      ['off', '1', false],
    ]);
    expect(createReq.headers.map((h) => [h.key, h.value, h.enabled])).toEqual([
      ['Accept', 'application/json', true],
      ['X-Off', '1', false],
    ]);
    expect(createReq.auth).toMatchObject({ type: 'bearer', bearerToken: '{{token}}' });
    expect(createReq.body.type).toBe('json');
    expect(createReq.body.raw).toBe('{"name":"Egret"}');
    expect(createReq.description).toBe('创建用户说明');
  });

  it('导入 Postman 环境文件（含 secret 变量与禁用变量）', () => {
    const env = {
      name: 'Postman 环境',
      values: [
        { key: 'baseUrl', value: 'https://postman.example.com', enabled: true, type: 'default' },
        { key: 'apiKey', value: 'abc', enabled: true, type: 'secret' },
        { key: 'off', value: 'x', enabled: false },
      ],
      _postman_variable_scope: 'environment',
    };
    const parsed = parseImportText(JSON.stringify(env));
    expect(parsed.kind).toBe('environment');
    if (parsed.kind !== 'environment') return;
    expect(parsed.environment.name).toBe('Postman 环境');
    expect(parsed.environment.variables.map((v) => [v.key, v.enabled, v.secret])).toEqual([
      ['baseUrl', true, false],
      ['apiKey', true, true],
      ['off', false, false],
    ]);
  });

  it('无效输入抛出中文错误', () => {
    expect(() => parseImportText('not json')).toThrow(/不是有效的 JSON/);
    expect(() => parseImportText('[]')).toThrow(/顶层必须是一个 JSON 对象/);
    expect(() => parseImportText('{"foo":1}')).toThrow(/无法识别的文件格式/);
  });
});

describe('createInitialState 示例数据', () => {
  it('包含默认工作区、两个环境、示例集合与 5 个请求', () => {
    const state = createInitialState();
    expect(state.workspaces).toHaveLength(1);
    const ws = state.workspaces[0];
    expect(ws.name).toBe('默认工作区');
    expect(ws.environments.map((e) => e.name)).toEqual(['示例环境', '本地开发']);
    expect(ws.environments[0].id).toBe(ws.activeEnvironmentId);
    expect(Object.keys(ws.requests)).toHaveLength(5);
    expect(ws.tree[0].kind === 'folder' && ws.tree[0].name).toBe('示例集合');
    expect(ws.tree[0].kind === 'folder' && ws.tree[0].children).toHaveLength(4);
  });
});
