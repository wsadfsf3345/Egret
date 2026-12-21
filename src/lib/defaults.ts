import {
  type ApiRequest,
  type AuthConfig,
  type BodyType,
  type EnvVariable,
  type Environment,
  type FolderNode,
  type HttpMethod,
  type KeyValueItem,
  type RequestBody,
  type TreeNode,
  type Workspace,
} from '../types';
import { newId, now } from './id';
import { createDefaultWorkspaceSettings } from './settings';
import { DEFAULT_WORKSPACE_COLOR, normalizeWorkspaceColor } from './workspaceColors';

export function makeKeyValue(partial: Partial<KeyValueItem> = {}): KeyValueItem {
  return {
    id: partial.id ?? newId('kv'),
    key: partial.key ?? '',
    value: partial.value ?? '',
    enabled: partial.enabled ?? true,
    description: partial.description,
    kind: partial.kind,
    fileName: partial.fileName,
    mimeType: partial.mimeType,
    fileBase64: partial.fileBase64,
    fileSize: partial.fileSize,
  };
}

export function emptyBody(): RequestBody {
  return { type: 'none', raw: '', form: [], binary: null };
}

export function emptyAuth(): AuthConfig {
  return {
    type: 'none',
    bearerToken: '',
    basicUsername: '',
    basicPassword: '',
    apiKeyKey: 'X-API-Key',
    apiKeyValue: '',
    apiKeyIn: 'header',
  };
}

export interface CreateRequestInput {
  name?: string;
  method?: HttpMethod;
  url?: string;
  headers?: Partial<KeyValueItem>[];
  params?: Partial<KeyValueItem>[];
  body?: Partial<RequestBody>;
  auth?: Partial<AuthConfig>;
  description?: string;
}

export function createRequest(input: CreateRequestInput = {}): ApiRequest {
  const ts = now();
  return {
    id: newId('req'),
    name: input.name ?? '新建请求',
    method: input.method ?? 'GET',
    url: input.url ?? '',
    params: (input.params ?? []).map(makeKeyValue),
    headers: (input.headers ?? []).map(makeKeyValue),
    body: { ...emptyBody(), ...input.body },
    auth: { ...emptyAuth(), ...input.auth },
    description: input.description ?? '',
    createdAt: ts,
    updatedAt: ts,
  };
}

export function createFolder(name = '新建文件夹', children: TreeNode[] = []): FolderNode {
  return { id: newId('fld'), kind: 'folder', name, expanded: true, children };
}

export function createVariable(partial: Partial<EnvVariable> = {}): EnvVariable {
  return {
    id: partial.id ?? newId('var'),
    key: partial.key ?? '',
    value: partial.value ?? '',
    enabled: partial.enabled ?? true,
    secret: partial.secret ?? false,
  };
}

export function createEnvironment(name = '新环境', variables: Partial<EnvVariable>[] = []): Environment {
  return {
    id: newId('env'),
    name,
    variables: variables.map(createVariable),
  };
}

export function createWorkspace(name = '新工作区', description = '', color = DEFAULT_WORKSPACE_COLOR): Workspace {
  const ts = now();
  return {
    id: newId('ws'),
    name,
    description,
    color: normalizeWorkspaceColor(color),
    tree: [],
    requests: {},
    environments: [createEnvironment('开发环境')],
    activeEnvironmentId: null,
    openTabs: [],
    activeTabId: null,
    splitPane: null,
    focusedPane: 'primary',
    settings: createDefaultWorkspaceSettings(),
    createdAt: ts,
    updatedAt: ts,
  };
}

export function contentTypeForBodyType(type: BodyType): string | null {
  switch (type) {
    case 'json':
      return 'application/json';
    case 'xml':
      return 'application/xml';
    case 'html':
      return 'text/html';
    case 'text':
      return 'text/plain';
    default:
      return null;
  }
}

export const KNOWN_CONTENT_TYPES = new Set([
  'application/json',
  'application/xml',
  'text/xml',
  'text/html',
  'text/plain',
  'application/x-www-form-urlencoded',
  'application/x-www-form-urlencoded;charset=utf-8',
  'application/x-www-form-urlencoded; charset=utf-8',
  'multipart/form-data',
  'application/octet-stream',
]);

/** Creates the demo workspace shown on first launch. */
export function createInitialState(): { workspaces: Workspace[]; activeWorkspaceId: string } {
  const envDemo = createEnvironment('示例环境', [
    { key: 'baseUrl', value: 'https://jsonplaceholder.typicode.com', enabled: true },
  ]);
  const envLocal = createEnvironment('本地开发', [
    { key: 'baseUrl', value: 'http://localhost:3000', enabled: true },
    { key: 'apiToken', value: '', enabled: true, secret: true },
  ]);

  const getTodo = createRequest({
    name: '获取待办详情',
    method: 'GET',
    url: '{{baseUrl}}/todos/1',
    headers: [{ key: 'Accept', value: 'application/json' }],
    description:
      '读取一条待办事项。\n\n- 使用环境变量 `{{baseUrl}}` 切换服务地址\n- 在右上角环境选择器中切换「示例环境 / 本地开发」\n- `Ctrl + Enter` 发送请求',
  });

  const listTodos = createRequest({
    name: '待办列表',
    method: 'GET',
    url: '{{baseUrl}}/todos',
    params: [
      { key: '_limit', value: '5' },
      { key: '_page', value: '1' },
    ],
    headers: [{ key: 'Accept', value: 'application/json' }],
    description: '分页查询待办列表，演示 Query 参数与环境变量的配合。',
  });

  const createPost = createRequest({
    name: '创建文章',
    method: 'POST',
    url: '{{baseUrl}}/posts',
    headers: [{ key: 'Content-Type', value: 'application/json' }],
    body: {
      type: 'json',
      raw: `{
  "title": "Egret API Studio",
  "body": "A compact, IDE-style API client.",
  "userId": 1
}`,
    },
    description:
      '创建一个文章资源。\n\n请求体中的 JSON 支持语法检查、格式化和字段补全（`Ctrl + Space` 可手动触发补全）。',
  });

  const getUser = createRequest({
    name: '获取用户',
    method: 'GET',
    url: '{{baseUrl}}/users/1',
    headers: [{ key: 'Accept', value: 'application/json' }],
  });

  const putUser = createRequest({
    name: '更新用户信息',
    method: 'PUT',
    url: '{{baseUrl}}/users/1',
    headers: [{ key: 'Content-Type', value: 'application/json' }],
    body: {
      type: 'json',
      raw: `{
  "name": "Egret",
  "email": "egret@example.com"
}`,
    },
    params: [{ key: 'source', value: 'studio' }],
    description: '覆盖更新一个用户。\n\n> 点击响应区的「生成代码」可查看等效 cURL 命令。',
  });

  const demoFolder: FolderNode = {
    id: newId('fld'),
    kind: 'folder',
    name: '示例集合',
    expanded: true,
    description: 'JsonPlaceholder 公开测试接口，用于快速体验各项功能。',
    children: [
      { id: newId('node'), kind: 'request', requestId: getTodo.id },
      { id: newId('node'), kind: 'request', requestId: listTodos.id },
      { id: newId('node'), kind: 'request', requestId: createPost.id },
      {
        id: newId('fld'),
        kind: 'folder',
        name: '用户',
        expanded: true,
        children: [
          { id: newId('node'), kind: 'request', requestId: getUser.id },
          { id: newId('node'), kind: 'request', requestId: putUser.id },
        ],
      },
    ],
  };

  const requests: Record<string, ApiRequest> = {};
  for (const req of [getTodo, listTodos, createPost, getUser, putUser]) {
    requests[req.id] = req;
  }

  const ts = now();
  const workspace: Workspace = {
    id: newId('ws'),
    name: '默认工作区',
    description: '用于调试 HTTP API 的默认工作区。',
    color: DEFAULT_WORKSPACE_COLOR,
    tree: [demoFolder],
    requests,
    environments: [envDemo, envLocal],
    activeEnvironmentId: envDemo.id,
    openTabs: [getTodo.id],
    activeTabId: getTodo.id,
    splitPane: null,
    focusedPane: 'primary',
    settings: createDefaultWorkspaceSettings(),
    createdAt: ts,
    updatedAt: ts,
  };

  return { workspaces: [workspace], activeWorkspaceId: workspace.id };
}
