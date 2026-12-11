import type {
  AppSettings,
  ArchitectResult,
  Category,
  ComparisonResult,
  GitHubDiscoverItem,
  Project,
  RepoDeepAnalysis,
  RepoEnrichment,
  Repository,
  SavedAnalysis,
  SemanticSearchResult,
  Tag,
} from '../types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data.error || `Erro na requisição (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

export const api = {
  // Repositories
  listRepositories: () => request<{ repositories: Repository[] }>('/api/repositories'),
  getRepository: (id: number) => request<{ repository: Repository }>(`/api/repositories/${id}`),
  addRepository: (payload: {
    github_url: string;
    status?: string;
    category_id?: number | null;
    subcategory?: string;
    tags?: string[];
    personal_notes?: string;
    project_ideas?: string;
    favorite?: boolean;
    autoEnrich?: boolean;
  }) =>
    request<{ duplicate: boolean; repository: Repository; enrichment: RepoEnrichment | null }>(
      '/api/repositories',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  bulkAddRepositories: (urls: string[], autoEnrich = false) =>
    request<{
      results: Array<{
        url: string;
        status: 'added' | 'duplicate' | 'error';
        full_name?: string;
        message?: string;
      }>;
    }>('/api/repositories/bulk', {
      method: 'POST',
      body: JSON.stringify({ urls, autoEnrich }),
    }),
  updateRepository: (id: number, patch: Record<string, unknown>) =>
    request<{ repository: Repository }>(`/api/repositories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteRepository: (id: number) =>
    request<{ ok: boolean }>(`/api/repositories/${id}`, { method: 'DELETE' }),
  syncRepository: (id: number) =>
    request<{
      repository: Repository;
      licenseChanged: boolean;
      previousLicense?: string;
      unavailable: boolean;
    }>(`/api/repositories/${id}/sync`, { method: 'POST' }),
  syncAllRepositories: () =>
    request<{ synced: number; totalChecked: number; errors: string[] }>('/api/sync/all', {
      method: 'POST',
    }),

  // AI
  enrichRepository: (id: number) =>
    request<{ repository: Repository; enrichment: RepoEnrichment }>(
      `/api/repositories/${id}/enrich`,
      { method: 'POST' }
    ),
  aiInfo: () =>
    request<{
      info: {
        provider: string;
        provider_label: string;
        model: string | null;
        model_source: string;
        billing: string;
      };
    }>('/api/ai/info'),
  analysisStatus: (id: number) =>
    request<{ running: boolean }>(`/api/repositories/${id}/analysis-status`),
  pendingSummaries: () => request<{ pending: number }>('/api/repositories/summaries/pending'),
  generateSummaries: (batchSize = 8) =>
    request<{ updated: number; attempted: number; remaining: number }>(
      '/api/repositories/summaries/generate',
      { method: 'POST', body: JSON.stringify({ batchSize }) }
    ),
  analyzeRepository: (id: number) =>
    request<{ repository: Repository; analysis: RepoDeepAnalysis }>(
      `/api/repositories/${id}/analyze`,
      { method: 'POST' }
    ),
  semanticSearch: (query: string) =>
    request<{ result: SemanticSearchResult }>('/api/ai/search', {
      method: 'POST',
      body: JSON.stringify({ query }),
    }),
  architectProject: (idea: string) =>
    request<{ result: ArchitectResult }>('/api/ai/architect', {
      method: 'POST',
      body: JSON.stringify({ idea }),
    }),
  compareRepositories: (repoIds: number[], scenario: string) =>
    request<{ result: ComparisonResult }>('/api/ai/compare', {
      method: 'POST',
      body: JSON.stringify({ repoIds, scenario }),
    }),
  listAnalyses: (type?: 'search' | 'architect' | 'comparison') =>
    request<{ analyses: SavedAnalysis[] }>(
      type ? `/api/analyses?type=${encodeURIComponent(type)}` : '/api/analyses'
    ),
  deleteAnalysis: (id: number) =>
    request<{ ok: boolean }>(`/api/analyses/${id}`, { method: 'DELETE' }),

  // External GitHub
  discoverGitHub: (q: string, language?: string, sort?: string) => {
    const params = new URLSearchParams({ q });
    if (language) params.set('language', language);
    if (sort) params.set('sort', sort);
    return request<{ items: GitHubDiscoverItem[] }>(`/api/github/discover?${params.toString()}`);
  },
  fetchStarredGitHub: (username: string, page = 1) =>
    request<{ items: GitHubDiscoverItem[] }>(
      `/api/github/starred?username=${encodeURIComponent(username)}&page=${page}`
    ),

  // Projects
  listProjects: () => request<{ projects: Project[] }>('/api/projects'),
  createProject: (payload: {
    name: string;
    description?: string;
    goal?: string;
    status?: string;
    repoLinks?: Array<{ repo_id: number; role_note: string }>;
  }) =>
    request<{ project: Project }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateProject: (id: number, patch: Record<string, unknown>) =>
    request<{ project: Project }>(`/api/projects/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteProject: (id: number) =>
    request<{ ok: boolean }>(`/api/projects/${id}`, { method: 'DELETE' }),
  linkRepoToProject: (projectId: number, repoId: number, roleNote: string) =>
    request<{ project: Project }>(`/api/projects/${projectId}/repositories`, {
      method: 'POST',
      body: JSON.stringify({ repo_id: repoId, role_note: roleNote }),
    }),
  unlinkRepoFromProject: (projectId: number, repoId: number) =>
    request<{ project: Project }>(`/api/projects/${projectId}/repositories/${repoId}`, {
      method: 'DELETE',
    }),

  // Categories & Tags
  listCategories: () => request<{ categories: Category[] }>('/api/categories'),
  createCategory: (payload: { name: string; parent_id?: number | null; description?: string }) =>
    request<{ category: Category }>('/api/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateCategory: (id: number, patch: Record<string, unknown>) =>
    request<{ category: Category }>(`/api/categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteCategory: (id: number) =>
    request<{ ok: boolean }>(`/api/categories/${id}`, { method: 'DELETE' }),
  listTags: () => request<{ tags: Tag[] }>('/api/tags'),
  createTag: (name: string) =>
    request<{ tag: Tag }>('/api/tags', { method: 'POST', body: JSON.stringify({ name }) }),
  deleteTag: (id: number) => request<{ ok: boolean }>(`/api/tags/${id}`, { method: 'DELETE' }),

  // Backup, Reset & Settings
  resetDatabase: () => request<{ ok: boolean }>('/api/database/reset', { method: 'POST' }),
  importMyStars: (options?: { username?: string; resetFirst?: boolean }) =>
    request<{
      ok: boolean;
      login: string | null;
      totalFound: number;
      added: number;
      skipped: number;
      syncedDetails: number;
    }>('/api/github/import-my-stars', {
      method: 'POST',
      body: JSON.stringify(options || {}),
    }),
  exportBackup: () => request<any>('/api/backup/export'),
  restoreBackup: (payload: any) =>
    request<{
      ok: boolean;
      summary: {
        addedCategories: number;
        addedRepos: number;
        skippedRepos: number;
        addedProjects: number;
      };
    }>('/api/backup/restore', { method: 'POST', body: JSON.stringify(payload) }),
  getSettings: () =>
    request<{
      settings: AppSettings;
      rateLimit: { remaining: number | null; limit: number | null; resetAt: string | null };
    }>('/api/settings'),
  updateSettings: (patch: Partial<AppSettings>) =>
    request<{ settings: AppSettings }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
};

export function formatCompactNumber(num: number): string {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;
  return String(num);
}

export function formatDatePtBR(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function isUnmaintainedRepo(repo: Pick<Repository, 'archived' | 'unavailable' | 'github_pushed_at' | 'github_updated_at'>): boolean {
  if (repo.archived || repo.unavailable) return true;
  const dateStr = repo.github_pushed_at || repo.github_updated_at;
  if (!dateStr) return false;
  const ms = Date.now() - new Date(dateStr).getTime();
  return ms > 365 * 24 * 60 * 60 * 1000;
}

export function getStatusTextColor(status: Repository['status']): string {
  switch (status) {
    case 'aprovado':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'em_teste':
      return 'text-blue-600 dark:text-blue-400';
    case 'interessante':
      return 'text-amber-600 dark:text-amber-400';
    case 'em_analise':
      return 'text-slate-700 dark:text-slate-300';
    case 'descartado':
      return 'text-rose-600 dark:text-rose-400';
    default:
      return 'text-slate-500 dark:text-slate-400';
  }
}
