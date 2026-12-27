/**
 * Accessors for untrusted JSON. A scan report comes from someone else's
 * tool, so every property may be missing or have the wrong type.
 */
export type Json = Readonly<Record<string, unknown>>;

const EMPTY: Json = Object.freeze({});

export function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Returns own properties only, so a key such as "constructor" finds nothing. */
export function get(value: unknown, key: string): unknown {
  return isObject(value) && Object.hasOwn(value, key) ? value[key] : undefined;
}

export function object(value: unknown, key: string): Json {
  const child = get(value, key);
  return isObject(child) ? child : EMPTY;
}

export function array(value: unknown, key: string): readonly unknown[] {
  const child = get(value, key);
  return Array.isArray(child) ? child : [];
}

export function string(value: unknown, key: string): string | undefined {
  const child = get(value, key);
  return typeof child === 'string' && child !== '' ? child : undefined;
}

/** Returns a non-negative integer, which is what SARIF uses for lines and indexes. */
export function index(value: unknown, key: string): number | undefined {
  const child = get(value, key);
  return typeof child === 'number' && Number.isInteger(child) && child >= 0 ? child : undefined;
}
