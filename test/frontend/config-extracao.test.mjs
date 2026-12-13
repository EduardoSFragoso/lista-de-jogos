// @vitest-environment jsdom
/* Testes de comportamento do modal de configuração, escritos junto com a
   extração do openConfig em funções menores (buildConfig*). Descrevem o
   comportamento ATUAL: devem passar na versão extraída e reprovar qualquer
   mutação nos handlers/inputs extraídos. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { esvaziarMicrotasks, importarMain, preparar } from './helpers/ctx.mjs';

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

function abrirConfig() {
  document.querySelector('#config-btn').click();
  return document.getElementById('config-modal');
}

/** O input de senha é o .modal-input com type="password". */
function inputSenha(modal) {
  return [...modal.querySelectorAll('.modal-input')].find((i) => i.type === 'password');
}

describe('modal de configuração (openConfig extraído)', () => {
  it('abre com campo de URL tipo text preenchido com getApiUrl() e campo de senha tipo password', async () => {
    const db = await preparar({ api: false });
    vi.mocked(db.getApiUrl).mockReturnValue('https://api.exemplo.dev');
    await importarMain();

    const modal = abrirConfig();
    const urlInput = modal.querySelector('.modal-input');
    expect(urlInput.type).toBe('text');
    expect(urlInput.value).toBe('https://api.exemplo.dev');
    const passInput = inputSenha(modal);
    expect(passInput).not.toBeNull();
    expect(passInput.type).toBe('password');
  });

  it('o foco inicial fica no campo da URL', async () => {
    await preparar({ api: false });
    await importarMain();

    const modal = abrirConfig();
    const urlInput = modal.querySelector('.modal-input');
    expect(document.activeElement).toBe(urlInput);
  });

  it('login com sucesso chama login(url, senha) nessa ordem e limpa a senha', async () => {
    const db = await preparar({ api: false });
    vi.useFakeTimers();
    await importarMain();

    const modal = abrirConfig();
    const urlInput = modal.querySelector('.modal-input');
    const passInput = inputSenha(modal);
    const saveBtn = modal.querySelector('.btn-neon');
    urlInput.value = 'https://lista-api.exemplo.dev';
    passInput.value = 'segredo-do-admin';

    saveBtn.click();
    await esvaziarMicrotasks();

    expect(db.login).toHaveBeenCalledTimes(1);
    expect(db.login).toHaveBeenCalledWith('https://lista-api.exemplo.dev', 'segredo-do-admin');
    expect(passInput.value).toBe('');
  });

  it('o fechamento e a recarga pós-login acontecem exatamente aos 800 ms (aos 799 o modal segue aberto)', async () => {
    await preparar({ api: false });
    vi.useFakeTimers();
    await importarMain();

    const modal = abrirConfig();
    const urlInput = modal.querySelector('.modal-input');
    const passInput = inputSenha(modal);
    const saveBtn = modal.querySelector('.btn-neon');
    urlInput.value = 'https://lista-api.exemplo.dev';
    passInput.value = 'segredo-do-admin';
    const chamadasIniciais = fetch.mock.calls.length;

    saveBtn.click();
    await esvaziarMicrotasks();

    vi.advanceTimersByTime(799);
    expect(document.getElementById('config-modal')).not.toBeNull();
    expect(fetch).toHaveBeenCalledTimes(chamadasIniciais);

    vi.advanceTimersByTime(1);
    await esvaziarMicrotasks();
    expect(document.getElementById('config-modal')).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(chamadasIniciais + 1);
  });

  it('a senha nunca aparece nos argumentos do console.error quando o login falha', async () => {
    const db = await preparar({ api: false });
    vi.mocked(db.login).mockRejectedValue(new Error('credencial recusada'));
    const erros = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.useFakeTimers();
    await importarMain();

    const modal = abrirConfig();
    const urlInput = modal.querySelector('.modal-input');
    const passInput = inputSenha(modal);
    urlInput.value = 'https://lista-api.exemplo.dev';
    passInput.value = 'segredo-do-admin';

    modal.querySelector('.btn-neon').click();
    await esvaziarMicrotasks();

    expect(erros).toHaveBeenCalled();
    for (const chamada of erros.mock.calls) {
      for (const arg of chamada) {
        expect(String(arg)).not.toContain('segredo-do-admin');
      }
    }
  });

  it('falha do login reabilita o botão exatamente aos 1800 ms (aos 1799 ainda mostra a falha)', async () => {
    const db = await preparar({ api: false });
    vi.mocked(db.login).mockRejectedValue(new Error('não autenticado'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.useFakeTimers();
    await importarMain();

    const modal = abrirConfig();
    const saveBtn = modal.querySelector('.btn-neon');

    saveBtn.click();
    await esvaziarMicrotasks();
    expect(saveBtn.textContent).toBe('✖ falha ao conectar');
    expect(saveBtn.disabled).toBe(true);

    vi.advanceTimersByTime(1799);
    expect(saveBtn.textContent).toBe('✖ falha ao conectar');

    vi.advanceTimersByTime(1);
    expect(saveBtn.textContent).toBe('ENTRAR');
    expect(saveBtn.disabled).toBe(false);
  });

  it('limpar zera os campos de URL e senha, chama setApiUrl("") e recarrega a lista', async () => {
    const db = await preparar({ api: false });
    vi.mocked(db.getApiUrl).mockReturnValue('https://api.exemplo.dev');
    await importarMain();

    const modal = abrirConfig();
    const urlInput = modal.querySelector('.modal-input');
    const passInput = inputSenha(modal);
    passInput.value = 'alguma-senha';

    modal.querySelector('.btn-ghost').click();
    await esvaziarMicrotasks();

    expect(db.logout).toHaveBeenCalledTimes(1);
    expect(db.setApiUrl).toHaveBeenCalledWith('');
    expect(urlInput.value).toBe('');
    expect(passInput.value).toBe('');
    expect(fetch).toHaveBeenCalledWith('data/games.json');
  });

  it('logout que rejeita é engolido: limpar segue, chama setApiUrl("") e zera os campos', async () => {
    const db = await preparar({ api: false });
    vi.mocked(db.logout).mockRejectedValue(new Error('rede caiu'));
    vi.mocked(db.getApiUrl).mockReturnValue('https://api.exemplo.dev');
    await importarMain();

    const modal = abrirConfig();
    const urlInput = modal.querySelector('.modal-input');
    const passInput = inputSenha(modal);
    passInput.value = 'alguma-senha';

    modal.querySelector('.btn-ghost').click();
    await esvaziarMicrotasks();

    expect(db.setApiUrl).toHaveBeenCalledWith('');
    expect(urlInput.value).toBe('');
    expect(passInput.value).toBe('');
    expect(fetch).toHaveBeenCalledWith('data/games.json');
  });
});
