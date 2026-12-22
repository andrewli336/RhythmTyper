// Sets the CSS font variables from the font settings in constants/fonts, as soon as it's imported
import { GLOBAL_FONT_FAMILY, CSS_FONT_FAMILY } from '../../../constants/fonts';

const initializeFonts = (): void => {
  document.documentElement.style.setProperty('--app-font', CSS_FONT_FAMILY);

  updateGoogleFontsLink(GLOBAL_FONT_FAMILY);
};

const updateGoogleFontsLink = (fontName: string): void => {
  const existingLink = document.querySelector<HTMLLinkElement>('link[href*="fonts.googleapis.com/css2"]');

  if (existingLink && fontName) {
    const fontParam = fontName.replace(' ', '+');
    const newHref = `https://fonts.googleapis.com/css2?family=${fontParam}:wght@300;400;500;600;700;800;900&display=swap`;

    if (existingLink.href !== newHref) {
      existingLink.href = newHref;
    }
  }
};

initializeFonts();