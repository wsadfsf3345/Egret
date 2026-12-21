import { autocompletion } from '@codemirror/autocomplete';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { javascript } from '@codemirror/lang-javascript';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { xml } from '@codemirror/lang-xml';
import { StreamLanguage, type LanguageSupport } from '@codemirror/language';
import { c, java } from '@codemirror/legacy-modes/mode/clike';
import { python } from '@codemirror/legacy-modes/mode/python';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { linter, type Diagnostic } from '@codemirror/lint';
import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { createJsonCompletionSource, type JsonKeyHint } from './jsonCompletion';

export type EditorLanguage =
  | 'json'
  | 'xml'
  | 'html'
  | 'javascript'
  | 'css'
  | 'markdown'
  | 'shell'
  | 'c'
  | 'java'
  | 'python'
  | 'text';

export interface EditorExtensionOptions {
  readOnly?: boolean;
  /** JSON only: syntax linting (request body). */
  lint?: boolean;
  /** JSON only: hints supplied to the completion source. */
  getJsonHints?: () => JsonKeyHint[];
  /** Soft-wrap long lines instead of horizontal scrolling. */
  wordWrap?: boolean;
}

function shellLanguage(): LanguageSupport | StreamLanguage<unknown> {
  return StreamLanguage.define(shell);
}

/**
 * Maps an editor language id to CodeMirror extensions. CodeMirror is used as
 * the single highlighting/editing engine for request bodies, responses,
 * generated code, descriptions and docs.
 */
export function buildEditorExtensions(language: EditorLanguage, options: EditorExtensionOptions = {}): Extension[] {
  const extensions: Extension[] = [];

  switch (language) {
    case 'json': {
      extensions.push(json());
      if (options.lint && !options.readOnly) {
        extensions.push(linter(jsonParseLinter(), { delay: 250 }));
      }
      if (!options.readOnly) {
        const getHints = options.getJsonHints ?? (() => []);
        extensions.push(
          autocompletion({
            override: [createJsonCompletionSource(getHints)],
            activateOnTyping: true,
            icons: false,
            maxRenderedOptions: 60,
          }),
        );
      }
      break;
    }
    case 'xml':
      extensions.push(xml());
      break;
    case 'html':
      extensions.push(html());
      break;
    case 'javascript':
      extensions.push(javascript());
      break;
    case 'css':
      extensions.push(css());
      break;
    case 'markdown':
      extensions.push(markdown());
      break;
    case 'shell':
      extensions.push(shellLanguage());
      break;
    case 'c':
      extensions.push(StreamLanguage.define(c));
      break;
    case 'java':
      extensions.push(StreamLanguage.define(java));
      break;
    case 'python':
      extensions.push(StreamLanguage.define(python));
      break;
    default:
      break;
  }

  if (options.wordWrap) extensions.push(EditorView.lineWrapping);

  return extensions;
}

/** For tests: ensures the JSON linter diagnostic type is exported for reuse. */
export type { Diagnostic };
