import type { CodeGenerator } from './types';
import {
  followsRedirects,
  hasCustomTimeout,
  jsString,
  resolveVisibleRequest,
  timeoutMsOf,
  type VisibleRequest,
} from './shared';

function browserHeaders(wire: VisibleRequest['wire'], basicAuth: { username: string; password: string } | null): string[] {
  const lines = wire.headers.map(([key, value]) => `  ${jsString(key)}: ${jsString(value)},`);
  if (basicAuth) {
    lines.push(
      `  "Authorization": "Basic " + btoa(${jsString(`${basicAuth.username}:${basicAuth.password}`)}),`,
    );
  }
  return lines;
}

function browserBodyLines(req: VisibleRequest, indent = ''): string[] {
  const body = req.wire.body;
  if (body.kind === 'none') return [];
  if (body.kind === 'text') return [`${indent}const body = ${jsString(body.text)};`];
  if (body.kind === 'binary') {
    return [
      `${indent}const body = new Blob([fileContent], { type: ${jsString(body.mimeType || 'application/octet-stream')} });`,
    ];
  }
  const lines = [`${indent}const form = new FormData();`];
  for (const entry of body.entries) {
    if (entry.kind === 'text') {
      lines.push(`${indent}form.append(${jsString(entry.key)}, ${jsString(entry.value)});`);
    } else {
      const fileName = entry.fileName || 'file';
      lines.push(
        `${indent}form.append(${jsString(entry.key)}, new Blob([fileContent], { type: ${jsString(entry.mimeType || 'application/octet-stream')} }), ${jsString(fileName)});`,
      );
    }
  }
  lines.push(`${indent}const body = form;`);
  return lines;
}

const jsFetchGenerator: CodeGenerator = {
  id: 'js-fetch',
  label: 'fetch',
  language: 'JavaScript (fetch)',
  group: 'javascript',
  highlight: 'javascript',
  generate(ctx): string {
    const req = resolveVisibleRequest(ctx);
    const { wire, basicAuth } = req;
    const body = wire.body;
    const lines: string[] = [];
    lines.push('const headers = {', ...browserHeaders(wire, basicAuth), '};');
    const bodyLines = browserBodyLines(req);
    if (bodyLines.length > 0) lines.push('', ...bodyLines);
    lines.push('', `const response = await fetch(${jsString(wire.url)}, {`);
    lines.push(`  method: ${jsString(wire.method)},`);
    lines.push('  headers,');
    if (body.kind !== 'none') lines.push('  body,');
    if (!followsRedirects(wire)) lines.push('  redirect: "manual",');
    if (hasCustomTimeout(wire)) lines.push(`  signal: AbortSignal.timeout(${timeoutMsOf(wire)}),`);
    lines.push('});');
    return lines.join('\n');
  },
};

const jsAxiosGenerator: CodeGenerator = {
  id: 'js-axios',
  label: 'Axios',
  language: 'JavaScript (Axios)',
  group: 'javascript',
  highlight: 'javascript',
  generate(ctx): string {
    const req = resolveVisibleRequest(ctx);
    const { wire, basicAuth } = req;
    const body = wire.body;
    const lines: string[] = [];
    lines.push('const headers = {', ...browserHeaders(wire, basicAuth), '};');
    const bodyLines = browserBodyLines(req);
    if (bodyLines.length > 0) lines.push('', ...bodyLines);
    lines.push('', 'const response = await axios.request({');
    lines.push(`  method: ${jsString(wire.method)},`);
    lines.push(`  url: ${jsString(wire.url)},`);
    lines.push('  headers,');
    if (basicAuth) {
      lines.push(`  auth: { username: ${jsString(basicAuth.username)}, password: ${jsString(basicAuth.password)} },`);
    }
    if (body.kind !== 'none') lines.push('  data: body,');
    if (hasCustomTimeout(wire)) lines.push(`  timeout: ${timeoutMsOf(wire)},`);
    lines.push('  validateStatus: () => true,');
    lines.push('});');
    return lines.join('\n');
  },
};

const jsJqueryGenerator: CodeGenerator = {
  id: 'js-jquery',
  label: 'jQuery',
  language: 'JavaScript (jQuery.ajax)',
  group: 'javascript',
  highlight: 'javascript',
  generate(ctx): string {
    const req = resolveVisibleRequest(ctx);
    const { wire, basicAuth } = req;
    const body = wire.body;
    const lines: string[] = ['const headers = {', ...browserHeaders(wire, basicAuth), '};'];
    const bodyLines = browserBodyLines(req);
    if (bodyLines.length > 0) lines.push('', ...bodyLines);
    lines.push('', 'const settings = {');
    lines.push(`  url: ${jsString(wire.url)},`);
    lines.push(`  method: ${jsString(wire.method)},`);
    lines.push('  headers,');
    if (body.kind !== 'none') lines.push('  data: body,');
    if (body.kind === 'formdata') {
      lines.push('  processData: false,');
      lines.push('  contentType: false,');
    } else if (body.kind === 'binary') {
      lines.push('  processData: false,');
    }
    lines.push('  dataType: "text",');
    if (hasCustomTimeout(wire)) lines.push(`  timeout: ${timeoutMsOf(wire)},`);
    lines.push('};', '');
    lines.push('const response = await $.ajax(settings);');
    return lines.join('\n');
  },
};

export const javascriptGenerators: CodeGenerator[] = [jsFetchGenerator, jsAxiosGenerator, jsJqueryGenerator];
