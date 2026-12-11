import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  db,
  initDatabase,
  resetDatabase,
  hydrateRepository,
  setRepositoryTags,
  safeJsonParse,
} from './server/db.ts';
import {
  parseGitHubUrl,
  fetchGitHubRepository,
  searchGitHubExternal,
  fetchGitHubUserStarred,
  fetchAllStarredGitHubRepos,
  rateLimitState,
} from './server/github.ts';
import {
  enrichRepositoryMemory,
  semanticLibrarySearch,
  generateProjectArchitecture,
  analyzeSingleRepository,
  compareRepositoriesAI,
  isAiConfigured,
  getAiInfo,
  summarizeRepositoriesBatch,
} from './server/ai.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

initDatabase();

const app = express();

// Proteção da API local (sem login): bloqueia DNS rebinding e requisições de outros sites (CSRF).
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
app.use('/api', (req, res, next) => {
  const hostHeader = String(req.headers.host || '');
  const hostname = hostHeader.replace(/:\d+$/, '').toLowerCase();
  const exposed = (process.env.HOST?.trim() || '127.0.0.1') !== '127.0.0.1';
  if (!exposed && !LOOPBACK_HOSTS.has(hostname)) {
    return res.status(403).json({ error: 'Host não permitido.' });
  }
  if (STATE_CHANGING.has(req.method)) {
    const origin = req.headers.origin;
    if (req.headers['sec-fetch-site'] === 'cross-site') {
      return res.status(403).json({ error: 'Requisição de outro site bloqueada.' });
    }
    if (origin && origin !== `http://${hostHeader}` && origin !== `https://${hostHeader}`) {
      return res.status(403).json({ error: 'Origem não permitida.' });
    }
  }
  next();
});

app.use(express.json({ limit: '15mb' }));

// Helper to load all hydrated repositories
function getAllRepositories() {
  const rows = db.prepare('SELECT * FROM repositories ORDER BY created_at DESC').all();
  return rows.map(hydrateRepository).filter(Boolean);
}

function getSetting<T>(key: string, fallback: T): T {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? safeJsonParse<T>(row.value, fallback) : fallback;
}

function setSetting(key: string, value: unknown) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, JSON.stringify(value));
}

// ============================================================
// REPOSITORIES CRUD & GITHUB SYNC
// ============================================================

app.get('/api/repositories', (_req, res) => {
  try {
    res.json({ repositories: getAllRepositories() });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/repositories/:id', (req, res) => {
  try {
    const row = db.prepare('SELECT * FROM repositories WHERE id = ?').get(Number(req.params.id));
    if (!row) return res.status(404).json({ error: 'Repositório não encontrado.' });
    res.json({ repository: hydrateRepository(row) });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

async function createRepoFromUrl(
  urlInput: string,
  options: {
    status?: string;
    category_id?: number | null;
    subcategory?: string;
    tags?: string[];
    personal_notes?: string;
    project_ideas?: string;
    favorite?: boolean;
    autoEnrich?: boolean;
  } = {}
) {
  const parsed = parseGitHubUrl(urlInput);
  if (!parsed) {
    throw new Error(`Link do GitHub inválido: "${urlInput}". Use o formato https://github.com/dono/repositorio.`);
  }

  // Duplicate detection (case-insensitive on full_name)
  const existing = db
    .prepare('SELECT * FROM repositories WHERE LOWER(full_name) = LOWER(?)')
    .get(parsed.full_name);
  if (existing) {
    return { duplicate: true, repository: hydrateRepository(existing), enrichment: null };
  }

  const ghResult = await fetchGitHubRepository(parsed.owner, parsed.name, false);
  if (ghResult.unavailable || !ghResult.payload) {
    throw new Error(
      `Repositório "${parsed.full_name}" não encontrado ou privado no GitHub.`
    );
  }

  const p = ghResult.payload;

  // Double-check duplicate after GitHub canonical rename/redirect
  const existingCanonical = db
    .prepare('SELECT * FROM repositories WHERE LOWER(full_name) = LOWER(?)')
    .get(p.full_name);
  if (existingCanonical) {
    return { duplicate: true, repository: hydrateRepository(existingCanonical), enrichment: null };
  }

  const insert = db.prepare(`
    INSERT INTO repositories (
      github_url, owner, name, full_name, description, homepage, language, languages_json,
      license_spdx, license_name, stars, forks, open_issues, archived, unavailable,
      default_branch, latest_release_tag, latest_release_date, github_updated_at, github_pushed_at,
      readme_content, topics_json, status, favorite, category_id, subcategory,
      personal_notes, project_ideas, last_synced_at
    ) VALUES (
      @github_url, @owner, @name, @full_name, @description, @homepage, @language, @languages_json,
      @license_spdx, @license_name, @stars, @forks, @open_issues, @archived, 0,
      @default_branch, @latest_release_tag, @latest_release_date, @github_updated_at, @github_pushed_at,
      @readme_content, @topics_json, @status, @favorite, @category_id, @subcategory,
      @personal_notes, @project_ideas, datetime('now')
    )
  `);

  const info = insert.run({
    github_url: p.github_url,
    owner: p.owner,
    name: p.name,
    full_name: p.full_name,
    description: p.description,
    homepage: p.homepage,
    language: p.language,
    languages_json: JSON.stringify(p.languages),
    license_spdx: p.license_spdx,
    license_name: p.license_name,
    stars: p.stars,
    forks: p.forks,
    open_issues: p.open_issues,
    archived: p.archived ? 1 : 0,
    default_branch: p.default_branch,
    latest_release_tag: p.latest_release_tag,
    latest_release_date: p.latest_release_date,
    github_updated_at: p.github_updated_at,
    github_pushed_at: p.github_pushed_at,
    readme_content: p.readme_content,
    topics_json: JSON.stringify(p.topics),
    status: options.status || 'nao_analisado',
    favorite: options.favorite ? 1 : 0,
    category_id: options.category_id ?? null,
    subcategory: options.subcategory || '',
    personal_notes: options.personal_notes || '',
    project_ideas: options.project_ideas || '',
  });

  const repoId = Number(info.lastInsertRowid);
  const initialTags = options.tags && options.tags.length > 0 ? options.tags : p.topics.slice(0, 5);
  if (initialTags.length > 0) {
    setRepositoryTags(repoId, initialTags);
  }

  let hydrated = hydrateRepository(db.prepare('SELECT * FROM repositories WHERE id = ?').get(repoId));
  let enrichment: any = null;

  // Automatic AI Memory classification on intake
  if (options.autoEnrich !== false && isAiConfigured()) {
    try {
      const allRepos = getAllRepositories();
      const categories = db.prepare('SELECT name FROM categories').all() as Array<{ name: string }>;
      const projects = db
        .prepare('SELECT name, description, goal FROM projects')
        .all() as Array<{ name: string; description: string; goal: string }>;

      enrichment = await enrichRepositoryMemory(hydrated, allRepos, categories, projects);

      // Apply suggested category only if user didn't pick one
      let appliedCategoryId = options.category_id ?? null;
      if (!appliedCategoryId && enrichment.suggested_category) {
        const matchedCat = db
          .prepare('SELECT id FROM categories WHERE LOWER(name) = LOWER(?)')
          .get(enrichment.suggested_category) as { id: number } | undefined;
        if (matchedCat) {
          appliedCategoryId = matchedCat.id;
        } else {
          const created = db
            .prepare('INSERT OR IGNORE INTO categories (name, description) VALUES (?, ?)')
            .run(enrichment.suggested_category, 'Categoria sugerida automaticamente pela IA.');
          if (created.lastInsertRowid) appliedCategoryId = Number(created.lastInsertRowid);
        }
      }

      const appliedSubcat = options.subcategory || enrichment.suggested_subcategory || '';
      db.prepare(`
        UPDATE repositories
        SET ai_purpose = ?,
            ai_summary = ?,
            ai_suggested_integrations_json = ?,
            ai_similar_repos_json = ?,
            category_id = COALESCE(category_id, ?),
            subcategory = CASE WHEN subcategory = '' THEN ? ELSE subcategory END,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(
        enrichment.ai_purpose || '',
        enrichment.ai_summary || '',
        JSON.stringify(enrichment.suggested_integrations || []),
        JSON.stringify(enrichment.similar_repos || []),
        appliedCategoryId,
        appliedSubcat,
        repoId
      );

      if ((!options.tags || options.tags.length === 0) && Array.isArray(enrichment.suggested_tags)) {
        const merged = Array.from(new Set([...initialTags, ...enrichment.suggested_tags])).slice(0, 8);
        setRepositoryTags(repoId, merged);
      }

      hydrated = hydrateRepository(db.prepare('SELECT * FROM repositories WHERE id = ?').get(repoId));
    } catch (aiErr) {
      console.warn('AI enrichment skipped:', (aiErr as Error).message);
    }
  }

  return { duplicate: false, repository: hydrated, enrichment };
}

app.post('/api/repositories', async (req, res) => {
  try {
    const {
      github_url,
      status,
      category_id,
      subcategory,
      tags,
      personal_notes,
      project_ideas,
      favorite,
      autoEnrich = true,
    } = req.body || {};

    if (!github_url || typeof github_url !== 'string') {
      return res.status(400).json({ error: 'Informe um link do GitHub.' });
    }

    const result = await createRepoFromUrl(github_url, {
      status,
      category_id,
      subcategory,
      tags,
      personal_notes,
      project_ideas,
      favorite,
      autoEnrich,
    });

    if (result.duplicate) {
      return res.status(409).json({
        error: `O repositório "${result.repository?.full_name}" já está salvo na sua biblioteca.`,
        duplicate: true,
        repository: result.repository,
      });
    }

    res.status(201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Erro ao adicionar repositório.' });
  }
});

app.post('/api/repositories/bulk', async (req, res) => {
  try {
    const { urls, autoEnrich = false } = req.body || {};
    if (!Array.isArray(urls) || urls.length === 0) {
      return res.status(400).json({ error: 'Envie uma lista de URLs do GitHub.' });
    }

    const uniqueUrls = Array.from(new Set(urls.map((u: string) => String(u).trim()).filter(Boolean))).slice(0, 40);
    const results: Array<{ url: string; status: 'added' | 'duplicate' | 'error'; full_name?: string; message?: string }> = [];

    for (const url of uniqueUrls) {
      try {
        const outcome = await createRepoFromUrl(url, { autoEnrich });
        if (outcome.duplicate) {
          results.push({
            url,
            status: 'duplicate',
            full_name: outcome.repository?.full_name,
            message: 'Já cadastrado na biblioteca.',
          });
        } else {
          results.push({
            url,
            status: 'added',
            full_name: outcome.repository?.full_name,
          });
        }
      } catch (err: any) {
        results.push({ url, status: 'error', message: err.message });
      }
    }

    res.json({ results });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/repositories/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM repositories WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Repositório não encontrado.' });

    const {
      status,
      favorite,
      category_id,
      subcategory,
      personal_notes,
      project_ideas,
      tags,
    } = req.body || {};

    db.prepare(`
      UPDATE repositories
      SET status = COALESCE(@status, status),
          favorite = COALESCE(@favorite, favorite),
          category_id = CASE WHEN @has_category = 1 THEN @category_id ELSE category_id END,
          subcategory = COALESCE(@subcategory, subcategory),
          personal_notes = COALESCE(@personal_notes, personal_notes),
          project_ideas = COALESCE(@project_ideas, project_ideas),
          updated_at = datetime('now')
      WHERE id = @id
    `).run({
      id,
      status: status ?? null,
      favorite: typeof favorite === 'boolean' ? (favorite ? 1 : 0) : null,
      has_category: category_id !== undefined ? 1 : 0,
      category_id: category_id === null || category_id === '' ? null : Number(category_id),
      subcategory: subcategory ?? null,
      personal_notes: personal_notes ?? null,
      project_ideas: project_ideas ?? null,
    });

    if (Array.isArray(tags)) {
      setRepositoryTags(id, tags);
    }

    const updated = hydrateRepository(db.prepare('SELECT * FROM repositories WHERE id = ?').get(id));
    res.json({ repository: updated });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/repositories/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM repositories WHERE id = ?').run(id);
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

async function syncSingleRepositoryById(id: number, bypassCache = true) {
  const row = db.prepare('SELECT * FROM repositories WHERE id = ?').get(id) as any;
  if (!row) throw new Error('Repositório não encontrado.');

  const prevLicense = row.license_spdx || '';
  const ghResult = await fetchGitHubRepository(row.owner, row.name, bypassCache);

  if (ghResult.unavailable || !ghResult.payload) {
    db.prepare(
      `UPDATE repositories SET unavailable = 1, last_synced_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`
    ).run(id);
    return {
      repository: hydrateRepository(db.prepare('SELECT * FROM repositories WHERE id = ?').get(id)),
      licenseChanged: false,
      unavailable: true,
    };
  }

  const p = ghResult.payload;
  const licenseChanged = Boolean(prevLicense && p.license_spdx && prevLicense !== p.license_spdx);

  db.prepare(`
    UPDATE repositories
    SET github_url = @github_url,
        owner = @owner,
        name = @name,
        description = @description,
        homepage = @homepage,
        language = @language,
        languages_json = @languages_json,
        license_spdx = @license_spdx,
        license_name = @license_name,
        stars = @stars,
        forks = @forks,
        open_issues = @open_issues,
        archived = @archived,
        unavailable = 0,
        default_branch = @default_branch,
        latest_release_tag = @latest_release_tag,
        latest_release_date = @latest_release_date,
        github_updated_at = @github_updated_at,
        github_pushed_at = @github_pushed_at,
        readme_content = CASE WHEN length(@readme_content) > 0 THEN @readme_content ELSE readme_content END,
        topics_json = @topics_json,
        last_synced_at = datetime('now'),
        updated_at = datetime('now')
    WHERE id = @id
  `).run({
    id,
    github_url: p.github_url,
    owner: p.owner,
    name: p.name,
    description: p.description,
    homepage: p.homepage,
    language: p.language,
    languages_json: JSON.stringify(p.languages),
    license_spdx: p.license_spdx,
    license_name: p.license_name,
    stars: p.stars,
    forks: p.forks,
    open_issues: p.open_issues,
    archived: p.archived ? 1 : 0,
    default_branch: p.default_branch,
    latest_release_tag: p.latest_release_tag,
    latest_release_date: p.latest_release_date,
    github_updated_at: p.github_updated_at,
    github_pushed_at: p.github_pushed_at,
    readme_content: p.readme_content,
    topics_json: JSON.stringify(p.topics),
  });

  return {
    repository: hydrateRepository(db.prepare('SELECT * FROM repositories WHERE id = ?').get(id)),
    licenseChanged,
    previousLicense: prevLicense,
    unavailable: false,
  };
}

app.post('/api/repositories/:id/sync', async (req, res) => {
  try {
    const result = await syncSingleRepositoryById(Number(req.params.id), true);
    res.json({ ...result, rateLimit: rateLimitState });
  } catch (err: any) {
    res.status(400).json({ error: err.message, rateLimit: rateLimitState });
  }
});

app.post('/api/sync/all', async (_req, res) => {
  try {
    const rows = db
      .prepare('SELECT id, full_name FROM repositories ORDER BY COALESCE(last_synced_at, "1970-01-01") ASC LIMIT 12')
      .all() as Array<{ id: number; full_name: string }>;

    let synced = 0;
    let errors: string[] = [];

    for (const r of rows) {
      // Respect GitHub rate limit proactively
      if (rateLimitState.remaining !== null && rateLimitState.remaining < 5) {
        errors.push('Sincronização pausada para respeitar o limite da API do GitHub.');
        break;
      }
      try {
        await syncSingleRepositoryById(r.id, true);
        synced++;
      } catch (err: any) {
        errors.push(`${r.full_name}: ${err.message}`);
        if (String(err.message).includes('Limite de requisições')) break;
      }
    }

    res.json({ synced, totalChecked: rows.length, errors, rateLimit: rateLimitState });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// AI FEATURES (MEMORY, SEARCH, ARCHITECT, ANALYZE, COMPARE)
// ============================================================

app.post('/api/repositories/:id/enrich', async (req, res) => {
  try {
    const id = Number(req.params.id);
    let repo = hydrateRepository(db.prepare('SELECT * FROM repositories WHERE id = ?').get(id));
    if (!repo) return res.status(404).json({ error: 'Repositório não encontrado.' });

    if (!repo.readme_content && !repo.unavailable) {
      await syncSingleRepositoryById(id, false).catch(() => null);
      repo = hydrateRepository(db.prepare('SELECT * FROM repositories WHERE id = ?').get(id)) ?? repo;
    }

    const allRepos = getAllRepositories();
    const categories = db.prepare('SELECT name FROM categories').all() as Array<{ name: string }>;
    const projects = db
      .prepare('SELECT name, description, goal FROM projects')
      .all() as Array<{ name: string; description: string; goal: string }>;

    const enrichment = await enrichRepositoryMemory(repo, allRepos, categories, projects);

    let appliedCategoryId: number | null = repo.category_id ?? null;
    if (!appliedCategoryId && enrichment.suggested_category) {
      const matchedCat = db
        .prepare('SELECT id FROM categories WHERE LOWER(name) = LOWER(?)')
        .get(enrichment.suggested_category) as { id: number } | undefined;
      if (matchedCat) {
        appliedCategoryId = matchedCat.id;
      } else {
        const created = db
          .prepare('INSERT OR IGNORE INTO categories (name, description) VALUES (?, ?)')
          .run(enrichment.suggested_category, 'Categoria sugerida automaticamente pela IA.');
        if (created.lastInsertRowid) appliedCategoryId = Number(created.lastInsertRowid);
      }
    }

    db.prepare(`
      UPDATE repositories
      SET ai_purpose = ?,
          ai_summary = ?,
          ai_suggested_integrations_json = ?,
          ai_similar_repos_json = ?,
          category_id = COALESCE(category_id, ?),
          subcategory = CASE WHEN subcategory = '' THEN ? ELSE subcategory END,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      enrichment.ai_purpose || '',
      enrichment.ai_summary || '',
      JSON.stringify(enrichment.suggested_integrations || []),
      JSON.stringify(enrichment.similar_repos || []),
      appliedCategoryId,
      enrichment.suggested_subcategory || '',
      id
    );

    if (Array.isArray(enrichment.suggested_tags) && enrichment.suggested_tags.length > 0) {
      const merged = Array.from(new Set([...(repo.tags || []), ...enrichment.suggested_tags])).slice(0, 8);
      setRepositoryTags(id, merged);
    }

    const updated = hydrateRepository(db.prepare('SELECT * FROM repositories WHERE id = ?').get(id));
    res.json({ repository: updated, enrichment });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Gera resumos em português (ai_purpose + ai_summary) em lote, apenas para repositórios que ainda não têm.
// Processa UM lote por chamada; o front repete até remaining = 0. Nunca sobrescreve resumo existente.
const MISSING_SUMMARY_SQL = "(COALESCE(ai_summary, '') = '' AND COALESCE(ai_purpose, '') = '')";

app.get('/api/repositories/summaries/pending', (_req, res) => {
  const row = db
    .prepare(`SELECT COUNT(*) AS n FROM repositories WHERE ${MISSING_SUMMARY_SQL}`)
    .get() as { n: number };
  res.json({ pending: row.n });
});

app.post('/api/repositories/summaries/generate', async (req, res) => {
  try {
    const batchSize = Math.min(Math.max(Number(req.body?.batchSize) || 8, 1), 12);
    const rows = db
      .prepare(`SELECT * FROM repositories WHERE ${MISSING_SUMMARY_SQL} ORDER BY id LIMIT ?`)
      .all(batchSize);
    const repos = rows.map(hydrateRepository).filter(Boolean) as any[];

    let updated = 0;
    if (repos.length > 0) {
      const summaries = await summarizeRepositoriesBatch(repos);
      const validIds = new Set(repos.map((r) => r.id));
      const update = db.prepare(`
        UPDATE repositories
        SET ai_purpose = ?, ai_summary = ?, updated_at = datetime('now')
        WHERE id = ? AND ${MISSING_SUMMARY_SQL}
      `);
      const tx = db.transaction(() => {
        for (const s of summaries) {
          const purpose = String(s.ai_purpose || '').trim();
          const summary = String(s.ai_summary || '').trim();
          if (!validIds.has(s.repo_id) || (!purpose && !summary)) continue;
          updated += update.run(purpose, summary, s.repo_id).changes;
        }
      });
      tx();
    }

    const remaining = (
      db.prepare(`SELECT COUNT(*) AS n FROM repositories WHERE ${MISSING_SUMMARY_SQL}`).get() as { n: number }
    ).n;
    res.json({ updated, attempted: repos.length, remaining });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Análises profundas em andamento (em memória). Permite ao front saber que ainda está rodando
// mesmo depois de fechar e reabrir o drawer, e evita disparar a mesma análise duas vezes.
const analyzingIds = new Set<number>();

app.get('/api/repositories/:id/analysis-status', (req, res) => {
  res.json({ running: analyzingIds.has(Number(req.params.id)) });
});

app.post('/api/repositories/:id/analyze', async (req, res) => {
  const id = Number(req.params.id);
  if (analyzingIds.has(id)) {
    return res.status(409).json({ error: 'Já existe uma análise em andamento para este repositório.' });
  }
  analyzingIds.add(id);
  try {
    let repo = hydrateRepository(db.prepare('SELECT * FROM repositories WHERE id = ?').get(id));
    if (!repo) return res.status(404).json({ error: 'Repositório não encontrado.' });

    if (!repo.readme_content && !repo.unavailable) {
      await syncSingleRepositoryById(id, false).catch(() => null);
      repo = hydrateRepository(db.prepare('SELECT * FROM repositories WHERE id = ?').get(id)) ?? repo;
    }

    const allRepos = getAllRepositories();
    const analysis = await analyzeSingleRepository(repo, allRepos);

    db.prepare(`
      UPDATE repositories
      SET ai_analysis_json = ?,
          ai_analyzed_at = datetime('now'),
          status = CASE WHEN status = 'nao_analisado' THEN 'em_analise' ELSE status END,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(JSON.stringify(analysis), id);

    const updated = hydrateRepository(db.prepare('SELECT * FROM repositories WHERE id = ?').get(id));
    res.json({ repository: updated, analysis });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  } finally {
    analyzingIds.delete(id);
  }
});

app.get('/api/ai/info', (_req, res) => {
  res.json({ info: getAiInfo() });
});

app.post('/api/ai/search', async (req, res) => {
  try {
    const { query } = req.body || {};
    if (!query || typeof query !== 'string' || !query.trim()) {
      return res.status(400).json({ error: 'Descreva o que você deseja desenvolver ou encontrar.' });
    }

    const allRepos = getAllRepositories();
    if (allRepos.length === 0) {
      return res.json({
        result: {
          query,
          intent_summary: 'Sua biblioteca pessoal ainda não possui repositórios cadastrados.',
          matches: [],
          combination_strategy: 'Adicione repositórios na aba Meus Repositórios ou Descobrir Repositórios.',
          missing_capabilities: [],
        },
      });
    }

    const result = await semanticLibrarySearch(query.trim(), allRepos);

    // Attach full hydrated repo objects to matches
    const repoMap = new Map(allRepos.map((r: any) => [r.id, r]));
    result.matches = (result.matches || [])
      .map((m: any) => ({
        ...m,
        repo: repoMap.get(m.repo_id) || allRepos.find((r: any) => r.full_name.toLowerCase() === String(m.full_name).toLowerCase()),
      }))
      .filter((m: any) => Boolean(m.repo));

    // Persist search in history
    db.prepare('INSERT INTO saved_analyses (type, title, query, result_json) VALUES (?, ?, ?, ?)').run(
      'search',
      query.trim().slice(0, 80),
      query.trim(),
      JSON.stringify(result)
    );

    res.json({ result });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/ai/architect', async (req, res) => {
  try {
    const { idea } = req.body || {};
    if (!idea || typeof idea !== 'string' || !idea.trim()) {
      return res.status(400).json({ error: 'Descreva a ideia do projeto que deseja construir.' });
    }

    const allRepos = getAllRepositories();
    const result = await generateProjectArchitecture(idea.trim(), allRepos);

    db.prepare('INSERT INTO saved_analyses (type, title, query, result_json) VALUES (?, ?, ?, ?)').run(
      'architect',
      result.project_title_suggestion || idea.trim().slice(0, 80),
      idea.trim(),
      JSON.stringify(result)
    );

    res.json({ result });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/ai/compare', async (req, res) => {
  try {
    const { repoIds, scenario = '' } = req.body || {};
    if (!Array.isArray(repoIds) || repoIds.length < 2) {
      return res.status(400).json({ error: 'Selecione pelo menos 2 repositórios para comparar.' });
    }

    const uniqueIds = Array.from(new Set(repoIds.map(Number))).slice(0, 5);
    const repos = uniqueIds
      .map((id) => hydrateRepository(db.prepare('SELECT * FROM repositories WHERE id = ?').get(id)))
      .filter(Boolean);

    if (repos.length < 2) {
      return res.status(400).json({ error: 'Repositórios selecionados inválidos.' });
    }

    const result = await compareRepositoriesAI(repos, String(scenario).trim());
    const title = `Comparação: ${repos.map((r: any) => r.name).join(' vs ')}`;

    db.prepare('INSERT INTO saved_analyses (type, title, query, result_json) VALUES (?, ?, ?, ?)').run(
      'comparison',
      title,
      String(scenario).trim() || title,
      JSON.stringify(result)
    );

    res.json({ result });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/analyses', (req, res) => {
  try {
    const type = req.query.type ? String(req.query.type) : null;
    const rows = type
      ? db
          .prepare('SELECT * FROM saved_analyses WHERE type = ? ORDER BY created_at DESC LIMIT 20')
          .all(type)
      : db.prepare('SELECT * FROM saved_analyses ORDER BY created_at DESC LIMIT 30').all();

    const analyses = (rows as any[]).map((r) => ({
      id: r.id,
      type: r.type,
      title: r.title,
      query: r.query,
      result: safeJsonParse(r.result_json, {}),
      created_at: r.created_at,
    }));

    res.json({ analyses });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/analyses/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM saved_analyses WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// EXTERNAL GITHUB DISCOVERY & STARRED IMPORT
// ============================================================

app.get('/api/github/discover', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const language = String(req.query.language || '').trim();
    const sort = String(req.query.sort || 'stars').trim();
    if (!q) return res.json({ items: [], rateLimit: rateLimitState });

    const items = await searchGitHubExternal(q, language, sort);
    const savedNames = new Set(
      (db.prepare('SELECT LOWER(full_name) as fn FROM repositories').all() as Array<{ fn: string }>).map(
        (r) => r.fn
      )
    );

    const enriched = items.map((item: any) => ({
      ...item,
      already_in_library: savedNames.has(item.full_name.toLowerCase()),
    }));

    res.json({ items: enriched, rateLimit: rateLimitState });
  } catch (err: any) {
    res.status(400).json({ error: err.message, rateLimit: rateLimitState });
  }
});

app.get('/api/github/starred', async (req, res) => {
  try {
    const username = String(req.query.username || '').trim();
    const page = Math.max(1, Number(req.query.page || 1));
    const items = await fetchGitHubUserStarred(username, page);
    const savedNames = new Set(
      (db.prepare('SELECT LOWER(full_name) as fn FROM repositories').all() as Array<{ fn: string }>).map(
        (r) => r.fn
      )
    );

    const enriched = items.map((item: any) => ({
      ...item,
      already_in_library: savedNames.has(item.full_name.toLowerCase()),
    }));

    res.json({ items: enriched, rateLimit: rateLimitState });
  } catch (err: any) {
    res.status(400).json({ error: err.message, rateLimit: rateLimitState });
  }
});

app.post('/api/database/reset', (_req, res) => {
  try {
    resetDatabase();
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/github/import-my-stars', async (req, res) => {
  try {
    const { username = '', resetFirst = false } = req.body || {};
    const { login, items } = await fetchAllStarredGitHubRepos(String(username || '').trim());

    if (resetFirst) {
      resetDatabase();
    }

    const insertRepo = db.prepare(`
      INSERT INTO repositories (
        github_url, owner, name, full_name, description, homepage, language, languages_json,
        license_spdx, license_name, stars, forks, open_issues, archived, unavailable,
        default_branch, latest_release_tag, latest_release_date, github_updated_at, github_pushed_at,
        readme_content, topics_json, status, favorite, last_synced_at
      ) VALUES (
        @github_url, @owner, @name, @full_name, @description, @homepage, @language, '{}',
        @license_spdx, @license_name, @stars, @forks, @open_issues, @archived, 0,
        @default_branch, '', '', @github_updated_at, @github_pushed_at,
        '', @topics_json, 'nao_analisado', 0, datetime('now')
      )
    `);

    const checkExisting = db.prepare('SELECT id FROM repositories WHERE LOWER(full_name) = LOWER(?)');
    const addedIds: number[] = [];
    let skipped = 0;

    const tx = db.transaction(() => {
      for (const item of items) {
        if (!item.full_name) continue;
        const exists = checkExisting.get(item.full_name);
        if (exists) {
          skipped++;
          continue;
        }
        const info = insertRepo.run({
          github_url: item.github_url,
          owner: item.owner,
          name: item.name,
          full_name: item.full_name,
          description: item.description,
          homepage: item.homepage,
          language: item.language,
          license_spdx: item.license_spdx,
          license_name: item.license_name,
          stars: item.stars,
          forks: item.forks,
          open_issues: item.open_issues,
          archived: item.archived ? 1 : 0,
          default_branch: item.default_branch,
          github_updated_at: item.github_updated_at,
          github_pushed_at: item.github_pushed_at,
          topics_json: JSON.stringify(item.topics),
        });
        const repoId = Number(info.lastInsertRowid);
        addedIds.push(repoId);
        if (item.topics.length > 0) {
          setRepositoryTags(repoId, item.topics.slice(0, 6));
        }
      }
    });

    tx();

    // Hydrate README, languages, and latest release in small parallel batches for up to 20 repos immediately
    const toHydrate = addedIds.slice(0, 20);
    let syncedDetails = 0;
    const batchSize = 5;
    for (let i = 0; i < toHydrate.length; i += batchSize) {
      if (rateLimitState.remaining !== null && rateLimitState.remaining < 15) break;
      const chunk = toHydrate.slice(i, i + batchSize);
      const settled = await Promise.allSettled(chunk.map((id) => syncSingleRepositoryById(id, false)));
      for (const s of settled) {
        if (s.status === 'fulfilled') syncedDetails++;
      }
    }

    res.json({
      ok: true,
      login,
      totalFound: items.length,
      added: addedIds.length,
      skipped,
      syncedDetails,
      rateLimit: rateLimitState,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message, rateLimit: rateLimitState });
  }
});

// ============================================================
// PROJECTS (COLLECTIONS)
// ============================================================

function getAllProjects() {
  const projects = db.prepare('SELECT * FROM projects ORDER BY updated_at DESC').all() as any[];
  const getLinks = db.prepare(`
    SELECT pr.repo_id, pr.role_note, pr.added_at,
           r.full_name, r.name, r.owner, r.github_url, r.description,
           r.language, r.license_spdx, r.stars, r.status,
           c.name as category_name
    FROM project_repositories pr
    INNER JOIN repositories r ON r.id = pr.repo_id
    LEFT JOIN categories c ON c.id = r.category_id
    WHERE pr.project_id = ?
    ORDER BY pr.added_at DESC
  `);

  return projects.map((p) => ({
    ...p,
    repositories: getLinks.all(p.id),
  }));
}

app.get('/api/projects', (_req, res) => {
  try {
    res.json({ projects: getAllProjects() });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/projects', (req, res) => {
  try {
    const { name, description = '', goal = '', status = 'Planejamento', repoLinks = [] } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Informe um nome para o projeto.' });
    }
    const info = db
      .prepare('INSERT INTO projects (name, description, goal, status) VALUES (?, ?, ?, ?)')
      .run(String(name).trim(), String(description).trim(), String(goal).trim(), String(status).trim());

    const projectId = Number(info.lastInsertRowid);
    if (Array.isArray(repoLinks) && repoLinks.length > 0) {
      const linkStmt = db.prepare(
        'INSERT OR IGNORE INTO project_repositories (project_id, repo_id, role_note) VALUES (?, ?, ?)'
      );
      for (const link of repoLinks) {
        if (link?.repo_id) {
          linkStmt.run(projectId, Number(link.repo_id), String(link.role_note || ''));
        }
      }
    }

    const project = getAllProjects().find((p) => p.id === projectId);
    res.status(201).json({ project });
  } catch (err: any) {
    res.status(400).json({ error: err.message?.includes('UNIQUE') ? 'Já existe um projeto com este nome.' : err.message });
  }
});

app.patch('/api/projects/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const { name, description, goal, status } = req.body || {};
    db.prepare(`
      UPDATE projects
      SET name = COALESCE(@name, name),
          description = COALESCE(@description, description),
          goal = COALESCE(@goal, goal),
          status = COALESCE(@status, status),
          updated_at = datetime('now')
      WHERE id = @id
    `).run({
      id,
      name: name ?? null,
      description: description ?? null,
      goal: goal ?? null,
      status: status ?? null,
    });
    const project = getAllProjects().find((p) => p.id === id);
    res.json({ project });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/projects/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM projects WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/projects/:id/repositories', (req, res) => {
  try {
    const projectId = Number(req.params.id);
    const { repo_id, role_note = '' } = req.body || {};
    if (!repo_id) return res.status(400).json({ error: 'Informe o repositório.' });

    db.prepare(`
      INSERT INTO project_repositories (project_id, repo_id, role_note)
      VALUES (?, ?, ?)
      ON CONFLICT(project_id, repo_id) DO UPDATE SET role_note = excluded.role_note
    `).run(projectId, Number(repo_id), String(role_note));

    db.prepare(`UPDATE projects SET updated_at = datetime('now') WHERE id = ?`).run(projectId);
    const project = getAllProjects().find((p) => p.id === projectId);
    res.json({ project });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/projects/:id/repositories/:repoId', (req, res) => {
  try {
    const projectId = Number(req.params.id);
    const repoId = Number(req.params.repoId);
    db.prepare('DELETE FROM project_repositories WHERE project_id = ? AND repo_id = ?').run(projectId, repoId);
    const project = getAllProjects().find((p) => p.id === projectId);
    res.json({ project });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// CATEGORIES & TAGS
// ============================================================

app.get('/api/categories', (_req, res) => {
  try {
    const categories = db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM repositories r WHERE r.category_id = c.id) as repo_count
         FROM categories c
         ORDER BY c.name ASC`
      )
      .all();
    res.json({ categories });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/categories', (req, res) => {
  try {
    const { name, parent_id = null, description = '' } = req.body || {};
    if (!name || !String(name).trim()) return res.status(400).json({ error: 'Informe o nome da categoria.' });

    const info = db
      .prepare('INSERT INTO categories (name, parent_id, description) VALUES (?, ?, ?)')
      .run(String(name).trim(), parent_id ? Number(parent_id) : null, String(description).trim());

    const category = db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(info.lastInsertRowid));
    res.status(201).json({ category });
  } catch (err: any) {
    res.status(400).json({ error: err.message?.includes('UNIQUE') ? 'Categoria já existe.' : err.message });
  }
});

app.patch('/api/categories/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const { name, description, parent_id } = req.body || {};
    db.prepare(`
      UPDATE categories
      SET name = COALESCE(@name, name),
          description = COALESCE(@description, description),
          parent_id = CASE WHEN @has_parent = 1 THEN @parent_id ELSE parent_id END
      WHERE id = @id
    `).run({
      id,
      name: name ?? null,
      description: description ?? null,
      has_parent: parent_id !== undefined ? 1 : 0,
      parent_id: parent_id ? Number(parent_id) : null,
    });
    const category = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
    res.json({ category });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/categories/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM categories WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/tags', (_req, res) => {
  try {
    const tags = db
      .prepare(
        `SELECT t.*, (SELECT COUNT(*) FROM repository_tags rt WHERE rt.tag_id = t.id) as repo_count
         FROM tags t
         ORDER BY repo_count DESC, t.name ASC`
      )
      .all();
    res.json({ tags });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tags', (req, res) => {
  try {
    const name = String(req.body?.name || '').trim().toLowerCase();
    if (!name) return res.status(400).json({ error: 'Informe o nome da etiqueta.' });
    db.prepare('INSERT OR IGNORE INTO tags (name) VALUES (?)').run(name);
    const tag = db.prepare('SELECT * FROM tags WHERE name = ?').get(name);
    res.status(201).json({ tag });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/tags/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM tags WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// BACKUP, EXPORT & RESTORE (DUPLICATE-FREE)
// ============================================================

app.get('/api/backup/export', (_req, res) => {
  try {
    const payload = {
      schema_version: 1,
      exported_at: new Date().toISOString(),
      categories: db.prepare('SELECT * FROM categories ORDER BY id ASC').all(),
      tags: db.prepare('SELECT * FROM tags ORDER BY id ASC').all(),
      repositories: getAllRepositories(),
      projects: getAllProjects(),
      saved_analyses: db.prepare('SELECT * FROM saved_analyses ORDER BY created_at DESC').all(),
    };
    res.json(payload);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/backup/restore', (req, res) => {
  try {
    const backup = req.body;
    if (!backup || !Array.isArray(backup.repositories)) {
      return res.status(400).json({ error: 'Arquivo de backup inválido.' });
    }

    let addedCategories = 0;
    let addedRepos = 0;
    let skippedRepos = 0;
    let addedProjects = 0;

    const tx = db.transaction(() => {
      // 1. Restore categories by name without duplicating
      const catNameToId = new Map<string, number>();
      for (const existing of db.prepare('SELECT id, name FROM categories').all() as Array<{ id: number; name: string }>) {
        catNameToId.set(existing.name.toLowerCase(), existing.id);
      }

      for (const c of backup.categories || []) {
        if (!c?.name) continue;
        const key = String(c.name).trim().toLowerCase();
        if (!catNameToId.has(key)) {
          const resCat = db
            .prepare('INSERT INTO categories (name, description) VALUES (?, ?)')
            .run(String(c.name).trim(), String(c.description || ''));
          catNameToId.set(key, Number(resCat.lastInsertRowid));
          addedCategories++;
        }
      }

      // 2. Restore tags
      const insertTag = db.prepare('INSERT OR IGNORE INTO tags (name) VALUES (?)');
      for (const t of backup.tags || []) {
        if (t?.name) insertTag.run(String(t.name).trim().toLowerCase());
      }

      // 3. Restore repositories skipping duplicates (by full_name)
      const repoNameToId = new Map<string, number>();
      for (const existing of db.prepare('SELECT id, full_name FROM repositories').all() as Array<{
        id: number;
        full_name: string;
      }>) {
        repoNameToId.set(existing.full_name.toLowerCase(), existing.id);
      }

      const insertRepo = db.prepare(`
        INSERT INTO repositories (
          github_url, owner, name, full_name, description, homepage, language, languages_json,
          license_spdx, license_name, stars, forks, open_issues, archived, unavailable,
          default_branch, latest_release_tag, latest_release_date, github_updated_at, github_pushed_at,
          readme_content, topics_json, status, favorite, category_id, subcategory,
          personal_notes, project_ideas, ai_summary, ai_purpose,
          ai_suggested_integrations_json, ai_similar_repos_json, ai_analysis_json, ai_analyzed_at, last_synced_at
        ) VALUES (
          @github_url, @owner, @name, @full_name, @description, @homepage, @language, @languages_json,
          @license_spdx, @license_name, @stars, @forks, @open_issues, @archived, @unavailable,
          @default_branch, @latest_release_tag, @latest_release_date, @github_updated_at, @github_pushed_at,
          @readme_content, @topics_json, @status, @favorite, @category_id, @subcategory,
          @personal_notes, @project_ideas, @ai_summary, @ai_purpose,
          @ai_suggested_integrations_json, @ai_similar_repos_json, @ai_analysis_json, @ai_analyzed_at, @last_synced_at
        )
      `);

      for (const r of backup.repositories || []) {
        if (!r?.full_name) continue;
        const key = String(r.full_name).toLowerCase();
        if (repoNameToId.has(key)) {
          skippedRepos++;
          continue;
        }
        const catId = r.category_name ? catNameToId.get(String(r.category_name).toLowerCase()) ?? null : null;
        const info = insertRepo.run({
          github_url: r.github_url || `https://github.com/${r.full_name}`,
          owner: r.owner || r.full_name.split('/')[0] || '',
          name: r.name || r.full_name.split('/')[1] || '',
          full_name: r.full_name,
          description: r.description || '',
          homepage: r.homepage || '',
          language: r.language || '',
          languages_json: JSON.stringify(r.languages || {}),
          license_spdx: r.license_spdx || '',
          license_name: r.license_name || '',
          stars: Number(r.stars || 0),
          forks: Number(r.forks || 0),
          open_issues: Number(r.open_issues || 0),
          archived: r.archived ? 1 : 0,
          unavailable: r.unavailable ? 1 : 0,
          default_branch: r.default_branch || 'main',
          latest_release_tag: r.latest_release_tag || '',
          latest_release_date: r.latest_release_date || '',
          github_updated_at: r.github_updated_at || '',
          github_pushed_at: r.github_pushed_at || '',
          readme_content: r.readme_content || '',
          topics_json: JSON.stringify(r.topics || []),
          status: r.status || 'nao_analisado',
          favorite: r.favorite ? 1 : 0,
          category_id: catId,
          subcategory: r.subcategory || '',
          personal_notes: r.personal_notes || '',
          project_ideas: r.project_ideas || '',
          ai_summary: r.ai_summary || '',
          ai_purpose: r.ai_purpose || '',
          ai_suggested_integrations_json: JSON.stringify(r.ai_suggested_integrations || []),
          ai_similar_repos_json: JSON.stringify(r.ai_similar_repos || []),
          ai_analysis_json: r.ai_analysis ? JSON.stringify(r.ai_analysis) : null,
          ai_analyzed_at: r.ai_analyzed_at || null,
          last_synced_at: r.last_synced_at || null,
        });
        const newRepoId = Number(info.lastInsertRowid);
        repoNameToId.set(key, newRepoId);
        if (Array.isArray(r.tags)) {
          setRepositoryTags(newRepoId, r.tags);
        }
        addedRepos++;
      }

      // 4. Restore projects & links without duplicates
      for (const p of backup.projects || []) {
        if (!p?.name) continue;
        let existingProj = db
          .prepare('SELECT id FROM projects WHERE LOWER(name) = LOWER(?)')
          .get(String(p.name).trim()) as { id: number } | undefined;

        let projId: number;
        if (existingProj) {
          projId = existingProj.id;
        } else {
          const infoP = db
            .prepare('INSERT INTO projects (name, description, goal, status) VALUES (?, ?, ?, ?)')
            .run(
              String(p.name).trim(),
              String(p.description || ''),
              String(p.goal || ''),
              String(p.status || 'Planejamento')
            );
          projId = Number(infoP.lastInsertRowid);
          addedProjects++;
        }

        const linkStmt = db.prepare(
          'INSERT OR IGNORE INTO project_repositories (project_id, repo_id, role_note) VALUES (?, ?, ?)'
        );
        for (const pr of p.repositories || []) {
          const rid = pr?.full_name ? repoNameToId.get(String(pr.full_name).toLowerCase()) : null;
          if (rid) linkStmt.run(projId, rid, String(pr.role_note || ''));
        }
      }
    });

    tx();
    res.json({
      ok: true,
      summary: { addedCategories, addedRepos, skippedRepos, addedProjects },
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// ============================================================
// SETTINGS
// ============================================================

app.get('/api/settings', (_req, res) => {
  try {
    res.json({
      settings: {
        theme: getSetting<'dark' | 'light'>('theme', 'dark'),
        sync_interval_minutes: getSetting<number>('sync_interval_minutes', 360),
        dashboard_widgets: getSetting('dashboard_widgets', {
          kpis: true,
          recentAdded: true,
          recentUpdated: true,
          unmaintained: true,
          languageDist: true,
          categoryDist: true,
          awaitingAnalysis: true,
        }),
        github_token_env_active: Boolean(process.env.GITHUB_TOKEN?.trim()),
      },
      rateLimit: rateLimitState,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/settings', (req, res) => {
  try {
    const { theme, sync_interval_minutes, dashboard_widgets } = req.body || {};
    if (theme === 'dark' || theme === 'light') {
      setSetting('theme', theme);
    }
    if (typeof sync_interval_minutes === 'number' && sync_interval_minutes >= 0) {
      setSetting('sync_interval_minutes', sync_interval_minutes);
      scheduleBackgroundSync();
    }
    if (dashboard_widgets && typeof dashboard_widgets === 'object') {
      setSetting('dashboard_widgets', dashboard_widgets);
    }

    res.json({
      settings: {
        theme: getSetting<'dark' | 'light'>('theme', 'dark'),
        sync_interval_minutes: getSetting<number>('sync_interval_minutes', 360),
        dashboard_widgets: getSetting('dashboard_widgets', {}),
        github_token_env_active: Boolean(process.env.GITHUB_TOKEN?.trim()),
      },
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// ============================================================
// BACKGROUND GITHUB SYNC SCHEDULER
// ============================================================

let syncTimer: ReturnType<typeof setInterval> | null = null;

function scheduleBackgroundSync() {
  if (syncTimer) {
    clearInterval(syncTimer);
    syncTimer = null;
  }
  const minutes = getSetting<number>('sync_interval_minutes', 360);
  if (!minutes || minutes <= 0) return;

  const intervalMs = Math.max(15, minutes) * 60 * 1000;
  syncTimer = setInterval(async () => {
    try {
      // Sync up to 3 stalest repos per background tick to stay well under rate limits
      const stale = db
        .prepare('SELECT id FROM repositories ORDER BY COALESCE(last_synced_at, "1970-01-01") ASC LIMIT 3')
        .all() as Array<{ id: number }>;
      for (const r of stale) {
        if (rateLimitState.remaining !== null && rateLimitState.remaining < 10) break;
        await syncSingleRepositoryById(r.id, true).catch(() => null);
      }
    } catch {
      // Silent background tick error
    }
  }, intervalMs);
}

scheduleBackgroundSync();

// ============================================================
// FRONTEND SERVING (VITE DEV MIDDLEWARE / PRODUCTION DIST)
// ============================================================

const isProd = process.env.NODE_ENV === 'production';

function resolvePort(): number {
  const portFlagIdx = process.argv.indexOf('--port');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const parsed = Number(process.argv[portFlagIdx + 1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const eqFlag = process.argv.find((a) => a.startsWith('--port='));
  if (eqFlag) {
    const parsed = Number(eqFlag.split('=')[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return Number(process.env.PORT || 3000);
}

const PORT = resolvePort();
const httpServer = http.createServer(app);

if (!isProd) {
  const viteReady = import('vite').then(({ createServer: createViteServer }) =>
    createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    })
  );

  app.use((req, res, next) => {
    viteReady
      .then((vite) => vite.middlewares(req, res, next))
      .catch(next);
  });
} else {
  const distPath = path.resolve(__dirname, 'dist');
  app.use(express.static(distPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

// Padrão 127.0.0.1: a API não tem login e as rotas de IA usam a sua assinatura.
// Para expor na rede local, defina HOST=0.0.0.0 conscientemente.
const HOST = process.env.HOST?.trim() || '127.0.0.1';
httpServer.listen(PORT, HOST, () => {
  console.log(`RepoMind server running on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
});
