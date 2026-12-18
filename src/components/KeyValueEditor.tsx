import { useId } from 'react';
import clsx from 'clsx';
import { Plus, X } from 'lucide-react';
import type { KeyValueItem } from '../types';
import { makeKeyValue } from '../lib/defaults';

export interface KeyValueEditorProps {
  items: KeyValueItem[];
  onChange: (items: KeyValueItem[]) => void;
  keyLabel?: string;
  valueLabel?: string;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  addLabel?: string;
  keySuggestions?: string[];
  emptyHint?: string;
}

export function KeyValueEditor({
  items,
  onChange,
  keyLabel = '键',
  valueLabel = '值',
  keyPlaceholder = '键',
  valuePlaceholder = '值',
  addLabel = '添加一行',
  keySuggestions,
  emptyHint,
}: KeyValueEditorProps) {
  const listId = useId();

  const patchItem = (id: string, patch: Partial<KeyValueItem>) => {
    onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const removeItem = (id: string) => {
    onChange(items.filter((item) => item.id !== id));
  };

  const addItem = () => {
    onChange([...items, makeKeyValue({ key: '', value: '', enabled: true })]);
  };

  return (
    <div className="kv-editor">
      {keySuggestions && (
        <datalist id={listId}>
          {keySuggestions.map((suggestion) => (
            <option key={suggestion} value={suggestion} />
          ))}
        </datalist>
      )}
      <div className="kv-row kv-head">
        <span className="kv-col-check" />
        <span className="kv-col-key">{keyLabel}</span>
        <span className="kv-col-value">{valueLabel}</span>
        <span className="kv-col-remove" />
      </div>

      {items.length === 0 ? (
        <div className="kv-empty">{emptyHint ?? '暂无内容'}</div>
      ) : (
        items.map((item) => (
          <div key={item.id} className={clsx('kv-row', !item.enabled && 'disabled')}>
            <span className="kv-col-check">
              <input
                type="checkbox"
                className="checkbox"
                checked={item.enabled}
                onChange={(event) => patchItem(item.id, { enabled: event.target.checked })}
                title={item.enabled ? '已启用，点击禁用' : '已禁用，点击启用'}
                aria-label="启用此行"
              />
            </span>
            <span className="kv-col-key">
              <input
                className="kv-input kv-input-key"
                value={item.key}
                placeholder={keyPlaceholder}
                list={keySuggestions ? listId : undefined}
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => patchItem(item.id, { key: event.target.value })}
              />
            </span>
            <span className="kv-col-value">
              <input
                className="kv-input"
                value={item.value}
                placeholder={valuePlaceholder}
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => patchItem(item.id, { value: event.target.value })}
              />
            </span>
            <span className="kv-col-remove">
              <button type="button" className="kv-remove" title="删除此行" onClick={() => removeItem(item.id)}>
                <X size={13} />
              </button>
            </span>
          </div>
        ))
      )}

      <button type="button" className="kv-add" onClick={addItem}>
        <Plus size={13} /> {addLabel}
      </button>
    </div>
  );
}
