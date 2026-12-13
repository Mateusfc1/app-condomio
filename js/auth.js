/* auth.js — sessão, perfil (papel) e proteção de páginas */
import { db } from './supabase.js';
import { PAGES } from './config.js';

export const homeFor = (papel) => ({
  super_admin: PAGES.admin,
  condominio: PAGES.condominio,
  vendedor: PAGES.vendedor
}[papel] || PAGES.login);

export async function getSession() {
  const { data: { session } } = await db.auth.getSession();
  return session;
}

/** Perfil do usuário logado ({ papel, condominio_id, vendedor_id }) ou null. */
export async function getPerfil(userId) {
  const { data, error } = await db
    .from('perfis_acesso')
    .select('user_id, papel, condominio_id, vendedor_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function signIn(email, password) {
  const { data, error } = await db.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.session;
}

export async function signOut() {
  await db.auth.signOut();
  location.replace(PAGES.login);
}

/**
 * Garante que há sessão E que o papel é permitido; caso contrário redireciona.
 * Retorna { session, user, perfil } ou null (já redirecionando).
 */
export async function requireRole(roles) {
  const session = await getSession();
  if (!session?.user) { location.replace(PAGES.login); return null; }

  let perfil;
  try { perfil = await getPerfil(session.user.id); }
  catch (err) { console.error(err); throw err; }

  if (!perfil) {
    await db.auth.signOut();
    location.replace(`${PAGES.login}?erro=sem_perfil`);
    return null;
  }
  if (!roles.includes(perfil.papel)) {
    location.replace(homeFor(perfil.papel));
    return null;
  }

  // Sessão encerrada em outra aba / expirada: volta ao login
  db.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') location.replace(PAGES.login);
  });
  return { session, user: session.user, perfil };
}
