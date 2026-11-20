// Substitua o topo do seu script.js por isto:
const SUPABASE_URL = 'https://qzuhuxijsusfeburwkia.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_XtcJFg4aEtTiyrCISTBo8w__EaYfbbb';

// Inicialização compatível com as novas chaves publicáveis do Supabase
const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false }
});

let condominiosCadastrados = [];

document.addEventListener('DOMContentLoaded', () => {
  carregarCondominios();
});

// 1. Preenche o select combobox com os condomínios da tabela do Supabase
async function carregarCondominios() {
  const select = document.getElementById('selectCondominio');
  
  try {
    const { data, error } = await supabaseClient
      .from('condominios')
      .select('id, nome, codigo_pin');

    if (error) throw error;

    condominiosCadastrados = data;
    select.innerHTML = '<option value="" disabled selected>Selecione seu condomínio...</option>';

    if (data.length === 0) {
      select.innerHTML = '<option value="" disabled>Nenhum condomínio encontrado</option>';
      return;
    }

    data.forEach(condo => {
      const option = document.createElement('option');
      option.value = condo.id;
      option.textContent = condo.nome;
      select.appendChild(option);
    });

  } catch (err) {
    console.error('Erro ao carregar condomínios:', err);
    select.innerHTML = '<option value="" disabled>Erro ao carregar condomínios</option>';
  }
}

// 2. Mostrar/Ocultar Senha
function alternarVisibilidadeSenha() {
  const pinInput = document.getElementById('pinInput');
  const type = pinInput.getAttribute('type') === 'password' ? 'text' : 'password';
  pinInput.setAttribute('type', type);
}

// 3. Autenticação e Redirecionamento para index.html
async function realizarLogin(event) {
  event.preventDefault();

  const condoId = document.getElementById('selectCondominio').value;
  const pinDigitado = document.getElementById('pinInput').value.trim();
  const errorElement = document.getElementById('errorMessage');

  errorElement.style.display = 'none';

  const condoEncontrado = condominiosCadastrados.find(c => String(c.id) === String(condoId));

  if (!condoEncontrado) {
    exibirErro('Por favor, selecione um condomínio válido.');
    return;
  }

  // Valida o PIN cadastrado
  if (String(condoEncontrado.codigo_pin) !== String(pinDigitado)) {
  exibirErro('PIN de acesso incorreto.');
  return;
}

  // Guarda a sessão localmente para usar no index.html
  localStorage.setItem('hubbloco_condominio_id', condoEncontrado.id);
  localStorage.setItem('hubbloco_condominio_nome', condoEncontrado.nome);

  // Redireciona para a vitrine principal (index.html)
  window.location.href = 'index.html';
}

function exibirErro(msg) {
  const errorElement = document.getElementById('errorMessage');
  errorElement.innerText = msg;
  errorElement.style.display = 'block';
}