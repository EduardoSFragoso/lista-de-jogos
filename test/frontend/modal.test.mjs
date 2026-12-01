// @vitest-environment jsdom
/* Caracterização do modal do jogo (abertura, estrelas, review, salvar, copiar).
   Descreve o comportamento ATUAL (nenhum teste corrige o que parecer bug). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  JOGOS,
  abrirModal,
  esvaziarMicrotasks,
  importarMain,
  preparar,
  stubClipboard,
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

function estrelasAcesas(modal) {
  return [...modal.querySelectorAll('.star.lit')].length;
}

describe('abertura e fechamento do modal', () => {
  it('abre com o título, campos somente-leitura, nota atual e contador do review', async () => {
    await preparar({ api: false });
    await importarMain();

    const modal = abrirModal('Chrono Trigger');
    expect(modal).not.toBeNull();
    expect(modal.querySelector('h2').textContent).toBe('Chrono Trigger');
    /* capa em destaque apontando para assets/covers/<id>.jpg */
    expect(modal.querySelector('.modal-cover').getAttribute('src')).toBe('assets/covers/5.jpg');
    /* os 6 metadados são somente-leitura */
    const inputs = [...modal.querySelectorAll('.modal-input')];
    expect(inputs).toHaveLength(6);
    for (const input of inputs) {
      expect(input.readOnly).toBe(true);
      expect(input.tabIndex).toBe(-1);
      expect(input.getAttribute('placeholder')).toBeNull();
    }
    const valores = inputs.map((i) => i.value);
    expect(valores).toEqual([
      '1995',
      'Super Nintendo',
      '' /* engine null → vazio */,
      'Square',
      'RPG',
      '1 jogador',
    ]);
    /* rótulo da nota com a dica */
    const rotulo = [...modal.querySelectorAll('.modal-rating-label')][0];
    expect(rotulo.textContent).toBe('Avaliação Pessoal (clique nas estrelas para dar sua nota)');
    /* 4 estrelas acesas (rating 4) e 5 botões */
    expect(modal.querySelectorAll('.star')).toHaveLength(5);
    expect(estrelasAcesas(modal)).toBe(4);
    /* review carregado e contador */
    const textarea = modal.querySelector('textarea');
    expect(textarea.value).toBe('ótimo');
    expect(textarea.maxLength).toBe(4000);
    expect(modal.querySelector('.review-count').textContent).toBe('5/4000');
    /* o foco vai para o textarea */
    expect(document.activeElement).toBe(textarea);
  });

  it('fecha pelo botão ×, pelo clique no overlay e NÃO fecha clicando no painel', async () => {
    await preparar({ api: false });
    await importarMain();

    let modal = abrirModal('Bioshock');
    modal.querySelector('.modal-close').click();
    expect(document.getElementById('game-modal')).toBeNull();

    modal = abrirModal('Bioshock');
    modal.click(); /* target === overlay */
    expect(document.getElementById('game-modal')).toBeNull();

    modal = abrirModal('Bioshock');
    modal.querySelector('.modal-panel').click(); /* target é o painel */
    expect(document.getElementById('game-modal')).not.toBeNull();
  });

  it('fecha pela tecla Escape', async () => {
    await preparar({ api: false });
    await importarMain();

    abrirModal('Bioshock');
    expect(document.getElementById('game-modal')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.getElementById('game-modal')).toBeNull();
  });

  it('abre o modal do jogo sem engine com o campo vazio', async () => {
    await preparar({ api: false });
    await importarMain();

    const modal = abrirModal('Metroid Prime'); /* engine: null */
    const inputs = [...modal.querySelectorAll('.modal-input')];
    expect(inputs[2].value).toBe(''); /* engine */
  });
});

describe('edição da nota (estrelas) e do review', () => {
  it('sem API, clicar numa estrela e salvar grava no localStorage e não chama patchGame', async () => {
    const db = await preparar({ api: false });
    await importarMain();

    const modal = abrirModal('Bioshock'); /* sem nota */
    expect(estrelasAcesas(modal)).toBe(0);
    modal.querySelectorAll('.star')[3].click(); /* 4ª estrela */
    expect(estrelasAcesas(modal)).toBe(4);

    modal.querySelector('.btn-neon').click(); /* SALVAR */
    await esvaziarMicrotasks();

    expect(modal.querySelector('.btn-neon').textContent).toBe('SALVO ✓');
    expect(JSON.parse(localStorage.getItem('edits-jogos'))).toEqual([['Bioshock', { rating: 4 }]]);
    expect(db.patchGame).not.toHaveBeenCalledWith(expect.anything(), expect.anything());
    console.log('CALLS', JSON.stringify(db.patchGame.mock.calls));
    /* a lista é re-renderizada com a nota e o selo edited */
    const li = [...document.querySelectorAll('#game-list .game-item')].find(
      (el) => el.querySelector('.title').textContent === 'Bioshock'
    );
    expect(li.querySelector('.rating').textContent).toBe('★★★★☆');
    expect(li.classList.contains('edited')).toBe(true);
  });

  it('COMPORTAMENTO ATUAL: não existe clearBtn — clicar de novo na mesma estrela apaga a nota (rating null)', async () => {
    /* COMPORTAMENTO ATUAL (auditoria): o modal do jogo não tem botão de limpar
       nota; a limpeza é clicar na estrela atual de novo, que alterna para null. */
    const db = await preparar({ api: true });
    await importarMain();

    const modal = abrirModal('Chrono Trigger'); /* rating 4 */
    expect(estrelasAcesas(modal)).toBe(4);
    modal.querySelectorAll('.star')[3].click(); /* mesma estrela → null */
    expect(estrelasAcesas(modal)).toBe(0);

    modal.querySelector('.btn-neon').click(); /* SALVAR */
    await esvaziarMicrotasks();

    /* COMPORTAMENTO ATUAL: na API a limpeza vai como null (não 0) */
    expect(db.patchGame).toHaveBeenCalledWith(5, { rating: null });
  });

  it('com API, salvar chama patchGame com o id e os campos exatos e atualiza a lista', async () => {
    const db = await preparar({ api: true });
    await importarMain();

    const modal = abrirModal('Chrono Trigger');
    modal.querySelectorAll('.star')[1].click(); /* 2ª estrela */
    const textarea = modal.querySelector('textarea');
    textarea.value = '  um review novo  ';
    textarea.dispatchEvent(new Event('input'));

    modal.querySelector('.btn-neon').click();
    await esvaziarMicrotasks();

    /* trim do review e rating alterado, id exato do jogo */
    expect(db.patchGame).toHaveBeenCalledTimes(1);
    expect(db.patchGame).toHaveBeenCalledWith(5, {
      rating: 2,
      review: 'um review novo',
    });
    expect(modal.querySelector('.btn-neon').textContent).toBe('SALVO ✓');
    /* EDITS é limpo (a nota está no banco) e a lista mostra o novo rating */
    expect(JSON.parse(localStorage.getItem('edits-jogos'))).toEqual([]);
    const li = [...document.querySelectorAll('#game-list .game-item')].find(
      (el) => el.querySelector('.title').textContent === 'Chrono Trigger'
    );
    expect(li.querySelector('.rating').textContent).toBe('★★☆☆☆');
  });

  it('com API, limpar o review (textarea vazio) envia review null', async () => {
    const db = await preparar({ api: true });
    await importarMain();

    const modal = abrirModal('Chrono Trigger'); /* review 'ótimo' */
    const textarea = modal.querySelector('textarea');
    textarea.value = '';
    textarea.dispatchEvent(new Event('input'));

    modal.querySelector('.btn-neon').click();
    await esvaziarMicrotasks();

    expect(db.patchGame).toHaveBeenCalledWith(5, { review: null });
  });

  it('contador do review atualiza no input e marca "limit" perto do máximo (3751/4000)', async () => {
    await preparar({ api: false });
    await importarMain();

    const modal = abrirModal('Bioshock');
    const textarea = modal.querySelector('textarea');
    const contador = modal.querySelector('.review-count');

    textarea.value = 'a'.repeat(3750);
    textarea.dispatchEvent(new Event('input'));
    expect(contador.textContent).toBe('3750/4000');
    expect(contador.classList.contains('limit')).toBe(false);

    textarea.value = `${'a'.repeat(3751)}`;
    textarea.dispatchEvent(new Event('input'));
    expect(contador.textContent).toBe('3751/4000');
    expect(contador.classList.contains('limit')).toBe(true);
  });

  it('COMPORTAMENTO ATUAL: falha do patchGame salva localmente, marca erro no botão e re-renderiza', async () => {
    /* COMPORTAMENTO ATUAL (auditoria): no erro do PATCH a edição vai para o
       EDITS (localStorage) e o botão mostra '✖ falhou na API — salvo local'.
       O #status-line com a mensagem do erro NÃO aparece (o elemento não existe
       no index.html e a escrita é protegida por if (status)). */
    const db = await preparar({ api: true });
    vi.mocked(db.patchGame).mockRejectedValue(new Error('erro 500 do Worker'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await importarMain();

    const modal = abrirModal('Bioshock');
    modal.querySelectorAll('.star')[2].click(); /* 3ª estrela */
    modal.querySelector('.btn-neon').click();
    await esvaziarMicrotasks();

    expect(modal.querySelector('.btn-neon').textContent).toBe('✖ falhou na API — salvo local');
    /* COMPORTAMENTO ATUAL (auditoria): no catch do PATCH o persistEdits() NÃO
       é chamado — a edição fica só no Map em memória (a lista mostra "edited")
       e se PERDE no recarregamento da página (localStorage não é atualizado). */
    expect(localStorage.getItem('edits-jogos')).toBeNull();
    const li = [...document.querySelectorAll('#game-list .game-item')].find(
      (el) => el.querySelector('.title').textContent === 'Bioshock'
    );
    expect(li.classList.contains('edited')).toBe(true);
  });

  it('COMPORTAMENTO ATUAL: salvar sem mudança nenhuma com API apaga a edição local do jogo', async () => {
    /* COMPORTAMENTO ATUAL (auditoria): com API configurada e ed vazio (nenhuma
       mudança), o saveBtn cai no ramo do modo local e faz EDITS.delete(title). */
    const db = await preparar({ api: true });
    localStorage.setItem('edits-jogos', JSON.stringify([['Chrono Trigger', { rating: 4 }]]));
    await importarMain();

    const modal = abrirModal('Chrono Trigger');
    modal.querySelector('.btn-neon').click(); /* nada mudou */
    await esvaziarMicrotasks();

    expect(db.patchGame).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem('edits-jogos'))).toEqual([]);
  });
});

describe('copiar notas salvas', () => {
  const EDITS_FIXOS = JSON.stringify([
    ['Chrono Trigger', { rating: 4, review: 'ótimo' }],
    ['Bioshock', { engine: 'Unreal Engine 3' }],
  ]);

  it('usa navigator.clipboard.writeText com as linhas dos jogos editados', async () => {
    await preparar({ api: false });
    localStorage.setItem('edits-jogos', EDITS_FIXOS);
    const writeText = stubClipboard();
    await importarMain();

    const modal = abrirModal('Bioshock');
    modal.querySelector('.btn-ghost').click(); /* COPIAR NOTAS SALVAS */
    await esvaziarMicrotasks();

    const texto = writeText.mock.calls[0][0];
    expect(texto).toBe(
      'Bioshock — campos: engine: Unreal Engine 3\n\n' +
        'Chrono Trigger — nota: 4 estrela(s) — review: ótimo'
    );
    expect(modal.querySelector('.btn-ghost').textContent).toBe('COPIADO ✓');
  });

  it('quando o clipboard falha, mostra o texto no prompt', async () => {
    await preparar({ api: false });
    localStorage.setItem('edits-jogos', EDITS_FIXOS);
    const writeText = vi.fn().mockRejectedValue(new Error('sem permissão'));
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    const promptStub = vi.fn();
    vi.stubGlobal('prompt', promptStub);
    await importarMain();

    const modal = abrirModal('Bioshock');
    modal.querySelector('.btn-ghost').click();
    await esvaziarMicrotasks();

    expect(promptStub).toHaveBeenCalledWith(
      'Copie abaixo:',
      'Bioshock — campos: engine: Unreal Engine 3\n\n' +
        'Chrono Trigger — nota: 4 estrela(s) — review: ótimo'
    );
  });

  it('sem notas salva, copia "(nenhuma nota salva)"', async () => {
    await preparar({ api: true, jogos: JOGOS });
    const writeText = stubClipboard();
    await importarMain();

    const modal = abrirModal('Bioshock');
    modal.querySelector('.btn-ghost').click();
    await esvaziarMicrotasks();

    expect(writeText).toHaveBeenCalledWith('(nenhuma nota salva)');
  });
});
