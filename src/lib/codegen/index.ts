import type { CodeGenerator, CodegenGroup } from './types';
import { curlGenerator } from './curl';
import { cLibcurlGenerator } from './clang';
import { nodeGenerators } from './nodejs';
import { javaGenerators } from './java';
import { javascriptGenerators } from './javascript';
import { pythonGenerators } from './python';

export type { CodeGenerator, CodegenContext, CodegenGroup, CodegenGroupId, CodegenHighlight } from './types';
export { curlGenerator, shellQuote } from './curl';
export { isSensitiveHeaderName } from './shared';

/** Language families shown in the generator toolbar, in display order. */
export const CODEGEN_GROUPS: CodegenGroup[] = [
  { id: 'curl', label: 'cURL' },
  { id: 'c', label: 'C' },
  { id: 'node', label: 'Node.js' },
  { id: 'java', label: 'Java' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'python', label: 'Python' },
];

/**
 * Registered code generators. Every generator consumes the same prepared
 * WireRequest as the real sender, so variables, auth, Content-Type and body
 * encoding stay consistent across languages and libraries.
 */
export const codeGenerators: CodeGenerator[] = [
  curlGenerator,
  cLibcurlGenerator,
  ...nodeGenerators,
  ...javaGenerators,
  ...javascriptGenerators,
  ...pythonGenerators,
];

export function getCodeGenerator(id: string): CodeGenerator {
  return codeGenerators.find((generator) => generator.id === id) ?? codeGenerators[0];
}

export function generatorsInGroup(groupId: string, list: CodeGenerator[] = codeGenerators): CodeGenerator[] {
  return list.filter((generator) => generator.group === groupId);
}
