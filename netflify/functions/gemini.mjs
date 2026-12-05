import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';

export default async function handler(request) {
  if (request.method !== 'POST') {
    return Response.json(
      { error: 'Method not allowed' },
      { status: 405 }
    );
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    const supabaseUrl = process.env.VITE_SUPABASE_URL;
    const supabaseKey = process.env.VITE_SUPABASE_KEY;

    if (!apiKey || !supabaseUrl || !supabaseKey) {
      return Response.json(
        { error: 'Server configuration error' },
        { status: 500 }
      );
    }

    // Verify Supabase authentication
    const authHeader = request.headers.get('authorization');

    if (!authHeader?.startsWith('Bearer ')) {
      return Response.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const token = authHeader.substring(7);

    const supabase = createClient(
      supabaseUrl,
      supabaseKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false
        }
      }
    );

    const {
      data: { user },
      error
    } = await supabase.auth.getUser(token);

    if (error || !user || !user.email_confirmed_at) {
      return Response.json(
        { error: 'Unauthorized or unverified user' },
        { status: 401 }
      );
    }

    // Validate request
    const { contents } = await request.json();

    if (!Array.isArray(contents) || contents.length === 0) {
      return Response.json(
        { error: 'Invalid request contents' },
        { status: 400 }
      );
    }

    // Secure server-side Gemini client
    const ai = new GoogleGenAI({
      apiKey
    });

    const response = await ai.models.generateContentStream({
      model: 'gemini-3.5-flash-lite',
      contents,
      config: {
        maxOutputTokens: 8192
      }
    });

    // Stream AI responses to frontend
    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of response) {
            if (chunk.text) {
              controller.enqueue(
                encoder.encode(chunk.text)
              );
            }
          }

          controller.close();
        } catch (error) {
          console.error('Gemini streaming failed');
          controller.error(error);
        }
      }
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store'
      }
    });

  } catch (error) {
    console.error('Gemini request failed');

    return Response.json(
      { error: 'Unable to generate AI response' },
      { status: 500 }
    );
  }
}