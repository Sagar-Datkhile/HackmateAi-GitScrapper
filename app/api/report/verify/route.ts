import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { certificateId } = body;

    if (!certificateId) {
      return NextResponse.json({ error: 'Certificate ID is required' }, { status: 400 });
    }

    // Query Supabase for the certificate
    const { data, error } = await supabase
      .from('github_reports')
      .select('*')
      .eq('certificate_id', certificateId)
      .single();

    if (error || !data) {
      return NextResponse.json({ status: 'invalid' });
    }

    return NextResponse.json({
      status: 'valid',
      data: {
        repoUrl: data.repo_url,
        timestamp: data.created_at,
        contentHash: data.content_hash,
      }
    });
  } catch (error: any) {
    console.error('Verify API Error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
