// Short plain-English privacy overview, shown on the sign-in
// screen and in the signed-in sidebar. The README privacy section
// has the fuller technical detail.
function PrivacyNotice({ className = '' }) {
  return (
    <details className={`privacy-notice ${className}`}>
      <summary>Privacy &amp; how your documents are handled</summary>
      <div className="privacy-notice-body">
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
            You can delete a document, or your whole account, at any
            time.
          </li>
        </ul>
      </div>
    </details>
  );
}

export default PrivacyNotice;
