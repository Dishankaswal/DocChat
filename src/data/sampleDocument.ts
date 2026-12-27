// Built-in sample used by the guided demo. Fictional, safe to share,
// and small enough to answer entirely in the browser at no cost.
//
// The lease is split into headed sections so retrieval and citations
// point at the specific section a fact came from, instead of treating
// the whole document as one chunk.
export interface SampleSection {
  heading: string;
  text: string;
}

export interface DemoCitation {
  citation: number;
  chunkIndex: number;
  fileName: string;
  content: string;
}

export interface DemoAnswer {
  content: string;
  citations: DemoCitation[];
}

export const SAMPLE_SECTIONS: SampleSection[] = [
  {
    heading: 'Parties',
    text: 'The landlord is Harbour View Properties Pty Ltd. The tenant is Alex Morgan. The property is Unit 4, 18 Harbour Street, Sydney NSW 2000.',
  },
  {
    heading: 'Term and rent',
    text: 'The lease starts on 1 February 2027 and ends on 31 January 2028. Rent is AUD 650 per week, payable fortnightly in advance by direct debit. A bond of AUD 2,600 is held by the NSW Rental Bond Board.',
  },
  {
    heading: 'Maintenance',
    text: 'The tenant must report urgent repairs, such as a burst pipe or broken hot water system, to the landlord immediately by phone. Non-urgent maintenance requests must be made in writing and the landlord will respond within seven business days.',
  },
  {
    heading: 'Pets and smoking',
    text: 'Pets are allowed only with prior written approval from the landlord. Smoking is not permitted inside the property at any time.',
  },
  {
    heading: 'Ending the lease',
    text: 'Either party may end the lease at the end of the fixed term by giving at least 30 days written notice. If the tenant breaks the lease early, a break fee of four weeks rent may apply in the first half of the term.',
  },
];

export const SAMPLE_DOCUMENT = {
  id: 'sample-lease',
  file_name: 'sample-lease-agreement.txt',
  extracted_info: [
    'Residential Lease Agreement (Sample)',
    ...SAMPLE_SECTIONS.map((section) => `${section.heading}: ${section.text}`),
  ].join('\n\n'),
};

export const DEMO_QUESTIONS = [
  'How much is the rent and when is it paid?',
  'What happens if I break the lease early?',
  'Are pets allowed?',
  'Who do I contact for urgent repairs?',
];

const NOT_MENTIONED =
  'The sample document does not mention that. Try asking about rent, pets, repairs or ending the lease.';

// Everyday words visitors use, mapped to the words the lease uses, so
// paraphrases ("how long is my lease", "can I have a dog") still land
// on the right sentence.
const SYNONYMS: Record<string, string[]> = {
  long: ['term', 'starts', 'ends'],
  duration: ['term', 'starts', 'ends'],
  length: ['term', 'starts', 'ends'],
  months: ['term', 'starts', 'ends'],
  years: ['term', 'starts', 'ends'],
  cost: ['rent'],
  price: ['rent'],
  pay: ['rent', 'payable'],
  paid: ['rent', 'payable'],
  payment: ['rent', 'payable'],
  deposit: ['bond'],
  leave: ['breaks', 'early', 'ending'],
  leaving: ['breaks', 'early', 'ending'],
  terminate: ['breaks', 'early', 'ending', 'notice'],
  termination: ['breaks', 'early', 'ending', 'notice'],
  dog: ['pets'],
  cat: ['pets'],
  animal: ['pets'],
  animals: ['pets'],
  smoke: ['smoking'],
  allowed: ['permitted'],
  cigarette: ['smoking'],
  repair: ['repairs', 'maintenance'],
  fix: ['repairs', 'maintenance'],
  broken: ['repairs', 'urgent'],
  burst: ['urgent', 'repairs'],
  plumber: ['urgent', 'repairs'],
  contact: ['report', 'phone', 'landlord'],
  call: ['phone', 'report'],
  address: ['property', 'street'],
  located: ['property', 'street'],
};

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'at', 'be', 'by', 'can', 'do', 'does', 'for',
  'how', 'i', 'if', 'in', 'is', 'it', 'me', 'much', 'my', 'of', 'on',
  'or', 'the', 'to', 'what', 'when', 'where', 'who', 'will', 'with',
]);

function tokenize(text: string | null | undefined): string[] {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 1 && !STOP_WORDS.has(word));
}

function splitSentences(text: string): string[] {
  return (text.match(/[^.!?]+[.!?]+/g) || [text]).map((s) => s.trim());
}

const MONTHS: Record<string, number> = {
  january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
  july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
};

function parseLeaseDates(): Array<{ label: string; date: Date }> | null {
  const term = SAMPLE_SECTIONS.find((s) => s.heading === 'Term and rent');
  if (!term) return null;
  const dates = [...term.text.matchAll(/(\d{1,2}) ([A-Za-z]+) (\d{4})/g)].map(
    ([, day, month, year]) => ({
      label: `${day} ${month} ${year}`,
      date: new Date(Number(year), MONTHS[month.toLowerCase()], Number(day)),
    })
  );
  return dates.length === 2 ? dates : null;
}

function durationAnswer(citation: number): string | null {
  const dates = parseLeaseDates();
  if (!dates) return null;
  const days = Math.round((dates[1].date.getTime() - dates[0].date.getTime()) / 86400000) + 1;
  const months = Math.round(days / 30.44);
  return `The lease runs for ${months} months, from ${dates[0].label} to ${dates[1].label}. [${citation}]`;
}

/**
 * Answer a demo question extractively: score every sentence in the
 * sample lease against the question (with synonym expansion for
 * paraphrases), then reply with just the relevant sentence(s) and a
 * citation to the section they came from. No account, API key or
 * network call is involved.
 *
 * Returns { content, citations } where citations are section chunks
 * shaped like the real chat's citation sources.
 */
export function answerDemoQuestion(question: string | null | undefined): DemoAnswer {
  const q = (question || '').trim();
  if (!q) return { content: NOT_MENTIONED, citations: [] };

  // Friendly small talk, so the demo feels like a chat, not a form.
  if (/^(hi|hello|hey|hiya|good (morning|afternoon|evening))\b/i.test(q) && q.length <= 40) {
    return {
      content:
        "Hello! I'm the DocChat demo assistant. Ask me anything about the sample lease, including rent, pets, repairs or ending the lease, and I'll answer with citations.",
      citations: [],
    };
  }
  if (/^(thanks|thank you|bye|goodbye)\b/i.test(q) && q.length <= 40) {
    return {
      content: 'Any time! Sign in to chat with your own documents the same way.',
      citations: [],
    };
  }
  if (/\b(what can you do|who are you|what is (this|docchat))\b/i.test(q)) {
    return {
      content:
        "I'm a guided demo of DocChat. I answer questions about the fictional sample lease beside this chat, citing the exact section each answer came from. Try asking how much the rent is, or whether pets are allowed.",
      citations: [],
    };
  }

  const terms = [...new Set(tokenize(q))];
  const expanded = new Map<string, number>(); // term -> weight
  for (const term of terms) {
    expanded.set(term, 2);
    for (const synonym of SYNONYMS[term] || []) {
      if (!expanded.has(synonym)) expanded.set(synonym, 1);
    }
  }

  const scored = SAMPLE_SECTIONS.flatMap((section, sectionIndex) =>
    splitSentences(section.text).map((sentence) => {
      const words = new Set(tokenize(sentence));
      const headingWords = new Set(tokenize(section.heading));
      let score = 0;
      for (const [term, weight] of expanded) {
        if (words.has(term)) score += weight;
        if (headingWords.has(term)) score += 1;
      }
      // "non-urgent" questions should not land on the urgent sentence.
      if (/non-?urgent|not urgent/i.test(q)) {
        score += /non-urgent/i.test(sentence) ? 4 : -2;
      }
      return { sentence, section, sectionIndex, score };
    })
  )
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.sectionIndex - b.sectionIndex);

  if (!scored.length) return { content: NOT_MENTIONED, citations: [] };

  // Two-part questions ("rent and when is it paid") can cite a second
  // sentence, but only when it is clearly relevant too.
  const picks = [scored[0]];
  if (/\band\b/i.test(q)) {
    const second = scored.find(
      (entry) => entry.sentence !== picks[0].sentence && entry.score >= 3
    );
    if (second) picks.push(second);
  }

  const citations: DemoCitation[] = [];
  const citationFor = (sectionIndex: number): number => {
    const existing = citations.find((c) => c.chunkIndex === sectionIndex);
    if (existing) return existing.citation;
    const section = SAMPLE_SECTIONS[sectionIndex];
    const citation = citations.length + 1;
    citations.push({
      citation,
      chunkIndex: sectionIndex,
      fileName: SAMPLE_DOCUMENT.file_name,
      content: `${section.heading}: ${section.text}`,
    });
    return citation;
  };

  if (/\bhow long\b|\bduration\b|\blength of\b|\bhow many (months|years)\b/i.test(q)) {
    const termIndex = SAMPLE_SECTIONS.findIndex(
      (s) => s.heading === 'Term and rent'
    );
    const content = durationAnswer(citationFor(termIndex));
    if (content) return { content, citations };
  }

  const content = picks
    .map((pick) => `${pick.sentence} [${citationFor(pick.sectionIndex)}]`)
    .join(' ');
  return { content, citations };
}

// Backwards-compatible helper: concise cited answer for a question,
// or the not-mentioned message when nothing was retrieved.
export function buildDemoAnswer(
  cited: Array<{ content: string; citation: number }> | null | undefined,
  question?: string | null
): string {
  if (question) return answerDemoQuestion(question).content;
  if (!cited?.length) return NOT_MENTIONED;
  const firstSentence = splitSentences(cited[0].content)[0];
  return `${firstSentence} [${cited[0].citation}]`;
}
