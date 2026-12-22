// Only measureText is used, so an OffscreenCanvas context works too
type MeasuringContext = Pick<CanvasRenderingContext2D, 'measureText'>;

export const wrapText = (ctx: MeasuringContext, text: string | null | undefined, maxWidth: number): string[] => {
  if (!text) return [];

  const fullTextWidth = ctx.measureText(text).width;
  if (fullTextWidth <= maxWidth) {
    return [text];
  }

  const words = text.split(' ');
  const lines: string[] = [];
  let currentLine = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    const testWidth = ctx.measureText(testLine).width;

    if (testWidth <= maxWidth) {
      currentLine = testLine;
    } else {
      if (currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        // One word that's too long, so break it up character by character
        const chars = word.split('');
        let charLine = '';

        for (let j = 0; j < chars.length; j++) {
          const testChar = charLine + chars[j];
          const charWidth = ctx.measureText(testChar).width;

          if (charWidth <= maxWidth) {
            charLine = testChar;
          } else {
            if (charLine) {
              lines.push(charLine);
            }
            charLine = chars[j];
          }
        }

        currentLine = charLine;
      }
    }
  }

  if (currentLine) {
    lines.push(currentLine);
  }

  return lines;
};

// Wraps a typing section's character states at word boundaries
export const wrapTextWithStates = <T extends { char: string }>(
  ctx: MeasuringContext, characterStates: readonly T[] | null | undefined, maxWidth: number,
): T[][] => {
  if (!characterStates || characterStates.length === 0) return [];

  const lines: T[][] = [[]];
  let currentLineIndex = 0;

  let currentWord: T[] = [];
  let currentWordWidth = 0;
  let currentLineWidth = 0;

  const startNewLine = () => {
    currentLineIndex++;
    lines[currentLineIndex] = [];
    currentLineWidth = 0;
  };

  // Words wider than maxWidth break character by character (same as wrapText)
  const flushWord = () => {
    if (currentWord.length === 0) return;

    if (currentWordWidth > maxWidth) {
      if (lines[currentLineIndex].length > 0) startNewLine();
      for (const charState of currentWord) {
        const charWidth = ctx.measureText(charState.char).width;
        if (currentLineWidth + charWidth > maxWidth && lines[currentLineIndex].length > 0) {
          startNewLine();
        }
        lines[currentLineIndex].push(charState);
        currentLineWidth += charWidth;
      }
    } else {
      if (currentLineWidth + currentWordWidth > maxWidth && lines[currentLineIndex].length > 0) {
        startNewLine();
      }
      lines[currentLineIndex].push(...currentWord);
      currentLineWidth += currentWordWidth;
    }

    currentWord = [];
    currentWordWidth = 0;
  };

  for (let i = 0; i < characterStates.length; i++) {
    const charState = characterStates[i];
    const charWidth = ctx.measureText(charState.char).width;

    if (charState.char === ' ') {
      flushWord();

      if (lines[currentLineIndex].length > 0) {
        lines[currentLineIndex].push(charState);
        currentLineWidth += charWidth;
      }
    } else {
      currentWord.push(charState);
      currentWordWidth += charWidth;
    }
  }

  flushWord();

  return lines;
};

// With textBaseline 'middle', the distance from the first line's centre to the last one's
export const calculateMultiLineHeight = (lineCount: number, fontSize: number, lineSpacing = 1.2): number => {
  if (lineCount <= 1) return 0; // A single line has no spacing
  return (lineCount - 1) * (fontSize * lineSpacing);
};
