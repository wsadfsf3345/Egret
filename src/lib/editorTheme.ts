import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

/**
 * "Hardcore IDE" CodeMirror theme — VS Code Dark+ inspired colors on top of the
 * Egret slate palette. Shared by request editors, response viewers and docs.
 */
export const egretEditorTheme = EditorView.theme(
  {
    '&': {
      color: '#d4d4d4',
      backgroundColor: '#1e1f22',
      fontSize: '12.5px',
      height: '100%',
    },
    '.cm-scroller': {
      fontFamily: "'Cascadia Code', 'JetBrains Mono', 'Fira Code', Consolas, 'Courier New', monospace",
      lineHeight: '1.55',
      overflow: 'auto',
    },
    '.cm-content': {
      caretColor: '#aeafad',
      padding: '6px 0',
    },
    '.cm-line': {
      padding: '0 10px 0 6px',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#aeafad',
      borderLeftWidth: '2px',
    },
    '&.cm-focused': {
      outline: 'none',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: '#264f78',
    },
    '.cm-selectionMatch': {
      backgroundColor: '#3a4a5e',
    },
    '.cm-gutters': {
      backgroundColor: '#1e1f22',
      color: '#6e7681',
      border: 'none',
      borderRight: '1px solid #2f3136',
      minWidth: '34px',
    },
    '.cm-lineNumbers .cm-gutterElement': {
      padding: '0 8px 0 8px',
      fontSize: '11px',
    },
    '.cm-activeLineGutter': {
      backgroundColor: '#26282c',
      color: '#c6c6c6',
    },
    '.cm-activeLine': {
      backgroundColor: '#23262b',
    },
    '.cm-foldGutter .cm-gutterElement': {
      color: '#6e7681',
      padding: '0 2px',
    },
    '.cm-matchingBracket': {
      backgroundColor: '#3b4b5e',
      outline: '1px solid #5a6b80',
      color: 'inherit',
    },
    '.cm-nonmatchingBracket': {
      backgroundColor: 'rgba(224, 95, 101, 0.25)',
    },
    '.cm-foldPlaceholder': {
      backgroundColor: '#2b2d30',
      border: '1px solid #45484e',
      color: '#9aa0aa',
      padding: '0 4px',
      margin: '0 2px',
    },
    '.cm-tooltip': {
      backgroundColor: '#2b2d30',
      border: '1px solid #45484e',
      color: '#d7dae0',
      borderRadius: '2px',
      boxShadow: '0 6px 18px rgba(0, 0, 0, 0.45)',
      fontFamily: "'Cascadia Code', 'JetBrains Mono', Consolas, monospace",
      fontSize: '12px',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul': {
      fontFamily: "'Cascadia Code', 'JetBrains Mono', Consolas, monospace",
      maxHeight: '220px',
      minWidth: '240px',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li': {
      padding: '3px 8px',
      lineHeight: '1.5',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': {
      backgroundColor: '#2f5f9e',
      color: '#ffffff',
    },
    '.cm-completionLabel': {
      fontFamily: "'Cascadia Code', 'JetBrains Mono', Consolas, monospace",
    },
    '.cm-completionDetail': {
      color: '#8b949e',
      fontStyle: 'normal',
      marginLeft: '14px',
      fontSize: '11px',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected] .cm-completionDetail': {
      color: '#cfe0f5',
    },
    '.cm-completionMatchedText': {
      textDecoration: 'none',
      color: '#ffd479',
      fontWeight: '700',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected] .cm-completionMatchedText': {
      color: '#ffffff',
    },
    '.cm-diagnostic': {
      padding: '4px 8px',
      fontFamily: "'Cascadia Code', 'JetBrains Mono', Consolas, monospace",
      fontSize: '11.5px',
    },
    '.cm-diagnostic-error': {
      borderLeft: '3px solid #e05f65',
      backgroundColor: '#2b2224',
    },
    '.cm-lintRange-error': {
      backgroundImage: 'none',
      borderBottom: '2px wavy #e05f65',
      paddingBottom: '1px',
    },
    '.cm-lint-marker-error': {
      content: 'none',
    },
    '.cm-panels': {
      backgroundColor: '#26282c',
      color: '#d7dae0',
      borderColor: '#35373c',
    },
    '.cm-panels.cm-panels-bottom': {
      borderTop: '1px solid #35373c',
    },
    '.cm-panel.cm-search': {
      padding: '4px 8px',
      fontFamily: "'Segoe UI', 'Microsoft YaHei UI', sans-serif",
      fontSize: '12px',
    },
    '.cm-panel.cm-search input, .cm-panel.cm-search button': {
      backgroundColor: '#1e1f22',
      color: '#d7dae0',
      border: '1px solid #45484e',
      borderRadius: '2px',
      fontSize: '12px',
      padding: '2px 6px',
    },
    '.cm-panel.cm-search label': {
      color: '#9aa0aa',
      fontSize: '11.5px',
    },
    '.cm-searchMatch': {
      backgroundColor: 'rgba(214, 178, 94, 0.28)',
      outline: '1px solid rgba(214, 178, 94, 0.7)',
    },
    '.cm-searchMatch.cm-searchMatch-selected': {
      backgroundColor: 'rgba(77, 143, 219, 0.45)',
      outline: '1px solid #4d8fdb',
    },
  },
  { dark: true },
);

export const egretHighlightStyle = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.moduleKeyword], color: '#569cd6' },
  { tag: [t.atom, t.bool, t.null, t.self], color: '#569cd6' },
  { tag: [t.string, t.special(t.string), t.character], color: '#ce9178' },
  { tag: [t.number, t.integer, t.float], color: '#b5cea8' },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: '#6a9955', fontStyle: 'italic' },
  { tag: [t.propertyName, t.attributeName, t.definition(t.propertyName)], color: '#9cdcfe' },
  { tag: [t.variableName, t.definition(t.variableName), t.special(t.variableName)], color: '#9cdcfe' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.labelName], color: '#dcdcaa' },
  { tag: [t.typeName, t.className, t.namespace, t.standard(t.typeName)], color: '#4ec9b0' },
  { tag: [t.tagName, t.angleBracket], color: '#569cd6' },
  { tag: [t.meta, t.processingInstruction, t.documentMeta], color: '#c586c0' },
  { tag: [t.regexp, t.escape], color: '#d16969' },
  { tag: [t.operator, t.punctuation, t.separator, t.bracket, t.squareBracket, t.paren, t.brace], color: '#d4d4d4' },
  { tag: t.regexp, color: '#d16969' },
  { tag: t.link, color: '#3794ff', textDecoration: 'underline' },
  { tag: t.url, color: '#3794ff' },
  { tag: t.heading, color: '#569cd6', fontWeight: '700' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.quote, color: '#6a9955' },
  { tag: t.list, color: '#c586c0' },
  { tag: t.invalid, color: '#f44747' },
]);

export const egretCodeMirrorTheme = [egretEditorTheme, syntaxHighlighting(egretHighlightStyle)];
