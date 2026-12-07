// modules/notas.js — Notas rápidas (melhorias do app e lembretes) com envio ao Claude
import { showToast, openModal, escapeHtml, markDeleted } from '../utils.js?v=20260501a';

const TIPOS = {
  melhoria: { icone: '💡', titulo: 'Melhorias do app',
    cabecalho: 'Melhorias e ideias para o meu app EJH Obras (sistema web de gestão de obras da EJH Engenharia):',
    rodape: 'Me ajude a organizar e priorizar essas melhorias.' },
  lembrete: { icone: '⏰', titulo: 'Lembretes',
    cabecalho: 'Meus lembretes pendentes (EJH Engenharia):',
    rodape: 'Me ajude a organizar por prioridade e montar um plano para os próximos dias.' },
};

let _tipoAtual = 'lembrete';

const dataCurta = iso => iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '';

export function abrirNotas(state, tipo) {
  if (tipo && TIPOS[tipo]) _tipoAtual = tipo;
  selecionarTipoNota(_tipoAtual);
  renderNotas(state);
  openModal('modal-notas');
  setTimeout(() => document.getElementById('f-nota-texto')?.focus(), 150);
}

export function selecionarTipoNota(tipo) {
  _tipoAtual = tipo;
  document.querySelectorAll('.nota-tipo-btn').forEach(b => b.classList.toggle('active', b.dataset.tipo === tipo));
}

export function salvarNota(state) {
  const el = document.getElementById('f-nota-texto');
  const texto = (el?.value || '').trim();
  if (!texto) { showToast('⚠️ Escreva a nota primeiro'); return false; }
  if (!Array.isArray(state.notas)) state.notas = [];
  state.notas.unshift({
    id: 'NT-' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
    tipo: _tipoAtual, texto, feita: false, criadaEm: new Date().toISOString(),
  });
  el.value = '';
  showToast(`${TIPOS[_tipoAtual].icone} Nota salva`, 1500);
  return true;
}

export function toggleNotaFeita(state, id) {
  const n = (state.notas || []).find(x => x.id === id);
  if (!n) return false;
  n.feita = !n.feita;
  return true;
}

export function delNota(state, id) {
  if (!confirm('Apagar esta nota?')) return false;
  state.notas = (state.notas || []).filter(x => x.id !== id);
  markDeleted(state, 'notas', id);
  return true;
}

export function renderNotas(state) {
  const box = document.getElementById('notas-lista');
  if (!box) return;
  const notas = state.notas || [];
  const badge = document.getElementById('bn-notas-badge');
  const pendentesTotal = notas.filter(n => !n.feita).length;
  if (badge) { badge.textContent = pendentesTotal; badge.style.display = pendentesTotal ? '' : 'none'; }

  if (!notas.length) {
    box.innerHTML = `<div class="notas-vazio">Nenhuma nota ainda. Escreva acima ou toque no 🎤 do teclado para ditar.</div>`;
    return;
  }
  box.innerHTML = Object.entries(TIPOS).map(([tipo, t]) => {
    const lista = notas.filter(n => n.tipo === tipo)
      .sort((a, b) => (a.feita - b.feita) || (b.criadaEm || '').localeCompare(a.criadaEm || ''));
    if (!lista.length) return '';
    const pend = lista.filter(n => !n.feita).length;
    return `
      <div class="notas-grupo">
        <div class="notas-grupo-hdr">
          <span>${t.icone} ${t.titulo} <span class="notas-cont">${pend}</span></span>
          ${pend ? `<button class="btn btn-sm notas-enviar" onclick="enviarNotasClaude('${tipo}')">📤 Enviar ao Claude</button>` : ''}
        </div>
        ${lista.map(n => `
          <div class="nota-item${n.feita ? ' feita' : ''}">
            <input type="checkbox" ${n.feita ? 'checked' : ''} onchange="toggleNotaFeita('${n.id}')" aria-label="Concluída">
            <div class="nota-texto">${escapeHtml(n.texto).replace(/\n/g, '<br>')}
              <div class="nota-meta">${dataCurta(n.criadaEm)}${n.enviadaEm ? ` · 📤 enviada ${dataCurta(n.enviadaEm)}` : ''}</div>
            </div>
            <button class="nota-del" onclick="delNota('${n.id}')" aria-label="Apagar nota">✕</button>
          </div>`).join('')}
      </div>`;
  }).join('');
}

async function copiarTexto(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch (_) {}
  const ta = document.createElement('textarea');
  ta.value = texto; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (_) {}
  ta.remove();
  return ok;
}

// Celular: abre o compartilhar do sistema (escolher o app do Claude). Computador: copia e abre o claude.ai.
export async function enviarNotasClaude(state, tipo) {
  const t = TIPOS[tipo];
  const pend = (state.notas || []).filter(n => n.tipo === tipo && !n.feita)
    .sort((a, b) => (a.criadaEm || '').localeCompare(b.criadaEm || ''));
  if (!pend.length) { showToast('Nenhuma nota pendente'); return false; }
  const texto = `${t.cabecalho}\n\n${pend.map((n, i) => `${i + 1}. ${n.texto}`).join('\n')}\n\n${t.rodape}`;

  const celular = window.matchMedia('(pointer:coarse)').matches;
  if (celular && navigator.share) {
    try {
      await navigator.share({ title: `EJH Obras — ${t.titulo}`, text: texto });
    } catch (e) {
      if (e?.name === 'AbortError') return false;
      if (!(await copiarTexto(texto))) { showToast('❌ Não foi possível compartilhar'); return false; }
      showToast('📋 Notas copiadas — abra o Claude e cole', 5000);
    }
  } else {
    const copiou = await copiarTexto(texto);
    window.open('https://claude.ai/new', '_blank', 'noopener');
    showToast(copiou ? '📋 Notas copiadas — cole no Claude (Ctrl+V)' : '⚠️ Não consegui copiar; selecione o texto manualmente', 6000);
  }
  const agora = new Date().toISOString();
  pend.forEach(n => { n.enviadaEm = agora; });
  return true;
}
