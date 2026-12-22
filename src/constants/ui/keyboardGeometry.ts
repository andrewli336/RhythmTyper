// Where the gameplay keyboard sits on the 1920×1080 canvas
interface KeyboardGeometry {
  keySize: number;
  keySpacing: number;
  rowSpacing: number;
  baseX: number;
  baseY: number;
  rowOffsets: readonly number[];
}

export const KEYBOARD_LAYOUT: KeyboardGeometry = {
  keySize: 130,
  keySpacing: 145,
  rowSpacing: 160,
  baseX: -80,
  baseY: 450,
  rowOffsets: [1.75, 2, 2.5], // The physical ANSI/ISO stagger (Q→A +0.25, A→Z +0.5)
};
