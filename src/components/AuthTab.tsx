import { useState } from 'react';
import clsx from 'clsx';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, ShieldOff } from 'lucide-react';
import type { ApiRequest, AuthConfig, AuthType } from '../types';
import { useAppStore } from '../store/useAppStore';
import { DismissibleHint } from './DismissibleHint';
import { Select } from './Select';

const AUTH_HINT_KEY = 'request-editor.auth';

const AUTH_OPTIONS: { value: AuthType; label: string; icon: typeof ShieldOff }[] = [
  { value: 'none', label: '无认证', icon: ShieldOff },
  { value: 'bearer', label: 'Bearer Token', icon: ShieldCheck },
  { value: 'basic', label: 'Basic Auth', icon: Lock },
  { value: 'apikey', label: 'API Key', icon: KeyRound },
];

export function AuthTab({ request, requestId }: { request: ApiRequest; requestId: string }) {
  const setRequestAuth = useAppStore((state) => state.setRequestAuth);
  const auth = request.auth;
  const [showPassword, setShowPassword] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);

  const update = (patch: Partial<AuthConfig>) => setRequestAuth(requestId, { ...auth, ...patch });

  return (
    <div className="tab-pane scroll-pane auth-tab">
      <DismissibleHint hintKey={AUTH_HINT_KEY}>
        认证助手会在发送前自动生成请求头或查询参数，支持在字段中使用 <code>{'{{变量}}'}</code>。显式设置的同名请求头优先级更高。
      </DismissibleHint>

      <div className="auth-type-row">
        {AUTH_OPTIONS.map((option) => {
          const Icon = option.icon;
          return (
            <button
              key={option.value}
              type="button"
              className={clsx('auth-type-btn', auth.type === option.value && 'active')}
              onClick={() => update({ type: option.value })}
            >
              <Icon size={13} />
              {option.label}
            </button>
          );
        })}
      </div>

      {auth.type === 'none' && (
        <div className="auth-empty">
          <ShieldOff size={24} strokeWidth={1.4} />
          <div>当前请求不启用认证助手</div>
          <span>你仍然可以在「请求头」中手动添加 Authorization 或其他认证字段。</span>
        </div>
      )}

      {auth.type === 'bearer' && (
        <div className="auth-panel">
          <label className="field">
            <span className="field-label">Token</span>
            <input
              className="text-input mono"
              value={auth.bearerToken}
              placeholder="{{apiToken}} 或直接输入 Bearer Token"
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => update({ bearerToken: event.target.value })}
            />
          </label>
          <div className="auth-preview">
            发送时添加请求头：<code>Authorization: Bearer &lt;token&gt;</code>
          </div>
        </div>
      )}

      {auth.type === 'basic' && (
        <div className="auth-panel">
          <div className="form-grid two-cols">
            <label className="field">
              <span className="field-label">用户名</span>
              <input
                className="text-input mono"
                value={auth.basicUsername}
                placeholder="username 或 {{username}}"
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => update({ basicUsername: event.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">密码</span>
              <span className="input-with-action">
                <input
                  className="text-input mono"
                  type={showPassword ? 'text' : 'password'}
                  value={auth.basicPassword}
                  placeholder="password 或 {{password}}"
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(event) => update({ basicPassword: event.target.value })}
                />
                <button type="button" className="input-action" onClick={() => setShowPassword((value) => !value)} title={showPassword ? '隐藏密码' : '显示密码'}>
                  {showPassword ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
              </span>
            </label>
          </div>
          <div className="auth-preview">
            发送时添加请求头：<code>Authorization: Basic &lt;base64(username:password)&gt;</code>
          </div>
        </div>
      )}

      {auth.type === 'apikey' && (
        <div className="auth-panel">
          <div className="form-grid two-cols">
            <label className="field">
              <span className="field-label">Key 名称</span>
              <input
                className="text-input mono"
                value={auth.apiKeyKey}
                placeholder="X-API-Key"
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => update({ apiKeyKey: event.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">Key 值</span>
              <span className="input-with-action">
                <input
                  className="text-input mono"
                  type={showApiKey ? 'text' : 'password'}
                  value={auth.apiKeyValue}
                  placeholder="{{apiKey}} 或直接输入"
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(event) => update({ apiKeyValue: event.target.value })}
                />
                <button type="button" className="input-action" onClick={() => setShowApiKey((value) => !value)} title={showApiKey ? '隐藏值' : '显示值'}>
                  {showApiKey ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
              </span>
            </label>
            <label className="field">
              <span className="field-label">添加到</span>
              <Select value={auth.apiKeyIn} onChange={(event) => update({ apiKeyIn: event.target.value as 'header' | 'query' })} wrapperClassName="select-block">
                <option value="header">请求头 Header</option>
                <option value="query">查询参数 Query</option>
              </Select>
            </label>
          </div>
          <div className="auth-preview">
            {auth.apiKeyIn === 'header' ? (
              <>
                发送时添加请求头：<code>{auth.apiKeyKey || 'X-API-Key'}: &lt;value&gt;</code>
              </>
            ) : (
              <>
                发送时在 URL 末尾追加查询参数：<code>{auth.apiKeyKey || 'X-API-Key'}=&lt;value&gt;</code>（同名 Query 参数会被替换）
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
