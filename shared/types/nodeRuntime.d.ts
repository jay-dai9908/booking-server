// Minimal Node.js runtime declarations for backend // @ts-check verification
// without adding @types/node as a dependency.

declare class Buffer extends Uint8Array {
  static isBuffer(obj: unknown): obj is Buffer;
  static from(value: string, encoding?: string): Buffer;
  static from(value: ArrayLike<number> | ArrayBufferLike): Buffer;
  static concat(list: ReadonlyArray<Uint8Array>, totalLength?: number): Buffer;
  toString(encoding?: string, start?: number, end?: number): string;
}

declare function setImmediate(callback: (...args: Array<unknown>) => void, ...args: Array<unknown>): unknown;

declare module 'node:fs/promises' {
  export function readFile(path: string): Promise<Buffer>;
  export function writeFile(path: string, data: Uint8Array | string): Promise<void>;
  export function unlink(path: string): Promise<void>;
  export function mkdir(path: string, options?: { recursive?: boolean }): Promise<string | undefined>;
}

declare module 'node:crypto' {
  export interface Hmac {
    update(data: Uint8Array | string): Hmac;
    digest(encoding: 'base64' | 'hex'): string;
  }
  export function createHmac(algorithm: string, key: string | Uint8Array): Hmac;
  export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean;
  export function randomBytes(size: number): Buffer;
}
