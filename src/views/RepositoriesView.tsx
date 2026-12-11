import React, { useMemo, useState, useEffect } from 'react';
import {
  Search,
  LayoutGrid,
  Table as TableIcon,
  Star,
  Plus,
  GitCompare,
  ExternalLink,
  X,
  Sparkles,
  Loader2,
} from 'lucide-react';
import {
  api,
  formatCompactNumber,
  formatDatePtBR,
  getStatusTextColor,
  isUnmaintainedRepo,
} from '../lib/api';
import { REPO_STATUS_LABELS, type Category, type RepoStatus, type Repository } from '../types';

interface RepositoriesViewProps {
  repositories: Repository[];
  categories: Category[];
  initialFilter?: { categoryId?: number; language?: string; status?: string; tag?: string } | null;
  onClearInitialFilter: () => void;
  onSelectRepo: (repo: Repository) => void;
  onToggleFavorite: (repo: Repository) => void;
  onOpenAddModal: () => void;
  onCompareSelected: (repoIds: number[]) => void;
  onRepositoriesChanged: () => Promise<unknown> | void;
}

export function RepositoriesView({
  repositories,
  categories,
  initialFilter,
  onClearInitialFilter,
  onSelectRepo,
  onToggleFavorite,
  onOpenAddModal,
  onCompareSelected,
  onRepositoriesChanged,
}: RepositoriesViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [languageFilter, setLanguageFilter] = useState<string>('');
  const [licenseFilter, setLicenseFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [activityFilter, setActivityFilter] = useState<'all' | 'active' | 'stale' | 'archived'>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [tagFilter, setTagFilter] = useState('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [selectedForCompare, setSelectedForCompare] = useState<number[]>([]);
  const [summaryRun, setSummaryRun] = useState<{
    running: boolean;
    done: number;
    total: number;
    error: string;
  }>({ running: false, done: 0, total: 0, error: '' });

  const missingSummaryCount = useMemo(
    () => repositories.filter((r) => !r.ai_summary && !r.ai_purpose).length,
    [repositories]
  );

  const generateMissingSummaries = async () => {
    if (summaryRun.running) return;
    const total = missingSummaryCount;
    setSummaryRun({ running: true, done: 0, total, error: '' });
    let done = 0;
    try {
      // Um lote por chamada; para quando acabar ou quando um lote não gerar nada (evita loop infinito)
      for (;;) {
        const res = await api.generateSummaries(8);
        done += res.updated;
        setSummaryRun({ running: true, done, total, error: '' });
        await onRepositoriesChanged();
        if (res.remaining === 0 || res.updated === 0) break;
      }
      setSummaryRun({ running: false, done, total, error: '' });
    } catch (err: any) {
      setSummaryRun({ running: false, done, total, error: err.message || 'Falha ao gerar resumos.' });
    }
  };

  useEffect(() => {
    if (initialFilter) {
      if (initialFilter.categoryId) setCategoryFilter(String(initialFilter.categoryId));
      if (initialFilter.language !== undefined) setLanguageFilter(initialFilter.language);
      if (initialFilter.status) setStatusFilter(initialFilter.status);
      if (initialFilter.tag) setTagFilter(initialFilter.tag);
      onClearInitialFilter();
    }
  }, [initialFilter, onClearInitialFilter]);

  const facets = useMemo(() => {
    const languages = Array.from(new Set(repositories.map((r) => r.language).filter(Boolean))).sort();
    const licenses = Array.from(new Set(repositories.map((r) => r.license_spdx).filter(Boolean))).sort();
    return { languages, licenses };
  }, [repositories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return repositories.filter((r) => {
      if (onlyFavorites && !r.favorite) return false;
      if (categoryFilter && String(r.category_id || '') !== categoryFilter) return false;
      if (languageFilter && r.language !== languageFilter) return false;
      if (licenseFilter && r.license_spdx !== licenseFilter) return false;
      if (statusFilter && r.status !== statusFilter) return false;
      if (tagFilter && !r.tags.includes(tagFilter)) return false;

      if (activityFilter === 'archived' && !r.archived) return false;
      if (activityFilter === 'stale' && !isUnmaintainedRepo(r)) return false;
      if (activityFilter === 'active' && isUnmaintainedRepo(r)) return false;

      if (q) {
        const hay = [
          r.full_name,
          r.description,
          r.language,
          r.category_name || '',
          r.subcategory,
          r.personal_notes,
          r.project_ideas,
          r.ai_purpose,
          r.ai_summary,
          ...r.tags,
          ...r.topics,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    repositories,
    search,
    categoryFilter,
    languageFilter,
    licenseFilter,
    statusFilter,
    activityFilter,
    onlyFavorites,
    tagFilter,
  ]);

  const hasFilters = Boolean(
    search ||
      categoryFilter ||
      languageFilter ||
      licenseFilter ||
      statusFilter ||
      activityFilter !== 'all' ||
      onlyFavorites ||
      tagFilter
  );

  const clearAllFilters = () => {
    setSearch('');
    setCategoryFilter('');
    setLanguageFilter('');
    setLicenseFilter('');
    setStatusFilter('');
    setActivityFilter('all');
    setOnlyFavorites(false);
    setTagFilter('');
  };

  const toggleCompareId = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedForCompare((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 5 ? [...prev, id] : prev
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & View Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Meus Repositórios</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            Exibindo {filtered.length} de {repositories.length} ferramentas cadastradas
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {(missingSummaryCount > 0 || summaryRun.running) && (
            <button
              type="button"
              onClick={generateMissingSummaries}
              disabled={summaryRun.running}
              title="Gera um resumo em português (via IA) para os repositórios que ainda não têm"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-violet-600 hover:bg-violet-500 disabled:opacity-70 disabled:cursor-wait text-white rounded-lg transition-colors whitespace-nowrap"
            >
              {summaryRun.running ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {summaryRun.running
                ? `Gerando resumos… ${summaryRun.done}/${summaryRun.total}`
                : `Gerar resumos em português (${missingSummaryCount})`}
            </button>
          )}
          {selectedForCompare.length >= 2 && (
            <button
              type="button"
              onClick={() => onCompareSelected(selectedForCompare)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors whitespace-nowrap"
            >
              <GitCompare className="w-3.5 h-3.5" />
              Comparar selecionados ({selectedForCompare.length})
            </button>
          )}

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'cards'
                  ? 'bg-white dark:bg-[#1C2333] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Cartões
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-[#1C2333] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
              Tabela
            </button>
          </div>
        </div>
      </div>

      {summaryRun.error && (
        <div className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg px-3 py-2">
          Não foi possível gerar todos os resumos ({summaryRun.done} concluídos): {summaryRun.error}
        </div>
      )}

      {/* Combinable Filter Bar */}
      <div className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisa instantânea por nome, descrição, notas ou etiquetas..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
            />
          </div>

          <button
            type="button"
            onClick={() => setOnlyFavorites((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              onlyFavorites
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${onlyFavorites ? 'fill-current' : ''}`} />
            Favoritos
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200"
          >
            <option value="">Todas as categorias</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={languageFilter}
            onChange={(e) => setLanguageFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200"
          >
            <option value="">Todas as tecnologias</option>
            {facets.languages.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>

          <select
            value={licenseFilter}
            onChange={(e) => setLicenseFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200"
          >
            <option value="">Todas as licenças</option>
            {facets.licenses.map((lic) => (
              <option key={lic} value={lic}>
                {lic}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200"
          >
            <option value="">Todos os status</option>
            {(Object.keys(REPO_STATUS_LABELS) as RepoStatus[]).map((k) => (
              <option key={k} value={k}>
                {REPO_STATUS_LABELS[k]}
              </option>
            ))}
          </select>

          <select
            value={activityFilter}
            onChange={(e) => setActivityFilter(e.target.value as any)}
            className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200"
          >
            <option value="all">Qualquer atividade</option>
            <option value="active">Ativos (&lt; 12 meses)</option>
            <option value="stale">Sem manutenção aparente</option>
            <option value="archived">Arquivados</option>
          </select>
        </div>

        {(hasFilters || tagFilter) && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
            <div className="text-slate-500 dark:text-slate-400">
              {tagFilter && (
                <span>
                  Filtrando pela etiqueta <strong className="text-slate-900 dark:text-slate-100">{tagFilter}</strong>
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
            >
              <X className="w-3.5 h-3.5" />
              Limpar filtros
            </button>
          </div>
        )}
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl py-16 px-6 text-center space-y-3">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Nenhum repositório encontrado com os filtros atuais.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ajuste os filtros ou adicione um novo link do GitHub à sua biblioteca pessoal.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            {hasFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300"
              >
                Limpar filtros
              </button>
            )}
            <button
              type="button"
              onClick={onOpenAddModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              Adicionar repositório
            </button>
          </div>
        </div>
      ) : viewMode === 'cards' ? (
        /* Clean Card Grid — Zero-Pill Metadata Discipline */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((repo) => {
            const isSelected = selectedForCompare.includes(repo.id);
            return (
              <article
                key={repo.id}
                onClick={() => onSelectRepo(repo)}
                className={`cursor-pointer bg-white dark:bg-[#11151E] border rounded-xl p-5 transition-colors flex flex-col justify-between gap-4 ${
                  isSelected
                    ? 'border-blue-500 dark:border-blue-500/80'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <span>{repo.category_name || 'Sem categoria'}</span>
                        {repo.subcategory && (
                          <>
                            <span>/</span>
                            <span>{repo.subcategory}</span>
                          </>
                        )}
                        <span>·</span>
                        <span className={`font-medium ${getStatusTextColor(repo.status)}`}>
                          {REPO_STATUS_LABELS[repo.status]}
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate mt-1">
                        {repo.full_name}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => toggleCompareId(repo.id, e)}
                        title="Selecionar para comparação"
                        className={`p-1.5 rounded-md text-xs transition-colors ${
                          isSelected
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <GitCompare className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(repo);
                        }}
                        title="Favorito"
                        className={`p-1.5 rounded-md transition-colors ${
                          repo.favorite
                            ? 'text-amber-500'
                            : 'text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${repo.favorite ? 'fill-current' : ''}`} />
                      </button>
                    </div>
                  </div>

                  {repo.ai_purpose || repo.ai_summary ? (
                    <div className="space-y-1.5">
                      {repo.ai_purpose && (
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200 leading-snug">
                          {repo.ai_purpose}
                        </p>
                      )}
                      {repo.ai_summary && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-4 leading-relaxed">
                          {repo.ai_summary}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {repo.description || 'Sem descrição.'}
                    </p>
                  )}

                  {repo.tags.length > 0 && (
                    <div className="text-xs text-slate-500 dark:text-slate-500 truncate pt-0.5">
                      {repo.tags.slice(0, 6).join(' · ')}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span>{repo.language || '—'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{repo.license_spdx || 'Sem licença'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatCompactNumber(repo.stars)} ★</span>
                    {repo.archived && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-600 dark:text-amber-400">Arquivado</span>
                      </>
                    )}
                  </div>
                  <span className="font-mono tabular-nums shrink-0">
                    {formatDatePtBR(repo.github_pushed_at || repo.github_updated_at)}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* High-Density Table View */
        <div className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-[#0B0E14]/60">
                  <th className="py-2.5 px-3 w-8"></th>
                  <th className="py-2.5 px-3">Repositório</th>
                  <th className="py-2.5 px-3">Categoria</th>
                  <th className="py-2.5 px-3">Tecnologia</th>
                  <th className="py-2.5 px-3">Licença</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Estrelas</th>
                  <th className="py-2.5 px-3 text-right">Atualizado</th>
                  <th className="py-2.5 px-3 w-16"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80 text-xs">
                {filtered.map((repo) => {
                  const isSelected = selectedForCompare.includes(repo.id);
                  return (
                    <tr
                      key={repo.id}
                      onClick={() => onSelectRepo(repo)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-2.5 px-3" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => toggleCompareId(repo.id, e as any)}
                          aria-label={`Selecionar ${repo.full_name} para comparar`}
                          className="rounded border-slate-300 dark:border-slate-700 text-blue-600"
                        />
                      </td>
                      <td className="py-2.5 px-3 max-w-xs">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {repo.full_name}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {repo.ai_purpose || repo.description}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {repo.category_name || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {repo.language || '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {repo.license_spdx || '—'}
                      </td>
                      <td className={`py-2.5 px-3 font-medium whitespace-nowrap ${getStatusTextColor(repo.status)}`}>
                        {REPO_STATUS_LABELS[repo.status]}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {formatCompactNumber(repo.stars)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatDatePtBR(repo.github_pushed_at || repo.github_updated_at)}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(repo)}
                            className={`p-1 rounded ${repo.favorite ? 'text-amber-500' : 'text-slate-400 hover:text-amber-500'}`}
                          >
                            <Star className={`w-3.5 h-3.5 ${repo.favorite ? 'fill-current' : ''}`} />
                          </button>
                          <a
                            href={repo.github_url}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
