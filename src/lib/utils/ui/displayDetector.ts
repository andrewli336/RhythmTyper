// The screen's diagonal in inches, very roughly, as it assumes about 110 PPI
function estimatedInches(): number {
  const devicePixelRatio = window.devicePixelRatio || 1;
  const physicalWidth = window.screen.width * devicePixelRatio;
  const physicalHeight = window.screen.height * devicePixelRatio;
  return Math.round(Math.sqrt(physicalWidth ** 2 + physicalHeight ** 2) / 110);
}

// The recommended UI scale (0.75, 1.0, 1.25 or 1.5) based on the estimated diagonal
export function getOptimalUIScale(): number {
  const inches = estimatedInches();

  if (inches >= 40) {
    // Large displays (iMac 27", large monitors) - 150%
    return 1.5;
  } else if (inches >= 35) {
    // Desktop monitors (24"-27") - 125%
    return 1.25;
  } else if (inches >= 13) {
    // Laptop displays (13"-15" MacBooks, laptops) - 100%
    return 1.0;
  } else {
    // Small displays (<13") - 75%
    return 0.75;
  }
}
