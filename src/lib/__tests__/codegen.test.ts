import { describe, expect, it } from 'vitest';
import {
  CODEGEN_GROUPS,
  codeGenerators,
  getCodeGenerator,
  generatorsInGroup,
  type CodeGenerator,
  type CodegenContext,
} from '../codegen';
import {
  createRequest,
  createWorkspace,
  emptyAuth,
  emptyBody,
  makeKeyValue,
} from '../defaults';
import type { ApiRequest, Workspace } from '../../types';

function testWorkspace(): Workspace {
  const ws = createWorkspace('代码生成测试', '');
  return {
    ...ws,
    environments: [
      {
        id: 'env-1',
        name: '测试环境',
        variables: [
          { id: 'v1', key: 'baseUrl', value: 'https://api.example.com', enabled: true },
          { id: 'v2', key: 'token', value: 'secret-token', enabled: true, secret: true },
          { id: 'v3', key: 'username', value: 'alice', enabled: true },
          { id: 'v4', key: 'password', value: 'p@ss:word', enabled: true, secret: true },
        ],
      },
    ],
    activeEnvironmentId: 'env-1',
  };
}

function request(overrides: Partial<ApiRequest> = {}): ApiRequest {
  return createRequest({
    name: '测试请求',
    method: 'GET',
    url: '{{baseUrl}}/todos/1',
    headers: [makeKeyValue({ key: 'Accept', value: 'application/json' })],
    ...overrides,
  });
}

function generate(generator: CodeGenerator, req: ApiRequest, extra: Partial<CodegenContext> = {}): string {
  return generator.generate({
    request: req,
    workspace: testWorkspace(),
    resolveVariables: true,
    ...extra,
  });
}

const byId = (id: string) => getCodeGenerator(id);

describe('代码生成器注册表', () => {
  it('按 C / Node.js / Java / JavaScript / Python 分组注册常用库', () => {
    expect(CODEGEN_GROUPS.map((group) => group.label)).toEqual([
      'cURL',
      'C',
      'Node.js',
      'Java',
      'JavaScript',
      'Python',
    ]);
    expect(codeGenerators.map((generator) => generator.id)).toEqual([
      'curl',
      'c-libcurl',
      'node-fetch',
      'node-axios',
      'node-http',
      'java-httpclient',
      'java-okhttp',
      'java-apache',
      'js-fetch',
      'js-axios',
      'js-jquery',
      'python-requests',
      'python-httpx',
      'python-urllib',
    ]);
    expect(generatorsInGroup('node').map((generator) => generator.label)).toEqual(['fetch', 'axios', 'http/https']);
    expect(generatorsInGroup('java').map((generator) => generator.label)).toEqual([
      'HttpClient',
      'OkHttp',
      'Apache HttpClient',
    ]);
    expect(generatorsInGroup('javascript').map((generator) => generator.label)).toEqual(['fetch', 'Axios', 'jQuery']);
    expect(generatorsInGroup('python').map((generator) => generator.label)).toEqual([
      'requests',
      'httpx',
      'urllib.request',
    ]);
    expect(getCodeGenerator('missing').id).toBe('curl');
  });
});

describe('GET 请求与变量解析', () => {
  it('所有生成器使用解析后的 URL、方法、请求头与超时配置', () => {
    const ws = testWorkspace();
    const req = request({
      headers: [
        makeKeyValue({ key: 'Accept', value: 'application/json' }),
        makeKeyValue({ key: 'X-Note', value: "it's ok" }),
      ],
    });
    const expectations: Record<string, string[]> = {
      curl: ['curl --request GET', "https://api.example.com/todos/1"],
      'c-libcurl': [
        'CURLOPT_URL, "https://api.example.com/todos/1"',
        'CURLOPT_CUSTOMREQUEST, "GET"',
        'curl_slist_append(headers, "Accept: application/json")',
      ],
      'node-fetch': [
        'await fetch("https://api.example.com/todos/1"',
        'method: "GET"',
        '"Accept": "application/json"',
      ],
      'node-axios': ['axios.request({', 'url: "https://api.example.com/todos/1"', 'validateStatus: () => true'],
      'node-http': ['const response = await send("https://api.example.com/todos/1", "GET")'],
      'java-httpclient': [
        'URI.create("https://api.example.com/todos/1")',
        '.method("GET", HttpRequest.BodyPublishers.noBody())',
        'builder.header("Accept", "application/json")',
      ],
      'java-okhttp': [
        '.url("https://api.example.com/todos/1")',
        '.method("GET", null)',
        'builder.header("Accept", "application/json")',
      ],
      'java-apache': [
        'new HttpUriRequestBase("GET", URI.create("https://api.example.com/todos/1"))',
        'request.setHeader("Accept", "application/json")',
      ],
      'js-fetch': ['await fetch("https://api.example.com/todos/1"', 'method: "GET"', 'const response = await fetch'],
      'js-axios': ['axios.request({', 'url: "https://api.example.com/todos/1"'],
      'js-jquery': ['$.ajax(settings)', 'url: "https://api.example.com/todos/1"', 'method: "GET"'],
      'python-requests': ['requests.request(', '"GET"', '"https://api.example.com/todos/1"'],
      'python-httpx': ['httpx.Client(follow_redirects=True)', 'client.request('],
      'python-urllib': [
        'urllib.request.Request(url, headers=headers, method="GET")',
        'urllib.request.urlopen(request)',
      ],
    };
    for (const generator of codeGenerators) {
      const code = generator.generate({ request: req, workspace: ws, resolveVariables: true });
      expect(code, generator.id).toContain(expectations[generator.id][0]);
      for (const token of expectations[generator.id]) {
        expect(code, `${generator.id} 应包含 ${token}`).toContain(token);
      }
    }
  });

  it('仅生成代码片段，不包含依赖导入、入口函数、注释或输出语句', () => {
    const req = request({
      method: 'POST',
      url: '{{baseUrl}}/posts',
      auth: { ...emptyAuth(), type: 'bearer', bearerToken: '{{token}}' },
      body: { ...emptyBody(), type: 'text', raw: 'hi' },
    });
    for (const generator of codeGenerators) {
      const code = generator.generate({ request: req, workspace: testWorkspace(), resolveVariables: true });
      expect(code, generator.id).not.toMatch(/^\s*import\s/m);
      expect(code, generator.id).not.toMatch(/^\s*#include\b/m);
      expect(code, generator.id).not.toMatch(/^\s*\/\//m);
      expect(code, generator.id).not.toMatch(/^\s*#(?!include)\s/m);
      expect(code, generator.id).not.toContain('int main(');
      expect(code, generator.id).not.toContain('public class Main');
      expect(code, generator.id).not.toContain('public static void main');
      expect(code, generator.id).not.toContain('async function main');
      expect(code, generator.id).not.toContain('main().catch');
      expect(code, generator.id).not.toContain('console.log');
      expect(code, generator.id).not.toContain('print(');
    }
  });

  it('关闭变量解析后保留 {{变量}} 占位符', () => {
    const req = request();
    for (const generator of codeGenerators) {
      const code = generator.generate({ request: req, workspace: testWorkspace(), resolveVariables: false });
      expect(code, generator.id).toContain('{{baseUrl}}/todos/1');
    }
    expect(generate(byId('c-libcurl'), req, { resolveVariables: false })).toContain(
      'CURLOPT_URL, "{{baseUrl}}/todos/1"',
    );
  });
});

describe('JSON 请求体与认证头', () => {
  const ws = testWorkspace();
  const req = request({
    method: 'POST',
    url: '{{baseUrl}}/posts',
    headers: [makeKeyValue({ key: 'X-Note', value: "it's ok" })],
    auth: { ...emptyAuth(), type: 'bearer', bearerToken: '{{token}}' },
    body: { ...emptyBody(), type: 'json', raw: '{"a":1,"text":"你好"}' },
  });

  it('生成方法、Content-Type、Bearer 头与 JSON 文本', () => {
    const expectations: Record<string, string[]> = {
      curl: ['--request POST', "Authorization: Bearer secret-token", 'Content-Type: application/json', '--data-raw'],
      'c-libcurl': [
        'CURLOPT_CUSTOMREQUEST, "POST"',
        'headers = curl_slist_append(headers, "Authorization: Bearer secret-token")',
        'curl_slist_append(headers, "X-Note: it\'s ok")',
        'const char *payload = "{\\"a\\":1,\\"text\\":\\"你好\\"}";',
        'CURLOPT_POSTFIELDS',
      ],
      'node-fetch': [
        'method: "POST"',
        '"Authorization": "Bearer secret-token"',
        'const body = "{\\"a\\":1,\\"text\\":\\"你好\\"}";',
      ],
      'node-axios': ['method: "POST"', 'data: "{\\"a\\":1,\\"text\\":\\"你好\\"}"'],
      'node-http': ['"Authorization": "Bearer secret-token"', 'const body = "{\\"a\\":1,\\"text\\":\\"你好\\"}"', ', body)'],
      'java-httpclient': [
        '.method("POST", HttpRequest.BodyPublishers.ofString("{'
          + '\\"a\\":1,\\"text\\":\\"你好\\"}", StandardCharsets.UTF_8))',
        'builder.header("Authorization", "Bearer secret-token")',
      ],
      'java-okhttp': [
        'RequestBody.create(MediaType.parse("application/json"), "{\\"a\\":1,\\"text\\":\\"你好\\"}")',
        'builder.header("Authorization", "Bearer secret-token")',
      ],
      'java-apache': [
        'new StringEntity("{\\"a\\":1,\\"text\\":\\"你好\\"}", ContentType.parse("application/json"))',
        'request.setHeader("Authorization", "Bearer secret-token")',
      ],
      'js-fetch': ['"Authorization": "Bearer secret-token"', 'const body = "{\\"a\\":1,\\"text\\":\\"你好\\"}";'],
      'js-axios': ['data: body,', 'const body = "{\\"a\\":1,\\"text\\":\\"你好\\"}";'],
      'js-jquery': ['"Authorization": "Bearer secret-token"', 'data: body,'],
      'python-requests': [
        '"Authorization": "Bearer secret-token"',
        'data = "{\\"a\\":1,\\"text\\":\\"你好\\"}"',
      ],
      'python-httpx': ['"Authorization": "Bearer secret-token"', 'content = "{\\"a\\":1,\\"text\\":\\"你好\\"}"'],
      'python-urllib': [
        '"Authorization": "Bearer secret-token"',
        'data = "{\\"a\\":1,\\"text\\":\\"你好\\"}".encode("utf-8")',
      ],
    };
    for (const generator of codeGenerators) {
      const code = generator.generate({ request: req, workspace: ws, resolveVariables: true });
      for (const token of expectations[generator.id]) {
        expect(code, `${generator.id} 应包含 ${token}`).toContain(token);
      }
    }
  });

  it('分享脱敏模式遮蔽字面量认证信息', () => {
    for (const generator of codeGenerators) {
      const code = generator.generate({ request: req, workspace: ws, resolveVariables: true, maskSecrets: true });
      expect(code, generator.id).not.toContain('secret-token');
      expect(code, generator.id).toContain('Bearer ••••••••');
    }
  });
});

describe('Basic Auth', () => {
  const ws = testWorkspace();
  const unresolved = request({
    method: 'GET',
    url: '{{baseUrl}}/me',
    auth: { ...emptyAuth(), type: 'basic', basicUsername: '{{username}}', basicPassword: '{{password}}' },
  });

  it('未解析变量时按各语言库的认证方式保留用户名与密码', () => {
    const expectations: Record<string, string[]> = {
      curl: ["--user '{{username}}:{{password}}'"],
      'c-libcurl': ['CURLOPT_USERPWD, "{{username}}:{{password}}"'],
      'node-fetch': ['Buffer.from("{{username}}:{{password}}", "utf8").toString("base64")'],
      'node-axios': ['auth: { username: "{{username}}", password: "{{password}}" }'],
      'node-http': ['auth: "{{username}}:{{password}}"'],
      'java-httpclient': ['Base64.getEncoder().encodeToString("{{username}}:{{password}}".getBytes(StandardCharsets.UTF_8))'],
      'java-okhttp': ['Credentials.basic("{{username}}", "{{password}}")'],
      'java-apache': ['Base64.getEncoder().encodeToString("{{username}}:{{password}}".getBytes(StandardCharsets.UTF_8))'],
      'js-fetch': ['btoa("{{username}}:{{password}}")'],
      'js-axios': ['auth: { username: "{{username}}", password: "{{password}}" }'],
      'js-jquery': ['btoa("{{username}}:{{password}}")'],
      'python-requests': ['auth = ("{{username}}", "{{password}}")'],
      'python-httpx': ['auth = ("{{username}}", "{{password}}")'],
      'python-urllib': ['base64.b64encode("{{username}}:{{password}}".encode("utf-8"))'],
    };
    for (const generator of codeGenerators) {
      const code = generator.generate({ request: unresolved, workspace: ws, resolveVariables: false });
      for (const token of expectations[generator.id]) {
        expect(code, `${generator.id} 应包含 ${token}`).toContain(token);
      }
    }
  });

  it('解析变量后使用共享的 Authorization: Basic 头', () => {
    const code = generate(byId('python-requests'), unresolved);
    expect(code).toContain('"Authorization": "Basic YWxpY2U6cEBzczp3b3Jk"');
    expect(code).not.toContain('auth = (');
    expect(generate(byId('java-httpclient'), unresolved)).toContain('"Authorization", "Basic YWxpY2U6cEBzczp3b3Jk"');
  });
});

describe('form-data 与二进制请求体', () => {
  const ws = testWorkspace();
  const formReq = request({
    method: 'POST',
    url: `${'{{baseUrl}}'}/upload`,
    body: {
      ...emptyBody(),
      type: 'form-data',
      form: [
        makeKeyValue({ key: 'name', value: 'egret' }),
        makeKeyValue({ key: 'avatar', value: '', kind: 'file', fileName: 'a.png', mimeType: 'image/png' }),
      ],
    },
  });
  const binaryReq = request({
    method: 'POST',
    url: '{{baseUrl}}/upload',
    body: {
      ...emptyBody(),
      type: 'binary',
      binary: { fileName: 'data.bin', mimeType: 'application/octet-stream', base64: 'AA==', size: 1 },
    },
  });

  it('form-data 文本字段与文件字段使用各库的 multipart API', () => {
    const expectations: Record<string, string[]> = {
      curl: ["--form 'name=egret'", "--form 'avatar=@a.png;type=image/png'"],
      'c-libcurl': [
        'curl_mime_init(curl)',
        'curl_mime_name(part, "name")',
        'curl_mime_data(part, "egret", CURL_ZERO_TERMINATED)',
        'curl_mime_filedata(part, "a.png")',
        'curl_mime_type(part, "image/png")',
      ],
      'node-fetch': [
        'const form = new FormData();',
        'form.append("name", "egret");',
        'readFileSync("a.png")',
        'form.append("avatar", new Blob([readFileSync("a.png")], { type: "image/png" }), "a.png");',
      ],
      'node-axios': ['form.getHeaders()', 'filename: "a.png", contentType: "image/png"'],
      'node-http': [
        'const addField = (name, value) =>',
        'addField("name", "egret");',
        'addFile("avatar", "a.png", "image/png", readFileSync("a.png"));',
        'headers["Content-Type"] = `multipart/form-data; boundary=${boundary}`;',
      ],
      'java-httpclient': [
        'String boundary = "----EgretBoundary" + System.currentTimeMillis();',
        'Content-Disposition: form-data; name=\\"avatar\\"; filename=\\"a.png\\"',
        'Files.readAllBytes(Path.of("a.png"))',
        'builder.header("Content-Type", "multipart/form-data; boundary=" + boundary);',
      ],
      'java-okhttp': [
        'new MultipartBody.Builder()',
        '.addFormDataPart("name", "egret")',
        '.addFormDataPart("avatar", "a.png", RequestBody.create(MediaType.parse("image/png"), new File("a.png")))',
      ],
      'java-apache': [
        'MultipartEntityBuilder.create()',
        'multipart.addTextBody("name", "egret", ContentType.create("text/plain", StandardCharsets.UTF_8));',
        'multipart.addBinaryBody("avatar", new File("a.png"), ContentType.parse("image/png"), "a.png");',
      ],
      'js-fetch': ['const form = new FormData();', 'form.append("name", "egret");', 'form.append("avatar", new Blob('],
      'js-axios': ['const form = new FormData();', 'data: body,'],
      'js-jquery': ['const form = new FormData();', 'processData: false,', 'contentType: false,'],
      'python-requests': [
        'files = [',
        '("name", (None, "egret")),',
        '("avatar", ("a.png", open("a.png", "rb"), "image/png")),',
        'files=files,',
      ],
      'python-httpx': ['files = [', '("avatar", ("a.png", open("a.png", "rb"), "image/png")),', 'files=files,'],
      'python-urllib': [
        'def add_field(parts, name, value):',
        'add_field(parts, "name", "egret")',
        'add_file(parts, "avatar", "a.png", "image/png", "a.png")',
        'headers["Content-Type"] = "multipart/form-data; boundary=" + boundary',
      ],
    };
    for (const generator of codeGenerators) {
      const code = generator.generate({ request: formReq, workspace: ws, resolveVariables: true });
      for (const token of expectations[generator.id]) {
        expect(code, `${generator.id} 应包含 ${token}`).toContain(token);
      }
    }
  });

  it('二进制文件请求体读取本地文件或构造 Blob', () => {
    const expectations: Record<string, string[]> = {
      curl: ["--data-binary '@data.bin'"],
      'c-libcurl': ['fopen("data.bin", "rb")', 'CURLOPT_POSTFIELDSIZE, file_size', 'CURLOPT_READDATA, file'],
      'node-fetch': ['const body = readFileSync("data.bin");', 'body,'],
      'node-axios': ['data: readFileSync("data.bin"),'],
      'node-http': ['const body = readFileSync("data.bin");', ', body)'],
      'java-httpclient': ['HttpRequest.BodyPublishers.ofFile(Path.of("data.bin"))'],
      'java-okhttp': ['RequestBody.create(MediaType.parse("application/octet-stream"), new File("data.bin"))'],
      'java-apache': ['new FileEntity(new File("data.bin"), ContentType.parse("application/octet-stream"))'],
      'js-fetch': ['const body = new Blob([fileContent], { type: "application/octet-stream" });'],
      'js-axios': ['const body = new Blob([fileContent]'],
      'js-jquery': ['processData: false,'],
      'python-requests': ['with open("data.bin", "rb") as file:', '    data = file.read()', '    data=data,'],
      'python-httpx': ['with open("data.bin", "rb") as file:', '    content = file.read()', '        content=content,'],
      'python-urllib': ['with open("data.bin", "rb") as file:', 'data = file.read()'],
    };
    for (const generator of codeGenerators) {
      const code = generator.generate({ request: binaryReq, workspace: ws, resolveVariables: true });
      for (const token of expectations[generator.id]) {
        expect(code, `${generator.id} 应包含 ${token}`).toContain(token);
      }
    }
  });
});

describe('请求体编码与网络配置', () => {
  const ws = testWorkspace();

  it('form-urlencoded 使用编码后的文本与自动 Content-Type', () => {
    const req = request({
      method: 'POST',
      url: '{{baseUrl}}/login',
      body: {
        ...emptyBody(),
        type: 'form-urlencoded',
        form: [
          makeKeyValue({ key: 'user', value: 'alice' }),
          makeKeyValue({ key: 'note', value: 'a b&c' }),
        ],
      },
    });
    const code = generate(byId('python-requests'), req);
    expect(code).toContain('data = "user=alice&note=a+b%26c"');
    expect(code).toContain('"Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"');
  });

  it('应用默认网络设置下省略超时与默认重定向配置', () => {
    const req = request();
    const expectations: Record<string, string[]> = {
      'c-libcurl': ['CURLOPT_FOLLOWLOCATION, 1L'],
      'node-fetch': ['const headers = {', 'const response = await fetch('],
      'node-axios': ['axios.request({'],
      'node-http': ['function send(target, method, payload) {'],
      'java-httpclient': ['HttpClient client = HttpClient.newBuilder()', '.followRedirects(HttpClient.Redirect.NORMAL)'],
      'java-okhttp': ['OkHttpClient client = new OkHttpClient();'],
      'java-apache': ['CloseableHttpClient client = HttpClients.createDefault();'],
      'js-fetch': ['const response = await fetch('],
      'js-axios': ['axios.request({'],
      'js-jquery': ['const settings = {'],
      'python-requests': ['requests.request('],
      'python-httpx': ['with httpx.Client(follow_redirects=True) as client:'],
      'python-urllib': ['with urllib.request.urlopen(request) as response:'],
    };
    const forbidden: Record<string, RegExp> = {
      'c-libcurl': /CURLOPT_TIMEOUT_MS/,
      'node-fetch': /AbortSignal\.timeout|redirect:/,
      'node-axios': /timeout:|maxRedirects:/,
      'node-http': /timeout:|followRedirects|const options = \{/,
      'java-httpclient': /connectTimeout|\.timeout\(Duration/,
      'java-okhttp': /connectTimeout|readTimeout|callTimeout|followRedirects/,
      'java-apache': /setConnectionRequestTimeout|setResponseTimeout|setRedirectsEnabled/,
      'js-fetch': /AbortSignal\.timeout|redirect:/,
      'js-axios': /timeout:/,
      'js-jquery': /timeout:/,
      'python-requests': /timeout=|allow_redirects=/,
      'python-httpx': /timeout=/,
      'python-urllib': /timeout=|class NoRedirect/,
    };
    for (const generator of codeGenerators) {
      if (generator.id === 'curl') continue;
      const code = generate(generator, req);
      for (const token of expectations[generator.id]) {
        expect(code, `${generator.id} 应包含 ${token}`).toContain(token);
      }
      expect(code, `${generator.id} 不应包含默认超时/重定向配置`).not.toMatch(forbidden[generator.id]);
      expect(code, `${generator.id} 应省略 timeout: 60000`).not.toContain('60000');
      expect(code, `${generator.id} 应省略 timeout=60`).not.toContain('timeout=60');
    }
  });

  it('自定义应用网络设置时生成显式超时与重定向配置', () => {
    const req = request();
    const customNetwork = { timeoutMs: 1500, followRedirects: false, maxResponseBytes: 8 * 1024 * 1024 };
    const expectations: Record<string, string[]> = {
      'c-libcurl': ['CURLOPT_TIMEOUT_MS, 1500L'],
      'node-fetch': ['redirect: "manual",', 'signal: AbortSignal.timeout(1500),'],
      'node-axios': ['timeout: 1500,', 'maxRedirects: 0,'],
      'node-http': ['timeout: 1500,'],
      'java-httpclient': ['.connectTimeout(Duration.ofMillis(1500))', '.timeout(Duration.ofMillis(1500))'],
      'java-okhttp': ['.connectTimeout(1500, TimeUnit.MILLISECONDS)', '.followRedirects(false)'],
      'java-apache': ['.setResponseTimeout(Timeout.ofMilliseconds(1500))', '.setRedirectsEnabled(false)'],
      'js-fetch': ['redirect: "manual",', 'signal: AbortSignal.timeout(1500),'],
      'js-axios': ['timeout: 1500,'],
      'js-jquery': ['timeout: 1500,'],
      'python-requests': ['timeout=1.5,', 'allow_redirects=False,'],
      'python-httpx': ['with httpx.Client(timeout=1.5) as client:'],
      'python-urllib': ['opener.open(request, timeout=1.5)'],
    };
    for (const generator of codeGenerators) {
      if (generator.id === 'curl') continue;
      const code = generator.generate({ request: req, workspace: ws, resolveVariables: true, network: customNetwork });
      for (const token of expectations[generator.id]) {
        expect(code, `${generator.id} 应包含 ${token}`).toContain(token);
      }
    }
  });

  it('工作区网络设置影响超时与重定向策略', () => {
    const custom: Workspace = {
      ...ws,
      settings: {
        ...ws.settings,
        network: {
          ...ws.settings.network,
          timeoutMs: 1500,
          followRedirects: false,
        },
      },
    };
    const req = request();
    const js = byId('js-fetch').generate({ request: req, workspace: custom, resolveVariables: true });
    expect(js).toContain('redirect: "manual"');
    expect(js).toContain('AbortSignal.timeout(1500)');
    const java = byId('java-httpclient').generate({ request: req, workspace: custom, resolveVariables: true });
    expect(java).toContain('Duration.ofMillis(1500)');
    expect(java).not.toContain('HttpClient.Redirect');
    const axios = byId('node-axios').generate({ request: req, workspace: custom, resolveVariables: true });
    expect(axios).toContain('maxRedirects: 0');
    expect(axios).toContain('timeout: 1500');
    const urllib = byId('python-urllib').generate({ request: req, workspace: custom, resolveVariables: true });
    expect(urllib).toContain('opener.open(request, timeout=1.5)');
    expect(urllib).toContain('class NoRedirect');
  });

  it('cString / Java 字符串转义控制字符与引号', () => {
    const req = request({
      method: 'POST',
      url: '{{baseUrl}}/echo',
      body: { ...emptyBody(), type: 'text', raw: 'line1\nline2 "quoted"' },
    });
    const c = generate(byId('c-libcurl'), req);
    expect(c).toContain('const char *payload = "line1\\nline2 \\"quoted\\"";');
    const java = generate(byId('java-httpclient'), req);
    expect(java).toContain('ofString("line1\\nline2 \\"quoted\\"", StandardCharsets.UTF_8)');
    const py = generate(byId('python-requests'), req);
    expect(py).toContain('data = "line1\\nline2 \\"quoted\\""');
  });
});
