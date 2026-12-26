import type { APIRoute } from 'astro';
import { buildLlmsTxt } from '@/lib/llms';

export const GET: APIRoute = async ({ site, url }) =>
  new Response(await buildLlmsTxt('en', site ?? url.origin), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
