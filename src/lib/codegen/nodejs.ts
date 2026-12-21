import type { CodeGenerator } from './types';
import { followsRedirects, jsString, resolveVisibleRequest, timeoutMsOf, type VisibleRequest } from './shared';

interface BasicAuth {
  username: string;
  password: string;
}

function nodeHeaders(wire: VisibleRequest['wire'], basicAuth: BasicAuth | null): string[] {
  const lines = wire.headers.map(([key, value]) => `  ${jsString(key)}: ${jsString(value)},`);
  if (basicAuth) {
    lines.push(
      `  "Authorization": "Basic " + Buffer.from(${jsString(`${basicAuth.username}:${basicAuth.password}`)}, "utf8").toString("base64"),`,
    );
  }
  return lines;
}

function hasFileBody(req: VisibleRequest): boolean {
  return (
    req.wire.body.kind === 'binary' ||
    (req.wire.body.kind === 'formdata' && req.wire.body.entries.some((entry) => entry.kind === 'file'))
  );
}

const nodeFetchGenerator: CodeGenerator = {
  id: 'node-fetch',
  label: 'fetch',
  language: 'Node.js (原生 fetch)',
  group: 'node',
  highlight: 'javascript',
  generate(ctx): string {
    const req = resolveVisibleRequest(ctx);
    const { wire, basicAuth } = req;
    const body = wire.body;
    const lines: string[] = ['// Node.js 18+ 内置 fetch（ESM）'];
    if (hasFileBody(req)) lines.push('import { readFileSync } from "node:fs";');
    lines.push('', 'const headers = {', ...nodeHeaders(wire, basicAuth), '};', '');

    if (body.kind === 'text') {
      lines.push(`const body = ${jsString(body.text)};`, '');
    } else if (body.kind === 'formdata') {
      lines.push('const form = new FormData();');
      for (const entry of body.entries) {
        if (entry.kind === 'text') {
          lines.push(`form.append(${jsString(entry.key)}, ${jsString(entry.value)});`);
        } else {
          lines.push(
            `form.append(${jsString(entry.key)}, new Blob([readFileSync(${jsString(entry.fileName || 'file')})], { type: ${jsString(entry.mimeType || 'application/octet-stream')} }), ${jsString(entry.fileName || 'file')});`,
          );
        }
      }
      lines.push('const body = form;', '');
    } else if (body.kind === 'binary') {
      lines.push(`const body = readFileSync(${jsString(body.fileName || 'file')});`, '');
    }

    lines.push('const response = await fetch(' + jsString(wire.url) + ', {');
    lines.push(`  method: ${jsString(wire.method)},`);
    lines.push('  headers,');
    if (body.kind !== 'none') lines.push('  body,');
    lines.push(`  redirect: ${jsString(followsRedirects(wire) ? 'follow' : 'manual')},`);
    lines.push(`  signal: AbortSignal.timeout(${timeoutMsOf(wire)}),`);
    lines.push('});', '', 'console.log(response.status, await response.text());');
    return lines.join('\n');
  },
};

const nodeAxiosGenerator: CodeGenerator = {
  id: 'node-axios',
  label: 'axios',
  language: 'Node.js (Axios)',
  group: 'node',
  highlight: 'javascript',
  generate(ctx): string {
    const req = resolveVisibleRequest(ctx);
    const { wire, basicAuth } = req;
    const body = wire.body;
    const lines: string[] = ['// 需先安装依赖：npm install axios'];
    if (body.kind === 'formdata') lines.push('// npm install form-data');
    let needsFs = body.kind === 'binary';
    if (body.kind === 'formdata' && body.entries.some((entry) => entry.kind === 'file')) needsFs = true;
    lines.push('import axios from "axios";');
    if (needsFs) lines.push('import { readFileSync } from "node:fs";');
    if (body.kind === 'formdata') lines.push('import FormData from "form-data";');
    lines.push('', 'const headers = {', ...nodeHeaders(wire, basicAuth), '};', '');

    if (body.kind === 'formdata') {
      lines.push('const form = new FormData();');
      for (const entry of body.entries) {
        if (entry.kind === 'text') {
          lines.push(`form.append(${jsString(entry.key)}, ${jsString(entry.value)});`);
        } else {
          lines.push(
            `form.append(${jsString(entry.key)}, readFileSync(${jsString(entry.fileName || 'file')}), { filename: ${jsString(entry.fileName || 'file')}, contentType: ${jsString(entry.mimeType || 'application/octet-stream')} });`,
          );
        }
      }
      lines.push('');
    }

    lines.push('const response = await axios.request({');
    lines.push(`  method: ${jsString(wire.method)},`);
    lines.push(`  url: ${jsString(wire.url)},`);
    if (body.kind === 'formdata') {
      lines.push('  headers: { ...headers, ...form.getHeaders() },');
    } else {
      lines.push('  headers,');
    }
    if (basicAuth) {
      lines.push(`  auth: { username: ${jsString(basicAuth.username)}, password: ${jsString(basicAuth.password)} },`);
    }
    if (body.kind === 'text') lines.push(`  data: ${jsString(body.text)},`);
    else if (body.kind === 'formdata') lines.push('  data: form,');
    else if (body.kind === 'binary') lines.push(`  data: readFileSync(${jsString(body.fileName || 'file')}),`);
    lines.push(`  timeout: ${timeoutMsOf(wire)},`);
    if (!followsRedirects(wire)) lines.push('  maxRedirects: 0,');
    lines.push('  validateStatus: () => true,');
    lines.push('});', '', 'console.log(response.status, response.data);');
    return lines.join('\n');
  },
};

const nodeHttpGenerator: CodeGenerator = {
  id: 'node-http',
  label: 'http/https',
  language: 'Node.js (原生 http/https)',
  group: 'node',
  highlight: 'javascript',
  generate(ctx): string {
    const req = resolveVisibleRequest(ctx);
    const { wire, basicAuth } = req;
    const body = wire.body;
    const lines: string[] = ['// Node.js 原生 http / https 模块（ESM）'];
    lines.push('import http from "node:http";');
    lines.push('import https from "node:https";');
    if (body.kind === 'binary' || (body.kind === 'formdata' && body.entries.some((entry) => entry.kind === 'file'))) {
      lines.push('import { readFileSync } from "node:fs";');
    }
    lines.push('', 'const headers = {', ...nodeHeaders(wire, basicAuth), '};', '');

    if (body.kind === 'text') {
      lines.push(`const body = ${jsString(body.text)};`, '');
    } else if (body.kind === 'binary') {
      lines.push(`const body = readFileSync(${jsString(body.fileName || 'file')});`, '');
    } else if (body.kind === 'formdata') {
      lines.push('const boundary = "----EgretBoundary" + Date.now();');
      lines.push('const chunks = [];');
      lines.push('const addField = (name, value) => {');
      lines.push('  const header = `--${boundary}\\r\\nContent-Disposition: form-data; name="${name.replace(/"/g, "%22")}"\\r\\n\\r\\n`;');
      lines.push('  chunks.push(Buffer.from(header, "utf8"), Buffer.from(value, "utf8"), Buffer.from("\\r\\n"));');
      lines.push('};');
      lines.push('const addFile = (name, fileName, contentType, data) => {');
      lines.push('  const header = `--${boundary}\\r\\nContent-Disposition: form-data; name="${name.replace(/"/g, "%22")}"; filename="${fileName.replace(/"/g, "%22")}"\\r\\nContent-Type: ${contentType}\\r\\n\\r\\n`;');
      lines.push('  chunks.push(Buffer.from(header, "utf8"), data, Buffer.from("\\r\\n"));');
      lines.push('};');
      for (const entry of body.entries) {
        if (entry.kind === 'text') {
          lines.push(`addField(${jsString(entry.key)}, ${jsString(entry.value)});`);
        } else {
          lines.push(
            `addFile(${jsString(entry.key)}, ${jsString(entry.fileName || 'file')}, ${jsString(entry.mimeType || 'application/octet-stream')}, readFileSync(${jsString(entry.fileName || 'file')}));`,
          );
        }
      }
      lines.push('chunks.push(Buffer.from(`--${boundary}--\\r\\n`));');
      lines.push('const body = Buffer.concat(chunks);');
      lines.push('headers["Content-Type"] = `multipart/form-data; boundary=${boundary}`;');
      lines.push('');
    }

    lines.push('const options = {');
    lines.push(`  timeout: ${timeoutMsOf(wire)},`);
    if (basicAuth) {
      lines.push(`  auth: ${jsString(`${basicAuth.username}:${basicAuth.password}`)},`);
    }
    lines.push('};');
    lines.push(`const followRedirects = ${followsRedirects(wire) ? 'true' : 'false'};`, '');
    lines.push('function send(target, method, payload) {');
    lines.push('  return new Promise((resolve, reject) => {');
    lines.push('    const url = new URL(target);');
    lines.push('    const client = url.protocol === "http:" ? http : https;');
    lines.push('    const requestHeaders = { ...headers };');
    lines.push('    if (payload !== undefined) requestHeaders["Content-Length"] = Buffer.byteLength(payload);');
    lines.push('    const req = client.request(url, { ...options, method, headers: requestHeaders }, (res) => {');
    lines.push('      const status = res.statusCode ?? 0;');
    lines.push('      if (followRedirects && [301, 302, 303, 307, 308].includes(status) && res.headers.location) {');
    lines.push('        res.resume();');
    lines.push('        const nextUrl = new URL(res.headers.location, url).toString();');
    lines.push('        const switchToGet = status === 303 || ((status === 301 || status === 302) && method !== "GET" && method !== "HEAD");');
    lines.push('        resolve(send(nextUrl, switchToGet ? "GET" : method, switchToGet ? undefined : payload));');
    lines.push('        return;');
    lines.push('      }');
    lines.push('      const responseChunks = [];');
    lines.push('      res.on("data", (chunk) => responseChunks.push(chunk));');
    lines.push('      res.on("end", () => resolve({ status, text: Buffer.concat(responseChunks).toString("utf8") }));');
    lines.push('    });');
    lines.push('    req.on("timeout", () => req.destroy(new Error("请求超时")));');
    lines.push('    req.on("error", reject);');
    lines.push('    if (payload !== undefined) req.write(payload);');
    lines.push('    req.end();');
    lines.push('  });');
    lines.push('}', '');
    const bodyArg = body.kind === 'none' ? '' : ', body';
    lines.push(`send(${jsString(wire.url)}, ${jsString(wire.method)}${bodyArg})`);
    lines.push('  .then((response) => console.log(response.status, response.text))');
    lines.push('  .catch((error) => {');
    lines.push('    console.error(error);');
    lines.push('    process.exitCode = 1;');
    lines.push('  });');
    return lines.join('\n');
  },
};

export const nodeGenerators: CodeGenerator[] = [
  nodeFetchGenerator,
  nodeAxiosGenerator,
  nodeHttpGenerator,
];

