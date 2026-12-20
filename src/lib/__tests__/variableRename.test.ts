import { describe, expect, it } from 'vitest';
import { createRequest, createWorkspace, emptyAuth, emptyBody, makeKeyValue } from '../defaults';
import {
  replaceVariablePlaceholders,
  replaceVariableReferencesInWorkspace,
} from '../variableRename';
import type { Workspace } from '../../types';

function workspaceWithReferences(): Workspace {
  const ws = createWorkspace('重命名测试', '示例 {{baseUrl}}');
  const request = createRequest({
    name: '请求',
    url: '{{ baseUrl }}/users/{{baseUrl2}}',
    params: [makeKeyValue({ key: 'callback', value: '{{baseUrl}}/cb', description: '来自 {{baseUrl}}' })],
    headers: [makeKeyValue({ key: 'X-Origin', value: '{{baseUrl}}' })],
    body: { ...emptyBody(), type: 'json', raw: '{"url":"{{baseUrl}}","other":"{{baseUrl2}}"}' },
    auth: { ...emptyAuth(), type: 'bearer', bearerToken: '{{baseUrl}}' },
    description: '说明 {{baseUrl}}',
  });
  request.body.form = [makeKeyValue({ key: 'host', value: '{{baseUrl}}' })];
  ws.requests[request.id] = request;
  ws.tree = [
    { id: 'folder-1', kind: 'folder', name: '目录', description: '基于 {{baseUrl}}', children: [] },
    { id: 'node-1', kind: 'request', requestId: request.id },
  ];
  ws.environments = [
    {
      id: 'env-1',
      name: '开发',
      variables: [
        { id: 'v1', key: 'baseUrl', value: 'https://api.example.com', enabled: true },
        { id: 'v2', key: 'origin', value: '{{baseUrl}}', enabled: true },
      ],
    },
    {
      id: 'env-2',
      name: '测试',
      variables: [{ id: 'v3', key: 'baseUrl', value: 'https://test.example.com', enabled: true }],
    },
  ];
  return ws;
}

describe('变量重命名替换', () => {
  it('仅替换匹配的 {{变量}} 占位符并保留空白写法返回计数', () => {
    const result = replaceVariablePlaceholders('{{ baseUrl }}/a/{{baseUrl2}}/{{baseUrl}}', 'baseUrl', 'apiBase');
    expect(result.text).toBe('{{apiBase}}/a/{{baseUrl2}}/{{apiBase}}');
    expect(result.count).toBe(2);
    expect(replaceVariablePlaceholders('{{baseUrl}}', 'baseUrl', 'baseUrl').count).toBe(0);
    expect(replaceVariablePlaceholders('plain text', 'baseUrl', 'apiBase')).toEqual({ text: 'plain text', count: 0 });
  });

  it('转义变量名中的正则特殊字符', () => {
    const result = replaceVariablePlaceholders('{{a.b}}+${a.b}', 'a.b', 'c');
    expect(result.text).toBe('{{c}}+${a.b}');
    expect(result.count).toBe(1);
  });

  it('替换工作区中 URL、参数、请求头、请求体、认证、说明及环境变量中的全部引用', () => {
    const ws = workspaceWithReferences();
    const count = replaceVariableReferencesInWorkspace(ws, 'baseUrl', 'apiBase', 123456);

    const request = Object.values(ws.requests)[0];
    expect(request.url).toBe('{{apiBase}}/users/{{baseUrl2}}');
    expect(request.params[0]).toMatchObject({ key: 'callback', value: '{{apiBase}}/cb', description: '来自 {{apiBase}}' });
    expect(request.headers[0].value).toBe('{{apiBase}}');
    expect(request.body.raw).toBe('{"url":"{{apiBase}}","other":"{{baseUrl2}}"}');
    expect(request.body.form?.[0].value).toBe('{{apiBase}}');
    expect(request.auth.bearerToken).toBe('{{apiBase}}');
    expect(request.description).toBe('说明 {{apiBase}}');
    expect(request.updatedAt).toBe(123456);
    expect(ws.description).toBe('示例 {{apiBase}}');
    expect(ws.tree[0]).toMatchObject({ description: '基于 {{apiBase}}' });
    expect(ws.environments[0].variables[1].value).toBe('{{apiBase}}');
    expect(ws.environments[1].variables[0].key).toBe('apiBase');
    expect(ws.updatedAt).toBe(123456);
    // 1 workspace desc + 1 folder desc + 9 request fields + 1 env value + 1 other env key = 13
    expect(count).toBe(13);
  });

  it('没有匹配引用时不修改时间戳', () => {
    const ws = workspaceWithReferences();
    ws.updatedAt = 42;
    const request = Object.values(ws.requests)[0];
    request.updatedAt = 43;
    const count = replaceVariableReferencesInWorkspace(ws, 'missing', 'renamed', 999);
    expect(count).toBe(0);
    expect(ws.updatedAt).toBe(42);
    expect(request.updatedAt).toBe(43);
  });
});
