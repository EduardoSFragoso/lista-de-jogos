// @vitest-environment jsdom
/* Testes de fechamento: selo de modo no fallback do carregamento em modo
   local e reabilitação do botão salvar após falha da API. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  abrirModal,
  esvaziarMicrotasks,
  importarMain,
  JOGOS,
  preparar,
  titulosNaLista,
} from './helpers/ctx.mjs';

vi.mock('../../assets/js/db.js', () => ({
  apiConfigured: vi.fn(),
  fetchGames: vi.fn(),
  getApiUrl: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  patchGame: vi.fn(),
  setApiUrl: vi.fn(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('selo de modo no fallback (loadGames)', () => {
  it('modo local: JSON falha na 1ª tentativa e volta na 2ª — selo mostra o modo local, não "API indisponível" (PT)', async () => {
    await preparar({ api: false });
    fetch.mockRejectedValueOnce(new Error('rede caiu')); /* 1ª chamada (boot) */
    await importarMain(); /* a 2ª chamada (fallback) resolve */

    expect(titulosNaLista().length).toBe(JOGOS.length);
    const badge = document.querySelector('#mode-badge');
    expect(badge.hidden).toBe(false);
    expect(badge.textContent).toBe('⊙ modo local');
    expect(badge.textContent).not.toBe('API indisponível — lista sem notas');
  });

  it('modo local: mesmo recarregamento em EN mostra o texto do modo local', async () => {
    await preparar({ api: false });
    localStorage.setItem('lang', 'en');
    fetch.mockRejectedValueOnce(new Error('rede caiu'));
    await importarMain();

    expect(titulosNaLista().length).toBe(JOGOS.length);
    const badge = document.querySelector('#mode-badge');
    expect(badge.hidden).toBe(false);
    expect(badge.textContent).toBe('⊙ local mode');
    expect(badge.textContent).not.toBe('API unavailable — list without ratings');
  });
});

describe('botão salvar após falha da API (modal do jogo)', () => {
  it('patchGame rejeita: aos 1800 ms o botão volta ao texto normal E fica clicável (disabled false)', async () => {
    const db = await preparar({ api: true });
    vi.mocked(db.patchGame).mockRejectedValue(new Error('falha no PATCH'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.useFakeTimers();
    await importarMain();

    const modal = abrirModal('Super Metroid');
    const saveBtn = modal.querySelector('.modal-actions .btn-neon');
    modal.querySelector('.modal-stars .star:nth-child(3)').click();
    await esvaziarMicrotasks();

    saveBtn.click();
    await esvaziarMicrotasks();
    expect(saveBtn.textContent).toBe('✖ falhou na API — salvo local');
    expect(saveBtn.disabled).toBe(false);

    vi.advanceTimersByTime(1800);
    expect(saveBtn.textContent).toBe('SALVAR');
    expect(saveBtn.disabled).toBe(false);
  });
});
