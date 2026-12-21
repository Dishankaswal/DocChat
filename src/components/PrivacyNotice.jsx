// Plain-language data-flow notice, shown on the sign-in screen and
// in the signed-in sidebar. Keep in sync with the README privacy
// section; both describe the same flow.
function PrivacyNotice({ className = '' }) {
  return (
    <details className={`privacy-notice ${className}`}>
      <summary>Privacy &amp; how your documents are handled</summary>
      <div className="privacy-notice-body">
        <p>
          Your documents and chats are stored in Supabase (Postgres with
          Row Level Security, so only your account can read them).
          Questions and document sections are sent through a Netlify
          serverless function to Google Gemini to generate answers and
          search embeddings; the Gemini key never reaches your browser.
        </p>
        <p>
          This deployment runs on free tiers. Content sent to the Gemini
          API on an unpaid tier may be used by Google to improve its
          products and may be reviewed by humans, per Google&apos;s Gemini
          API terms — do not upload sensitive or confidential documents.
        </p>
        <p>
          Original files are kept in a private storage bucket only
          your account can read. Deleting a document removes the
          original, its extracted text and search chunks, and blanks
          citation excerpts copied into saved chats. You can delete
          your whole account from the sidebar (typed confirmation +
          password); that removes your originals, documents, chats
          and account.
        </p>
      </div>
    </details>
  );
}

export default PrivacyNotice;
