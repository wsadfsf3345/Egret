import type { CodeGenerator } from './types';
import {
  followsRedirects,
  headerValue,
  javaString,
  quoteForHeader,
  resolveVisibleRequest,
  timeoutMsOf,
  type VisibleRequest,
} from './shared';

function javaHeaders(wire: VisibleRequest['wire'], basicAuth: { username: string; password: string } | null, prefix: string): string[] {
  const lines = wire.headers.map(([key, value]) => `${prefix}.header(${javaString(key)}, ${javaString(value)});`);
  if (basicAuth) {
    lines.push(
      `${prefix}.header("Authorization", "Basic " + Base64.getEncoder().encodeToString(${javaString(`${basicAuth.username}:${basicAuth.password}`)}.getBytes(StandardCharsets.UTF_8)));`,
    );
  }
  return lines;
}

function javaMultipartBody(req: VisibleRequest, writeLine: (line: string) => void): void {
  const body = req.wire.body;
  if (body.kind !== 'formdata') return;
  writeLine('    String boundary = "----EgretBoundary" + System.currentTimeMillis();');
  writeLine('    ByteArrayOutputStream bodyStream = new ByteArrayOutputStream();');
  writeLine('    byte[] lineEnd = "\\r\\n".getBytes(StandardCharsets.UTF_8);');
  for (const entry of body.entries) {
    if (entry.kind === 'text') {
      const header = `\r\nContent-Disposition: form-data; name="${quoteForHeader(entry.key)}"\r\n\r\n`;
      writeLine(`    bodyStream.write(("--" + boundary + ${javaString(header)}).getBytes(StandardCharsets.UTF_8));`);
      writeLine(`    bodyStream.write(${javaString(entry.value)}.getBytes(StandardCharsets.UTF_8));`);
      writeLine('    bodyStream.write(lineEnd);');
    } else {
      const header =
        `\r\nContent-Disposition: form-data; name="${quoteForHeader(entry.key)}"; filename="${quoteForHeader(entry.fileName || 'file')}"` +
        `\r\nContent-Type: ${entry.mimeType || 'application/octet-stream'}\r\n\r\n`;
      writeLine(`    bodyStream.write(("--" + boundary + ${javaString(header)}).getBytes(StandardCharsets.UTF_8));`);
      writeLine(`    bodyStream.write(Files.readAllBytes(Path.of(${javaString(entry.fileName || 'file')})));`);
      writeLine('    bodyStream.write(lineEnd);');
    }
  }
  writeLine('    bodyStream.write(("--" + boundary + "--\\r\\n").getBytes(StandardCharsets.UTF_8));');
  writeLine('    byte[] payload = bodyStream.toByteArray();');
}

const javaHttpClientGenerator: CodeGenerator = {
  id: 'java-httpclient',
  label: 'HttpClient',
  language: 'Java (JDK 11+ HttpClient)',
  group: 'java',
  highlight: 'java',
  generate(ctx): string {
    const req = resolveVisibleRequest(ctx);
    const { wire, basicAuth } = req;
    const body = wire.body;
    const usesMultipart = body.kind === 'formdata';
    const usesFile = body.kind === 'formdata' || body.kind === 'binary';

    const lines: string[] = [];
    if (usesMultipart) lines.push('import java.io.ByteArrayOutputStream;');
    lines.push('import java.net.URI;');
    lines.push('import java.net.http.HttpClient;');
    lines.push('import java.net.http.HttpRequest;');
    lines.push('import java.net.http.HttpResponse;');
    lines.push('import java.nio.charset.StandardCharsets;');
    if (usesFile) lines.push('import java.nio.file.Files;');
    if (usesFile) lines.push('import java.nio.file.Path;');
    lines.push('import java.time.Duration;');
    if (basicAuth) lines.push('import java.util.Base64;');
    lines.push('', 'public class Main {', '  public static void main(String[] args) throws Exception {');

    if (usesMultipart) javaMultipartBody(req, (line) => lines.push(line));
    if (usesMultipart) lines.push('');

    lines.push('    HttpClient client = HttpClient.newBuilder()');
    lines.push(`        .connectTimeout(Duration.ofMillis(${timeoutMsOf(wire)}))`);
    lines.push(`        .followRedirects(HttpClient.Redirect.${followsRedirects(wire) ? 'NORMAL' : 'NEVER'})`);
    lines.push('        .build();', '');

    let publisher: string;
    if (body.kind === 'none') publisher = 'HttpRequest.BodyPublishers.noBody()';
    else if (body.kind === 'text') {
      publisher = `HttpRequest.BodyPublishers.ofString(${javaString(body.text)}, StandardCharsets.UTF_8)`;
    } else if (body.kind === 'binary') {
      publisher = `HttpRequest.BodyPublishers.ofFile(Path.of(${javaString(body.fileName || 'file')}))`;
    } else {
      publisher = 'HttpRequest.BodyPublishers.ofByteArray(payload)';
    }

    lines.push('    HttpRequest.Builder builder = HttpRequest.newBuilder()');
    lines.push(`        .uri(URI.create(${javaString(wire.url)}))`);
    lines.push(`        .timeout(Duration.ofMillis(${timeoutMsOf(wire)}))`);
    lines.push(`        .method(${javaString(wire.method)}, ${publisher});`);
    lines.push(...javaHeaders(wire, basicAuth, '    builder'));
    if (usesMultipart) {
      lines.push('    builder.header("Content-Type", "multipart/form-data; boundary=" + boundary);');
    }
    lines.push('    HttpRequest request = builder.build();', '');
    lines.push('    HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));');
    lines.push('    System.out.println(response.statusCode());');
    lines.push('    System.out.println(response.body());');
    lines.push('  }', '}');
    return lines.join('\n');
  },
};

const javaOkHttpGenerator: CodeGenerator = {
  id: 'java-okhttp',
  label: 'OkHttp',
  language: 'Java (OkHttp 4)',
  group: 'java',
  highlight: 'java',
  generate(ctx): string {
    const req = resolveVisibleRequest(ctx);
    const { wire, basicAuth } = req;
    const body = wire.body;
    const usesFile = body.kind === 'binary' || (body.kind === 'formdata' && body.entries.some((entry) => entry.kind === 'file'));
    const contentType = headerValue(wire, 'Content-Type');
    const methodNeedsBody = wire.method === 'POST' || wire.method === 'PUT' || wire.method === 'PATCH';

    const lines: string[] = ['// 需先引入依赖：com.squareup.okhttp3:okhttp:4.12.0'];
    lines.push('import okhttp3.*;');
    if (usesFile) lines.push('import java.io.File;');
    lines.push('import java.io.IOException;');
    lines.push('import java.util.concurrent.TimeUnit;');
    lines.push('', 'public class Main {', '  public static void main(String[] args) throws IOException {');

    lines.push('    OkHttpClient client = new OkHttpClient.Builder()');
    lines.push(`        .connectTimeout(${timeoutMsOf(wire)}, TimeUnit.MILLISECONDS)`);
    lines.push(`        .readTimeout(${timeoutMsOf(wire)}, TimeUnit.MILLISECONDS)`);
    lines.push(`        .callTimeout(${timeoutMsOf(wire)}, TimeUnit.MILLISECONDS)`);
    lines.push(`        .followRedirects(${followsRedirects(wire) ? 'true' : 'false'})`);
    lines.push('        .build();', '');

    let bodyVar = 'null';
    if (body.kind === 'text') {
      const mediaType = contentType ?? 'text/plain; charset=utf-8';
      lines.push(`    RequestBody body = RequestBody.create(MediaType.parse(${javaString(mediaType)}), ${javaString(body.text)});`, '');
      bodyVar = 'body';
    } else if (body.kind === 'binary') {
      const mediaType = contentType ?? 'application/octet-stream';
      lines.push(
        `    RequestBody body = RequestBody.create(MediaType.parse(${javaString(mediaType)}), new File(${javaString(body.fileName || 'file')}));`,
        '',
      );
      bodyVar = 'body';
    } else if (body.kind === 'formdata') {
      lines.push('    RequestBody body = new MultipartBody.Builder()');
      lines.push('        .setType(MultipartBody.FORM)');
      for (const entry of body.entries) {
        if (entry.kind === 'text') {
          lines.push(`        .addFormDataPart(${javaString(entry.key)}, ${javaString(entry.value)})`);
        } else {
          lines.push(
            `        .addFormDataPart(${javaString(entry.key)}, ${javaString(entry.fileName || 'file')}, RequestBody.create(MediaType.parse(${javaString(entry.mimeType || 'application/octet-stream')}), new File(${javaString(entry.fileName || 'file')})))`,
          );
        }
      }
      lines.push('        .build();', '');
      bodyVar = 'body';
    } else if (methodNeedsBody) {
      lines.push('    RequestBody body = RequestBody.create(null, new byte[0]);', '');
      bodyVar = 'body';
    }

    lines.push('    Request.Builder builder = new Request.Builder()');
    lines.push(`        .url(${javaString(wire.url)})`);
    lines.push(`        .method(${javaString(wire.method)}, ${bodyVar});`);
    for (const [key, value] of wire.headers) {
      lines.push(`    builder.header(${javaString(key)}, ${javaString(value)});`);
    }
    if (basicAuth) {
      lines.push(
        `    builder.header("Authorization", Credentials.basic(${javaString(basicAuth.username)}, ${javaString(basicAuth.password)}));`,
      );
    }
    lines.push('    Request request = builder.build();', '');
    lines.push('    try (Response response = client.newCall(request).execute()) {');
    lines.push('      System.out.println(response.code());');
    lines.push('      System.out.println(response.body() != null ? response.body().string() : "");');
    lines.push('    }');
    lines.push('  }', '}');
    return lines.join('\n');
  },
};

const javaApacheGenerator: CodeGenerator = {
  id: 'java-apache',
  label: 'Apache HttpClient',
  language: 'Java (Apache HttpClient 5)',
  group: 'java',
  highlight: 'java',
  generate(ctx): string {
    const req = resolveVisibleRequest(ctx);
    const { wire, basicAuth } = req;
    const body = wire.body;
    const usesMultipart = body.kind === 'formdata';
    const usesFile = body.kind === 'binary' || usesMultipart;
    const contentType = headerValue(wire, 'Content-Type');

    const lines: string[] = ['// 需先引入依赖：org.apache.httpcomponents.client5:httpclient5:5.3.1'];
    lines.push('import org.apache.hc.client5.http.classic.methods.HttpUriRequestBase;');
    lines.push('import org.apache.hc.client5.http.config.RequestConfig;');
    if (usesMultipart) lines.push('import org.apache.hc.client5.http.entity.mime.MultipartEntityBuilder;');
    lines.push('import org.apache.hc.client5.http.impl.classic.CloseableHttpClient;');
    lines.push('import org.apache.hc.client5.http.impl.classic.CloseableHttpResponse;');
    lines.push('import org.apache.hc.client5.http.impl.classic.HttpClients;');
    lines.push('import org.apache.hc.core5.http.ContentType;');
    lines.push('import org.apache.hc.core5.http.HttpEntity;');
    lines.push('import org.apache.hc.core5.http.io.entity.EntityUtils;');
    if (body.kind === 'binary') lines.push('import org.apache.hc.core5.http.io.entity.FileEntity;');
    if (body.kind === 'text') lines.push('import org.apache.hc.core5.http.io.entity.StringEntity;');
    lines.push('import org.apache.hc.core5.util.Timeout;');
    if (usesFile) lines.push('import java.io.File;');
    lines.push('import java.net.URI;');
    lines.push('import java.nio.charset.StandardCharsets;');
    if (basicAuth) lines.push('import java.util.Base64;');
    lines.push('', 'public class Main {', '  public static void main(String[] args) throws Exception {');
    lines.push('    try (CloseableHttpClient client = HttpClients.custom()');
    lines.push('        .setDefaultRequestConfig(RequestConfig.custom()');
    lines.push(`            .setConnectionRequestTimeout(Timeout.ofMilliseconds(${timeoutMsOf(wire)}))`);
    lines.push(`            .setResponseTimeout(Timeout.ofMilliseconds(${timeoutMsOf(wire)}))`);
    lines.push(`            .setRedirectsEnabled(${followsRedirects(wire) ? 'true' : 'false'})`);
    lines.push('            .build())');
    lines.push('        .build()) {');
    lines.push(`      HttpUriRequestBase request = new HttpUriRequestBase(${javaString(wire.method)}, URI.create(${javaString(wire.url)}));`);
    for (const [key, value] of wire.headers) {
      lines.push(`      request.setHeader(${javaString(key)}, ${javaString(value)});`);
    }
    if (basicAuth) {
      lines.push(
        `      request.setHeader("Authorization", "Basic " + Base64.getEncoder().encodeToString(${javaString(`${basicAuth.username}:${basicAuth.password}`)}.getBytes(StandardCharsets.UTF_8)));`,
      );
    }
    if (body.kind === 'text') {
      const rawType = contentType ?? 'text/plain; charset=utf-8';
      lines.push(`      request.setEntity(new StringEntity(${javaString(body.text)}, ContentType.parse(${javaString(rawType)})));`);
    } else if (body.kind === 'binary') {
      const rawType = contentType ?? 'application/octet-stream';
      lines.push(
        `      request.setEntity(new FileEntity(new File(${javaString(body.fileName || 'file')}), ContentType.parse(${javaString(rawType)})));`,
      );
    } else if (body.kind === 'formdata') {
      lines.push('      MultipartEntityBuilder multipart = MultipartEntityBuilder.create();');
      for (const entry of body.entries) {
        if (entry.kind === 'text') {
          lines.push(
            `      multipart.addTextBody(${javaString(entry.key)}, ${javaString(entry.value)}, ContentType.create("text/plain", StandardCharsets.UTF_8));`,
          );
        } else {
          lines.push(
            `      multipart.addBinaryBody(${javaString(entry.key)}, new File(${javaString(entry.fileName || 'file')}), ContentType.parse(${javaString(entry.mimeType || 'application/octet-stream')}), ${javaString(entry.fileName || 'file')});`,
          );
        }
      }
      lines.push('      request.setEntity(multipart.build());');
    }
    lines.push('      try (CloseableHttpResponse response = client.execute(request)) {');
    lines.push('        System.out.println(response.getCode());');
    lines.push('        HttpEntity responseEntity = response.getEntity();');
    lines.push('        if (responseEntity != null) {');
    lines.push('          System.out.println(EntityUtils.toString(responseEntity, StandardCharsets.UTF_8));');
    lines.push('        }');
    lines.push('      }');
    lines.push('    }');
    lines.push('  }', '}');
    return lines.join('\n');
  },
};

export const javaGenerators: CodeGenerator[] = [
  javaHttpClientGenerator,
  javaOkHttpGenerator,
  javaApacheGenerator,
];
