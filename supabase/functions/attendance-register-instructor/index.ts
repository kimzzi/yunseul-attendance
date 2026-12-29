import { createClient } from 'npm:@supabase/supabase-js@2.121.0';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};

function reply(status: number, code: string, result: Record<string, string> = {}) {
  return Response.json({ code, ...result }, { status, headers: cors });
}

function apiKey(variable: string, fallback: string) {
  const namedKeys = JSON.parse(Deno.env.get(variable) ?? '{}');
  return namedKeys.default ?? Deno.env.get(fallback) ?? '';
}

function parseRegistration(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const input = value as Record<string, unknown>;
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';

  if (!name || name.length > 80 || email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return null;
  }
  return { name, email };
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return reply(405, 'METHOD_NOT_ALLOWED');
  const token = request.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) return reply(401, 'SESSION_REQUIRED');

  try {
    const url = Deno.env.get('SUPABASE_URL') ?? '';
    const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
    const auth = createClient(url, apiKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), {
      ...options, global: { headers: { Authorization: 'Bearer ' + token } },
    });
    const { data: identity, error: authError } = await auth.auth.getUser(token);
    if (authError || !identity.user) return reply(401, 'SESSION_REQUIRED');

    const { data: profile, error: profileError } = await auth.from('work_profiles')
      .select('role').eq('id', identity.user.id).maybeSingle();
    if (profileError) return reply(500, 'REGISTRATION_FAILED');
    if (profile?.role !== 'admin') return reply(403, 'ADMIN_REQUIRED');

    const requestBody = await request.json().catch(() => null);
    if (requestBody?.initialPassword !== 'generated') return reply(400, 'UPDATE_REQUIRED');
    const input = parseRegistration(requestBody);
    if (!input) return reply(400, 'INVALID_REGISTRATION');

    const admin = createClient(url, apiKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), options);
    const temporaryPassword = crypto.randomUUID().replaceAll('-', '').slice(0, 16) + 'Aa!';
    const { error } = await admin.auth.admin.createUser({
      email: input.email,
      password: temporaryPassword,
      email_confirm: true,
      app_metadata: { yunseul_attendance_instructor: input.name, yunseul_attendance_password_pending: true },
    });
    if (error?.code === 'email_exists' || error?.code === 'user_already_exists') {
      return reply(409, 'EMAIL_EXISTS');
    }
    if (error?.code === 'email_address_invalid' || error?.code === 'validation_failed') {
      return reply(400, 'INVALID_REGISTRATION');
    }
    if (error) return reply(502, 'REGISTRATION_FAILED');
    return reply(201, 'INSTRUCTOR_REGISTERED', { temporaryPassword });
  } catch {
    return reply(500, 'REGISTRATION_FAILED');
  }
});
