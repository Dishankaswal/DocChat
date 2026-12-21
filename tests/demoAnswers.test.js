import { describe, expect, it } from 'vitest';
import {
  DEMO_QUESTIONS,
  SAMPLE_SECTIONS,
  answerDemoQuestion,
} from '../src/data/sampleDocument.js';

describe('guided demo local answers', () => {
  it('gives a distinct concise answer for each suggested question', () => {
    const answers = DEMO_QUESTIONS.map((q) => answerDemoQuestion(q).content);
    expect(new Set(answers).size).toBe(DEMO_QUESTIONS.length);
    expect(answers[0]).toContain('AUD 650 per week');
    expect(answers[0]).toContain('fortnightly');
    expect(answers[1]).toContain('break fee of four weeks rent');
    expect(answers[2]).toContain('prior written approval');
    expect(answers[3]).toContain('immediately by phone');
    for (const answer of answers) {
      // Concise: never dumps the whole lease.
      expect(answer.length).toBeLessThan(300);
      expect(answer).not.toContain('Harbour View Properties');
    }
  });

  it('cites the specific section each answer came from', () => {
    const rent = answerDemoQuestion('How much is the rent and when is it paid?');
    expect(rent.citations).toHaveLength(1);
    expect(rent.citations[0].content).toContain('Term and rent');
    expect(rent.content).toContain('[1]');

    const pets = answerDemoQuestion('Are pets allowed?');
    expect(pets.citations[0].content).toContain('Pets and smoking');
    expect(pets.citations[0].chunkIndex).toBe(3);
  });

  it('computes lease duration for paraphrased questions', () => {
    for (const q of [
      'how long my lease is',
      'how long lease it',
      'What is the duration of the lease?',
      'How many months is the lease?',
    ]) {
      const { content, citations } = answerDemoQuestion(q);
      expect(content).toContain('12 months');
      expect(content).toContain('1 February 2027');
      expect(content).toContain('31 January 2028');
      expect(citations[0].content).toContain('Term and rent');
    }
  });

  it('handles other paraphrases', () => {
    expect(answerDemoQuestion('Can I have a dog?').content).toContain(
      'prior written approval'
    );
    expect(answerDemoQuestion('How much is the deposit?').content).toContain(
      'AUD 2,600'
    );
    expect(
      answerDemoQuestion('What if I leave early?').content
    ).toContain('break fee');
    expect(
      answerDemoQuestion('Who do I call for a burst pipe?').content
    ).toContain('urgent repairs');
    expect(
      answerDemoQuestion('How do I report non-urgent maintenance?').content
    ).toContain('seven business days');
    expect(answerDemoQuestion('Is smoking allowed?').content).toContain(
      'not permitted'
    );
  });

  it('greets visitors and explains the demo', () => {
    expect(answerDemoQuestion('hello').content).toContain('Hello!');
    expect(answerDemoQuestion('hi').citations).toEqual([]);
    expect(answerDemoQuestion('what can you do?').content).toContain(
      'guided demo'
    );
  });

  it('says plainly when the lease does not mention something', () => {
    const { content, citations } = answerDemoQuestion(
      'What is the wifi password?'
    );
    expect(content).toContain('does not mention');
    expect(citations).toEqual([]);
  });

  it('splits the sample lease into headed sections', () => {
    expect(SAMPLE_SECTIONS.map((s) => s.heading)).toEqual([
      'Parties',
      'Term and rent',
      'Maintenance',
      'Pets and smoking',
      'Ending the lease',
    ]);
  });
});
