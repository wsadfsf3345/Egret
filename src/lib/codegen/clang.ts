import type { CodeGenerator } from './types';
import { cString, followsRedirects, timeoutMsOf, resolveVisibleRequest } from './shared';

export const cLibcurlGenerator: CodeGenerator = {
  id: 'c-libcurl',
  label: 'libcurl',
  language: 'C (libcurl)',
  group: 'c',
  highlight: 'c',
  generate(ctx): string {
    const { wire, basicAuth } = resolveVisibleRequest(ctx);
    const body = wire.body;

    const lines: string[] = [
      '#include <curl/curl.h>',
      '#include <stdio.h>',
      '#include <stdlib.h>',
      '#include <string.h>',
      '',
      'static size_t write_callback(void *contents, size_t size, size_t nmemb, void *userp) {',
      '  return fwrite(contents, size, nmemb, (FILE *)userp);',
      '}',
      '',
      'int main(void) {',
      '  curl_global_init(CURL_GLOBAL_DEFAULT);',
      '  CURL *curl = curl_easy_init();',
      '  if (!curl) {',
      '    fprintf(stderr, "curl_easy_init failed\\n");',
      '    curl_global_cleanup();',
      '    return 1;',
      '  }',
      '',
    ];

    if (wire.headers.length > 0) {
      lines.push('  struct curl_slist *headers = NULL;');
      for (const [key, value] of wire.headers) {
        lines.push(`  headers = curl_slist_append(headers, ${cString(`${key}: ${value}`)});`);
      }
      lines.push('');
    }

    lines.push(`  curl_easy_setopt(curl, CURLOPT_URL, ${cString(wire.url)});`);
    lines.push(`  curl_easy_setopt(curl, CURLOPT_CUSTOMREQUEST, ${cString(wire.method)});`);
    lines.push('  curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, write_callback);');
    lines.push('  curl_easy_setopt(curl, CURLOPT_WRITEDATA, stdout);');
    lines.push(`  curl_easy_setopt(curl, CURLOPT_TIMEOUT_MS, ${timeoutMsOf(wire)}L);`);
    lines.push(`  curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, ${followsRedirects(wire) ? '1L' : '0L'});`);
    if (wire.method === 'HEAD') lines.push('  curl_easy_setopt(curl, CURLOPT_NOBODY, 1L);');
    if (wire.headers.length > 0) lines.push('  curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);');
    if (basicAuth) {
      lines.push(`  curl_easy_setopt(curl, CURLOPT_USERPWD, ${cString(`${basicAuth.username}:${basicAuth.password}`)});`);
    }

    if (body.kind === 'text') {
      lines.push(`  const char *payload = ${cString(body.text)};`);
      lines.push('  curl_easy_setopt(curl, CURLOPT_POSTFIELDS, payload);');
      lines.push('  curl_easy_setopt(curl, CURLOPT_POSTFIELDSIZE, (long)strlen(payload));');
    } else if (body.kind === 'formdata') {
      lines.push('  curl_mime *mime = curl_mime_init(curl);');
      lines.push('  curl_mimepart *part;');
      for (const entry of body.entries) {
        lines.push('  part = curl_mime_addpart(mime);');
        lines.push(`  curl_mime_name(part, ${cString(entry.key)});`);
        if (entry.kind === 'text') {
          lines.push(`  curl_mime_data(part, ${cString(entry.value)}, CURL_ZERO_TERMINATED);`);
        } else {
          lines.push(`  curl_mime_filedata(part, ${cString(entry.fileName || 'file')});`);
          lines.push(`  curl_mime_filename(part, ${cString(entry.fileName || 'file')});`);
          lines.push(`  curl_mime_type(part, ${cString(entry.mimeType || 'application/octet-stream')});`);
        }
      }
      lines.push('  curl_easy_setopt(curl, CURLOPT_MIMEPOST, mime);');
    } else if (body.kind === 'binary') {
      lines.push('  FILE *file = NULL;');
      lines.push(`  file = fopen(${cString(body.fileName || 'file')}, "rb");`);
      lines.push('  if (!file) {');
      lines.push('    fprintf(stderr, "failed to open request body file\\n");');
      lines.push('    curl_easy_cleanup(curl);');
      lines.push('    curl_global_cleanup();');
      lines.push('    return 1;');
      lines.push('  }');
      lines.push('  fseek(file, 0, SEEK_END);');
      lines.push('  long file_size = ftell(file);');
      lines.push('  rewind(file);');
      lines.push('  curl_easy_setopt(curl, CURLOPT_POST, 1L);');
      lines.push('  curl_easy_setopt(curl, CURLOPT_POSTFIELDSIZE, file_size);');
      lines.push('  curl_easy_setopt(curl, CURLOPT_READDATA, file);');
    }

    lines.push('');
    lines.push('  CURLcode result = curl_easy_perform(curl);');
    lines.push('  if (result != CURLE_OK) {');
    lines.push('    fprintf(stderr, "curl_easy_perform() failed: %s\\n", curl_easy_strerror(result));');
    lines.push('  }');
    lines.push('');
    if (body.kind === 'formdata') lines.push('  curl_mime_free(mime);');
    if (body.kind === 'binary') lines.push('  fclose(file);');
    if (wire.headers.length > 0) lines.push('  curl_slist_free_all(headers);');
    lines.push('  curl_easy_cleanup(curl);');
    lines.push('  curl_global_cleanup();');
    lines.push('  return result == CURLE_OK ? 0 : 1;');
    lines.push('}');
    lines.push('', '// 编译：gcc main.c -lcurl -o request');
    return lines.join('\n');
  },
};
