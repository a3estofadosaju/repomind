interface CachedEntry<T> {
  data: T;
  expiresAt: number;
}

const cache = new Map<string, CachedEntry<unknown>>();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export interface ParsedGitHubRepo {
  owner: string;
  name: string;
  full_name: string;
  github_url: string;
}

export interface GitHubRepoPayload {
  owner: string;
  name: string;
  full_name: string;
  github_url: string;
  description: string;
  homepage: string;
  language: string;
  languages: Record<string, number>;
  license_spdx: string;
  license_name: string;
  stars: number;
  forks: number;
  open_issues: number;
  archived: boolean;
  default_branch: string;
  latest_release_tag: string;
  latest_release_date: string;
  github_updated_at: string;
  github_pushed_at: string;
  readme_content: string;
  topics: string[];
}

export interface RateLimitState {
  remaining: number | null;
  limit: number | null;
  resetAt: string | null;
}

export const rateLimitState: RateLimitState = {
  remaining: null,
  limit: null,
  resetAt: null,
};

export function parseGitHubUrl(input: string): ParsedGitHubRepo | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Support owner/repo shorthand
  const shortMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shortMatch) {
    const owner = shortMatch[1];
    const name = shortMatch[2].replace(/\.git$/i, '');
    return {
      owner,
      name,
      full_name: `${owner}/${name}`,
      github_url: `https://github.com/${owner}/${name}`,
    };
  }

  let normalized = trimmed;
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  try {
    const url = new URL(normalized);
    if (!url.hostname.toLowerCase().endsWith('github.com')) {
      return null;
    }
    const segments = url.pathname
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length < 2) return null;

    const owner = segments[0];
    const name = segments[1].replace(/\.git$/i, '');
    if (!owner || !name) return null;

    return {
      owner,
      name,
      full_name: `${owner}/${name}`,
      github_url: `https://github.com/${owner}/${name}`,
    };
  } catch {
    return null;
  }
}

function getHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'RepoMind-Personal-Knowledge-Manager',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function githubFetch(url: string, bypassCache = false): Promise<{ status: number; data: any }> {
  const now = Date.now();
  if (!bypassCache) {
    const hit = cache.get(url);
    if (hit && hit.expiresAt > now) {
      return { status: 200, data: hit.data };
    }
  }

  const res = await fetch(url, { headers: getHeaders() });

  const remaining = res.headers.get('x-ratelimit-remaining');
  const limit = res.headers.get('x-ratelimit-limit');
  const reset = res.headers.get('x-ratelimit-reset');
  if (remaining !== null) rateLimitState.remaining = Number(remaining);
  if (limit !== null) rateLimitState.limit = Number(limit);
  if (reset !== null) rateLimitState.resetAt = new Date(Number(reset) * 1000).toISOString();

  if (res.status === 403 && remaining === '0') {
    throw new Error(
      `Limite de requisições da API do GitHub atingido. Nova janela em ${
        rateLimitState.resetAt ? new Date(rateLimitState.resetAt).toLocaleTimeString('pt-BR') : 'breve'
      }.`
    );
  }

  if (res.status === 404) {
    return { status: 404, data: null };
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Erro da API do GitHub (${res.status}): ${body.slice(0, 180)}`);
  }

  const data = await res.json();
  cache.set(url, { data, expiresAt: now + CACHE_TTL_MS });
  return { status: res.status, data };
}

export async function fetchGitHubRepository(
  owner: string,
  name: string,
  bypassCache = false
): Promise<{ unavailable: boolean; payload: GitHubRepoPayload | null }> {
  const repoUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const repoRes = await githubFetch(repoUrl, bypassCache);

  if (repoRes.status === 404 || !repoRes.data) {
    return { unavailable: true, payload: null };
  }

  const r = repoRes.data;

  // Fetch languages, latest release, and README in parallel without failing the entire import if any optional sub-endpoint returns 404
  const [langRes, releaseRes, readmeRes] = await Promise.all([
    githubFetch(`${repoUrl}/languages`, bypassCache).catch(() => ({ status: 0, data: {} })),
    githubFetch(`${repoUrl}/releases/latest`, bypassCache).catch(() => ({ status: 0, data: null })),
    githubFetch(`${repoUrl}/readme`, bypassCache).catch(() => ({ status: 0, data: null })),
  ]);

  let readmeText = '';
  if (readmeRes.status === 200 && readmeRes.data?.content) {
    try {
      const decoded = Buffer.from(readmeRes.data.content, 'base64').toString('utf-8');
      // Cap stored README at 40KB to keep SQLite snappy while preserving full documentation
      readmeText = decoded.slice(0, 40000);
    } catch {
      readmeText = '';
    }
  }

  const rawLangs: Record<string, number> =
    langRes.status === 200 && langRes.data && typeof langRes.data === 'object' ? langRes.data : {};
  const totalBytes = Object.values(rawLangs).reduce((sum, v) => sum + Number(v || 0), 0);
  const langPercentages: Record<string, number> = {};
  if (totalBytes > 0) {
    for (const [lang, bytes] of Object.entries(rawLangs)) {
      const pct = Math.max(1, Math.round((Number(bytes) / totalBytes) * 100));
      langPercentages[lang] = pct;
    }
  }

  const payload: GitHubRepoPayload = {
    owner: r.owner?.login || owner,
    name: r.name || name,
    full_name: r.full_name || `${owner}/${name}`,
    github_url: r.html_url || `https://github.com/${owner}/${name}`,
    description: r.description || '',
    homepage: r.homepage || '',
    language: r.language || '',
    languages: langPercentages,
    license_spdx: r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : '',
    license_name: r.license?.name || '',
    stars: Number(r.stargazers_count || 0),
    forks: Number(r.forks_count || 0),
    open_issues: Number(r.open_issues_count || 0),
    archived: Boolean(r.archived),
    default_branch: r.default_branch || 'main',
    latest_release_tag: releaseRes.status === 200 && releaseRes.data?.tag_name ? releaseRes.data.tag_name : '',
    latest_release_date:
      releaseRes.status === 200 && releaseRes.data?.published_at ? releaseRes.data.published_at : '',
    github_updated_at: r.updated_at || '',
    github_pushed_at: r.pushed_at || '',
    readme_content: readmeText,
    topics: Array.isArray(r.topics) ? r.topics : [],
  };

  return { unavailable: false, payload };
}

export async function searchGitHubExternal(query: string, language?: string, sort?: string) {
  const qParts = [query.trim()];
  if (language && language.trim()) {
    qParts.push(`language:${language.trim()}`);
  }
  const fullQ = qParts.filter(Boolean).join(' ');
  if (!fullQ) return [];

  const sortParam = sort && ['stars', 'updated', 'forks'].includes(sort) ? `&sort=${sort}&order=desc` : '';
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(fullQ)}&per_page=20${sortParam}`;
  const res = await githubFetch(url);
  if (res.status !== 200 || !Array.isArray(res.data?.items)) return [];

  return res.data.items.map((r: any) => ({
    full_name: r.full_name,
    owner: r.owner?.login || '',
    name: r.name,
    github_url: r.html_url,
    description: r.description || '',
    language: r.language || '',
    license_spdx: r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : '',
    stars: Number(r.stargazers_count || 0),
    forks: Number(r.forks_count || 0),
    updated_at: r.pushed_at || r.updated_at || '',
    archived: Boolean(r.archived),
    topics: Array.isArray(r.topics) ? r.topics.slice(0, 6) : [],
  }));
}

export interface RawStarredRepo {
  owner: string;
  name: string;
  full_name: string;
  github_url: string;
  description: string;
  homepage: string;
  language: string;
  license_spdx: string;
  license_name: string;
  stars: number;
  forks: number;
  open_issues: number;
  archived: boolean;
  default_branch: string;
  github_updated_at: string;
  github_pushed_at: string;
  topics: string[];
}

function mapGitHubStarItem(r: any): RawStarredRepo {
  return {
    owner: r.owner?.login || '',
    name: r.name || '',
    full_name: r.full_name || '',
    github_url: r.html_url || '',
    description: r.description || '',
    homepage: r.homepage || '',
    language: r.language || '',
    license_spdx: r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : '',
    license_name: r.license?.name || '',
    stars: Number(r.stargazers_count || 0),
    forks: Number(r.forks_count || 0),
    open_issues: Number(r.open_issues_count || 0),
    archived: Boolean(r.archived),
    default_branch: r.default_branch || 'main',
    github_updated_at: r.updated_at || '',
    github_pushed_at: r.pushed_at || '',
    topics: Array.isArray(r.topics) ? r.topics : [],
  };
}

export async function fetchAuthenticatedGitHubUser(): Promise<{ login: string; name: string } | null> {
  if (!process.env.GITHUB_TOKEN?.trim()) return null;
  const res = await githubFetch('https://api.github.com/user', true);
  if (res.status !== 200 || !res.data?.login) return null;
  return { login: res.data.login, name: res.data.name || res.data.login };
}

export async function fetchAllStarredGitHubRepos(username?: string, maxPages = 10): Promise<{
  login: string | null;
  items: RawStarredRepo[];
}> {
  const cleanUser = (username || '').trim().replace(/^@/, '');
  const hasToken = Boolean(process.env.GITHUB_TOKEN?.trim());

  let login: string | null = cleanUser || null;
  if (!cleanUser) {
    if (!hasToken) {
      throw new Error('Informe um usuário do GitHub ou configure a variável GITHUB_TOKEN.');
    }
    const me = await fetchAuthenticatedGitHubUser().catch(() => null);
    login = me?.login || null;
  }

  const allItems: RawStarredRepo[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const endpoint = cleanUser
      ? `https://api.github.com/users/${encodeURIComponent(cleanUser)}/starred?per_page=100&page=${page}`
      : `https://api.github.com/user/starred?per_page=100&page=${page}`;

    const res = await githubFetch(endpoint, true);
    if (res.status === 404) {
      throw new Error(
        cleanUser
          ? `Usuário "${cleanUser}" não encontrado no GitHub.`
          : 'Não foi possível acessar os Stars do token configurado.'
      );
    }
    if (!Array.isArray(res.data) || res.data.length === 0) break;

    for (const raw of res.data) {
      if (raw?.full_name) {
        allItems.push(mapGitHubStarItem(raw));
      }
    }

    if (res.data.length < 100) break;
  }

  return { login, items: allItems };
}

export async function fetchGitHubUserStarred(username: string, page = 1) {
  const cleanUser = username.trim().replace(/^@/, '');
  const hasToken = Boolean(process.env.GITHUB_TOKEN?.trim());
  if (!cleanUser && !hasToken) {
    throw new Error('Informe um nome de usuário do GitHub válido.');
  }

  const url = cleanUser
    ? `https://api.github.com/users/${encodeURIComponent(cleanUser)}/starred?per_page=50&page=${page}`
    : `https://api.github.com/user/starred?per_page=50&page=${page}`;
  const res = await githubFetch(url, true);
  if (res.status === 404) {
    throw new Error(`Usuário "${cleanUser}" não encontrado no GitHub.`);
  }
  if (!Array.isArray(res.data)) return [];

  return res.data.map((r: any) => ({
    full_name: r.full_name,
    owner: r.owner?.login || '',
    name: r.name,
    github_url: r.html_url,
    description: r.description || '',
    language: r.language || '',
    license_spdx: r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : '',
    stars: Number(r.stargazers_count || 0),
    forks: Number(r.forks_count || 0),
    updated_at: r.pushed_at || r.updated_at || '',
    archived: Boolean(r.archived),
    topics: Array.isArray(r.topics) ? r.topics.slice(0, 6) : [],
  }));
}
