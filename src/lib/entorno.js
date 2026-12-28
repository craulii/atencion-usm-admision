// Nombres con que Vercel y Supabase entregan las llaves. Se usa la primera que exista.
const primera = (env, nombres) => nombres.map((n) => env[n]).find(Boolean) || '';

export const leerEntorno = (env) => ({
  url: primera(env, ['VITE_SUPABASE_URL', 'SUPABASE_URL']),
  publica: primera(env, ['VITE_SUPABASE_ANON_KEY', 'VITE_SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY']),
  secreta: primera(env, ['SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY']), // solo servidor
});
