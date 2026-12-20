import type { KeyValueItem, TreeNode, Workspace } from '../types';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Replaces every `{{ oldName }}` placeholder in a single string. */
export function replaceVariablePlaceholders(
  text: string,
  oldName: string,
  newName: string,
): { text: string; count: number } {
  const from = oldName.trim();
  const to = newName.trim();
  if (!text || !from || !to || from === to || !text.includes('{{')) return { text, count: 0 };
  const pattern = new RegExp(`\\{\\{\\s*${escapeRegExp(from)}\\s*\\}\\}`, 'g');
  let count = 0;
  const next = text.replace(pattern, () => {
    count += 1;
    return `{{${to}}}`;
  });
  return { text: count > 0 ? next : text, count };
}

function replaceField<T extends object>(target: T, key: keyof T, oldName: string, newName: string): number {
  const value = target[key];
  if (typeof value !== 'string') return 0;
  const result = replaceVariablePlaceholders(value, oldName, newName);
  if (result.count > 0) (target[key] as string) = result.text;
  return result.count;
}

function replaceKeyValueRows(rows: KeyValueItem[], oldName: string, newName: string): number {
  let count = 0;
  for (const row of rows) {
    count += replaceField(row, 'key', oldName, newName);
    count += replaceField(row, 'value', oldName, newName);
    if (row.description !== undefined) count += replaceField(row, 'description', oldName, newName);
  }
  return count;
}

function replaceFolderDescriptions(nodes: TreeNode[], oldName: string, newName: string): number {
  let count = 0;
  for (const node of nodes) {
    if (node.kind !== 'folder') continue;
    if (node.description !== undefined) count += replaceField(node, 'description', oldName, newName);
    count += replaceFolderDescriptions(node.children, oldName, newName);
  }
  return count;
}

/**
 * Replaces every reference to `oldName` with `newName` across a workspace:
 * requests (URL, query, headers, body, auth, descriptions), folder/workspace
 * descriptions and environment variable names/values. Returns the number of
 * replaced occurrences.
 */
export function replaceVariableReferencesInWorkspace(
  workspace: Workspace,
  oldName: string,
  newName: string,
  timestamp: number = Date.now(),
): number {
  const from = oldName.trim();
  const to = newName.trim();
  if (!from || !to || from === to) return 0;

  let count = 0;
  count += replaceField(workspace, 'description', from, to);
  count += replaceFolderDescriptions(workspace.tree, from, to);

  for (const request of Object.values(workspace.requests)) {
    let requestCount = 0;
    requestCount += replaceField(request, 'url', from, to);
    requestCount += replaceKeyValueRows(request.params, from, to);
    requestCount += replaceKeyValueRows(request.headers, from, to);
    requestCount += replaceField(request.body, 'raw', from, to);
    requestCount += replaceKeyValueRows(request.body.form, from, to);
    requestCount += replaceField(request.auth, 'bearerToken', from, to);
    requestCount += replaceField(request.auth, 'basicUsername', from, to);
    requestCount += replaceField(request.auth, 'basicPassword', from, to);
    requestCount += replaceField(request.auth, 'apiKeyKey', from, to);
    requestCount += replaceField(request.auth, 'apiKeyValue', from, to);
    requestCount += replaceField(request, 'description', from, to);
    if (requestCount > 0) {
      request.updatedAt = timestamp;
      count += requestCount;
    }
  }

  for (const environment of workspace.environments) {
    for (const variable of environment.variables) {
      if (variable.key.trim() === from) {
        variable.key = to;
        count += 1;
      } else {
        count += replaceField(variable, 'key', from, to);
      }
      count += replaceField(variable, 'value', from, to);
    }
  }

  if (count > 0) workspace.updatedAt = timestamp;
  return count;
}
