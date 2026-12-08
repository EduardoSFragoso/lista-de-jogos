/* Testes da configuração do Dependabot (.github/dependabot.yml):
   espera mínima (cooldown) e agrupamento de minor/patch.
   Sem dependências novas — parser do subconjunto YAML usado no arquivo
   (mapas aninhados, listas de mapas, escalares e arrays em fluxo). */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ARQUIVO = join(dirname(fileURLToPath(import.meta.url)), '..', '.github', 'dependabot.yml');

/* ---------- mini-parser (subconjunto YAML do dependabot.yml) ---------- */

function valor(escalar) {
  const t = escalar.trim();
  if (t.startsWith('[') && t.endsWith(']')) {
    return t
      .slice(1, -1)
      .split(',')
      .map((s) => s.trim().replace(/^["']|["']$/g, ''))
      .filter(Boolean);
  }
  return t.replace(/^["']|["']$/g, '');
}

/* linhas já filtradas (sem comentários/branco), [{indenta, texto}] */
function bloco(linhas, i, indenta) {
  const mapa = {};
  while (i < linhas.length && linhas[i].indent === indenta) {
    const item = linhas[i];
    const separador = item.texto.indexOf(':');
    const chave = item.texto.slice(0, separador).trim();
    const resto = item.texto.slice(separador + 1).trim();
    if (resto) {
      mapa[chave] = valor(resto);
      i++;
    } else if (i + 1 < linhas.length && linhas[i + 1].indent > indenta) {
      /* bloco aninhado: mapa ou lista de mapas */
      const subIndenta = linhas[i + 1].indent;
      if (linhas[i + 1].texto.startsWith('- ')) {
        const lista = [];
        i++;
        while (
          i < linhas.length &&
          linhas[i].indent === subIndenta &&
          linhas[i].texto.startsWith('- ')
        ) {
          const par = subIndenta + 2;
          const linhasDoItem = [{ indent: par, texto: linhas[i].texto.slice(2) }];
          i++;
          while (i < linhas.length && linhas[i].indent >= par) {
            linhasDoItem.push({ indent: linhas[i].indent, texto: linhas[i].texto });
            i++;
          }
          lista.push(bloco(linhasDoItem, 0, par));
        }
        mapa[chave] = lista;
      } else {
        i++;
        mapa[chave] = bloco(linhas, i, subIndenta);
        while (i < linhas.length && linhas[i].indent >= subIndenta) i++;
      }
    } else {
      mapa[chave] = null;
      i++;
    }
  }
  return mapa;
}

function parseDependabot(texto) {
  const linhas = texto
    .split(/\r?\n/)
    .map((l) => l.replace(/#.*$/, '').trimEnd())
    .filter((l) => l.trim() !== '')
    .map((l) => ({ indent: l.match(/^ */)[0].length, texto: l.trim() }));
  return bloco(linhas, 0, 0);
}

/* ---------- testes ---------- */

describe('configuração do Dependabot', () => {
  const config = parseDependabot(readFileSync(ARQUIVO, 'utf8'));
  const updates = config.updates;

  it('(a) há exatamente 3 entradas: npm /, npm /worker e github-actions /', () => {
    expect(updates).toHaveLength(3);
    expect(updates.map((u) => `${u['package-ecosystem']} ${u.directory}`)).toEqual([
      'npm /',
      'npm /worker',
      'github-actions /',
    ]);
  });

  it('(a) github-actions: cooldown SÓ com default-days (>= 7), sem nenhuma chave semver-*', () => {
    /* O Dependabot recusa semver-major-days em github-actions:
       "The property '#/updates/2/cooldown/semver-major-days' is not
       supported for the package ecosystem 'github-actions'." Os parâmetros
       semver-* (major/minor/patch) existem só para ecossistemas com SemVer
       (npm, pip etc.); github-actions não tem SemVer — ver
       https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference
       (seção "Configuration of cooldown"). */
    const actions = updates.find((u) => u['package-ecosystem'] === 'github-actions');
    expect(actions, 'entrada github-actions').toBeTruthy();
    const chaves = Object.keys(actions.cooldown);
    expect(chaves.filter((c) => c.startsWith('semver-'))).toEqual([]);
    expect(Number(actions.cooldown['default-days'])).toBeGreaterThanOrEqual(7);
  });

  it('(b) entradas npm têm cooldown.default-days >= 7 e semver-major-days >= 14', () => {
    /* npm suporta SemVer: default-days 7 (espera mínima) e majors esperam 14. */
    const npm = updates.filter((u) => u['package-ecosystem'] === 'npm');
    expect(npm).toHaveLength(2);
    for (const u of npm) {
      expect(u.cooldown, `cooldown em ${u.directory}`).toBeTruthy();
      expect(Number(u.cooldown['default-days'])).toBeGreaterThanOrEqual(7);
      expect(Number(u.cooldown['semver-major-days'])).toBeGreaterThanOrEqual(14);
    }
  });

  it('(c) cada entrada tem um grupo com update-types ["minor","patch"] (sem major)', () => {
    for (const u of updates) {
      const grupos = u.groups;
      expect(grupos, `groups em ${u.directory}`).toBeTruthy();
      expect(Object.keys(grupos)).toHaveLength(1);
      const [grupo] = Object.values(grupos);
      expect(grupo['update-types']).toEqual(['minor', 'patch']);
    }
  });

  it('(d) os nomes de grupo são únicos', () => {
    const nomes = updates.flatMap((u) => Object.keys(u.groups));
    expect(new Set(nomes).size).toBe(nomes.length);
  });

  it('(e) schedule.interval continua weekly nas três entradas', () => {
    for (const u of updates) {
      expect(u.schedule?.interval).toBe('weekly');
    }
  });
});
