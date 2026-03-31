import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { supabase } from '@/lib/supabase';

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File;

    if (!file) {
      return NextResponse.json({ error: 'File is required' }, { status: 400 });
    }

    // Compute SHA-256 hash of the uploaded file
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');

    // Query Supabase for this file hash
    const { data, error } = await supabase
      .from('github_reports')
      .select('*')
      .eq('file_hash', fileHash)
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
        certificateId: data.certificate_id,
      }
    });
  } catch (error: any) {
    console.error('Verify File API Error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
