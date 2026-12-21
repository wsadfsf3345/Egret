import { describe, expect, it } from 'vitest';
import { describeStorageKey, measureStorageEntries } from '../storageInfo';

const utf8Bytes = (value: string) => new TextEncoder().encode(value).byteLength;

describe('本地存储占用测量', () => {
  it('按 UTF-8 字节数计算字符串与对象的占用', () => {
    const entries = measureStorageEntries(
      {
        'egret-api-studio-v1': '{"workspaces":[]}',
        'egret-layout-explorer': 'layout',
        plain: { a: 1 },
        chinese: '中文',
      },
      'extension',
    );
    const byKey = Object.fromEntries(entries.map((entry) => [entry.key, entry.bytes]));
    expect(byKey['egret-api-studio-v1']).toBe(utf8Bytes('{"workspaces":[]}'));
    expect(byKey['egret-layout-explorer']).toBe(utf8Bytes('layout'));
    expect(byKey.plain).toBe(utf8Bytes(JSON.stringify({ a: 1 })));
    expect(byKey.chinese).toBe(utf8Bytes('中文'));
  });

  it('按占用从大到小排序，并附带作用域与中文说明', () => {
    const entries = measureStorageEntries(
      {
        small: 'x',
        'egret-api-studio-v1': 'x'.repeat(64),
        'egret-custom': 'xx',
      },
      'extension',
    );
    expect(entries.map((entry) => entry.key)).toEqual(['egret-api-studio-v1', 'egret-custom', 'small']);
    expect(entries.every((entry) => entry.scope === 'extension')).toBe(true);
    expect(entries[0].label).toContain('工作区');
    expect(entries[1].label).toBe('Egret 本地数据');
    expect(entries[2].label).toBe('扩展存储项');
  });

  it('页面作用域使用页面存储项兜底说明', () => {
    const entries = measureStorageEntries({ unknown: 'x' }, 'page');
    expect(entries[0]).toMatchObject({
      scope: 'page',
      key: 'unknown',
      label: '页面存储项',
      bytes: 1,
    });
  });

  it('已知键名有明确中文说明，空对象返回空列表', () => {
    expect(describeStorageKey('egret-layout-editors-horizontal', 'page')).toBe('主区域左右拆分布局');
    expect(describeStorageKey('egret-layout-editors-vertical', 'page')).toBe('主区域上下拆分布局');
    expect(
      describeStorageKey('react-resizable-panels:egret-layout-pane-primary-h:primary-request:primary-response', 'page'),
    ).toBe('可拖拽面板布局');
    expect(measureStorageEntries({}, 'extension')).toEqual([]);
  });
});
