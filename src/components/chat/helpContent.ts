// Help Centre content. Every answer describes behaviour verified in
// the current codebase; keep this in sync when features change.
export interface HelpCategory {
  id: string;
  title: string;
  description: string;
  icon: string;
}

export interface HelpArticle {
  id: string;
  category: string;
  question: string;
  answer: string;
  keywords: string;
}

export const HELP_CATEGORIES: HelpCategory[] = [
  {
    id: 'documents',
    title: 'Upload documents',
    description: 'Upload, organise and index your files.',
    icon: 'upload',
  },
  {
    id: 'chat',
    title: 'Chat with documents',
    description: 'Select documents and ask questions.',
    icon: 'message',
  },
  {
    id: 'citations',
    title: 'Citations & sources',
    description: 'Understand and verify AI-generated answers.',
    icon: 'book',
  },
  {
    id: 'account',
    title: 'Account & preferences',
    description: 'Manage your account and appearance.',
    icon: 'user',
  },
];

export const HELP_ARTICLES: HelpArticle[] = [
  {
    id: 'supported-formats',
    category: 'documents',
    question: 'Which file formats are supported?',
    answer:
      'DocChat accepts PDF, PNG, JPG, JPEG, WebP and GIF files up to 4 MB each, plus TXT, Markdown (.md) and CSV files up to 1 MB each. Word documents (.doc and .docx) are not supported, so export them to PDF first.',
    keywords: 'pdf png jpg jpeg webp gif txt markdown csv format size limit upload word docx',
  },
  {
    id: 'indexing-meaning',
    category: 'documents',
    question: 'What does document indexing mean?',
    answer:
      'Indexing splits a document into sections and stores vector embeddings for them, which lets DocChat find relevant passages by meaning rather than exact words. Indexing usually runs automatically after upload, and you can run Index or Re-index from the document menu in My Documents. Indexing is optional: a document that is not indexed is still searchable through local text search, and a mix of indexed and non-indexed documents searches both ways.',
    keywords: 'index indexed indexing embedding vector semantic search local optional re-index',
  },
  {
    id: 'upload-document',
    category: 'documents',
    question: 'How do I upload a document?',
    answer:
      'Open My Documents and use Upload files, or drag and drop files onto the upload area there. In a chat, you can also use the attach button in the message composer. Uploaded documents appear in My Documents and in the Documents selector.',
    keywords: 'upload add file drag drop attach composer my documents',
  },
  {
    id: 'document-context-limit',
    category: 'documents',
    question: 'What does the document context limit mean?',
    answer:
      'The token count estimates the combined size of the documents you have selected for the current conversation. Selections are limited to an estimated 200,000 tokens in the app, so a very large selection may need to be trimmed before another document can be added. It is a selection estimate, not a monthly allowance, billing quota or credit balance.',
    keywords: 'token tokens limit 200000 context selected estimate account popover',
  },
  {
    id: 'how-answers-work',
    category: 'chat',
    question: 'How does DocChat generate answers?',
    answer:
      'DocChat uses retrieval-augmented generation. When you ask a question, it searches your selected documents for the most relevant sections, then gives those sections to the language model as context so the answer is grounded in your files. The sections used are shown as citations under the answer.',
    keywords: 'rag retrieval augmented generation answer model gemini how works',
  },
  {
    id: 'select-documents',
    category: 'chat',
    question: 'How do I select documents for a conversation?',
    answer:
      'Use the Documents button in the message composer. It shows how many documents are selected, lets you search your files, and tick or untick each one. Selected documents appear as removable chips above the composer, and the selection is kept with the conversation.',
    keywords: 'select documents selector chips checkbox composer choose files conversation',
  },
  {
    id: 'not-finding-information',
    category: 'chat',
    question: 'Why is DocChat not finding information in my documents?',
    answer:
      'Check that the right documents are selected for this conversation and that their status in My Documents is not Failed. Try a more specific question using words that appear in the document, and confirm the information is actually in the selected files. Indexing a document can also improve results for questions phrased differently from the text.',
    keywords: 'not finding missing search results no answer retrieval failed status specific',
  },
  {
    id: 'citations-sources',
    category: 'citations',
    question: 'How do citations and sources work?',
    answer:
      'Numbers in an answer refer to the sections DocChat retrieved from your documents. Expand the Sources section under the answer to see them, and select a citation to open the source viewer beside the conversation with the cited excerpt and, where available, the original page. Citations show where an answer came from so you can check it; they do not guarantee the answer is correct.',
    keywords: 'citation citations sources source viewer excerpt page verify reference',
  },
  {
    id: 'preview-original',
    category: 'citations',
    question: "Why can't I preview my original document?",
    answer:
      'The original file is only previewable when a stored copy exists for that document. When it does not, the source viewer shows the extracted cited excerpt instead. Unavailable originals cannot be recovered, but you can upload the file again to restore the preview.',
    keywords: 'preview original unavailable stored file excerpt viewer pdf page',
  },
  {
    id: 'change-appearance',
    category: 'account',
    question: 'How do I change the appearance?',
    answer:
      'DocChat starts in light mode. Open Settings and choose Light, Dark or System under Appearance in the General tab, or use the appearance toggle at the bottom of the sidebar. System follows your device setting, and your choice is saved on this device.',
    keywords: 'appearance theme light dark system mode settings toggle',
  },
  {
    id: 'manage-account',
    category: 'account',
    question: 'How do I manage my account?',
    answer:
      'Select your name at the bottom of the sidebar to open the account popover, with document context, Manage account, Data & privacy and Sign out. Manage account opens Settings on the Account tab, where you can upload, change or remove your profile photo (JPEG, PNG or WebP, maximum 2 MB), edit your username, see your account details and sign out.',
    keywords: 'account manage popover profile photo picture avatar upload sign out settings identity',
  },
  {
    id: 'delete-account',
    category: 'account',
    question: 'How do I delete my account?',
    answer:
      'Open Settings, go to the Data & privacy tab, and choose Delete account. You will be asked to type DELETE and re-enter your password to confirm. Deletion permanently removes your account, documents and conversations and cannot be undone.',
    keywords: 'delete account remove permanently data privacy password confirm',
  },
];

export function searchHelpArticles(query: string, category: string | null = null): HelpArticle[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return HELP_ARTICLES.filter((article) => {
    if (category && article.category !== category) return false;
    if (!terms.length) return true;
    const haystack =
      `${article.question} ${article.answer} ${article.category} ${article.keywords}`.toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}
