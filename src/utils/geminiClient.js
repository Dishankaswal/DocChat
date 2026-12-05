import supabase from '../supabaseClient';

export async function* generateGeminiStream(contents) {
  // Get the authenticated user's session
  const { data: { session }, error } =
    await supabase.auth.getSession();

  if (error || !session?.access_token) {
    throw new Error('Please sign in to continue.');
  }

  // Send request to the secure Netlify backend
  const response = await fetch('/.netlify/functions/gemini', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`
    },
    body: JSON.stringify({ contents })
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));

    throw new Error(
      errorData.error || `AI request failed (${response.status})`
    );
  }

  if (!response.body) {
    throw new Error('No response received from AI.');
  }

  // Read the streaming response
  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      const text = decoder.decode(value, { stream: true });

      if (text) {
        yield { text };
      }
    }

    const remaining = decoder.decode();

    if (remaining) {
      yield { text: remaining };
    }
  } finally {
    reader.releaseLock();
  }
}