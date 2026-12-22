import { useEffect, useRef } from 'react';
import { sizeCanvas } from '../../../core/rendering/simpleCanvasSetup';
import { createDrawMapCard, type CardMap, type MapCardDeps } from '../selection/MapCardRenderer';
import type { MapAssetsSource } from '../../../core/systems/maps/mapAssets';
import { s } from '../../uiScaling';
import { loadBackgroundImage } from '../../../core/systems/maps/mapAssets';

// difficultyName limits the card to that difficulty
// Art for an online map comes as URLs, and art for a local map comes by its storage key
type MapCardCanvasMap = CardMap & Omit<MapAssetsSource, 'backgroundFiles'> & {
  backgroundFiles?: readonly { filename: string; url?: string }[];
};

// The URL an image was loaded from, so if the URL changes it loads again
type TaggedImage = HTMLImageElement & { _src?: string };

interface MapCardCanvasProps {
  map: MapCardCanvasMap | null | undefined;
  difficultyName?: string | null;
  activeMods?: MapCardDeps['activeMods'];
}

const CARD_HEIGHT = 90;

function MapCardCanvas({ map, difficultyName, activeMods = [] }: MapCardCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bgImageRef = useRef<TaggedImage | null>(null);
  // The map bgImageRef holds art for, so a new map never shows the last one's art
  const bgMapRef = useRef<MapCardCanvasMap | null>(null);
  // The art being loaded, so a rerender doesn't start the same load again
  const bgRequestRef = useRef<unknown>(null);
  // The latest draw, so a load that lands later draws with the current mods and difficulty
  const drawRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!map) return;
    if (bgMapRef.current !== map) {
      bgMapRef.current = map;
      bgImageRef.current = null;
      bgRequestRef.current = null;
    }

    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const cardWidth = canvas.parentElement?.clientWidth || 400;
      const cardHeight = s(CARD_HEIGHT);
      const ctx = sizeCanvas(canvas, cardWidth, cardHeight);
      ctx.clearRect(0, 0, cardWidth, cardHeight);

      const selectedDiff = difficultyName
        ? map.difficulties?.find(d => d.name === difficultyName) || map.difficulties?.[0]
        : null;

      const mapObj: CardMap = {
        ...map,
        backgroundImage: bgImageRef.current,
        _isDifficultyEntry: !!difficultyName,
        _selectedDifficulty: selectedDiff || { name: difficultyName || '', starRating: 0 },
      };

      const drawCard = createDrawMapCard({
        ctx,
        hoveredElement: null,
        selectedDifficulty: 0,
        activeMods,
        blurFactor: 0,
      });
      drawCard(0, 0, cardWidth, cardHeight, mapObj, 0, false);
    };
    drawRef.current = draw;

    const imgUrl = map.backgroundFiles?.[0]?.url;
    if (map.backgroundImage) {
      bgImageRef.current = map.backgroundImage;
    } else if (map.key) {
      // A local map, whose art is a Blob in its own row rather than a URL
      if (!bgImageRef.current && bgRequestRef.current !== map) {
        bgRequestRef.current = map;
        loadBackgroundImage(map).then(img => {
          if (bgRequestRef.current !== map) return;
          bgImageRef.current = img;
          drawRef.current();
        }).catch(error => console.error(error));
      }
    } else if (imgUrl && bgImageRef.current?._src !== imgUrl && bgRequestRef.current !== imgUrl) {
      bgRequestRef.current = imgUrl;
      const img: TaggedImage = new Image();
      img.crossOrigin = 'anonymous';
      img.src = imgUrl;
      img._src = imgUrl;
      img.onload = () => { if (bgRequestRef.current === imgUrl) { bgImageRef.current = img; drawRef.current(); } };
      img.onerror = () => { if (bgRequestRef.current === imgUrl) { bgImageRef.current = null; drawRef.current(); } };
    }
    draw();
  }, [map, difficultyName, activeMods]);

  return <canvas ref={canvasRef} style={{ width: '100%', borderRadius: '8px' }} />;
}

export default MapCardCanvas;
