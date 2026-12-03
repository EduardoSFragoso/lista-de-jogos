// @vitest-environment jsdom
/* Caracterização do modal de configuração (login, logout) do main.js.
   Descreve o comportamento ATUAL (nenhum teste corrige o que parecer bug). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { esvaziarMicrotasks, importarMain, JOGOS, preparar } from './helpers/ctx.mjs';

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

describe('modal de configuração', () => {
  it('abre com a URL atual, campo de senha e foco na URL', async () => {
    const db = await preparar({ api: false });
    vi.mocked(db.getApiUrl).mockReturnValue('https://api.exemplo.dev');
    await importarMain();

    document.querySelector('#config-btn').click();
    const modal = document.getElementById('config-modal');
    expect(modal).not.toBeNull();
    const urlInput = modal.querySelector('.modal-input');
    expect(urlInput.value).toBe('https://api.exemplo.dev');
    const passInput = [...modal.querySelectorAll('.modal-input')].find(
      (i) => i.type === 'password'
    );
    expect(passInput).not.toBeNull();
    expect(document.activeElement).toBe(urlInput);
  });

  it('fecha pelo botão ×, pelo overlay e pela tecla Escape', async () => {
    await preparar({ api: false });
    await importarMain();

    document.querySelector('#config-btn').click();
    let modal = document.getElementById('config-modal');
    modal.querySelector('.modal-close').click();
    expect(document.getElementById('config-modal')).toBeNull();

    document.querySelector('#config-btn').click();
    modal = document.getElementById('config-modal');
    modal.click(); /* target === overlay */
    expect(document.getElementById('config-modal')).toBeNull();

    document.querySelector('#config-btn').click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.getElementById('config-modal')).toBeNull();
  });

  it('COMPORTAMENTO ATUAL: login com senha errada mostra falha no botão e recupera após 1,8 s', async () => {
    /* COMPORTAMENTO ATUAL (auditoria): o erro do login aparece só no texto do
       botão ('✖ falha ao conectar') e vai para o console; após 1800 ms o botão
       volta a 'ENTRAR' e é reabilitado. */
    const db = await preparar({ api: false });
    vi.mocked(db.login).mockRejectedValue(new Error('não autenticado'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.useFakeTimers();
    await importarMain();
    document.querySelector('#config-btn').click();
    const modal = document.getElementById('config-modal');
    const saveBtn = modal.querySelector('.btn-neon');

    saveBtn.click();
    await esvaziarMicrotasks();

    expect(saveBtn.textContent).toBe('✖ falha ao conectar');

    vi.advanceTimersByTime(1800);
    expect(saveBtn.textContent).toBe('ENTRAR');
    expect(saveBtn.disabled).toBe(false);
  });

  it('login com sucesso: chama login(url, senha), limpa a senha, mostra CONECTADO ✓ e recarrega os jogos após 0,8 s', async () => {
    const db = await preparar({ api: false });
    vi.useFakeTimers();
    await importarMain();
    document.querySelector('#config-btn').click();
    const modal = document.getElementById('config-modal');
    const urlInput = modal.querySelector('.modal-input');
    const passInput = [...modal.querySelectorAll('.modal-input')].find(
      (i) => i.type === 'password'
    );
    const saveBtn = modal.querySelector('.btn-neon');
    urlInput.value = 'https://lista-api.eduardosfragoso.workers.dev/';
    passInput.value = 'segredo-do-admin';

    saveBtn.click();
    await esvaziarMicrotasks();

    /* a URL vai EXATA ao login (o db.js normaliza a barra final e persiste) */
    expect(db.login).toHaveBeenCalledTimes(1);
    expect(db.login).toHaveBeenCalledWith(
      'https://lista-api.eduardosfragoso.workers.dev/',
      'segredo-do-admin'
    );
    expect(passInput.value).toBe('');
    expect(saveBtn.textContent).toBe('CONECTADO ✓');

    vi.advanceTimersByTime(800);
    expect(document.getElementById('config-modal')).toBeNull();
    /* loadGames reexecuta: busca o JSON estático (modo local segue sem API) */
    expect(fetch).toHaveBeenCalledWith('data/games.json');
  });

  it('o recarregamento pós-login acontece exatamente aos 800 ms (nem aos 799)', async () => {
    await preparar({ api: false });
    vi.useFakeTimers();
    await importarMain();
    document.querySelector('#config-btn').click();
    const modal = document.getElementById('config-modal');
    const urlInput = modal.querySelector('.modal-input');
    const passInput = [...modal.querySelectorAll('.modal-input')].find(
      (i) => i.type === 'password'
    );
    const saveBtn = modal.querySelector('.btn-neon');
    urlInput.value = 'https://lista-api.eduardosfragoso.workers.dev';
    passInput.value = 'segredo-do-admin';

    saveBtn.click();
    await esvaziarMicrotasks();
    expect(saveBtn.textContent).toBe('CONECTADO ✓');
    const chamadasIniciais = fetch.mock.calls.length; /* só a carga do boot */

    vi.advanceTimersByTime(799);
    /* aos 799 ms o modal segue aberto e loadGames ainda NÃO foi rechamado */
    expect(document.getElementById('config-modal')).not.toBeNull();
    expect(fetch).toHaveBeenCalledTimes(chamadasIniciais);

    vi.advanceTimersByTime(1);
    await esvaziarMicrotasks();
    expect(document.getElementById('config-modal')).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(chamadasIniciais + 1);
  });

  it('após um carregamento em que a API responde, o selo de aviso some', async () => {
    const db = await preparar({ api: true });
    /* primeira carga: API fora do ar → fallback + aviso no selo */
    vi.mocked(db.fetchGames).mockRejectedValueOnce(new Error('fora do ar'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.useFakeTimers();
    await importarMain();
    const badge = document.querySelector('#mode-badge');
    expect(badge.hidden).toBe(false);
    expect(badge.textContent).toBe('API indisponível — lista sem notas');

    /* próxima carga: a API responde (recarregamento do pós-login) */
    vi.mocked(db.fetchGames).mockResolvedValue(JOGOS);
    document.querySelector('#config-btn').click();
    const modal = document.getElementById('config-modal');
    modal.querySelector('.modal-input').value = 'https://lista-api.eduardosfragoso.workers.dev';
    [...modal.querySelectorAll('.modal-input')].find((i) => i.type === 'password').value =
      'segredo-do-admin';
    modal.querySelector('.btn-neon').click();
    await esvaziarMicrotasks();
    vi.advanceTimersByTime(800);
    await esvaziarMicrotasks();

    expect(db.fetchGames).toHaveBeenCalledTimes(2);
    expect(badge.hidden).toBe(true); /* sem estado preso: aviso sumiu */
  });

  it('COMPORTAMENTO ATUAL: "Sair e limpar URL" chama logout, setApiUrl("") e recarrega a lista', async () => {
    const db = await preparar({ api: false });
    vi.mocked(db.getApiUrl).mockReturnValue('https://api.exemplo.dev');
    await importarMain();
    document.querySelector('#config-btn').click();
    const modal = document.getElementById('config-modal');
    const clearBtn = modal.querySelector('.btn-ghost');

    clearBtn.click();
    await esvaziarMicrotasks();

    expect(db.logout).toHaveBeenCalledTimes(1);
    expect(db.setApiUrl).toHaveBeenCalledWith('');
    /* loadGames reexecuta */
    expect(fetch).toHaveBeenCalledWith('data/games.json');
  });
});
