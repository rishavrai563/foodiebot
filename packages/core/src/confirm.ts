const YES_LEAD = '(?:yes|yep|yeah|yup|ok|okay|sure|haan|ha|han|ji|haan\\s+ji|bilkul)';
const ACTION_TAIL =
  '(?:please|plz|confirm|confirmed|place\\s+it|place\\s+order|place\\s+the\\s+order|go\\s+ahead|proceed|do\\s+it|sounds\\s+good|kar\\s*do|order\\s+kar\\s*do|confirm\\s+kar\\s*do|book\\s+kar\\s*do|order\\s+kar|ji|bilkul|sahi\\s+hai|theek\\s+hai|thik\\s+hai)';

const PURE_AFFIRMATIVE_RE = new RegExp(
  `^(?:${YES_LEAD}(?:[,\\s]+${ACTION_TAIL})?|${ACTION_TAIL}(?:[,\\s]+(?:please|plz|ji))?)[.!?\\s]*$`,
  'i',
);

const CANCEL_LEAD = '(?:no|nope|nah|nahi|nahin)';
const CANCEL_TAIL =
  "(?:cancel|cancel\\s+it|stop|never\\s*mind|don'?t|don'?t\\s+order|mat\\s+karo|cancel\\s+kar\\s*do|ruko|rehne\\s+do|rehndo|please|plz)";

const PURE_CANCEL_RE = new RegExp(
  `^(?:${CANCEL_LEAD}(?:[,\\s]+${CANCEL_TAIL})?|${CANCEL_TAIL})[.!?\\s]*$`,
  'i',
);

export function isPureAffirmative(text: string): boolean {
  return PURE_AFFIRMATIVE_RE.test(text.trim());
}

export function isPureCancel(text: string): boolean {
  return PURE_CANCEL_RE.test(text.trim());
}
