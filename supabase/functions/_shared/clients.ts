import Stripe from 'npm:stripe@23.4.0';
import { createClient } from 'npm:@supabase/supabase-js@2';

const need = (name: string): string => {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing secret ${name}. Set it with: supabase secrets set ${name}=...`);
  return v;
};

export const stripe = new Stripe(need('STRIPE_SECRET_KEY'), {
  httpClient: Stripe.createFetchHttpClient(),
});

// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided to every Edge Function automatically.
export const admin = createClient(need('SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

export const siteUrl = () => (Deno.env.get('SITE_URL') || 'https://world-of-ideas.vercel.app').replace(/\/+$/, '');

export const corsHeaders = (origin: string | null) => {
  const allowed = [siteUrl(), 'http://localhost:5173', 'http://localhost:4173'];
  const extra = (Deno.env.get('ALLOWED_ORIGINS') || '').split(',').map((s) => s.trim()).filter(Boolean);
  const ok = origin && ([...allowed, ...extra].includes(origin) || /^https:\/\/world-of-ideas[a-z0-9-]*\.vercel\.app$/.test(origin));
  return {
    'Access-Control-Allow-Origin': ok ? origin! : siteUrl(),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
};
