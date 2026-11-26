import { NextResponse } from 'next/server';

import { absoluteUrl } from '@/lib/config';
import { SESSION_COOKIE } from '@/lib/session';

export async function POST(): Promise<NextResponse> {
  const response = NextResponse.redirect(absoluteUrl('/'), 303);
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
