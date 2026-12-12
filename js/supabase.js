/* supabase.js — clientes Supabase JS v2 (ES module via CDN) */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

// Painéis / login / cadastro: sessão persistida
export const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

// Catálogo público: sem sessão (só chama RPCs liberadas ao anon)
export const dbPublic = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
});

// Envio de convites: cliente descartável, para o signInWithOtp nunca trocar a sessão de quem está logado
export const dbInvite = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'condmarket-invite' }
});
