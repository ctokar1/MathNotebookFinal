/**
 * Encodes slide/board payloads so nested arrays (such as DataTableElement.rows: string[][])
 * are stored as Firestore-compatible objects, then cleanly restored on read.
 */

export function encodeForFirestore<T>(val: T): T {
  if (val === null || val === undefined) return val;

  if (typeof val === 'number') {
    return (Number.isFinite(val) ? val : 0) as unknown as T;
  }

  if (Array.isArray(val)) {
    return val
      .filter((item) => item !== undefined)
      .map((item) => {
        const encoded = encodeForFirestore(item);
        if (Array.isArray(encoded)) {
          return { __fsNestedArray: true, items: encoded };
        }
        return encoded;
      }) as unknown as T;
  }

  if (typeof val === 'object') {
    const proto = Object.getPrototypeOf(val);
    if (proto !== Object.prototype && proto !== null) {
      // Preserve Firestore FieldValue / Timestamp sentinels untouched
      return val;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = encodeForFirestore(v);
      }
    }
    return out as T;
  }

  return val;
}

export function decodeFromFirestore<T>(val: T): T {
  if (val === null || val === undefined) return val;

  if (Array.isArray(val)) {
    return val.map((item) => decodeFromFirestore(item)) as unknown as T;
  }

  if (typeof val === 'object') {
    const proto = Object.getPrototypeOf(val);
    if (proto !== Object.prototype && proto !== null) {
      return val;
    }
    const record = val as Record<string, unknown>;
    if (record.__fsNestedArray === true && Array.isArray(record.items)) {
      return decodeFromFirestore(record.items) as unknown as T;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(record)) {
      out[k] = decodeFromFirestore(v);
    }
    return out as T;
  }

  return val;
}
