import { useMemo, useState } from 'react';
import { Eraser, Regex, Sparkles } from 'lucide-react';
import { REGEX_FLAGS, testRegex, type RegexFlag } from '../lib/tools';
import { Modal } from './Modal';

const SAMPLE_PATTERN = '(egret|studio)-(\\d+)';
const SAMPLE_TEXT = `Egret-7 released
STUDIO-22 build
contact: dev@egret.dev`;

export function RegexToolDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [pattern, setPattern] = useState('');
  const [flags, setFlags] = useState<RegexFlag[]>(['g']);
  const [text, setText] = useState('');

  const result = useMemo(() => (pattern === '' ? null : testRegex(pattern, flags, text)), [pattern, flags, text]);
  const groupCount = result?.ok
    ? result.matches.reduce((max, match) => Math.max(max, match.groups.length), 0)
    : 0;

  const toggleFlag = (flag: RegexFlag) => {
    setFlags((previous) => (previous.includes(flag) ? previous.filter((item) => item !== flag) : [...previous, flag]));
  };

  const handleClear = () => {
    setPattern('');
    setText('');
    setFlags(['g']);
  };

  const handleSample = () => {
    setPattern(SAMPLE_PATTERN);
    setFlags(['g', 'i']);
    setText(SAMPLE_TEXT);
  };

  return (
    <Modal
      open={open}
      title="正则测试"
      subtitle="JavaScript 正则表达式实时匹配 · 支持标志、捕获组与命名分组"
      icon={<Regex size={15} />}
      onClose={onClose}
      width={940}
      height="min(700px, calc(100vh - 64px))"
      className="tool-dialog regex-tool-dialog"
      footer={
        <>
          <span className="modal-footer-hint">
            匹配引擎与浏览器 JavaScript RegExp 一致；零长度匹配会自动前移避免死循环。
          </span>
          <div className="toolbar-spacer" />
          <button type="button" className="btn" onClick={onClose}>
            关闭
          </button>
        </>
      }
    >
      <div className="regex-pattern-row">
        <span className="regex-delimiter" aria-hidden="true">
          /
        </span>
        <input
          className="text-input regex-pattern-input"
          data-regex-pattern
          value={pattern}
          spellCheck={false}
          placeholder="输入正则表达式，例如 (egret|studio)-(\d+)"
          aria-label="正则表达式"
          onChange={(event) => setPattern(event.target.value)}
        />
        <span className="regex-delimiter" aria-hidden="true">
          /
        </span>
        <div className="regex-flags" role="group" aria-label="正则标志">
          {REGEX_FLAGS.map((flag) => (
            <button
              key={flag}
              type="button"
              className={`regex-flag-chip ${flags.includes(flag) ? 'active' : ''}`}
              data-regex-flag={flag}
              aria-pressed={flags.includes(flag)}
              title={
                flag === 'g'
                  ? '全局匹配：查找全部匹配结果'
                  : flag === 'i'
                    ? '忽略大小写'
                    : flag === 'm'
                      ? '多行模式：^ 与 $ 匹配每一行'
                      : '单行模式：. 匹配换行符'
              }
              onClick={() => toggleFlag(flag)}
            >
              {flag}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-sm" data-regex-sample onClick={handleSample} title="填入示例正则与测试文本">
          <Sparkles size={12} /> 填入示例
        </button>
        <button type="button" className="btn btn-sm btn-ghost" data-regex-clear onClick={handleClear}>
          <Eraser size={12} /> 清空
        </button>
      </div>

      {result && !result.ok && (
        <div className="tool-error regex-error" role="alert" data-regex-error>
          {result.error}
        </div>
      )}

      <div className="regex-workbench">
        <section className="regex-pane">
          <div className="regex-pane-head">
            <span>测试文本</span>
            <span className="tool-count">{text.length.toLocaleString()} 字符</span>
          </div>
          <div className="regex-pane-body">
            <textarea
              className="json-textarea regex-textarea"
              data-regex-text
              value={text}
              spellCheck={false}
              placeholder="输入要匹配的文本…"
              aria-label="正则测试文本"
              onChange={(event) => setText(event.target.value)}
            />
            <div className="regex-preview-block">
              <div className="regex-subhead">高亮预览</div>
              <div className="regex-preview" data-regex-preview>
                {result?.ok && text !== '' ? (
                  result.segments.map((segment, index) =>
                    segment.matchIndex === null ? (
                      <span key={index}>{segment.text}</span>
                    ) : segment.text === '' ? (
                      <mark key={index} className="regex-zero-mark" title="零长度匹配" />
                    ) : (
                      <mark key={index} data-regex-highlight={segment.matchIndex}>
                        {segment.text}
                      </mark>
                    ),
                  )
                ) : (
                  <span className="regex-preview-placeholder">
                    {result?.ok ? '输入测试文本后显示高亮片段' : '输入有效的正则表达式后显示高亮片段'}
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="regex-pane regex-results-pane">
          <div className="regex-summary" data-regex-summary>
            <span>
              {result === null
                ? '等待输入正则表达式'
                : result.ok
                  ? `${result.matches.length} 处匹配${result.truncated ? '（仅显示前 500 条）' : ''}`
                  : '正则表达式有误'}
            </span>
            {result?.ok && (
              <span>
                {groupCount > 0 ? `${groupCount} 个捕获组` : '无捕获组'} · /{pattern}/{result.flagString}
              </span>
            )}
          </div>
          <div className="regex-matches" data-regex-matches>
            {result === null && (
              <div className="tool-empty">
                <div className="tool-empty-title">输入正则表达式开始测试</div>
                <div className="tool-empty-hint">支持 g / i / m / s 标志、捕获组与命名分组，结果会实时更新。</div>
              </div>
            )}
            {result && !result.ok && (
              <div className="tool-empty">
                <div className="tool-empty-title">无法测试</div>
                <div className="tool-empty-hint">请修正上方的正则表达式后重试。</div>
              </div>
            )}
            {result?.ok && result.matches.length === 0 && (
              <div className="tool-empty">
                <div className="tool-empty-title">没有匹配到内容</div>
                <div className="tool-empty-hint">检查测试文本或调整正则表达式与标志。</div>
              </div>
            )}
            {result?.ok &&
              result.matches.map((match, index) => (
                <div key={`${match.index}-${index}`} className="regex-match" data-regex-match data-match-index={index}>
                  <div className="regex-match-head">
                    <span className="regex-match-index">#{index + 1}</span>
                    <span>
                      索引 {match.index}–{match.end}
                    </span>
                    <span>长度 {match.text.length}</span>
                  </div>
                  <div className="regex-match-text">{match.text === '' ? '（空匹配）' : match.text}</div>
                  {(match.groups.length > 0 || Object.keys(match.namedGroups).length > 0) && (
                    <div className="regex-groups">
                      {Object.entries(match.namedGroups).map(([name, value]) => (
                        <span key={`named-${name}`} className="regex-group-chip named">
                          {name} = {value === '' ? '（空）' : value}
                        </span>
                      ))}
                      {match.groups.map((group, groupIndex) => (
                        <span key={`group-${groupIndex}`} className="regex-group-chip">
                          组 {groupIndex + 1} = {group === '' ? '（空）' : group}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
          </div>
        </section>
      </div>
    </Modal>
  );
}
