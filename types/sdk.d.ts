// Type declarations for the platform-provided `sdk` modules.
//
// `sdk` is not an npm package — it only exists inside the platform runtime.
// These ambient declarations teach VS Code (and `tsc -p jsconfig.json`) what the
// runtime exposes. Keep in sync with docs/tgcloud-sdk.md when the SDK changes.
//
// IMPORTANT: this file must stay a *script* (no top-level import/export outside
// `declare module`) so that `declare module 'sdk'` is an ambient declaration
// rather than a module augmentation. Use inline `import('...')` types instead.

declare module 'sdk' {
  // ---------------------------------------------------------------------------
  // Files and errors
  // ---------------------------------------------------------------------------

  export class InputFile {
    constructor(
      bytes: Uint8Array | ArrayBuffer,
      filename: string,
      options?: { type?: string },
    );
    readonly bytes: Uint8Array;
    readonly filename: string;
    readonly type?: string;
  }

  export class BotApiError extends Error {
    readonly code: number;
    readonly description: string;
    readonly method: string;
    readonly parameters?: import('@grammyjs/types').ResponseParameters;
  }

  export class EndpointError extends Error {
    constructor(description: string, parameters?: Record<string, unknown>);
    readonly parameters?: Record<string, unknown>;
  }

  // ---------------------------------------------------------------------------
  // Telegram Bot API (`api`)
  // ---------------------------------------------------------------------------

  type TgApiMethods = import('@grammyjs/types').ApiMethods<InputFile | string>;

  export const api: {
    [M in keyof TgApiMethods]: TgApiMethods[M] extends (
      ...args: infer A
    ) => infer R
      ? (...args: A) => Promise<R>
      : never;
  } & {
    // Platform extensions to the Bot API: download by file_id.
    getFileContent(
      file: string | { file_id: string },
    ): Promise<Uint8Array>;
    getFileStream(file: string | { file_id: string }): Promise<{
      file: import('@grammyjs/types').File;
      body: AsyncIterable<Uint8Array>;
      bytes(): Promise<Uint8Array>;
      bodyUsed: boolean;
    }>;
  };

  // ---------------------------------------------------------------------------
  // Database (`db`)
  // ---------------------------------------------------------------------------

  export const db: typeof import('sdk/db').default;

  // ---------------------------------------------------------------------------
  // Outbound HTTP (`fetch`)
  // ---------------------------------------------------------------------------

  export class FormData {
    append(
      name: string,
      value: string | Uint8Array | InputFile,
      filename?: string,
    ): void;
  }

  export type BodyInit =
    | string
    | Uint8Array
    | ArrayBuffer
    | InputFile
    | FormData;

  export interface RequestInit {
    method?: string;
    headers?: Record<string, string>;
    body?: BodyInit;
  }

  export interface Response {
    readonly status: number;
    readonly statusText: string;
    readonly ok: boolean;
    readonly url: string;
    readonly bodyUsed: boolean;
    readonly headers: {
      get(name: string): string | null;
      has(name: string): boolean;
      keys(): Iterable<string>;
      entries(): Iterable<[string, string]>;
    };
    json<T = unknown>(): Promise<T>;
    text(): Promise<string>;
    body: AsyncIterable<Uint8Array>;
  }

  export function fetch(
    input: string,
    init?: RequestInit,
  ): Promise<Response>;

  export namespace fetch {
    export namespace body {
      export function json(value: unknown): BodyInit;
      export function form(value: Record<string, unknown>): BodyInit;
      export function text(value: string): BodyInit;
    }
  }
}

// `sdk` submodules. They expose the same objects; importing from a submodule is
// equivalent to importing from `sdk`.
declare module 'sdk/api' {
  export { api, BotApiError, InputFile } from 'sdk';
}

declare module 'sdk/fetch' {
  export { fetch, FormData, InputFile } from 'sdk';
}
