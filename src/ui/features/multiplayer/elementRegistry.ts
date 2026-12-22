// A reusable registry of elements for canvas hit-testing

export interface RegistryRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ElementRegistry {
  reset(): void;
  register(id: string, x: number, y: number, w: number, h: number): void;
  getAt(x: number, y: number): string | null;
}

export function createElementRegistry(): ElementRegistry {
  let elements: (RegistryRect & { id: string })[] = [];

  return {
    reset() {
      elements = [];
    },
    register(id, x, y, w, h) {
      elements.push({ id, x, y, w, h });
    },
    getAt(x, y) {
      for (let i = elements.length - 1; i >= 0; i--) {
        const el = elements[i];
        if (x >= el.x && x <= el.x + el.w && y >= el.y && y <= el.y + el.h) {
          return el.id;
        }
      }
      return null;
    },
  };
}
