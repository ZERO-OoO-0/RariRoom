import { NextResponse } from 'next/server';

export function jsonError(message: string, status = 400): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

export async function readJson<T>(request: Request): Promise<T> {
  const body = (await request.json()) as T;
  if (!body || typeof body !== 'object') throw new Error('请求内容不是对象');
  return body;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '未知错误';
}
