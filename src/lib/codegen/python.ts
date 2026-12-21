import type { CodeGenerator } from './types';
import {
  followsRedirects,
  hasCustomTimeout,
  pythonString,
  resolveVisibleRequest,
  timeoutSecondsOf,
  type VisibleRequest,
} from './shared';

function pythonHeaders(
  wire: VisibleRequest['wire'],
  basicAuth: { username: string; password: string } | null,
  includeBasicInHeaders: boolean,
): string[] {
  const lines = ['headers = {'];
  for (const [key, value] of wire.headers) {
    lines.push(`    ${pythonString(key)}: ${pythonString(value)},`);
  }
  if (basicAuth && includeBasicInHeaders) {
    lines.push(
      `    "Authorization": "Basic " + base64.b64encode(${pythonString(`${basicAuth.username}:${basicAuth.password}`)}.encode("utf-8")).decode("ascii"),`,
    );
  }
  lines.push('}');
  return lines;
}

function pythonAuthLines(basicAuth: { username: string; password: string } | null): string[] {
  if (!basicAuth) return [];
  return [`auth = (${pythonString(basicAuth.username)}, ${pythonString(basicAuth.password)})`];
}

const pythonRequestsGenerator: CodeGenerator = {
  id: 'python-requests',
  label: 'requests',
  language: 'Python (requests)',
  group: 'python',
  highlight: 'python',
  generate(ctx): string {
    const req = resolveVisibleRequest(ctx);
    const { wire, basicAuth } = req;
    const body = wire.body;
    const lines: string[] = [`url = ${pythonString(wire.url)}`];
    lines.push(...pythonHeaders(wire, basicAuth, false));
    const authLines = pythonAuthLines(basicAuth);
    if (authLines.length > 0) lines.push(...authLines);

    if (body.kind === 'text') {
      lines.push(`data = ${pythonString(body.text)}`);
    } else if (body.kind === 'binary') {
      lines.push(`with open(${pythonString(body.fileName || 'file')}, "rb") as file:`);
      lines.push('    data = file.read()');
    } else if (body.kind === 'formdata') {
      lines.push('files = [');
      for (const entry of body.entries) {
        if (entry.kind === 'text') {
          lines.push(`    (${pythonString(entry.key)}, (None, ${pythonString(entry.value)})),`);
        } else {
          lines.push(
            `    (${pythonString(entry.key)}, (${pythonString(entry.fileName || 'file')}, open(${pythonString(entry.fileName || 'file')}, "rb"), ${pythonString(entry.mimeType || 'application/octet-stream')})),`,
          );
        }
      }
      lines.push(']');
    }

    lines.push('', 'response = requests.request(');
    lines.push(`    ${pythonString(wire.method)},`);
    lines.push('    url,');
    lines.push('    headers=headers,');
    if (authLines.length > 0) lines.push('    auth=auth,');
    if (body.kind === 'text' || body.kind === 'binary') lines.push('    data=data,');
    if (body.kind === 'formdata') lines.push('    files=files,');
    if (hasCustomTimeout(wire)) lines.push(`    timeout=${timeoutSecondsOf(wire)},`);
    if (!followsRedirects(wire)) lines.push('    allow_redirects=False,');
    lines.push(')');
    return lines.join('\n');
  },
};

const pythonHttpxGenerator: CodeGenerator = {
  id: 'python-httpx',
  label: 'httpx',
  language: 'Python (httpx)',
  group: 'python',
  highlight: 'python',
  generate(ctx): string {
    const req = resolveVisibleRequest(ctx);
    const { wire, basicAuth } = req;
    const body = wire.body;
    const lines: string[] = [`url = ${pythonString(wire.url)}`];
    lines.push(...pythonHeaders(wire, basicAuth, false));
    const authLines = pythonAuthLines(basicAuth);
    if (authLines.length > 0) lines.push(...authLines);

    if (body.kind === 'text') {
      lines.push(`content = ${pythonString(body.text)}`);
    } else if (body.kind === 'binary') {
      lines.push(`with open(${pythonString(body.fileName || 'file')}, "rb") as file:`);
      lines.push('    content = file.read()');
    } else if (body.kind === 'formdata') {
      lines.push('files = [');
      for (const entry of body.entries) {
        if (entry.kind === 'text') {
          lines.push(`    (${pythonString(entry.key)}, (None, ${pythonString(entry.value)})),`);
        } else {
          lines.push(
            `    (${pythonString(entry.key)}, (${pythonString(entry.fileName || 'file')}, open(${pythonString(entry.fileName || 'file')}, "rb"), ${pythonString(entry.mimeType || 'application/octet-stream')})),`,
          );
        }
      }
      lines.push(']');
    }

    const clientArgs: string[] = [];
    if (hasCustomTimeout(wire)) clientArgs.push(`timeout=${timeoutSecondsOf(wire)}`);
    if (followsRedirects(wire)) clientArgs.push('follow_redirects=True');
    lines.push('', `with httpx.Client(${clientArgs.join(', ')}) as client:`);
    lines.push('    response = client.request(');
    lines.push(`        ${pythonString(wire.method)},`);
    lines.push('        url,');
    lines.push('        headers=headers,');
    if (authLines.length > 0) lines.push('        auth=auth,');
    if (body.kind === 'text' || body.kind === 'binary') lines.push('        content=content,');
    if (body.kind === 'formdata') lines.push('        files=files,');
    lines.push('    )');
    return lines.join('\n');
  },
};

const pythonUrllibGenerator: CodeGenerator = {
  id: 'python-urllib',
  label: 'urllib.request',
  language: 'Python (urllib.request)',
  group: 'python',
  highlight: 'python',
  generate(ctx): string {
    const req = resolveVisibleRequest(ctx);
    const { wire, basicAuth } = req;
    const body = wire.body;
    const lines: string[] = [`url = ${pythonString(wire.url)}`];
    lines.push(...pythonHeaders(wire, basicAuth, true));

    if (body.kind === 'text') {
      lines.push(`data = ${pythonString(body.text)}.encode("utf-8")`);
    } else if (body.kind === 'binary') {
      lines.push(`with open(${pythonString(body.fileName || 'file')}, "rb") as file:`);
      lines.push('    data = file.read()');
    } else if (body.kind === 'formdata') {
      lines.push('boundary = "----EgretBoundary"', '');
      lines.push('def add_field(parts, name, value):');
      lines.push(String.raw`    parts.append(("--" + boundary + "\r\n").encode("utf-8"))`);
      lines.push(String.raw`    parts.append(("Content-Disposition: form-data; name=\"" + name.replace("\"", "%22") + "\"\r\n\r\n").encode("utf-8"))`);
      lines.push('    parts.append(value.encode("utf-8"))');
      lines.push(String.raw`    parts.append(b"\r\n")`);
      lines.push('', 'def add_file(parts, name, filename, content_type, path):');
      lines.push(String.raw`    parts.append(("--" + boundary + "\r\n").encode("utf-8"))`);
      lines.push(
        String.raw`    parts.append(("Content-Disposition: form-data; name=\"" + name.replace("\"", "%22") + "\"; filename=\"" + filename.replace("\"", "%22") + "\"\r\n").encode("utf-8"))`,
      );
      lines.push(String.raw`    parts.append(("Content-Type: " + content_type + "\r\n\r\n").encode("utf-8"))`);
      lines.push('    with open(path, "rb") as file:');
      lines.push('        parts.append(file.read())');
      lines.push(String.raw`    parts.append(b"\r\n")`, '');
      lines.push('parts = []');
      for (const entry of body.entries) {
        if (entry.kind === 'text') {
          lines.push(`add_field(parts, ${pythonString(entry.key)}, ${pythonString(entry.value)})`);
        } else {
          lines.push(
            `add_file(parts, ${pythonString(entry.key)}, ${pythonString(entry.fileName || 'file')}, ${pythonString(entry.mimeType || 'application/octet-stream')}, ${pythonString(entry.fileName || 'file')})`,
          );
        }
      }
      lines.push(String.raw`parts.append(("--" + boundary + "--\r\n").encode("utf-8"))`);
      lines.push('data = b"".join(parts)');
      lines.push('headers["Content-Type"] = "multipart/form-data; boundary=" + boundary');
    }

    if (!followsRedirects(wire)) {
      lines.push('', 'class NoRedirect(urllib.request.HTTPRedirectHandler):');
      lines.push('    def redirect_request(self, req, fp, code, msg, headers, newurl):');
      lines.push('        return None', '');
      lines.push('opener = urllib.request.build_opener(NoRedirect)');
    }

    lines.push('');
    const dataArg = body.kind === 'none' ? '' : ', data=data';
    lines.push(`request = urllib.request.Request(url${dataArg}, headers=headers, method=${pythonString(wire.method)})`);
    const openCall = followsRedirects(wire) ? 'urllib.request.urlopen' : 'opener.open';
    const timeoutArg = hasCustomTimeout(wire) ? `, timeout=${timeoutSecondsOf(wire)}` : '';
    lines.push(`with ${openCall}(request${timeoutArg}) as response:`);
    lines.push('    response_body = response.read().decode("utf-8", errors="replace")');
    return lines.join('\n');
  },
};

export const pythonGenerators: CodeGenerator[] = [
  pythonRequestsGenerator,
  pythonHttpxGenerator,
  pythonUrllibGenerator,
];
