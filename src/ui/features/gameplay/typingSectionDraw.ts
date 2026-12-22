// Draws typing sections during gameplay
// The timing maths is in rendering/noteApproach.ts

import { COLORS, CANVAS_WIDTH } from '../../../constants/uiConstants';
import { layoutTypingText, drawTypingTextBox, TYPING_TEXT_STYLE } from '../../../core/rendering/typingTextLayout';
import { calculateTypingTextOpacity, calculateTypingProgressBarOpacity } from '../../../core/systems/notes/typingSectionTiming';
import settingsManager from '../../../core/managers/settingsManager';
import { colorWithAlpha } from '../../../core/rendering/colorUtils';
import type { TypingSection } from '../../../../shared/types';
import type { CharacterState } from '../../../core/systems/gameplay/typingSystem';

const typingFade = () => settingsManager.get('visual.typingFadeDuration');

export const drawTypingProgressBar = (ctx: CanvasRenderingContext2D, section: TypingSection, currentTime: number, progress: number | null = null, textBoxBottom: number | null = null): void => {
  // No fade-in, so the bar pops in at startTime, then fades out with the text
  const opacity = calculateTypingProgressBarOpacity(section, currentTime, typingFade());

  if (opacity <= 0) return;

  const barX = CANVAS_WIDTH / 2;
  const barY = textBoxBottom !== null ? textBoxBottom + 30 : 410; // 30px gap below the text box
  const barWidth = 500;
  const barHeight = 8; // Thin and minimal
  const barRadius = 12; // Matches the typing section text box

  const timeProgress = progress !== null ? progress : Math.max(0, Math.min(1, (currentTime - section.startTime) / (section.endTime - section.startTime)));

  ctx.save();
  ctx.globalAlpha = opacity;

  if (ctx.createLinearGradient) {
    const bgGradient = ctx.createLinearGradient(
      barX - barWidth/2, barY - barHeight/2,
      barX - barWidth/2, barY + barHeight/2
    );
    bgGradient.addColorStop(0, 'rgba(15, 23, 42, 0.95)'); // slate-900
    bgGradient.addColorStop(1, 'rgba(30, 41, 59, 0.9)');  // slate-800
    ctx.fillStyle = bgGradient;
  } else {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
  }

  ctx.beginPath();
  ctx.roundRect(barX - barWidth/2, barY - barHeight/2, barWidth, barHeight, barRadius);
  ctx.fill();

  const fillWidth = barWidth * timeProgress;
  ctx.fillStyle = COLORS.primary;
  ctx.beginPath();
  ctx.roundRect(barX - barWidth/2, barY - barHeight/2, fillWidth, barHeight, barRadius);
  ctx.fill();

  // Goes on the full bar, not just the progress
  ctx.strokeStyle = colorWithAlpha(COLORS.primary, 0.6);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(barX - barWidth/2, barY - barHeight/2, barWidth, barHeight, barRadius);
  ctx.stroke();

  ctx.restore();
};

// Returns the Y of the text box's bottom edge
// displayText replaces section.text for the Touchscreen mod
export const drawTypingSectionText = (ctx: CanvasRenderingContext2D, section: TypingSection, currentTime: number, characterStates: readonly CharacterState[] | null = null, displayText: string | null = null, opacityOverride: number | null = null): number | null => {
  const opacity = opacityOverride !== null ? opacityOverride : calculateTypingTextOpacity(section, currentTime, typingFade());

  if (opacity <= 0) return null;

  ctx.save();
  ctx.globalAlpha = opacity;

  // Sets the font and alignment used for measuring on ctx
  const layout = layoutTypingText<CharacterState>(ctx, characterStates || displayText || section.text!);
  const { lines, lineWidths, lineHeight, firstLineY, textX } = layout;
  const { fontSize } = TYPING_TEXT_STYLE; // Used by the space indicator maths below
  drawTypingTextBox(ctx, layout);

  if (!characterStates) {
    ctx.fillStyle = '#ffffff';
    (lines as string[]).forEach((line, index) => {
      const lineY = firstLineY + (index * lineHeight);
      ctx.fillText(line, textX, lineY);

      ctx.globalAlpha = opacity * 0.3;
      ctx.fillStyle = '#000000';
      ctx.fillText(line, textX + 2, lineY + 2);
      ctx.globalAlpha = opacity;
      ctx.fillStyle = '#ffffff';
    });
  } else {
    (lines as CharacterState[][]).forEach((lineChars, lineIndex) => {
      const lineY = firstLineY + (lineIndex * lineHeight);
      const lineWidth = lineWidths[lineIndex];
      let currentX = textX - lineWidth/2;

      lineChars.forEach((charState) => {
        const char = charState.char;
        const state = charState.state;

        let charColor = '#ffffff'; // Default (not typed yet)
        switch (state) {
          case 'correct':
            charColor = '#10b981'; // emerald-500, a brighter green
            break;
          case 'incorrect':
            charColor = '#f59e0b'; // amber-500, orange so it's easier to see
            break;
          case 'current':
            charColor = '#3b82f6'; // blue-500, bright blue for the current character
            break;
          default:
            charColor = '#e5e7eb'; // gray-200, a lighter grey for characters not typed yet
            break;
        }

        const charMetrics = ctx.measureText(char);
        const charWidth = charMetrics.width;

        // Spaces that are wrong or current need special handling
        if (char === ' ' && (state === 'incorrect' || state === 'current')) {
          const spaceIndicatorY = lineY + 25;
          const spaceIndicatorHeight = 4;
          const spaceIndicatorWidth = charWidth * 0.8;

          ctx.fillStyle = charColor;
          ctx.fillRect(
            currentX + charWidth/2 - spaceIndicatorWidth/2,
            spaceIndicatorY - spaceIndicatorHeight/2,
            spaceIndicatorWidth,
            spaceIndicatorHeight
          );

          if (state === 'incorrect') {
            ctx.globalAlpha = opacity * 0.3;
            ctx.fillStyle = charColor;
            ctx.fillRect(
              currentX,
              lineY - fontSize/2 + 10,
              charWidth,
              fontSize - 20
            );
            ctx.globalAlpha = opacity;
          }
        }

        ctx.fillStyle = charColor;
        ctx.fillText(char, currentX + charWidth/2, lineY);

        if (state === 'current') {
          ctx.globalAlpha = opacity * 0.4;
          ctx.fillStyle = '#000000';
          ctx.fillText(char, currentX + charWidth/2 + 2, lineY + 2);
          ctx.globalAlpha = opacity;

          ctx.shadowColor = charColor;
          ctx.shadowBlur = 8;
          ctx.fillStyle = charColor;
          ctx.fillText(char, currentX + charWidth/2, lineY);
          ctx.shadowBlur = 0;
        }

        currentX += charWidth;
      });
    });
  }

  ctx.restore();

  return layout.bottom;
};
