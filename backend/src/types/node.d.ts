declare module 'crypto' {
  export function randomUUID(): string;
  export function createHash(algorithm: string): {
    update(data: string | Uint8Array): { digest(encoding: 'hex' | 'base64'): string };
  };
  export function createHmac(algorithm: string, key: string | Uint8Array): {
    update(data: string | Uint8Array): { digest(encoding: 'hex' | 'base64'): string };
  };
  export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean;
  const _default: {
    randomUUID: typeof randomUUID;
    createHash: typeof createHash;
    createHmac: typeof createHmac;
    timingSafeEqual: typeof timingSafeEqual;
  };
  export default _default;
}

declare namespace NodeJS {
  interface ProcessEnv {
    NODE_ENV?: string;
    TZ?: string;
  }
}
