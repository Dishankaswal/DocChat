import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isConversationalMessage } from '../shared/conversation.mjs';

describe('conversational intent', () => {
  it('classifies greetings, gratitude and acknowledgements as conversational', () => {
    for (const message of [
      'great perfect!',
      'Great, perfect',
      'thanks!',
      'Thank you so much',
      'hi',
      'Hello there',
      'good morning',
      'how are you?',
      'awesome, thanks',
      'ok got it',
      'sounds good',
      'well done',
      'bye!',
      'that is very helpful, thanks',
      '👍 thanks',
    ]) {
      expect(isConversationalMessage(message), message).toBe(true);
    }
  });

  it('never classifies document questions or follow-ups as conversational', () => {
    for (const message of [
      'What is the rent?',
      'great, and the bond?',
      'thanks, what about page 2?',
      'perfect, when does the lease end',
      'How much is the bond',
      'Summarise this document',
      'and the notice period',
      'page 3',
      'rent',
      'good',
      'What does great mean in this contract?',
      'thanks for the lease summary, now explain clause 4',
      '',
      '   ',
    ]) {
      expect(isConversationalMessage(message), message).toBe(false);
    }
  });

  it('server skips retrieval and client labels pending state for conversation', () => {
    const fn = readFileSync('netlify/functions/gemini.mjs', 'utf8');
    expect(fn).toContain('isConversationalMessage(question)');
    expect(fn).toContain('const rawDocumentIds = conversational ? [] : body.documentIds || [];');
    expect(fn).toContain("mode = conversational ? 'conversation'");
    const hook = readFileSync('src/hooks/useDocChat.js', 'utf8');
    expect(hook).toContain("retrieval: { mode: 'conversation', count: 0 }");
  });
});
