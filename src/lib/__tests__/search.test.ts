import { describe, expect, it } from 'vitest';
import { createEnvironment, createRequest, createWorkspace } from '../defaults';
import {
  DEFAULT_SEARCH_OPTIONS,
  compileSearchPattern,
  previewReplace,
  replaceInWorkspace,
  searchWorkspace,
  type ReplaceOptions,
  type SearchOptions,
} from '../search';
import type { Workspace } from '../../types';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 20, 12, 0, 0);

function makeWorkspace(): { ws: Workspace; requestAId: string; requestBId: string; envId: string } {
  const ws = createWorkspace('搜索测试');
  const requestA = createRequest({
    name: '获取用户信息',
    method: 'GET',
    url: '{{baseUrl}}/users/1',
    params: [{ key: 'q', value: 'Egret Studio' }],
    headers: [{ key: 'Authorization', value: 'Bearer old-token' }],
    body: { type: 'json', raw: '{"note":"hello old-token","userId":1}' },
    auth: {
      type: 'bearer',
      bearerToken: 'old-token',
      basicUsername: 'old-user',
      basicPassword: 'old-pass',
      apiKeyKey: 'X-API-Key',
      apiKeyValue: 'old-key',
    },
    description: '用户接口 old-token 描述',
  });
  requestA.updatedAt = NOW - 10 * DAY;

  const requestB = createRequest({
    name: '创建订单',
    method: 'POST',
    url: 'https://api.example.com/orders',
    params: [{ key: 'env', value: 'prod' }],
    headers: [{ key: 'X-Trace', value: 'trace-old-token' }],
    body: { type: 'json', raw: '{"trace":"old-token"}' },
    auth: { type: 'apikey', apiKeyKey: 'X-API-Key', apiKeyValue: 'old-token' },
    description: '订单描述',
  });
  requestB.updatedAt = NOW - 2 * DAY;

  const environment = createEnvironment('开发环境', [
    { key: 'baseUrl', value: 'https://api.example.com', enabled: true },
    { key: 'apiToken', value: 'old-token', enabled: true, secret: true },
  ]);
  ws.requests = { [requestA.id]: requestA, [requestB.id]: requestB };
  ws.environments = [environment];
  ws.updatedAt = NOW - DAY;
  return { ws, requestAId: requestA.id, requestBId: requestB.id, envId: environment.id };
}

function options(partial: Partial<SearchOptions>): SearchOptions {
  return { ...DEFAULT_SEARCH_OPTIONS, ...partial };
}

function replaceOptions(partial: Partial<ReplaceOptions>): ReplaceOptions {
  return {
    ...DEFAULT_SEARCH_OPTIONS,
    replacement: 'new-token',
    targets: DEFAULT_SEARCH_OPTIONS.fields,
    ...partial,
  };
}

describe('搜索请求条目', () => {
  it('搜索标题、URL、参数、请求头、请求体、认证、描述与环境变量', () => {
    const { ws, requestAId, requestBId, envId } = makeWorkspace();
    const hits = searchWorkspace(ws, options({ query: 'old-token' }), NOW);
    expect(hits.length).toBeGreaterThan(0);

    const reqAHits = hits.filter((hit) => hit.requestId === requestAId);
    expect(reqAHits.some((hit) => hit.field === 'headers')).toBe(true);
    expect(reqAHits.some((hit) => hit.field === 'body')).toBe(true);
    expect(reqAHits.some((hit) => hit.field === 'description')).toBe(true);
    const bearerHit = reqAHits.find((hit) => hit.field === 'auth' && hit.fieldLabel.includes('Bearer Token'));
    expect(bearerHit?.match).toBe('old-token');

    const reqBHits = hits.filter((hit) => hit.requestId === requestBId);
    expect(reqBHits.some((hit) => hit.field === 'headers')).toBe(true);
    expect(reqBHits.some((hit) => hit.field === 'auth' && hit.fieldLabel.includes('API Key'))).toBe(true);

    const envHits = hits.filter((hit) => hit.kind === 'environment');
    expect(envHits.length).toBe(1);
    expect(envHits[0].environmentId).toBe(envId);
    expect(envHits[0].fieldLabel).toContain('apiToken');
    expect(envHits[0].before + envHits[0].match + envHits[0].after).toContain('old-token');
  });

  it('支持按字段范围、方法、时间与大小写/正则筛选', () => {
    const { ws, requestAId, requestBId } = makeWorkspace();

    const titleOnly = searchWorkspace(ws, options({ query: '旧词', fields: ['name'] }), NOW);
    expect(titleOnly).toHaveLength(0);
    const nameHit = searchWorkspace(ws, options({ query: '创建订单', fields: ['name'] }), NOW);
    expect(nameHit).toHaveLength(1);
    expect(nameHit[0].requestId).toBe(requestBId);
    const urlOnly = searchWorkspace(ws, options({ query: 'users', fields: ['url'] }), NOW);
    expect(urlOnly).toHaveLength(1);
    expect(urlOnly[0].requestId).toBe(requestAId);

    const caseInsensitive = searchWorkspace(ws, options({ query: 'EGRET' }), NOW);
    expect(caseInsensitive.some((hit) => hit.match === 'Egret')).toBe(true);
    const caseSensitive = searchWorkspace(ws, options({ query: 'EGRET', caseSensitive: true }), NOW);
    expect(caseSensitive).toHaveLength(0);

    const regexHits = searchWorkspace(ws, options({ query: 'old-(token|pass)', regex: true }), NOW);
    expect(regexHits.some((hit) => hit.field === 'auth' && hit.fieldLabel.includes('Basic 密码'))).toBe(true);

    const postOnly = searchWorkspace(ws, options({ query: 'old-token', method: 'POST' }), NOW);
    expect(postOnly.filter((hit) => hit.kind === 'request').every((hit) => hit.requestId === requestBId)).toBe(true);
    expect(postOnly.some((hit) => hit.requestId === requestAId)).toBe(false);

    const week = searchWorkspace(ws, options({ query: 'old-token', timeRange: 'week' }), NOW);
    expect(week.some((hit) => hit.requestId === requestAId)).toBe(false);
    expect(week.some((hit) => hit.requestId === requestBId)).toBe(true);
    const month = searchWorkspace(ws, options({ query: 'old-token', timeRange: 'month' }), NOW);
    expect(month.some((hit) => hit.requestId === requestAId)).toBe(true);

    expect(searchWorkspace(ws, options({ query: '   ' }), NOW)).toHaveLength(0);
    expect(compileSearchPattern('(', { caseSensitive: false, regex: true }).error).toBe('正则表达式无效');
  });
});

describe('搜索并替换', () => {
  it('预览替换不会修改工作区', () => {
    const { ws, requestAId, envId } = makeWorkspace();
    const before = JSON.stringify(ws);
    const preview = previewReplace(
      ws,
      replaceOptions({ query: 'old-token', replacement: 'new-token' }),
      NOW,
    );
    expect(preview.occurrences).toBeGreaterThan(0);
    expect(JSON.stringify(ws)).toBe(before);
    expect(ws.requests[requestAId].auth.bearerToken).toBe('old-token');
    expect(ws.environments[0].id).toBe(envId);
  });

  it('替换认证 Token、请求头、请求体与环境变量值', () => {
    const { ws, requestAId, requestBId, envId } = makeWorkspace();
    const timestamp = NOW + 1000;
    const summary = replaceInWorkspace(
      ws,
      replaceOptions({
        query: 'old-token',
        replacement: 'new-token',
        targets: ['headers', 'body', 'auth', 'environment'],
      }),
      timestamp,
    );
    expect(summary).toEqual({ occurrences: 7, requests: 2, environments: 1 });

    const reqA = ws.requests[requestAId];
    expect(reqA.auth.bearerToken).toBe('new-token');
    expect(reqA.headers[0].value).toBe('Bearer new-token');
    expect(reqA.body.raw).toContain('hello new-token');
    expect(reqA.description).toContain('old-token');
    expect(reqA.updatedAt).toBe(timestamp);

    const reqB = ws.requests[requestBId];
    expect(reqB.auth.apiKeyValue).toBe('new-token');
    expect(reqB.headers[0].value).toBe('trace-new-token');
    expect(reqB.body.raw).toContain('new-token');

    const env = ws.environments.find((item) => item.id === envId);
    expect(env?.variables.find((variable) => variable.key === 'apiToken')?.value).toBe('new-token');
    expect(ws.updatedAt).toBe(timestamp);
  });

  it('替换环境变量名时同步更新请求中的变量引用', () => {
    const { ws, requestAId } = makeWorkspace();
    const summary = replaceInWorkspace(
      ws,
      replaceOptions({
        query: 'base',
        replacement: 'root',
        targets: ['environment'],
      }),
      NOW,
    );
    expect(summary.occurrences).toBe(2);
    expect(ws.environments[0].variables.some((variable) => variable.key === 'rootUrl')).toBe(true);
    expect(ws.requests[requestAId].url).toBe('{{rootUrl}}/users/1');
  });

  it('支持正则捕获组替换并保持请求名非空', () => {
    const { ws, requestAId } = makeWorkspace();
    const summary = replaceInWorkspace(
      ws,
      replaceOptions({
        query: '(old)-(token|key)',
        regex: true,
        replacement: '$2-$1',
        targets: ['auth', 'name'],
      }),
      NOW,
    );
    expect(ws.requests[requestAId].auth.bearerToken).toBe('token-old');
    expect(ws.requests[requestAId].auth.apiKeyValue).toBe('key-old');
    expect(summary.occurrences).toBeGreaterThanOrEqual(2);

    const nameSummary = replaceInWorkspace(
      ws,
      replaceOptions({
        query: '获取用户信息',
        replacement: '',
        targets: ['name'],
      }),
      NOW,
    );
    expect(nameSummary.occurrences).toBe(0);
    expect(ws.requests[requestAId].name).toBe('获取用户信息');
  });
});
