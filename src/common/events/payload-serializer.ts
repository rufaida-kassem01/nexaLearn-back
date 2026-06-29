import { Logger } from '@nestjs/common';

/**
 * Deep serialization utility for outbox payloads.
 * Ensures all nested structures are JSON-safe (no BigInt, Date, Functions, Symbols).
 */
export class PayloadSerializer {
  private static readonly logger = new Logger(PayloadSerializer.name);

  /**
   * Recursively serializes an object, converting BigInt → string and Date → ISO string.
   * Fails fast if unsupported types are encountered.
   * @throws Error if unsupported types are found (Function, Symbol, circular refs, etc.)
   */
  static serialize(input: unknown): Record<string, unknown> {
    try {
      const serialized = this.deepSerialize(input);
      return serialized as Record<string, unknown>;
    } catch (error) {
      const msg = `Failed to serialize payload: ${error instanceof Error ? error.message : String(error)}`;
      this.logger.error(msg);
      throw new Error(msg);
    }
  }

  private static deepSerialize(input: unknown, visited = new WeakSet()): unknown {
    // Handle primitives
    if (input === null || input === undefined) return input;
    if (typeof input === 'string' || typeof input === 'number' || typeof input === 'boolean')
      return input;

    // Handle special types
    if (typeof input === 'bigint') return input.toString();
    if (input instanceof Date) return input.toISOString();

    // Reject unsupported types
    if (typeof input === 'function') throw new Error('Functions cannot be serialized in events');
    if (typeof input === 'symbol') throw new Error('Symbols cannot be serialized in events');

    // Handle arrays
    if (Array.isArray(input)) {
      return input.map((item) => this.deepSerialize(item, visited));
    }

    // Handle objects (with circular ref detection)
    if (typeof input === 'object') {
      if (visited.has(input)) throw new Error('Circular reference detected in payload');
      visited.add(input);

      const result: Record<string, unknown> = {};
      for (const key of Object.keys(input)) {
        const value = (input as Record<string, unknown>)[key];
        result[key] = this.deepSerialize(value, visited);
      }
      return result;
    }

    throw new Error(`Unsupported type: ${typeof input}`);
  }
}
