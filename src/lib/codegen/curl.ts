import type { CodeGenerator } from './types';
import { resolveVisibleRequest } from './shared';

/** POSIX single-quote escaping. Newlines are safe inside single quotes. */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export const curlGenerator: CodeGenerator = {
  id: 'curl',
  label: 'cURL',
  language: 'Bash / cURL',
  group: 'curl',
  highlight: 'shell',
  generate(ctx): string {
    const { wire, basicAuth } = resolveVisibleRequest(ctx);
    const parts: string[] = [`--request ${wire.method}`, `--url ${shellQuote(wire.url)}`];

    if (basicAuth) {
      parts.push(`--user ${shellQuote(`${basicAuth.username}:${basicAuth.password}`)}`);
    }

    for (const [key, value] of wire.headers) {
      parts.push(`--header ${shellQuote(`${key}: ${value}`)}`);
    }

    const body = wire.body;
    if (body.kind === 'text') {
      parts.push(`--data-raw ${shellQuote(body.text)}`);
    } else if (body.kind === 'formdata') {
      for (const entry of body.entries) {
        if (entry.kind === 'text') {
          parts.push(`--form ${shellQuote(`${entry.key}=${entry.value}`)}`);
        } else {
          parts.push(`--form ${shellQuote(`${entry.key}=@${entry.fileName};type=${entry.mimeType}`)}`);
        }
      }
    } else if (body.kind === 'binary') {
      parts.push(`--data-binary ${shellQuote(`@${body.fileName || 'file'}`)}`);
    }

    return [
      'curl ' + parts[0] + (parts.length > 1 ? ' \\' : ''),
      ...parts.slice(1).map((part, index) => `  ${part}${index < parts.length - 2 ? ' \\' : ''}`),
    ].join('\n');
  },
};
