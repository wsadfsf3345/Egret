import { useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import clsx from 'clsx';
import { buildEditorExtensions, type EditorLanguage } from '../lib/editorExtensions';
import { buildEgretCodeMirrorTheme } from '../lib/editorTheme';
import { resolveThemePalette } from '../lib/theme';
import type { JsonKeyHint } from '../lib/jsonCompletion';
import { useAppStore } from '../store/useAppStore';
import { useEffectiveAppearance, useEffectiveTheme } from '../store/selectors';

export interface CodeEditorProps {
  value: string;
  language: EditorLanguage;
  onChange?: (value: string) => void;
  readOnly?: boolean;
  /** JSON only: enable parse-error diagnostics. */
  lint?: boolean;
  /** JSON only: stable getter returning hints for autocomplete. */
  getJsonHints?: () => JsonKeyHint[];
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  ariaLabel?: string;
}

export function CodeEditor({
  value,
  language,
  onChange,
  readOnly = false,
  lint = false,
  getJsonHints,
  placeholder,
  className,
  autoFocus,
  ariaLabel,
}: CodeEditorProps) {
  const wordWrap = useAppStore((state) => state.wordWrap);
  const theme = useEffectiveTheme();
  const appearance = useEffectiveAppearance();
  const extensions = useMemo(
    () => buildEditorExtensions(language, { readOnly, lint, getJsonHints, wordWrap }),
    [language, readOnly, lint, getJsonHints, wordWrap],
  );
  const cmTheme = useMemo(
    () =>
      buildEgretCodeMirrorTheme(resolveThemePalette(theme), {
        fontFamily: appearance.monoFontStack,
        fontSize: appearance.editorFontSize,
      }),
    [theme, appearance.monoFontStack, appearance.editorFontSize],
  );

  return (
    <div className={clsx('code-editor-host', className)} data-language={language}>
      <CodeMirror
        value={value}
        height="100%"
        theme={cmTheme}
        extensions={extensions}
        onChange={onChange}
        editable={!readOnly}
        readOnly={readOnly}
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-label={ariaLabel}
        basicSetup={{
          lineNumbers: true,
          foldGutter: true,
          highlightActiveLine: !readOnly,
          highlightActiveLineGutter: !readOnly,
          highlightSelectionMatches: false,
          autocompletion: false,
          closeBrackets: !readOnly,
          bracketMatching: true,
          indentOnInput: true,
          tabSize: 2,
          searchKeymap: true,
          foldKeymap: true,
          lintKeymap: true,
        }}
      />
    </div>
  );
}

export interface ReadonlyCodeProps {
  value: string;
  language: EditorLanguage;
  className?: string;
  ariaLabel?: string;
  /** JSON only: fold long sections. */
  fold?: boolean;
}

/** Read-only CodeMirror viewer used for responses, generated code and docs source. */
export function ReadonlyCode({ value, language, className, ariaLabel, fold = true }: ReadonlyCodeProps) {
  const wordWrap = useAppStore((state) => state.wordWrap);
  const theme = useEffectiveTheme();
  const appearance = useEffectiveAppearance();
  const extensions = useMemo(
    () => buildEditorExtensions(language, { readOnly: true, wordWrap }),
    [language, wordWrap],
  );
  const cmTheme = useMemo(
    () =>
      buildEgretCodeMirrorTheme(resolveThemePalette(theme), {
        fontFamily: appearance.monoFontStack,
        fontSize: appearance.editorFontSize,
      }),
    [theme, appearance.monoFontStack, appearance.editorFontSize],
  );
  return (
    <div className={clsx('code-editor-host', className)} data-language={language}>
      <CodeMirror
        value={value}
        height="100%"
        theme={cmTheme}
        extensions={extensions}
        editable={false}
        readOnly
        basicSetup={{
          lineNumbers: true,
          foldGutter: fold,
          highlightActiveLine: false,
          highlightActiveLineGutter: false,
          highlightSelectionMatches: false,
          autocompletion: false,
          closeBrackets: false,
          bracketMatching: true,
          indentOnInput: false,
          searchKeymap: true,
          foldKeymap: true,
        }}
        aria-label={ariaLabel}
      />
    </div>
  );
}
