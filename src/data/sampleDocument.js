// Built-in sample used by the guided demo. Fictional, safe to share,
// and small enough to chunk/rank entirely in the browser at no cost.
export const SAMPLE_DOCUMENT = {
  id: 'sample-lease',
  file_name: 'sample-lease-agreement.txt',
  extracted_info: `Residential Lease Agreement — Sample

Parties: The landlord is Harbour View Properties Pty Ltd. The tenant is Alex Morgan. The property is Unit 4, 18 Harbour Street, Sydney NSW 2000.

Term and rent: The lease starts on 1 February 2027 and ends on 31 January 2028. Rent is AUD 650 per week, payable fortnightly in advance by direct debit. A bond of AUD 2,600 is held by the NSW Rental Bond Board.

Maintenance: The tenant must report urgent repairs, such as a burst pipe or broken hot water system, to the landlord immediately by phone. Non-urgent maintenance requests must be made in writing and the landlord will respond within seven business days.

Pets and smoking: Pets are allowed only with prior written approval from the landlord. Smoking is not permitted inside the property at any time.

Ending the lease: Either party may end the lease at the end of the fixed term by giving at least 30 days written notice. If the tenant breaks the lease early, a break fee of four weeks rent may apply in the first half of the term.`,
};

export const DEMO_QUESTIONS = [
  'How much is the rent and when is it paid?',
  'What happens if I break the lease early?',
  'Are pets allowed?',
  'Who do I contact for urgent repairs?',
];

// Extractive demo answer: quote the top retrieved sections with
// citations. No account, API key or network call is involved, so the
// demo is free to run and cannot leak a visitor's data.
export function buildDemoAnswer(cited) {
  if (!cited.length) {
    return 'The sample document does not mention that. Try asking about rent, pets, repairs or ending the lease.';
  }
  const lines = cited.map(
    (chunk) => `${chunk.content.trim()} [${chunk.citation}]`
  );
  return `From the sample lease:\n\n${lines.join('\n\n')}`;
}
