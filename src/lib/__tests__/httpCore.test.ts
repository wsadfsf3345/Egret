import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  base64Size,
  formatBytes,
  formatDuration,
  hexDumpFromBase64,
  prettyJson,
  responseFileExtension,
  responseLanguage,
  statusTextFor,
  statusTone,
} from '../format';
import { base64ToBytes, bytesToBase64, handleHttpRequest } from '../httpCore';
import type { WireRequest } from '../../types';

function wire(url: string, overrides: Partial<WireRequest> = {}): WireRequest {
  return {
    method: 'GET',
    url,
    headers: [],
    body: { kind: 'none' },
    ...overrides,
  };
}

describe('httpCore 基础编码', () => {
  it('base64 编解码往返且支持 data URL 前缀', () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    const encoded = bytesToBase64(bytes);
    const decoded = base64ToBytes(encoded);
    expect(Array.from(decoded)).toEqual(Array.from(bytes));
    expect(Array.from(base64ToBytes(`data:application/octet-stream;base64,${encoded}`))).toEqual(Array.from(bytes));
    expect(base64Size(encoded)).toBe(256);
    expect(base64Size('AA==')).toBe(1);
    expect(base64Size('AAA=')).toBe(2);
    expect(base64Size('AAAA')).toBe(3);
  });
});

describe('format 展示辅助函数', () => {
  it('大小、耗时与状态码格式化', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(20 * 1024)).toBe('20 KB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.00 MB');
    expect(formatBytes(Number.NaN)).toBe('—');
    expect(formatDuration(12.4)).toBe('12 ms');
    expect(formatDuration(1234)).toBe('1.23 s');
    expect(statusTextFor(404, '')).toBe('Not Found');
    expect(statusTextFor(299, 'Custom')).toBe('Custom');
    expect(statusTone(101)).toBe('info');
    expect(statusTone(204)).toBe('success');
    expect(statusTone(302)).toBe('redirect');
    expect(statusTone(418)).toBe('client');
    expect(statusTone(503)).toBe('server');
  });

  it('JSON 美化与失败降级', () => {
    expect(prettyJson('{"a":1}')).toBe('{\n  "a": 1\n}');
    expect(prettyJson('{broken')).toBeNull();
  });

  it('响应语言与下载扩展名推断', () => {
    expect(responseLanguage('application/json', 'json')).toBe('json');
    expect(responseLanguage('application/vnd.api+json', 'text')).toBe('json');
    expect(responseLanguage('text/html', 'text')).toBe('html');
    expect(responseLanguage('application/xml', 'text')).toBe('xml');
    expect(responseLanguage('text/javascript', 'text')).toBe('javascript');
    expect(responseLanguage('text/css', 'text')).toBe('css');
    expect(responseLanguage('text/markdown', 'text')).toBe('markdown');
    expect(responseLanguage('text/plain', 'text')).toBe('text');

    expect(responseFileExtension('application/json', 'json')).toBe('json');
    expect(responseFileExtension('image/png', 'image')).toBe('png');
    expect(responseFileExtension('text/plain', 'text', 'a: 1')).toBe('txt');
    expect(responseFileExtension('application/octet-stream', 'text', '{"sniff":"json"}')).toBe('json');
    expect(responseFileExtension('application/pdf', 'binary')).toBe('pdf');
    expect(responseFileExtension('application/octet-stream', 'binary')).toBe('bin');
  });

  it('hex dump 输出偏移、十六进制与 ASCII', () => {
    const dump = hexDumpFromBase64(bytesToBase64(Uint8Array.from([0x41, 0x42, 0x00, 0xff])));
    expect(dump.startsWith('00000000  41 42 00 ff')).toBe(true);
    expect(dump.endsWith('|AB..|')).toBe(true);
    expect(hexDumpFromBase64('not-base64!!')).toBe('');
  });
});

describe('handleHttpRequest（后台 fetch 核心）', () => {
  let server: http.Server;
  let base = '';

  beforeAll(async () => {
    server = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const body = Buffer.concat(chunks).toString('utf8');
      if (req.url === '/json') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'X-Test': 'yes' });
        res.end(JSON.stringify({ ok: true, method: req.method, echo: body }));
      } else if (req.url === '/text') {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('你好，Egret');
      } else if (req.url === '/redirect') {
        res.writeHead(302, { Location: '/json' });
        res.end();
      } else if (req.url === '/large') {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('x'.repeat(4096));
      } else if (req.url === '/binary') {
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
        res.end(Buffer.from([0, 1, 2, 250, 255]));
      } else if (req.url === '/image') {
        res.writeHead(200, { 'Content-Type': 'image/png' });
        res.end(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
      } else {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'not found' }));
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('failed to bind mock server');
    base = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });

  it('非法 URL 与不支持的协议返回 invalid-url', async () => {
    const bad = await handleHttpRequest(wire('not a url'));
    expect(bad).toMatchObject({ ok: false, errorKind: 'invalid-url' });
    const ftp = await handleHttpRequest(wire('ftp://example.com/file'));
    expect(ftp).toMatchObject({ ok: false, errorKind: 'invalid-url' });
    expect(ftp.ok === false && ftp.error).toContain('ftp:');
  });

  it('JSON 响应带状态码、响应头、最终 URL 与文本内容', async () => {
    const result = await handleHttpRequest(wire(`${base}/json`));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.status).toBe(200);
    expect(result.bodyKind).toBe('json');
    expect(result.mimeType).toBe('application/json');
    expect(result.finalUrl).toBe(`${base}/json`);
    expect(result.headers).toContainEqual(['x-test', 'yes']);
    expect(JSON.parse(result.text ?? '')).toEqual({ ok: true, method: 'GET', echo: '' });
    expect(result.truncated).toBe(false);
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('POST 文本请求体与自定义请求头送达服务器', async () => {
    const result = await handleHttpRequest(
      wire(`${base}/json`, {
        method: 'POST',
        headers: [['X-Custom', 'egret']],
        body: { kind: 'text', text: '{"name":"egret"}' },
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(JSON.parse(result.text ?? '')).toMatchObject({ method: 'POST', echo: '{"name":"egret"}' });
  });

  it('multipart/form-data 由 fetch 自动生成 boundary，二进制与图片正确编码', async () => {
    const form = await handleHttpRequest(
      wire(`${base}/json`, {
        method: 'POST',
        headers: [['Content-Type', 'multipart/form-data']],
        body: {
          kind: 'formdata',
          entries: [
            { kind: 'text', key: 'title', value: 'egret' },
            { kind: 'file', key: 'file', fileName: 'a.txt', mimeType: 'text/plain', base64: btoa('abc') },
          ],
        },
      }),
    );
    expect(form.ok).toBe(true);
    if (form.ok) {
      // The mock returns the raw multipart body as a JSON string field.
      const echoed = (JSON.parse(form.text ?? '{}') as { echo?: string }).echo ?? '';
      expect(echoed).toContain('name="title"');
      expect(echoed).toContain('egret');
      expect(echoed).toContain('filename="a.txt"');
      expect(echoed).toContain('Content-Type: text/plain');
      expect(echoed).toContain('abc');
    }

    const binary = await handleHttpRequest(wire(`${base}/binary`));
    expect(binary.ok && binary.bodyKind === 'binary').toBe(true);
    if (binary.ok) expect(Array.from(base64ToBytes(binary.base64 ?? ''))).toEqual([0, 1, 2, 250, 255]);

    const image = await handleHttpRequest(wire(`${base}/image`));
    expect(image.ok && image.bodyKind === 'image').toBe(true);
    if (image.ok) expect(Array.from(base64ToBytes(image.base64 ?? ''))).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });

  it('文本响应保留中文，404 仍作为成功响应返回状态码', async () => {
    const text = await handleHttpRequest(wire(`${base}/text`));
    expect(text.ok).toBe(true);
    if (text.ok) {
      expect(text.bodyKind).toBe('text');
      expect(text.text).toBe('你好，Egret');
    }

    const missing = await handleHttpRequest(wire(`${base}/missing`));
    expect(missing.ok).toBe(true);
    if (missing.ok) {
      expect(missing.status).toBe(404);
      expect(JSON.parse(missing.text ?? '')).toEqual({ error: 'not found' });
    }
  });

  it('可关闭自动跟随重定向并限制最大响应大小', async () => {
    const followed = await handleHttpRequest(wire(`${base}/redirect`));
    expect(followed.ok).toBe(true);
    if (followed.ok) {
      expect(followed.status).toBe(200);
      expect(followed.finalUrl).toBe(`${base}/json`);
    }

    const manual = await handleHttpRequest(wire(`${base}/redirect`, { followRedirects: false }));
    expect(manual.ok).toBe(true);
    if (manual.ok) {
      expect(manual.status).toBe(302);
      expect(manual.headers).toContainEqual(['location', '/json']);
    }

    const truncated = await handleHttpRequest(wire(`${base}/large`, { maxResponseBytes: 1024 }));
    expect(truncated.ok).toBe(true);
    if (truncated.ok) {
      expect(truncated.truncated).toBe(true);
      expect(truncated.size).toBe(1024);
      expect(truncated.text?.length).toBe(1024);
    }
  });

  it('连接失败返回 network 错误', async () => {
    const result = await handleHttpRequest(wire('http://127.0.0.1:1/unreachable'));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errorKind).toBe('network');
      expect(result.error).toContain('网络请求失败');
    }
  });
});
