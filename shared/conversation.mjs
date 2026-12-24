// Conservative conversational-intent detection, shared by the
// client (pending-state labelling) and the chat function (skipping
// retrieval). A message only counts as conversational when the
// whole message is social: greetings, gratitude, acknowledgements
// or simple pleasantries with no question and no content words.
// Anything that could be a document question or a contextual
// follow-up ("great, and the bond?", "thanks, what about page 2?")
// returns false and keeps the full RAG pipeline.

const SOCIAL_WORDS = new Set([
  'hi', 'hello', 'hey', 'hiya', 'yo', 'gday', 'morning', 'afternoon',
  'evening', 'good', 'great', 'perfect', 'awesome', 'amazing',
  'excellent', 'brilliant', 'fantastic', 'wonderful', 'nice', 'cool',
  'sweet', 'lovely', 'super', 'thanks', 'thank', 'you', 'thx', 'ty',
  'cheers', 'please', 'ok', 'okay', 'k', 'alright', 'right', 'sure',
  'yes', 'yeah', 'yep', 'yup', 'no', 'nope', 'got', 'it', 'understood',
  'sounds', 'looks', 'seems', 'well', 'done', 'job', 'work', 'very',
  'so', 'much', 'many', 'a', 'lot', 'really', 'truly', 'appreciated',
  'appreciate', 'welcome', 'bye', 'goodbye', 'see', 'later', 'soon',
  'take', 'care', 'how', 'are', 'is', 'going', 'day', 'today',
  'there', 'mate', 'friend', 'everyone', 'all', 'that', 'this',
  'helpful', 'useful', 'clear', 'makes', 'sense', 'now', 'then',
  'again', 'congrats', 'congratulations', 'happy', 'glad', 'pleased',
  'impressive', 'neat', 'tidy', 'sorted', 'fixed', 'works', 'working',
]);

const SOCIAL_PHRASES = [
  /^(good\s+)?(morning|afternoon|evening)(\s+there)?$/,
  /^how\s+(are\s+you|is\s+it\s+going|are\s+things)$/,
  /^(thanks|thank\s+you)(\s+(so\s+much|very\s+much|a\s+lot|again))?$/,
  /^(great|perfect|awesome|excellent|brilliant|fantastic|amazing|wonderful|nice|cool|sweet|lovely|super|neat|impressive)(\s+(great|perfect|awesome|excellent|brilliant|fantastic|amazing|wonderful|nice|cool|sweet|lovely|super|neat|impressive|job|work|thanks|thank\s+you))*$/,
  /^(ok|okay|alright|sure|yes|yeah|yep|got\s+it|understood|sounds\s+good|makes\s+sense|that\s+helps|very\s+helpful|so\s+helpful)(\s+(got\s+it|thanks|thank\s+you))?$/,
  /^(hi|hello|hey|hiya|yo|gday)(\s+(there|mate|everyone|all))?$/,
  /^(bye|goodbye|see\s+you(\s+(later|soon))?|take\s+care)$/,
  /^(well\s+done|good\s+job|good\s+work|congrats|congratulations)$/,
];

export function isConversationalMessage(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 80) return false;
  const normalised = trimmed
    .toLowerCase()
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalised) return false;
  // Exact social phrases stay conversational even with a question
  // mark ("how are you?"); any other question retrieves.
  if (SOCIAL_PHRASES.some((pattern) => pattern.test(normalised))) return true;
  if (trimmed.includes('?')) return false;
  const words = normalised.split(' ');
  // Short messages made entirely of social vocabulary, with at
  // least one clearly social anchor word, are conversational.
  const anchors = ['thanks', 'thank', 'hi', 'hello', 'hey', 'great', 'perfect', 'awesome', 'bye', 'cheers', 'congrats'];
  return words.length <= 6
    && words.every((word) => SOCIAL_WORDS.has(word))
    && words.some((word) => anchors.includes(word));
}
