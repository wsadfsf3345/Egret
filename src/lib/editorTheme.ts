import type { Extension } from '@codemirror/state';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { hexToRgba, type ThemePalette } from './theme';
import { contrastTextColor } from './workspaceColors';

/**
 * Builds the CodeMirror theme for the active app palette (dark, light, sepia or
 * custom) so editors, response viewers and docs follow the UI theme.
 */
export function buildEgretCodeMirrorTheme(palette: ThemePalette): Extension[] {
  const dark = palette.scheme === 'dark';
  const accentText = contrastTextColor(palette.accent);

  const editorTheme = EditorView.theme(
    {
      '&': {
        color: palette.codeText,
        backgroundColor: palette.bg2,
        fontSize: '12.5px',
        height: '100%',
      },
      '.cm-scroller': {
        fontFamily: "'Cascadia Code', 'JetBrains Mono', 'Fira Code', Consolas, 'Courier New', monospace",
        lineHeight: '1.55',
        overflow: 'auto',
      },
      '.cm-content': {
        caretColor: palette.text1,
        padding: '6px 0',
      },
      '.cm-line': {
        padding: '0 10px 0 6px',
      },
      '.cm-cursor, .cm-dropCursor': {
        borderLeftColor: palette.text1,
        borderLeftWidth: '2px',
      },
      '&.cm-focused': {
        outline: 'none',
      },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
        backgroundColor: hexToRgba(palette.accent, dark ? 0.4 : 0.26),
      },
      '.cm-selectionMatch': {
        backgroundColor: hexToRgba(palette.accent, 0.3),
      },
      '.cm-gutters': {
        backgroundColor: palette.bg2,
        color: palette.text4,
        border: 'none',
        borderRight: `1px solid ${palette.borderSoft}`,
        minWidth: '34px',
      },
      '.cm-lineNumbers .cm-gutterElement': {
        padding: '0 8px 0 8px',
        fontSize: '11px',
      },
      '.cm-activeLineGutter': {
        backgroundColor: palette.bg3,
        color: palette.text1,
      },
      '.cm-activeLine': {
        backgroundColor: palette.overlayFaint,
      },
      '.cm-foldGutter .cm-gutterElement': {
        color: palette.text4,
        padding: '0 2px',
      },
      '.cm-matchingBracket': {
        backgroundColor: palette.accentSoft,
        outline: `1px solid ${palette.accentBorder}`,
        color: 'inherit',
      },
      '.cm-nonmatchingBracket': {
        backgroundColor: palette.redSoft,
      },
      '.cm-foldPlaceholder': {
        backgroundColor: palette.bg3,
        border: `1px solid ${palette.borderStrong}`,
        color: palette.text3,
        padding: '0 4px',
        margin: '0 2px',
      },
      '.cm-tooltip': {
        backgroundColor: palette.bgPopover,
        border: `1px solid ${palette.borderStrong}`,
        color: palette.text1,
        borderRadius: '2px',
        boxShadow: `0 6px 18px ${palette.shadowSoft}`,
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
        backgroundColor: palette.accent,
        color: accentText,
      },
      '.cm-completionLabel': {
        fontFamily: "'Cascadia Code', 'JetBrains Mono', Consolas, monospace",
      },
      '.cm-completionDetail': {
        color: palette.text3,
        fontStyle: 'normal',
        marginLeft: '14px',
        fontSize: '11px',
      },
      '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected] .cm-completionDetail': {
        color: accentText,
        opacity: '0.82',
      },
      '.cm-completionMatchedText': {
        textDecoration: 'none',
        color: palette.syntaxFunction,
        fontWeight: '700',
      },
      '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected] .cm-completionMatchedText': {
        color: accentText,
      },
      '.cm-diagnostic': {
        padding: '4px 8px',
        fontFamily: "'Cascadia Code', 'JetBrains Mono', Consolas, monospace",
        fontSize: '11.5px',
      },
      '.cm-diagnostic-error': {
        borderLeft: `3px solid ${palette.red}`,
        backgroundColor: palette.redSoft,
      },
      '.cm-lintRange-error': {
        backgroundImage: 'none',
        borderBottom: `2px wavy ${palette.red}`,
        paddingBottom: '1px',
      },
      '.cm-lint-marker-error': {
        content: 'none',
      },
      '.cm-panels': {
        backgroundColor: palette.bg3,
        color: palette.text1,
        borderColor: palette.border,
      },
      '.cm-panels.cm-panels-bottom': {
        borderTop: `1px solid ${palette.border}`,
      },
      '.cm-panel.cm-search': {
        padding: '4px 8px',
        fontFamily: "'Segoe UI', 'Microsoft YaHei UI', sans-serif",
        fontSize: '12px',
      },
      '.cm-panel.cm-search input, .cm-panel.cm-search button': {
        backgroundColor: palette.bg1,
        color: palette.text1,
        border: `1px solid ${palette.borderStrong}`,
        borderRadius: '2px',
        fontSize: '12px',
        padding: '2px 6px',
      },
      '.cm-panel.cm-search label': {
        color: palette.text3,
        fontSize: '11.5px',
      },
      '.cm-searchMatch': {
        backgroundColor: palette.yellowSoft,
        outline: `1px solid ${palette.yellow}`,
      },
      '.cm-searchMatch.cm-searchMatch-selected': {
        backgroundColor: palette.accentSoft,
        outline: `1px solid ${palette.accent}`,
      },
    },
    { dark },
  );

  const highlightStyle = HighlightStyle.define([
    { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.moduleKeyword], color: palette.syntaxKeyword },
    { tag: [t.atom, t.bool, t.null, t.self], color: palette.syntaxKeyword },
    { tag: [t.string, t.special(t.string), t.character], color: palette.syntaxString },
    { tag: [t.number, t.integer, t.float], color: palette.syntaxNumber },
    { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: palette.syntaxComment, fontStyle: 'italic' },
    { tag: [t.propertyName, t.attributeName, t.definition(t.propertyName)], color: palette.syntaxProperty },
    {
      tag: [t.variableName, t.definition(t.variableName), t.special(t.variableName)],
      color: palette.syntaxProperty,
    },
    { tag: [t.function(t.variableName), t.function(t.propertyName), t.labelName], color: palette.syntaxFunction },
    { tag: [t.typeName, t.className, t.namespace, t.standard(t.typeName)], color: palette.syntaxType },
    { tag: [t.tagName, t.angleBracket], color: palette.syntaxTag },
    { tag: [t.meta, t.processingInstruction, t.documentMeta], color: palette.syntaxMeta },
    { tag: [t.regexp, t.escape], color: palette.syntaxRegexp },
    { tag: [t.operator, t.punctuation, t.separator, t.bracket, t.squareBracket, t.paren, t.brace], color: palette.syntaxPlain },
    { tag: t.regexp, color: palette.syntaxRegexp },
    { tag: t.link, color: palette.syntaxLink, textDecoration: 'underline' },
    { tag: t.url, color: palette.syntaxLink },
    { tag: t.heading, color: palette.syntaxKeyword, fontWeight: '700' },
    { tag: t.strong, fontWeight: '700' },
    { tag: t.emphasis, fontStyle: 'italic' },
    { tag: t.strikethrough, textDecoration: 'line-through' },
    { tag: t.quote, color: palette.syntaxComment },
    { tag: t.list, color: palette.syntaxMeta },
    { tag: t.invalid, color: palette.syntaxInvalid },
  ]);

  return [editorTheme, syntaxHighlighting(highlightStyle)];
}
