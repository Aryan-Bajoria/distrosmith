/** Holds values until the page closes, for browsers and frames that refuse to store anything. */
class TemporaryStorage implements Storage {
  readonly #items = new Map<string, string>();
  [name: string]: unknown;
  get length(): number {
    return this.#items.size;
  }
  key(index: number): string | null {
    return [...this.#items.keys()][index] ?? null;
  }
  getItem(key: string): string | null {
    return this.#items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.#items.set(key, value);
  }
  removeItem(key: string): void {
    this.#items.delete(key);
  }
  clear(): void {
    this.#items.clear();
  }
}

function open(): Storage {
  try {
    localStorage.getItem('');
    return localStorage;
  } catch {
    return new TemporaryStorage();
  }
}

export const storage = open();
