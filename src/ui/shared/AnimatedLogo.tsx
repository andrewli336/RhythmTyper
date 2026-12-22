import { useRef, useEffect } from 'react';
import { sizeCanvas } from '../../core/rendering/simpleCanvasSetup';
import { drawShape } from "../../core/rendering/skinShapes";
import { UI_FONT } from '../../constants/fonts';
import { useSettingsCategories } from '../../hooks/useSetting';

interface LogoCircle {
  baseX: number;
  baseY: number;
  currentX: number;
  currentY: number;
  velocityX: number;
  velocityY: number;
}

const AnimatedLogo = () => {
  const settings = useSettingsCategories('visual', 'ui');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number | null>(null);
  const mouseRef = useRef({ x: -1000, y: -1000 });
  const circlePositions = useRef<LogoCircle[]>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const displayWidth = canvas.offsetWidth;
    const displayHeight = canvas.offsetHeight;
    const ctx = sizeCanvas(canvas, displayWidth, displayHeight);

    const topRow = ['r', 'h', 'y', 't', 'h', 'm'];
    const bottomRow = ['t', 'y', 'p', 'e', 'r'];

    const circleRadius = 35;
    const circleSpacing = 85;
    const letterSpacing = 12;

    const topRowWidth = topRow.length * circleSpacing - letterSpacing;
    const bottomRowWidth = bottomRow.length * circleSpacing - letterSpacing;

    const topRowX = (displayWidth - topRowWidth) / 2 + circleRadius;
    const bottomRowX = (displayWidth - bottomRowWidth) / 2 + circleRadius;
    const topRowY = displayHeight / 2 - circleRadius - 20;
    const bottomRowY = displayHeight / 2 + circleRadius + 20;

    if (circlePositions.current.length === 0) {
      const rowCircles = (letters: string[], x: number, y: number) => letters.map((_, index) => ({
        baseX: x + index * circleSpacing, baseY: y,
        currentX: x + index * circleSpacing, currentY: y,
        velocityX: 0, velocityY: 0
      }));
      circlePositions.current = [
        ...rowCircles(topRow, topRowX, topRowY),
        ...rowCircles(bottomRow, bottomRowX, bottomRowY),
      ];
    }

    const handleMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const scale = settings.ui.scale || 1;
      mouseRef.current = {
        x: (e.clientX - rect.left) / scale,
        y: (e.clientY - rect.top) / scale
      };
    };

    const handleMouseLeave = () => {
      mouseRef.current = { x: -1000, y: -1000 };
    };

    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('mouseleave', handleMouseLeave);

    const getAnimatedColor = (index: number, time: number, isTopRow: boolean) => {
      const hueOffset = (index * 30 + time * 50) % 360;
      const rowOffset = isTopRow ? 0 : 180;
      return `hsl(${hueOffset + rowOffset}, 70%, 60%)`;
    };

    const startTime = Date.now();

    const animate = () => {
      const currentTime = (Date.now() - startTime) / 1000;

      ctx.clearRect(0, 0, displayWidth, displayHeight);

      circlePositions.current.forEach((circle) => {
        const dx = mouseRef.current.x - circle.currentX;
        const dy = mouseRef.current.y - circle.currentY;
        const distance = Math.sqrt(dx * dx + dy * dy);

        const repulsionRadius = 120;
        const repulsionStrength = 80;

        if (distance < repulsionRadius && distance > 0) {
          const force = (1 - distance / repulsionRadius) * repulsionStrength;
          const forceX = -(dx / distance) * force;
          const forceY = -(dy / distance) * force;

          circle.velocityX += forceX * 0.1;
          circle.velocityY += forceY * 0.1;
        }

        const springStrength = 0.08;
        const returnX = (circle.baseX - circle.currentX) * springStrength;
        const returnY = (circle.baseY - circle.currentY) * springStrength;

        circle.velocityX += returnX;
        circle.velocityY += returnY;

        circle.velocityX *= 0.88;
        circle.velocityY *= 0.88;

        circle.currentX += circle.velocityX;
        circle.currentY += circle.velocityY;
      });

      [...topRow, ...bottomRow].forEach((letter, index) => {
        const circle = circlePositions.current[index]!;
        const isTopRow = index < topRow.length;

        const phaseOffset = isTopRow ? 0 : Math.PI;
        const waveIndex = isTopRow ? index : index - topRow.length;
        const hoverOffset = Math.sin(currentTime * 2 + waveIndex * 0.5 + phaseOffset) * 5;
        const actualY = circle.currentY + hoverOffset;

        ctx.fillStyle = ctx.shadowColor = getAnimatedColor(index, currentTime, isTopRow);
        ctx.shadowBlur = 20;

        drawShape(ctx, circle.currentX, actualY, circleRadius, false, true);

        ctx.shadowBlur = 0;

        ctx.fillStyle = '#ffffff';
        ctx.font = `bold 26px ${UI_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(letter, circle.currentX, actualY);
      });

      animationRef.current = requestAnimationFrame(animate);
    };

    animate();

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
      canvas.removeEventListener('mousemove', handleMouseMove);
      canvas.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, [settings.visual.shapeType, settings.ui.scale]);

  return (
    <div style={{
      width: '100%',
      maxWidth: '800px',
      height: '320px',
      marginBottom: '2rem',
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
    }}>
      <canvas
        ref={canvasRef}
        style={{
          width: '100%',
          maxWidth: '800px',
          height: '320px',
          cursor: 'default',
        }}
      />
    </div>
  );
};

export default AnimatedLogo;