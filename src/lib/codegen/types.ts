import type { ApiRequest, Workspace } from '../../types';
import type { NetworkSettings } from '../settings';

export type CodegenGroupId = 'curl' | 'c' | 'node' | 'java' | 'javascript' | 'python';

export type CodegenHighlight = 'shell' | 'c' | 'java' | 'javascript' | 'python' | 'plain';

export interface CodegenContext {
  request: ApiRequest;
  workspace: Workspace;
  /** Resolve `{{variables}}` with the active environment before generating. */
  resolveVariables: boolean;
  /**
   * Replace literal auth credentials with bullets in the generated snippet.
   * `{{variable}}` placeholders are preserved so the reader still sees which
   * variable to configure. Used for Markdown docs which are meant to be shared.
   */
  maskSecrets?: boolean;
  /** Effective network settings (app settings merged with workspace overrides). */
  network?: Partial<NetworkSettings>;
}

export interface CodeGenerator {
  id: string;
  /** Library / tool label shown in the secondary selector (e.g. axios, OkHttp). */
  label: string;
  /** Human readable language + library name shown in the footer / copy toast. */
  language: string;
  /** Language family used to group generators in the toolbar. */
  group: CodegenGroupId;
  /** CodeMirror language id used for highlighting. */
  highlight: CodegenHighlight;
  generate: (ctx: CodegenContext) => string;
}

export interface CodegenGroup {
  id: CodegenGroupId;
  label: string;
}
