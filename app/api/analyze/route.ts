import { NextResponse } from 'next/server';

const GIT_SCRAPPER_URL = process.env.GIT_SCRAPPER_URL || 'http://localhost:3001';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { repoUrl } = body;

    if (!repoUrl) {
      return NextResponse.json({ error: 'Repository URL is required' }, { status: 400 });
    }

    // Call GitScrapper service
    const response = await fetch(`${GIT_SCRAPPER_URL}/api/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ repoUrl }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || 'Failed to analyze repository');
    }

    const data = await response.json();
    
    // Optional: We could cache/store this in Supabase if needed
    // But for now, we just pass the analysis back to the client

    return NextResponse.json(data);
  } catch (error: any) {
    console.error('Analyze API Error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
