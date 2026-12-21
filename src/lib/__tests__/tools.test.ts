import { describe, expect, it } from 'vitest';
import { createRequest, createWorkspace } from '../defaults';
import {
  collectWorkspaceRequests,
  formatClockTime,
  formatCountdown,
  formatJson,
  nextAlarmTimestamp,
  parseCountdown,
  runBatchRequests,
  testRegex,
} from '../tools';
import type { WireRequest, WireResult, Workspace } from '../../types';

describe('JSON 格式化', () => {
  it('递归排序键名、格式化并统计行数与键数', () => {
    const result = formatJson('{"b":1,"a":[{"d":4,"c":3}]}', { indent: 2, sortKeys: true });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.text).toBe(`{
  "a": [
    {
      "c": 3,
      "d": 4
    }
  ],
  "b": 1
}`);
    expect(result.lines).toBe(9);
    expect(result.keys).toBe(4);
    expect(result.characters).toBe(result.text.length);
  });

  it('支持压缩、Tab / 4 空格缩进与基础值', () => {
    const compact = formatJson(' { "name": "Egret", "items": [ 1, 2 ] } ', { minify: true });
    expect(compact.ok && compact.text).toBe('{"name":"Egret","items":[1,2]}');

    const tabbed = formatJson('{"a":{"b":1}}', { indent: 'tab' });
    expect(tabbed.ok && tabbed.text).toBe('{\n\t"a": {\n\t\t"b": 1\n\t}\n}');

    const four = formatJson('{"a":{"b":1}}', { indent: 4 });
    expect(four.ok && four.text).toBe('{\n    "a": {\n        "b": 1\n    }\n}');

    const primitive = formatJson('true');
    expect(primitive.ok && primitive.text).toBe('true');
    expect(primitive.ok && primitive.keys).toBe(0);
  });

  it('空输入与无效 JSON 返回错误信息', () => {
    const empty = formatJson('   ');
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error).toContain('请输入');

    const invalid = formatJson('{"a": }');
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.error).toContain('JSON 解析失败');
  });
});

describe('正则测试', () => {
  it('全局匹配返回索引、捕获组与高亮片段', () => {
    const result = testRegex('(\\w+)@(\\w+)\\.(\\w+)', ['g', 'i'], 'Dev@Egret.com and OPS@studio.dev');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.flagString).toBe('gi');
    expect(result.matches).toHaveLength(2);
    expect(result.matches[0]).toMatchObject({
      index: 0,
      end: 13,
      text: 'Dev@Egret.com',
      groups: ['Dev', 'Egret', 'com'],
    });
    expect(result.matches[1].groups).toEqual(['OPS', 'studio', 'dev']);
    expect(result.segments.map((segment) => segment.text).join('')).toBe('Dev@Egret.com and OPS@studio.dev');
    const highlighted = result.segments.filter((segment) => segment.matchIndex !== null);
    expect(highlighted.map((segment) => segment.text)).toEqual(['Dev@Egret.com', 'OPS@studio.dev']);
  });

  it('支持命名分组、非全局模式与零长度匹配', () => {
    const named = testRegex('(?<word>\\w+)-(?<num>\\d+)', ['g'], 'a-1 b-22');
    expect(named.ok).toBe(true);
    if (named.ok) {
      expect(named.matches).toHaveLength(2);
      expect(named.matches[0].namedGroups).toEqual({ word: 'a', num: '1' });
      expect(named.matches[1].groups).toEqual(['b', '22']);
    }

    const firstOnly = testRegex('a', [], 'a a a');
    expect(firstOnly.ok && firstOnly.matches).toHaveLength(1);

    const zeroLength = testRegex('(?=a)', ['g'], 'aaa');
    expect(zeroLength.ok && zeroLength.matches.map((match) => match.index)).toEqual([0, 1, 2]);

    const limited = testRegex('a', ['g'], 'a a a', 2);
    expect(limited.ok).toBe(true);
    if (limited.ok) {
      expect(limited.matches).toHaveLength(2);
      expect(limited.truncated).toBe(true);
    }
  });

  it('空表达式与非法正则返回错误', () => {
    const empty = testRegex('', ['g'], 'text');
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error).toContain('请输入正则表达式');

    const invalid = testRegex('(', ['g'], 'text');
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.error).toContain('正则表达式无效');
  });
});

describe('闹钟辅助函数', () => {
  it('格式化与解析倒计时', () => {
    expect(formatCountdown(0)).toBe('00:00:00');
    expect(formatCountdown(1)).toBe('00:00:01');
    expect(formatCountdown(61_001)).toBe('00:01:02');
    expect(formatCountdown(3_661_000)).toBe('01:01:01');

    expect(parseCountdown('1', '30')).toBe(90_000);
    expect(parseCountdown(0, 1)).toBe(1000);
    expect(parseCountdown(0, 0)).toBeNull();
    expect(parseCountdown(-1, 10)).toBeNull();
    expect(parseCountdown('abc', 1)).toBeNull();
  });

  it('计算下一次定点闹钟时间并处理跨天', () => {
    const base = new Date(2026, 11, 21, 10, 0, 0, 0).getTime();
    expect(nextAlarmTimestamp('10:30', base)).toBe(new Date(2026, 11, 21, 10, 30, 0, 0).getTime());
    expect(nextAlarmTimestamp('10:30:45', base)).toBe(new Date(2026, 11, 21, 10, 30, 45, 0).getTime());
    expect(nextAlarmTimestamp('10:00', base)).toBe(new Date(2026, 11, 22, 10, 0, 0, 0).getTime());
    expect(nextAlarmTimestamp('09:00', base)).toBe(new Date(2026, 11, 22, 9, 0, 0, 0).getTime());
    expect(nextAlarmTimestamp('25:00', base)).toBeNull();
    expect(nextAlarmTimestamp('abc', base)).toBeNull();

    expect(formatClockTime(new Date(2026, 11, 21, 9, 5, 7).getTime())).toBe('09:05:07');
  });
});

describe('批量请求', () => {
  function makeWorkspace(): {
    ws: Workspace;
    reqA: ReturnType<typeof createRequest>;
    reqB: ReturnType<typeof createRequest>;
    reqC: ReturnType<typeof createRequest>;
    reqD: ReturnType<typeof createRequest>;
  } {
    const ws = createWorkspace('批量测试');
    ws.environments = [
      {
        id: 'env-1',
        name: '测试环境',
        variables: [{ id: 'var-1', key: 'baseUrl', value: 'https://api.test', enabled: true }],
      },
    ];
    ws.activeEnvironmentId = 'env-1';
    const reqA = createRequest({ name: 'A', method: 'GET', url: '{{baseUrl}}/a' });
    const reqB = createRequest({ name: 'B', method: 'GET', url: 'https://example.test/b' });
    const reqC = createRequest({
      name: 'C',
      method: 'GET',
      url: 'https://example.test/c',
      body: { type: 'json', raw: '{"a":1}' },
    });
    const reqD = createRequest({ name: 'D', method: 'POST', url: '{{missing}}/d' });
    ws.requests = { [reqA.id]: reqA, [reqB.id]: reqB, [reqC.id]: reqC, [reqD.id]: reqD };
    ws.tree = [
      {
        id: 'folder-1',
        kind: 'folder',
        name: '分组',
        expanded: true,
        children: [
          { id: 'node-b', kind: 'request', requestId: reqB.id },
          { id: 'node-a', kind: 'request', requestId: reqA.id },
        ],
      },
      { id: 'node-c', kind: 'request', requestId: reqC.id },
      { id: 'node-d', kind: 'request', requestId: reqD.id },
      { id: 'node-missing', kind: 'request', requestId: 'missing' },
    ];
    return { ws, reqA, reqB, reqC, reqD };
  }

  it('按树顺序收集工作区请求', () => {
    const { ws, reqA, reqB, reqC, reqD } = makeWorkspace();
    expect(collectWorkspaceRequests(ws).map((request) => request.name)).toEqual(['B', 'A', 'C', 'D']);
    ws.tree = [];
    expect(collectWorkspaceRequests(ws).map((request) => request.id)).toEqual([reqA.id, reqB.id, reqC.id, reqD.id]);
  });

  it('按并发限制执行并汇总成功、失败与准备错误', async () => {
    const { ws, reqA, reqB, reqC, reqD } = makeWorkspace();
    let active = 0;
    let maxActive = 0;
    const sent: WireRequest[] = [];
    const progress: number[] = [];

    const sender = async (wire: WireRequest): Promise<WireResult> => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      sent.push(wire);
      await new Promise((resolve) => setTimeout(resolve, wire.url.endsWith('/a') ? 20 : 5));
      active -= 1;
      if (wire.url.endsWith('/b')) {
        return { ok: false, error: '网络错误', errorKind: 'network' };
      }
      return {
        ok: true,
        status: wire.url.endsWith('/a') ? 200 : 201,
        statusText: wire.url.endsWith('/a') ? 'OK' : 'Created',
        headers: [],
        durationMs: wire.url.endsWith('/a') ? 12 : 8,
        size: wire.url.endsWith('/a') ? 34 : 12,
        truncated: false,
        bodyKind: 'json',
        mimeType: 'application/json',
        finalUrl: wire.url,
      };
    };

    const results = await runBatchRequests(ws, [reqA.id, reqB.id, reqC.id, reqD.id, 'missing'], sender, {
      concurrency: 2,
      onProgress: (completed) => progress.push(completed),
    });

    expect(results.map((result) => result.name)).toEqual(['A', 'B', 'C', 'D']);
    expect(results[0]).toMatchObject({
      ok: true,
      status: 200,
      statusText: 'OK',
      durationMs: 12,
      size: 34,
      url: 'https://api.test/a',
      unresolved: [],
    });
    expect(results[1]).toMatchObject({ ok: false, error: '网络错误', status: null });
    expect(results[2].ok).toBe(false);
    expect(results[2].error).toContain('GET 请求不能携带请求体');
    expect(results[3]).toMatchObject({
      ok: true,
      url: '{{missing}}/d',
      unresolved: ['missing'],
    });

    expect(sent).toHaveLength(3);
    expect(sent.some((wire) => wire.url.includes('/c'))).toBe(false);
    expect(maxActive).toBe(2);
    expect(progress).toEqual([1, 2, 3, 4]);
  });
});
