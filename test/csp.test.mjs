/* Testes da CSP do index.html — o site é estático no GitHub Pages
   (sem cabeçalhos HTTP), então a Content-Security-Policy vai por
   <meta http-equiv="Content-Security-Policy"> no <head>, ANTES de
   qualquer <script> ou <link>. Sem dependências novas.

   Contratos:
   - exatamente UMA meta CSP, antes do primeiro <script> e <link>;
   - diretivas exatas (comparadas normalizadas, ordem livre):
       default-src 'self'; script-src 'self';
       style-src 'self' https://fonts.googleapis.com;
       font-src https://fonts.gstatic.com; img-src 'self' data:;
       connect-src 'self' https://lista-api...workers.dev;
       object-src 'none'; base-uri 'self'; form-action 'self'
   - nada de 'unsafe-inline', 'unsafe-eval', '*', 'http:' e 'data:'
     fora de img-src;
   - connect-src contém a origem do Worker LIDA de
     .github/workflows/monitor-health.yml e nada além de 'self';
   - index.html sem <script> inline, on*=, style=, javascript: ou
     <style>; todo script/stylesheet é local ou fonts.googleapis.com;
     todo host https:// citado (exceto xmlns e o data: do favicon)
     está coberto por uma diretiva;
   - assets/js/*.js sem eval, new Function, document.write,
     setAttribute('style' nem createElement('script'|'iframe'|'link')
     (nada que a CSP precise permitir). */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/* Comentários HTML são inertes para o navegador — removidos antes das
   checagens (documentação dentro do head cita <script>/<link>).
   A remoção roda ATÉ O PONTO FIXO: um comentário pode se remontar
   depois de uma passada (ex.: `<!<!-- a -->-- b -->x` vira
   `<!-- b -->x`, ainda com `<!--`) — repetir até o texto parar de
   mudar garante que nada de comentário sobra. */
export function removerComentariosHtml(input) {
  let atual = input;
  let anterior = '';
  while (atual !== anterior) {
    anterior = atual;
    atual = atual.replace(/<!--[\s\S]*?-->/g, '');
  }
  return atual;
}

describe('removerComentariosHtml: ponto fixo, sem <!-- sobrando', () => {
  it('comentário aninhado/remontado: <!<!-- a -->-- b -->x → x', () => {
    expect(removerComentariosHtml('<!<!-- a -->-- b -->x')).toBe('x');
  });

  it('comentário normal no meio do texto é removido', () => {
    expect(removerComentariosHtml('a <!-- c --> b')).toBe('a  b');
  });

  it('nunca deixa <!-- no resultado (entradas montadas desse jeito)', () => {
    const casos = [
      '<!<!-- a -->-- b -->x',
      'a<!-- x --><!-- y -->b',
      '<!<<!--< z -->!-- c -->w>',
      'texto <!-- um <!-- dois --> tres --> fim',
    ];
    for (const caso of casos) {
      const saida = removerComentariosHtml(caso);
      // um comentário quebrado pode deixar '-->' órfão (nunca abre um
      // novo comentário) — o contrato é não sobrar '<!--'
      expect(saida, `entrada ${JSON.stringify(caso)}`).not.toContain('<!--');
    }
  });

  it('texto sem comentário sai intacto', () => {
    expect(removerComentariosHtml('<p>olá</p>')).toBe('<p>olá</p>');
  });
});

const raiz = new URL('../', import.meta.url);
const html = removerComentariosHtml(readFileSync(new URL('index.html', raiz), 'utf8'));

const metaRe = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/gi;
const metas = [...html.matchAll(metaRe)];

const politica = (trecho) => {
  const mapa = {};
  for (const diretiva of trecho.split(';')) {
    const partes = diretiva.trim().split(/\s+/).filter(Boolean);
    if (partes.length === 0) continue;
    const [nome, ...valores] = partes;
    mapa[nome] = valores.sort();
  }
  return mapa;
};

const csp = metas.length === 1 ? politica(metas[0][1]) : null;

const esperado = {
  'default-src': ["'self'"],
  'script-src': ["'self'"],
  'style-src': ["'self'", 'https://fonts.googleapis.com'],
  'font-src': ['https://fonts.gstatic.com'],
  'img-src': ["'self'", 'data:'],
  'connect-src': ["'self'", 'https://lista-api.eduardosfragoso.workers.dev'],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
};

/* Origem do Worker lida do workflow de monitoramento — a CSP tem de
   usar EXATAMENTE a mesma (uma origem só, sem '*' nem http:). */
const workflowMonitor = readFileSync(new URL('.github/workflows/monitor-health.yml', raiz), 'utf8');
const origemWorker = workflowMonitor.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/)?.[0];
expect(origemWorker, 'origem do Worker no monitor-health.yml').toBeTruthy();

describe('meta CSP no index.html', () => {
  it('existe exatamente uma', () => {
    expect(metas).toHaveLength(1);
  });

  it('vem antes do primeiro <script> e do primeiro <link>', () => {
    const pos = html.search(metas[0][0]);
    expect(pos).toBeGreaterThanOrEqual(0);
    expect(pos, 'meta CSP deve vir antes do primeiro <link>').toBeLessThan(html.search(/<link\b/i));
    expect(pos, 'meta CSP deve vir antes do primeiro <script>').toBeLessThan(
      html.search(/<script\b/i)
    );
  });

  it('as diretivas são exatamente as esperadas (normalizado, ordem livre)', () => {
    expect(csp).toEqual(esperado);
  });

  it("sem 'unsafe-inline', 'unsafe-eval', '*', 'http:' ou 'data:' fora de img-src", () => {
    for (const [nome, valores] of Object.entries(csp)) {
      for (const v of valores) {
        expect(v, `${nome}: ${v}`).not.toContain('unsafe-inline');
        expect(v, `${nome}: ${v}`).not.toContain('unsafe-eval');
        expect(v, `${nome}: ${v}`).not.toBe('*');
        expect(v, `${nome}: ${v}`).not.toMatch(/^http:/);
        if (nome !== 'img-src') {
          expect(v, `'data:' só vale em img-src (em ${nome})`).not.toBe('data:');
        }
      }
    }
  });

  it('connect-src: origem do Worker do monitor-health.yml e nada além de self', () => {
    expect(csp['connect-src']).toEqual(["'self'", origemWorker]);
  });
});

describe('index.html compatível com a CSP', () => {
  it('nenhum <script> inline (sem src), on*=, style=, javascript: ou <style>', () => {
    for (const m of html.matchAll(/<script\b[^>]*>/gi)) {
      expect(m[0], 'todo <script> deve ter src').toMatch(/\ssrc\s*=/);
    }
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
    expect(html).not.toMatch(/\sstyle\s*=/i);
    expect(html.toLowerCase()).not.toContain('javascript:');
    expect(html).not.toMatch(/<style\b/i);
  });

  it('todo <script src> e <link rel=stylesheet> é local ou fonts.googleapis.com', () => {
    for (const m of html.matchAll(/<script\b[^>]*\ssrc="([^"]+)"/gi)) {
      expect(m[1], 'script src').toMatch(/^(assets\/|https:\/\/fonts\.googleapis\.com)/);
    }
    for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
      if (!/rel="stylesheet"/i.test(m[0])) continue;
      const href = m[0].match(/href="([^"]+)"/)?.[1];
      expect(href, 'link stylesheet').toMatch(/^(assets\/|https:\/\/fonts\.googleapis\.com)/);
    }
  });

  it('todo host https:// citado está coberto por uma diretiva (fora xmlns e data:)', () => {
    const limpo = html
      .replace(/xmlns="[^"]*"/g, '') // namespaces não são fetch
      .replace(/data:[^"\s>]*/g, ''); // data URI do favicon não tem host
    const hosts = [...limpo.matchAll(/https:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1]);
    expect(hosts.length, 'index.html cita hosts https').toBeGreaterThan(0);
    for (const host of new Set(hosts)) {
      expect(Object.values(csp).flat().join(' '), `host ${host} coberto pela CSP`).toContain(host);
    }
  });
});

describe('assets/js/*.js compatíveis com a CSP (script-src sem unsafes)', () => {
  const arquivos = readdirSync(new URL('assets/js', raiz)).filter((f) => f.endsWith('.js'));

  it('existem arquivos JS para testar', () => {
    expect(arquivos.length).toBeGreaterThan(0);
  });

  for (const nome of arquivos) {
    it(`${nome}: sem eval, new Function, document.write, setAttribute('style' ou createElement de script/iframe/link`, () => {
      const codigo = readFileSync(new URL(`assets/js/${nome}`, raiz), 'utf8');
      expect(codigo).not.toMatch(/\beval\s*\(/);
      expect(codigo).not.toMatch(/new\s+Function\s*\(/);
      expect(codigo).not.toMatch(/document\.write\s*\(/);
      expect(codigo).not.toMatch(/setAttribute\s*\(\s*['"]style/i);
      expect(codigo).not.toMatch(/createElement\s*\(\s*['"](script|iframe|link)['"]/i);
    });
  }
});
