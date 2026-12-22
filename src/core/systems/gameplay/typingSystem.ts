// Typing section input: what each keystroke does to a section's state
import { CORE_KEY_SET } from '../../../../shared/keys';
import type { MapTypingSection } from '../../../types/notes';

// `correctText` is the typed start that matches, and `typedText` adds undeleted wrong characters
export interface TypingState {
  section: MapTypingSection;
  currentIndex: number;
  typedText: string;
  keystrokes: number;
  correctText: string;
  isComplete: boolean;
  isMissed: boolean;
  startTime: number;
  targetText: string;
}

// `blocked` means refused until an earlier wrong character is deleted
interface TypingInputResult {
  type: 'blocked' | 'correct' | 'ignored' | 'incorrect';
  isComplete: boolean;
}

type CharacterStateName = 'pending' | 'correct' | 'incorrect' | 'current';

export interface CharacterState {
  char: string;
  state: CharacterStateName;
}

export interface FadingTypingState {
  section: MapTypingSection;
  characterStates: CharacterState[];
}
const TOUCHSCREEN_SUPPORTED_CHARS = CORE_KEY_SET;

// Characters the touchscreen keyboard lacks become '.'
export const convertTextForTouchscreen = (text: string): string => {
  return text
    .split('')
    .map(char => {
      const lower = char.toLowerCase();
      if (TOUCHSCREEN_SUPPORTED_CHARS.has(lower)) {
        return lower;
      }
      return '.';
    })
    .join('');
};

export const createTypingState = (
  section: MapTypingSection, options: { convertForTouchscreen?: boolean } = {}
): TypingState => {
  const { convertForTouchscreen = false } = options;
  // A section in a play always has its text
  const targetText = convertForTouchscreen
    ? convertTextForTouchscreen(section.text!)
    : section.text!;

  return {
    section,
    currentIndex: 0,
    typedText: '',
    keystrokes: 0, // Characters entered, right or wrong (gross WPM)
    correctText: '',
    isComplete: false,
    isMissed: false,
    startTime: section.startTime,
    targetText
  };
};

// ignoreIncorrect (touchscreen) ignores wrong inputs instead of recording them
export function processTypingInput(
  typingState: TypingState, char: string, { ignoreIncorrect = false }: { ignoreIncorrect?: boolean } = {}
): { typingState: TypingState; result: TypingInputResult | null } {
  if (typingState.isComplete || typingState.isMissed) return { typingState, result: null };

  const { targetText, currentIndex, typedText, correctText } = typingState;

  // A wrong character has to be deleted before you can type more
  if (!ignoreIncorrect && typedText.length > correctText.length) {
    return { typingState, result: { type: 'blocked', isComplete: false } };
  }

  if (char === targetText[currentIndex]) {
    const isComplete = currentIndex + 1 >= targetText.length;
    return {
      typingState: {
        ...typingState,
        currentIndex: currentIndex + 1,
        typedText: typedText + char,
        correctText: correctText + char,
        keystrokes: typingState.keystrokes + 1,
        isComplete
      },
      result: { type: 'correct', isComplete },
    };
  }

  // A wrong first character is ignored so you can keep trying
  if (currentIndex === 0 || ignoreIncorrect) {
    return { typingState, result: { type: 'ignored', isComplete: false } };
  }

  return {
    typingState: { ...typingState, typedText: typedText + char, keystrokes: typingState.keystrokes + 1 },
    result: { type: 'incorrect', isComplete: false },
  };
}

export function processTypingBackspace(typingState: TypingState): TypingState {
  const { typedText, correctText, currentIndex } = typingState;
  if (typingState.isComplete || typingState.isMissed || typedText.length === 0) return typingState;

  const newTypedText = typedText.slice(0, -1);
  const shrunk = newTypedText.length < correctText.length;
  return {
    ...typingState,
    currentIndex: shrunk ? newTypedText.length : currentIndex,
    typedText: newTypedText,
    correctText: shrunk ? newTypedText : correctText,
    isComplete: false
  };
}

export const getCharacterStates = (typingState: TypingState | null | undefined): CharacterState[] => {
  if (!typingState) return [];

  const { targetText, typedText, correctText, currentIndex } = typingState;
  const chars: CharacterState[] = [];

  for (let i = 0; i < targetText.length; i++) {
    const char = targetText[i];
    let state: CharacterStateName = 'pending';

    if (i < correctText.length) {
      state = 'correct';
    } else if (i < typedText.length) {
      state = 'incorrect';
    } else if (i === currentIndex) {
      state = 'current';
    }

    chars.push({ char, state });
  }

  return chars;
};

// For a section that's visible but not active (fading in or out)
export const getVisibleSectionCharacterStates = (
  section: MapTypingSection, fadingState: FadingTypingState | null | undefined, displayText?: string | null
): CharacterState[] => {
  const hasFadingState = fadingState && fadingState.section && fadingState.section.id === section.id;

  if (hasFadingState) {
    // Keeps the completed/missed look while it fades out
    return fadingState.characterStates;
  }

  // All pending while it fades in, so the spacing doesn't flash when it becomes active
  const textToUse = displayText || section.text!;
  return textToUse.split('').map((char, index): CharacterState => ({
    char,
    state: index === 0 ? 'current' : 'pending'
  }));
};