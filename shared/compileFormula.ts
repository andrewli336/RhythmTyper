// Both sides compile formulas through this, so neither runs one the other would reject
// The code runs outside any module system, so the fallback formulas must not import anything

export function compileFormula<Calculate = (...args: never[]) => unknown>(
  code: string, label: string,
): { calculate: Calculate } {
  return new Function(`
    ${code}
    if (typeof calculate !== 'function') {
      throw new Error('${label} formula code does not define a calculate function');
    }
    return { calculate };
  `)();
}
