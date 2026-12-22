// Censors chat on the server before it's stored, so every player sees the same text
import {
  RegExpMatcher, TextCensor, englishDataset, englishRecommendedTransformers, asteriskCensorStrategy,
} from "obscenity";

const matcher = new RegExpMatcher({
  ...englishDataset.build(),
  ...englishRecommendedTransformers,
});
const censor = new TextCensor().setStrategy(asteriskCensorStrategy());

function censorChatText(text: string): string {
  const matches = matcher.getAllMatches(text);
  return matches.length ? censor.applyTo(text, matches) : text;
}

export { censorChatText };
