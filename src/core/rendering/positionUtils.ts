import { CANVAS_WIDTH, CANVAS_HEIGHT } from '../../constants/uiConstants';

export const getEdgePositions = () => {
  // In canvas units; the game transform scales them to the screen
  const width = CANVAS_WIDTH;
  const height = CANVAS_HEIGHT;

  return {
    topLeft: { x: 20, y: 50 },
    topCenter: { x: width / 2, y: 50 },
    topRight: { x: width - 20, y: 50 },

    centerLeft: { x: 20, y: height / 2 },
    center: { x: width / 2, y: height / 2 },
    centerRight: { x: width - 20, y: height / 2 },

    bottomLeft: { x: 20, y: height - 50 },
    bottomCenter: { x: width / 2, y: height - 50 },
    bottomRight: { x: width - 20, y: height - 50 }
  };
};
// The skip intro button, drawn and hit-tested from this one rect
export const getSkipIntroButtonRect = () => {
  const { center } = getEdgePositions();
  const width = 200;
  const height = 50;
  return { x: center.x - width / 2, y: center.y + 70, width, height };
};
