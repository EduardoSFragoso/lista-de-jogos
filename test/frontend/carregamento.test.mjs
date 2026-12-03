// @vitest-environment jsdom
/* Caracterização do carregamento, busca, navegação por letra e idioma do main.js.
   Descreve o comportamento ATUAL (nenhum teste corrige o que parecer bug). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORDEM_PT_BR, buscar, importarMain, preparar, titulosNaLista } from './helpers/ctx.mjs';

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

describe('carregamento da lista', () => {
  it('renderiza a lista em modo local agrupada e ordenada, com contador e numeração', async () => {
    await preparar({ api: false });
    await importarMain();

    expect(titulosNaLista()).toEqual(ORDEM_PT_BR);
    expect(document.querySelector('#count').textContent).toBe('11 jogos na lista');
    /* numeração sequencial entre seções: 001 é o primeiro do primeiro grupo */
    const primeiros = [...document.querySelectorAll('#game-list .game-item .num')];
    expect(primeiros.map((el) => el.textContent)).toEqual([
      '001',
      '002',
      '003',
      '004',
      '005',
      '006',
      '007',
      '008',
      '009',
      '010',
      '011',
    ]);
    /* estrelas e selo "edited"/"has-review" dos jogos com nota/review */
    const porTitulo = Object.fromEntries(
      [...document.querySelectorAll('#game-list .game-item')].map((li) => [
        li.querySelector('.title').textContent,
        li,
      ])
    );
    expect(porTitulo['Chrono Trigger'].querySelector('.rating').textContent).toBe('★★★★☆');
    expect(porTitulo['Chrono Trigger'].classList.contains('has-review')).toBe(true);
    expect(porTitulo['Bioshock'].querySelector('.rating')).toBeNull();
    /* sublinha com ano · plataforma e os segmentos com tooltip */
    const sub = porTitulo['Bioshock'].querySelector('.sub');
    expect(sub.textContent).toContain('2007');
    expect(sub.textContent).toContain('PC');
    expect(sub.textContent).toContain('Unreal Engine 3');
    /* jogo sem nada preenchido ganha o selo "a preencher" */
    expect(porTitulo['Okami'].querySelector('.missing').textContent).toBe('a preencher');
    /* fetch global foi usado para o JSON estático */
    expect(fetch).toHaveBeenCalledWith('data/games.json');
    /* o <script> do index.html não vaza para o DOM de teste */
    expect(document.querySelectorAll('script')).toHaveLength(0);
  });

  it('mostra title_pt em pt-br e o título original em inglês', async () => {
    await preparar({ api: false });
    await importarMain();
    expect(titulosNaLista()).toContain('Pokémon Esmeralda');
    expect(titulosNaLista()).toContain('Zelda: Um Link para o Passado');
  });

  it('carrega da API quando configurada e não usa o JSON estático', async () => {
    await preparar({ api: true });
    await importarMain();

    expect(titulosNaLista()).toEqual(ORDEM_PT_BR);
    expect(document.querySelector('#count').textContent).toBe('11 jogos na lista');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('mostra o badge de modo local sem API e o esconde com a API configurada', async () => {
    await preparar({ api: false });
    await importarMain();
    const badge = document.querySelector('#mode-badge');
    expect(badge.hidden).toBe(false);
    expect(badge.textContent).toBe('⊙ modo local');
  });

  it('esconde o badge de modo local quando a API está configurada', async () => {
    await preparar({ api: true });
    await importarMain();
    const badge = document.querySelector('#mode-badge');
    expect(badge.hidden).toBe(true);
  });

  it('API falhando: o fallback do JSON renderiza a lista e o selo mostra o aviso traduzido', async () => {
    /* COMPORTAMENTO NOVO (mudança autorizada pelo dono): antes, o fallback
       escrevia em #status-line (elemento inexistente) e a lista nunca
       renderizava. Agora o fallback assume e o #mode-badge avisa o dono. */
    const db = await preparar({ api: true });
    vi.mocked(db.fetchGames).mockRejectedValue(new Error('conexão recusada'));
    const erroSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await importarMain();

    /* a falha continua registrada no console */
    expect(erroSpy).toHaveBeenCalled();
    /* a lista estática é renderizada normalmente */
    expect(fetch).toHaveBeenCalledWith('data/games.json');
    expect(titulosNaLista()).toEqual(ORDEM_PT_BR);
    expect(document.querySelector('#count').textContent).toBe('11 jogos na lista');
    /* o selo fica visível com o aviso em PT */
    const badge = document.querySelector('#mode-badge');
    expect(badge.hidden).toBe(false);
    expect(badge.textContent).toBe('API indisponível — lista sem notas');
    /* o aviso troca de idioma junto com o resto */
    document.querySelector('#lang-toggle').click();
    expect(badge.textContent).toBe('API unavailable — list without ratings');
  });

  it('API e fallback falhando: contador de erro e nenhum selo de aviso', async () => {
    const db = await preparar({ api: true });
    vi.mocked(db.fetchGames).mockRejectedValue(new Error('fora do ar'));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('sem rede local');
      })
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await importarMain();

    expect(document.querySelector('#count').textContent).toBe('erro ao carregar os jogos');
    /* sem renderList: a lista segue no estado do boot */
    expect(document.querySelectorAll('#game-list .game-item')).toHaveLength(0);
    /* o selo de aviso NÃO aparece (não há lista nova a mostrar) */
    expect(document.querySelector('#mode-badge').hidden).toBe(true);
  });

  it('descarta edições locais órfãs quando a API conecta e o dono confirma', async () => {
    await preparar({ api: true });
    localStorage.setItem('edits-jogos', JSON.stringify([['Jogo Sumido', { rating: 3 }]]));
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await importarMain();

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(confirmSpy.mock.calls[0][0]).toContain('1 edição(ões) local(is)');
    expect(JSON.parse(localStorage.getItem('edits-jogos'))).toEqual([]);
  });

  it('mantém as edições locais quando o dono cancela a pergunta de descarte', async () => {
    await preparar({ api: true });
    localStorage.setItem('edits-jogos', JSON.stringify([['Jogo Sumido', { rating: 3 }]]));
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    await importarMain();

    expect(JSON.parse(localStorage.getItem('edits-jogos'))).toEqual([
      ['Jogo Sumido', { rating: 3 }],
    ]);
  });
});

describe('busca', () => {
  it('filtra por texto sem diferenciar maiúsculas', async () => {
    await preparar({ api: false });
    await importarMain();

    buscar('METROID');
    expect(titulosNaLista()).toEqual(['Metroid Fusion', 'Metroid Prime', 'Super Metroid']);
    expect(document.querySelector('#count').textContent).toBe('3 jogos na lista');
  });

  it('COMPORTAMENTO ATUAL: a busca não ignora acento ("pokemon" não acha "Pokémon")', async () => {
    /* COMPORTAMENTO ATUAL (auditoria): o filtro usa toLowerCase().includes()
       sem normalizar acentos — "pokemon" não casa com "pokémon". */
    await preparar({ api: false });
    await importarMain();

    buscar('pokemon');
    expect(titulosNaLista()).toEqual([]);
    expect(document.querySelector('#game-list .empty-state').textContent).toBe(
      'nenhum jogador encontrado — G A M E  O V E R'
    );
    expect(document.querySelector('#count').textContent).toBe('0 jogos na lista');

    buscar('pokémon');
    expect(titulosNaLista()).toEqual(['Pokémon Esmeralda']);
  });

  it('volta a mostrar tudo quando a busca é limpa', async () => {
    await preparar({ api: false });
    await importarMain();

    buscar('metroid');
    expect(titulosNaLista()).toHaveLength(3);
    buscar('');
    expect(titulosNaLista()).toEqual(ORDEM_PT_BR);
    expect(document.querySelector('#count').textContent).toBe('11 jogos na lista');
  });
});

describe('navegação por letra', () => {
  it('cria cabeçalhos de seção com id e links de navegação para as letras existentes', async () => {
    await preparar({ api: false });
    await importarMain();

    /* COMPORTAMENTO ATUAL (auditoria): o nav itera só A-Z — a seção "1"
       (título "1942") tem cabeçalho e id, mas NÃO tem entrada no nav. */
    const letras = [...document.querySelectorAll('#letter-nav a')].map((a) => [
      a.textContent,
      a.getAttribute('href'),
    ]);
    expect(letras).toEqual([
      ['A', '#sec-a'],
      ['B', '#sec-b'],
      ['C', '#sec-c'],
      ['D', '#sec-d'],
      ['M', '#sec-m'],
      ['O', '#sec-o'],
      ['P', '#sec-p'],
      ['S', '#sec-s'],
      ['Z', '#sec-z'],
    ]);
    expect(document.getElementById('sec-m')).not.toBeNull();
    expect(document.getElementById('sec-1')).not.toBeNull();
    /* cada letra do nav leva ao cabeçalho existente */
    for (const [, href] of letras) {
      expect(document.querySelector(href)).not.toBeNull();
    }
    /* cabeçalhos na mesma ordem das seções renderizadas */
    const headers = [...document.querySelectorAll('#game-list .section-header')];
    expect(headers.map((h) => h.id)).toEqual([
      'sec-1',
      'sec-a',
      'sec-b',
      'sec-c',
      'sec-d',
      'sec-m',
      'sec-o',
      'sec-p',
      'sec-s',
      'sec-z',
    ]);
  });

  it('marca com span.off as letras sem jogos (nav completo de A a Z)', async () => {
    await preparar({ api: false });
    await importarMain();

    const fora = [...document.querySelectorAll('#letter-nav span.off')].map((s) => s.textContent);
    expect(fora).toEqual([
      'E',
      'F',
      'G',
      'H',
      'I',
      'J',
      'K',
      'L',
      'N',
      'Q',
      'R',
      'T',
      'U',
      'V',
      'W',
      'X',
      'Y',
    ]);
    expect(document.querySelectorAll('#letter-nav a, #letter-nav span.off')).toHaveLength(26);
    expect(document.querySelector('#letter-nav').getAttribute('aria-label')).toBe('LISTA DE JOGOS');
  });

  it('sectionLetter: título com espaço no início cai na seção da primeira letra visível', async () => {
    await preparar({
      api: false,
      jogos: [
        {
          id: 99,
          title: ' Zelda',
          year: 1986,
          platform: 'NES',
          engine: null,
          company: 'Nintendo',
          genre: 'Aventura',
          mode: '1 jogador',
          rating: null,
          review: null,
        },
      ],
    });
    await importarMain();

    /* o .trim() de sectionLetter descarta o espaço: seção "Z", não "#" */
    const header = document.getElementById('sec-z');
    expect(header).not.toBeNull();
    expect(header.textContent).toBe('Z');
    expect(
      [...document.querySelectorAll('#letter-nav a')].map((a) => a.getAttribute('href'))
    ).toContain('#sec-z');
  });
});

describe('idioma', () => {
  it('alterna para EN: troca textos, placeholder, título da página e persiste no localStorage', async () => {
    await preparar({ api: false });
    await importarMain();

    document.querySelector('#lang-toggle').click();

    expect(localStorage.getItem('lang')).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(document.title).toBe('Games List');
    expect(document.querySelector('h1').textContent).toBe('GAMES LIST');
    expect(document.querySelector('.subtitle').textContent).toBe('the games I have played');
    expect(document.querySelector('#search').getAttribute('placeholder')).toBe('Search game...');
    expect(document.querySelector('#lang-toggle').textContent).toBe('PT-BR');
    /* a lista é re-renderizada em EN: título original, sem title_pt */
    expect(titulosNaLista()).toContain('Pokémon Emerald');
    expect(titulosNaLista()).toContain('Zelda: A Link to the Past');
  });

  it('lê o idioma salvo na carga seguinte (localStorage persiste entre módulos)', async () => {
    await preparar({ api: false });
    await importarMain();
    document.querySelector('#lang-toggle').click();

    /* recarrega o módulo sem limpar o localStorage (carga seguinte) */
    vi.resetModules();
    await import('../../assets/js/main.js');
    await new Promise((r) => setTimeout(r, 0));

    expect(document.title).toBe('Games List');
    expect(document.querySelector('#lang-toggle').textContent).toBe('PT-BR');
  });
});
