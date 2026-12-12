/* sections/perfis.js — perfis de acesso (super admin) */
import { esc, EMAIL_RE } from '../utils.js';
import {
  field, formModal, confirmDialog, toast, errorText, emptyState, skeletons, validationError
} from '../ui.js';
import { adminListarPerfis, adminVincularPerfil, deletePerfil, listCondominios, enviarConvite } from '../data.js';
import { PAPEIS } from '../constants.js';

export async function mountPerfis(root, { currentUserId }) {
  const st = { list: [], condos: [], error: null };

  async function load() {
    root.innerHTML = skeletons(3);
    try {
      [st.list, st.condos] = await Promise.all([adminListarPerfis(), listCondominios()]);
      st.error = null;
    } catch (err) { console.error(err); st.error = errorText(err); }
    render();
  }

  const condoName = (id) => st.condos.find(c => c.id === id)?.nome || '—';

  function itemHTML(p) {
    const self = p.user_id === currentUserId;
    return `
      <div class="adm-item">
        <div class="adm-main">
          <div class="adm-title">${esc(p.email || p.user_id)}
            <span class="badge ${p.papel === 'super_admin' ? 'plan' : p.papel === 'condominio' ? 'warn' : 'ok'}">${esc(PAPEIS[p.papel] || p.papel)}</span>
            ${self ? '<span class="badge off">Você</span>' : ''}
          </div>
          <div class="adm-sub">${p.papel === 'condominio' ? `Condomínio: ${esc(condoName(p.condominio_id))}` : p.papel === 'vendedor' ? 'Acesso criado pela ativação do convite' : 'Acesso total à plataforma'}</div>
        </div>
        <div class="adm-actions">
          <button class="btn-sm danger" type="button" data-act="del" data-id="${esc(p.user_id)}" ${self ? 'disabled title="Você não pode remover o próprio acesso"' : ''}>Remover acesso</button>
        </div>
      </div>`;
  }

  function render() {
    if (st.error) {
      root.innerHTML = emptyState('⚠️', st.error, '<button class="btn-primary" type="button" data-act="retry">Tentar de novo</button>');
      return;
    }
    root.innerHTML = `
      <div class="adm-head"><h3>Perfis de acesso <span class="muted">(${st.list.length})</span></h3>
        <div class="adm-head-actions"><button class="btn-primary" type="button" data-act="new">+ Novo perfil</button></div></div>
      <div class="callout info" style="margin-bottom:12px">Perfis de <strong>vendedor</strong> são criados sozinhos quando o lojista ativa o convite enviado pelo condomínio.
      Aqui você cria administradores do condomínio e outros super admins.</div>
      <div class="adm-list">${st.list.length ? st.list.map(itemHTML).join('') : emptyState('🔑', 'Nenhum perfil cadastrado.')}</div>`;
  }

  function openForm() {
    formModal({
      title: 'Novo perfil de acesso',
      submitLabel: 'Criar perfil',
      fields: `
        ${field('E-mail *', `<input type="email" name="email" required inputmode="email" placeholder="admin@exemplo.com">`)}
        ${field('Papel *', `<select name="papel" required>
          <option value="condominio">Administração do condomínio</option>
          <option value="super_admin">Super Admin</option></select>`)}
        <div data-condo>${field('Condomínio *', `<select name="condominio_id">
          <option value="" disabled selected>Selecione…</option>
          ${st.condos.map(c => `<option value="${esc(c.id)}">${esc(c.nome)}</option>`).join('')}</select>`)}</div>
        <label class="check"><input type="checkbox" name="convite" checked> Enviar e-mail de acesso (para definir a senha)</label>
        <p class="hint">Se a pessoa ainda não tem conta, o e-mail cria o acesso. Ela clica no link e define a senha em "Ativar conta".</p>`,
      onMount: (form) => {
        const sync = () => { form.querySelector('[data-condo]').hidden = form.elements.papel.value !== 'condominio'; };
        form.elements.papel.addEventListener('change', sync);
        sync();
      },
      onSubmit: async (fd, form, m) => {
        const email = String(fd.get('email') || '').trim().toLowerCase();
        const papel = fd.get('papel');
        const condominioId = papel === 'condominio' ? fd.get('condominio_id') : null;
        if (!EMAIL_RE.test(email)) throw validationError('Informe um e-mail válido.');
        if (papel === 'condominio' && !condominioId) throw validationError('Selecione o condomínio.');

        const wantInvite = fd.get('convite') === 'on';
        try {
          await adminVincularPerfil(email, papel, condominioId);
        } catch (err) {
          // Usuário ainda não existe no Auth: o envio do e-mail cria a conta, depois vinculamos
          if (!String(err.message).includes('usuario_nao_encontrado')) throw err;
          if (!wantInvite) throw validationError('Este e-mail ainda não tem conta. Marque "Enviar e-mail de acesso" para criá-la.');
          await enviarConvite(email);
          await adminVincularPerfil(email, papel, condominioId);
          m.close();
          toast(`✅ Perfil criado e e-mail enviado para ${email}`, 'success');
          await load();
          return;
        }
        if (wantInvite) {
          try { await enviarConvite(email); } catch (err) { console.warn(err); toast(`Perfil criado, mas o e-mail não foi enviado: ${errorText(err)}`, 'error'); }
        }
        m.close();
        toast('✅ Perfil criado', 'success');
        await load();
      }
    });
  }

  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    if (btn.dataset.act === 'retry') return load();
    if (btn.dataset.act === 'new') return openForm();
    if (btn.dataset.act === 'del') {
      const p = st.list.find(x => x.user_id === btn.dataset.id);
      if (!p) return;
      const ok = await confirmDialog({
        title: 'Remover acesso?',
        message: `${p.email || 'Este usuário'} perderá o acesso ao painel (${PAPEIS[p.papel] || p.papel}). A conta de login continua existindo, sem permissões.`,
        confirmLabel: 'Remover', danger: true
      });
      if (!ok) return;
      try { await deletePerfil(p.user_id); toast('Acesso removido', 'success'); await load(); }
      catch (err) { toast(errorText(err), 'error'); }
    }
  });

  await load();
}
