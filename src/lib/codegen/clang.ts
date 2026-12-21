import type { CodeGenerator } from './types';
import { cString, followsRedirects, hasCustomTimeout, timeoutMsOf, resolveVisibleRequest } from './shared';

export const cLibcurlGenerator: CodeGenerator = {
  id: 'c-libcurl',
  label: 'libcurl',
  language: 'C (libcurl)',
  group: 'c',
  highlight: 'c',
  generate(ctx): string {
    const { wire, basicAuth } = resolveVisibleRequest(ctx);
    const body = wire.body;

    const lines: string[] = ['CURL *curl = curl_easy_init();', ''];

    if (wire.headers.length > 0) {
      lines.push('struct curl_slist *headers = NULL;');
      for (const [key, value] of wire.headers) {
        lines.push(`headers = curl_slist_append(headers, ${cString(`${key}: ${value}`)});`);
      }
      lines.push('');
    }

    lines.push(`curl_easy_setopt(curl, CURLOPT_URL, ${cString(wire.url)});`);
    lines.push(`curl_easy_setopt(curl, CURLOPT_CUSTOMREQUEST, ${cString(wire.method)});`);
    if (hasCustomTimeout(wire)) {
      lines.push(`curl_easy_setopt(curl, CURLOPT_TIMEOUT_MS, ${timeoutMsOf(wire)}L);`);
    }
    if (followsRedirects(wire)) lines.push('curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, 1L);');
    if (wire.method === 'HEAD') lines.push('curl_easy_setopt(curl, CURLOPT_NOBODY, 1L);');
    if (wire.headers.length > 0) lines.push('curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);');
    if (basicAuth) {
      lines.push(`curl_easy_setopt(curl, CURLOPT_USERPWD, ${cString(`${basicAuth.username}:${basicAuth.password}`)});`);
    }

    if (body.kind === 'text') {
      lines.push(`const char *payload = ${cString(body.text)};`);
      lines.push('curl_easy_setopt(curl, CURLOPT_POSTFIELDS, payload);');
      lines.push('curl_easy_setopt(curl, CURLOPT_POSTFIELDSIZE, (long)strlen(payload));');
    } else if (body.kind === 'formdata') {
      lines.push('curl_mime *mime = curl_mime_init(curl);');
      lines.push('curl_mimepart *part;');
      for (const entry of body.entries) {
        lines.push('part = curl_mime_addpart(mime);');
        lines.push(`curl_mime_name(part, ${cString(entry.key)});`);
        if (entry.kind === 'text') {
          lines.push(`curl_mime_data(part, ${cString(entry.value)}, CURL_ZERO_TERMINATED);`);
        } else {
          lines.push(`curl_mime_filedata(part, ${cString(entry.fileName || 'file')});`);
          lines.push(`curl_mime_filename(part, ${cString(entry.fileName || 'file')});`);
          lines.push(`curl_mime_type(part, ${cString(entry.mimeType || 'application/octet-stream')});`);
        }
      }
      lines.push('curl_easy_setopt(curl, CURLOPT_MIMEPOST, mime);');
    } else if (body.kind === 'binary') {
      lines.push('FILE *file = NULL;');
      lines.push(`file = fopen(${cString(body.fileName || 'file')}, "rb");`);
      lines.push('fseek(file, 0, SEEK_END);');
      lines.push('long file_size = ftell(file);');
      lines.push('rewind(file);');
      lines.push('curl_easy_setopt(curl, CURLOPT_POST, 1L);');
      lines.push('curl_easy_setopt(curl, CURLOPT_POSTFIELDSIZE, file_size);');
      lines.push('curl_easy_setopt(curl, CURLOPT_READDATA, file);');
    }

    lines.push('');
    lines.push('CURLcode result = curl_easy_perform(curl);');
    lines.push('');
    if (body.kind === 'formdata') lines.push('curl_mime_free(mime);');
    if (body.kind === 'binary') lines.push('fclose(file);');
    if (wire.headers.length > 0) lines.push('curl_slist_free_all(headers);');
    lines.push('curl_easy_cleanup(curl);');
    return lines.join('\n');
  },
};
