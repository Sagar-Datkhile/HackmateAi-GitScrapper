import { NextResponse } from 'next/server';


const GIT_SCRAPPER_URL = process.env.GIT_SCRAPPER_URL || 'http://localhost:3001';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { repoUrl, projectId } = body;

    if (!repoUrl || !projectId) {
      return NextResponse.json({ error: 'Repository URL and Project ID are required' }, { status: 400 });
    }

    // Call GitScrapper service to generate the report
    const response = await fetch(`${GIT_SCRAPPER_URL}/api/report/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ repoUrl, projectId }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || 'Failed to generate report from GitScrapper');
    }

    const data = await response.json();
    
    return NextResponse.json(data);
  } catch (error: any) {
    console.error('Generate Report API Error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
