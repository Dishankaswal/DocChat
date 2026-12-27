import { useId, useState } from 'react';

// Short plain-English privacy overview, shown on the sign-in
// screen and in the signed-in sidebar. The README privacy section
// has the fuller technical detail.
//
// The animated variant (sign-in page) uses a button disclosure so
// expansion can transition smoothly downwards without the native
// details element snapping open. Other surfaces keep the plain
// details element unchanged.
interface PrivacyNoticeProps {
  className?: string;
  animated?: boolean;
}

function PrivacyNotice({ className = '', animated = false }: PrivacyNoticeProps) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();

  const items = (
    <ul>
      <li>
        Your documents and chats are stored privately in Supabase, and
        only your account can access them.
      </li>
      <li>
        To answer your questions, relevant document text is sent to
        Google Gemini. This uses a free service, so please don&apos;t
        upload sensitive documents.
      </li>
      <li>
        Documents and chats are kept until you delete them. AI usage
        records are purged after 90 days. You can export your data or
        delete a document, or your whole account, at any time.
      </li>
    </ul>
  );

  if (!animated) {
    return (
      <details className={`privacy-notice ${className}`}>
        <summary>Privacy &amp; how your documents are handled</summary>
        <div className="privacy-notice-body">{items}</div>
      </details>
    );
  }

  return (
    <div className={`privacy-notice ${className}`}>
      <button
        type="button"
        className="privacy-notice-toggle"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((value) => !value)}
      >
        <svg
          className="privacy-notice-chevron"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
        <span>Privacy &amp; how your documents are handled</span>
      </button>
      <div
        id={bodyId}
        role="region"
        aria-label="Privacy and how your documents are handled"
        aria-hidden={!open}
        className={`privacy-notice-body privacy-notice-animated${open ? ' is-open' : ''}`}
      >
        <div className="privacy-notice-inner">{items}</div>
      </div>
    </div>
  );
}

export default PrivacyNotice;
