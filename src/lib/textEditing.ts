import { redo, undo } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { copyText } from './format';

export interface EditActionResult {
  ok: boolean;
  message?: string;
}

type TextTarget =
  | { kind: 'codemirror'; view: EditorView }
  | { kind: 'input'; el: HTMLInputElement | HTMLTextAreaElement };

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email', 'password']);

function resolveTextTarget(): TextTarget | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return null;

  const cmRoot = active.closest('.cm-editor');
  if (cmRoot instanceof HTMLElement) {
    const view = EditorView.findFromDOM(cmRoot);
    if (view) return { kind: 'codemirror', view };
  }

  if (active instanceof HTMLTextAreaElement) {
    return { kind: 'input', el: active };
  }
  if (active instanceof HTMLInputElement && TEXT_INPUT_TYPES.has((active.type || 'text').toLowerCase())) {
    return { kind: 'input', el: active };
  }
  return null;
}

function applyInputValue(el: HTMLInputElement | HTMLTextAreaElement, next: string, caret: number): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter?.call(el, next);
  try {
    el.setSelectionRange(caret, caret);
  } catch {
    // Some input types do not support selection ranges.
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

export function editUndo(): EditActionResult {
  const target = resolveTextTarget();
  if (!target) return { ok: false, message: '请先聚焦文本输入框或代码编辑器' };
  if (target.kind === 'codemirror') {
    if (target.view.state.readOnly) return { ok: false, message: '当前编辑器为只读' };
    const ok = undo(target.view);
    return { ok, message: ok ? undefined : '没有可撤销的操作' };
  }
  target.el.focus();
  const ok = document.execCommand('undo');
  return { ok, message: ok ? undefined : '没有可撤销的操作' };
}

export function editRedo(): EditActionResult {
  const target = resolveTextTarget();
  if (!target) return { ok: false, message: '请先聚焦文本输入框或代码编辑器' };
  if (target.kind === 'codemirror') {
    if (target.view.state.readOnly) return { ok: false, message: '当前编辑器为只读' };
    const ok = redo(target.view);
    return { ok, message: ok ? undefined : '没有可恢复的操作' };
  }
  target.el.focus();
  const ok = document.execCommand('redo');
  return { ok, message: ok ? undefined : '没有可恢复的操作' };
}

export async function editCopy(): Promise<EditActionResult> {
  let text = '';
  const target = resolveTextTarget();
  if (target?.kind === 'codemirror') {
    const { from, to } = target.view.state.selection.main;
    text = target.view.state.sliceDoc(from, to);
    if (!text) return { ok: false, message: '没有选中的文本可复制' };
  } else if (target?.kind === 'input') {
    const start = target.el.selectionStart ?? 0;
    const end = target.el.selectionEnd ?? 0;
    text = target.el.value.slice(start, end);
    if (!text) return { ok: false, message: '没有选中的文本可复制' };
  } else {
    text = window.getSelection()?.toString() ?? '';
    if (!text) return { ok: false, message: '请先选中要复制的文本' };
  }

  const ok = await copyText(text);
  return { ok, message: ok ? undefined : '复制失败：浏览器拒绝了剪贴板访问' };
}

export async function editPaste(): Promise<EditActionResult> {
  const target = resolveTextTarget();
  if (!target) return { ok: false, message: '请先聚焦文本输入框或代码编辑器' };
  if (target.kind === 'codemirror' && target.view.state.readOnly) {
    return { ok: false, message: '当前编辑器为只读' };
  }

  let text: string;
  try {
    if (!navigator.clipboard?.readText) throw new Error('clipboard unavailable');
    text = await navigator.clipboard.readText();
  } catch {
    if (target.kind === 'codemirror') target.view.focus();
    else target.el.focus();
    if (document.execCommand('paste')) return { ok: true };
    return { ok: false, message: '粘贴失败：浏览器拒绝了剪贴板访问' };
  }

  if (!text) return { ok: true };

  if (target.kind === 'codemirror') {
    if (!target.view.dom.isConnected) return { ok: false, message: '目标编辑器已关闭' };
    target.view.focus();
    target.view.dispatch(target.view.state.replaceSelection(text));
    return { ok: true };
  }

  const el = target.el;
  if (!el.isConnected) return { ok: false, message: '目标输入框已关闭' };
  el.focus();
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  const next = el.value.slice(0, start) + text + el.value.slice(end);
  applyInputValue(el, next, start + text.length);
  return { ok: true };
}
