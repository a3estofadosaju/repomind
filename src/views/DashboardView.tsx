import React, { useMemo, useState } from 'react';
import {
  Search,
  SlidersHorizontal,
  ArrowRight,
  Star,
  AlertCircle,
  Clock,
  RefreshCw,
} from 'lucide-react';
import {
  formatCompactNumber,
  formatDatePtBR,
  getStatusTextColor,
  isUnmaintainedRepo,
} from '../lib/api';
import {
  REPO_STATUS_LABELS,
  type Category,
  type DashboardWidgetsConfig,
  type NavView,
  type Repository,
} from '../types';

interface DashboardViewProps {
  repositories: Repository[];
  categories: Category[];
  widgets: DashboardWidgetsConfig;
  onUpdateWidgets: (next: DashboardWidgetsConfig) => void;
  onSelectRepo: (repo: Repository) => void;
  onRunSmartSearch: (query: string) => void;
  onNavigate: (view: NavView, filter?: { categoryId?: number; language?: string; status?: string }) => void;
  onSyncAll: () => void;
  syncingAll: boolean;
}

const WIDGET_LABELS: Record<keyof DashboardWidgetsConfig, string> = {
  kpis: 'Indicadores principais',
  languageDist: 'Distribuição por linguagem',
  categoryDist: 'Distribuição por categoria',
  recentAdded: 'Adicionados recentemente',
  recentUpdated: 'Atualizações recentes no GitHub',
  unmaintained: 'Sem manutenção aparente',
  awaitingAnalysis: 'Aguardando análise',
};

export function DashboardView({
  repositories,
  categories,
  widgets,
  onUpdateWidgets,
  onSelectRepo,
  onRunSmartSearch,
  onNavigate,
  onSyncAll,
  syncingAll,
}: DashboardViewProps) {
  const [quickQuery, setQuickQuery] = useState('');
  const [showCustomize, setShowCustomize] = useState(false);

  const stats = useMemo(() => {
    const favorites = repositories.filter((r) => r.favorite);
    const awaiting = repositories.filter(
      (r) => r.status === 'nao_analisado' || r.status === 'em_analise'
    );
    const unmaintained = repositories.filter(isUnmaintainedRepo);
    const recentAdded = [...repositories]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 5);
    const recentUpdated = [...repositories]
      .filter((r) => r.github_pushed_at || r.github_updated_at)
      .sort(
        (a, b) =>
          new Date(b.github_pushed_at || b.github_updated_at).getTime() -
          new Date(a.github_pushed_at || a.github_updated_at).getTime()
      )
      .slice(0, 5);

    const langMap = new Map<string, number>();
    const catMap = new Map<string, { id?: number; count: number }>();

    for (const r of repositories) {
      const lang = r.language || 'Não informada';
      langMap.set(lang, (langMap.get(lang) || 0) + 1);

      const cat = r.category_name || 'Sem categoria';
      const prev = catMap.get(cat) || { id: r.category_id ?? undefined, count: 0 };
      catMap.set(cat, { id: prev.id, count: prev.count + 1 });
    }

    const languages = Array.from(langMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 7);

    const categoryDist = Array.from(catMap.entries())
      .map(([name, meta]) => ({ name, id: meta.id, count: meta.count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 7);

    return {
      total: repositories.length,
      categoriesCount: categories.length,
      favoritesCount: favorites.length,
      awaiting,
      unmaintained,
      recentAdded,
      recentUpdated,
      languages,
      categoryDist,
    };
  }, [repositories, categories]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickQuery.trim()) return;
    onRunSmartSearch(quickQuery.trim());
  };

  return (
    <div className="space-y-8">
      {/* Prominent Natural-Language Search Bar */}
      <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Base de conhecimento open source
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Descreva o que deseja construir para localizar rapidamente ferramentas na sua biblioteca pessoal.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSyncAll}
              disabled={syncingAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800/70 rounded-lg text-slate-700 dark:text-slate-300 transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
              {syncingAll ? 'Sincronizando...' : 'Sincronizar GitHub'}
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowCustomize((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800/70 rounded-lg text-slate-700 dark:text-slate-300 transition-colors whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Personalizar painel
              </button>
              {showCustomize && (
                <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-3 z-20 space-y-2">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 pb-1.5 border-b border-slate-200 dark:border-slate-800">
                    Componentes visíveis
                  </div>
                  {(Object.keys(WIDGET_LABELS) as Array<keyof DashboardWidgetsConfig>).map((key) => (
                    <label
                      key={key}
                      className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer py-0.5"
                    >
                      <input
                        type="checkbox"
                        checked={widgets[key]}
                        onChange={(e) =>
                          onUpdateWidgets({ ...widgets, [key]: e.target.checked })
                        }
                        className="rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500"
                      />
                      <span>{WIDGET_LABELS[key]}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
              placeholder="Ex.: Quero desenvolver um sistema de atendimento por WhatsApp com IA e memória..."
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
            />
          </div>
          <button
            type="submit"
            disabled={!quickQuery.trim()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Buscar com IA
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3 text-xs text-slate-500 dark:text-slate-400">
          <span>Consultas rápidas:</span>
          {[
            'Agentes de IA especializados em programação',
            'Atendimento por WhatsApp com IA',
            'Combinar agente que escreve e executa código',
          ].map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => onRunSmartSearch(example)}
              className="text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 underline underline-offset-4 decoration-slate-300 dark:decoration-slate-700 transition-colors text-left"
            >
              {example}
            </button>
          ))}
        </div>
      </section>

      {/* KPI Strip */}
      {widgets.kpis && (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCell
            label="Repositórios cadastrados"
            value={stats.total}
            detail="na biblioteca pessoal"
            onClick={() => onNavigate('repositories')}
          />
          <KpiCell
            label="Categorias organizadas"
            value={stats.categoriesCount}
            detail="taxonomia ativa"
            onClick={() => onNavigate('taxonomy')}
          />
          <KpiCell
            label="Repositórios favoritos"
            value={stats.favoritesCount}
            detail="marcados como prioridade"
            onClick={() => onNavigate('repositories')}
          />
          <KpiCell
            label="Aguardando análise"
            value={stats.awaiting.length}
            detail="não analisados ou em análise"
            onClick={() => onNavigate('repositories', { status: 'nao_analisado' })}
          />
        </section>
      )}

      {/* Distributions: Language & Category */}
      {(widgets.languageDist || widgets.categoryDist) && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {widgets.languageDist && (
            <div className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Distribuição por linguagem
                </h2>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {stats.languages.length} linguagens
                </span>
              </div>
              {stats.languages.length === 0 ? (
                <p className="text-xs text-slate-500">Nenhum dado disponível.</p>
              ) : (
                <div className="space-y-3">
                  {stats.languages.map((item) => {
                    const pct = stats.total > 0 ? Math.round((item.count / stats.total) * 100) : 0;
                    return (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() =>
                          onNavigate('repositories', {
                            language: item.name === 'Não informada' ? '' : item.name,
                          })
                        }
                        className="w-full text-left group"
                      >
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-medium text-slate-800 dark:text-slate-200 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                            {item.name}
                          </span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {item.count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800/90 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-600 dark:bg-blue-500 rounded-full"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {widgets.categoryDist && (
            <div className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Distribuição por categoria
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('taxonomy')}
                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Gerenciar
                </button>
              </div>
              {stats.categoryDist.length === 0 ? (
                <p className="text-xs text-slate-500">Nenhuma categoria atribuída.</p>
              ) : (
                <div className="space-y-3">
                  {stats.categoryDist.map((item) => {
                    const pct = stats.total > 0 ? Math.round((item.count / stats.total) * 100) : 0;
                    return (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() =>
                          item.id
                            ? onNavigate('repositories', { categoryId: item.id })
                            : onNavigate('repositories')
                        }
                        className="w-full text-left group"
                      >
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-medium text-slate-800 dark:text-slate-200 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors truncate pr-3">
                            {item.name}
                          </span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                            {item.count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800/90 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 dark:bg-emerald-500 rounded-full"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Recent Added & Recent GitHub Updates */}
      {(widgets.recentAdded || widgets.recentUpdated) && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {widgets.recentAdded && (
            <div className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Ferramentas adicionadas recentemente
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('repositories')}
                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Ver todas
                </button>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
                {stats.recentAdded.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onSelectRepo(r)}
                    className="w-full py-3 text-left flex items-start justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/30 -mx-2 px-2 rounded-lg transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {r.favorite && <Star className="w-3.5 h-3.5 text-amber-500 fill-current shrink-0" />}
                        <span className="truncate">{r.full_name}</span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {r.category_name || 'Sem categoria'} · {r.language || '—'} ·{' '}
                        <span className={getStatusTextColor(r.status)}>{REPO_STATUS_LABELS[r.status]}</span>
                      </p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      {formatCompactNumber(r.stars)} ★
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {widgets.recentUpdated && (
            <div className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Projetos com atualizações recentes
                </h2>
                <Clock className="w-4 h-4 text-slate-400" />
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
                {stats.recentUpdated.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onSelectRepo(r)}
                    className="w-full py-3 text-left flex items-start justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/30 -mx-2 px-2 rounded-lg transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {r.full_name}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {r.latest_release_tag ? `Release ${r.latest_release_tag}` : 'Atualização na branch principal'} · {r.language || '—'}
                      </p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      {formatDatePtBR(r.github_pushed_at || r.github_updated_at)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Awaiting Analysis & Potentially Unmaintained */}
      {(widgets.awaitingAnalysis || widgets.unmaintained) && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {widgets.awaitingAnalysis && (
            <div className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Repositórios aguardando análise ({stats.awaiting.length})
                </h2>
              </div>
              {stats.awaiting.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  Todos os repositórios da sua biblioteca já foram revisados.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
                  {stats.awaiting.slice(0, 5).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onSelectRepo(r)}
                      className="w-full py-2.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/30 -mx-2 px-2 rounded-lg transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {r.full_name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {r.description || 'Clique para abrir e analisar com IA'}
                        </div>
                      </div>
                      <span className="text-xs text-blue-600 dark:text-blue-400 shrink-0 whitespace-nowrap">
                        Analisar →
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {widgets.unmaintained && (
            <div className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Sem manutenção aparente ({stats.unmaintained.length})
                </h2>
                <AlertCircle className="w-4 h-4 text-amber-500" />
              </div>
              {stats.unmaintained.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  Nenhum repositório arquivado, indisponível ou sem commits há mais de 12 meses.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
                  {stats.unmaintained.slice(0, 5).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onSelectRepo(r)}
                      className="w-full py-2.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/30 -mx-2 px-2 rounded-lg transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {r.full_name}
                        </div>
                        <div className="text-xs text-amber-600 dark:text-amber-400">
                          {r.unavailable
                            ? 'Removido ou privado no GitHub'
                            : r.archived
                            ? 'Arquivado pelo autor'
                            : `Sem push desde ${formatDatePtBR(r.github_pushed_at || r.github_updated_at)}`}
                        </div>
                      </div>
                      <span className="text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0">
                        Revisar
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function KpiCell({
  label,
  value,
  detail,
  onClick,
}: {
  label: string;
  value: number;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-left bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl p-5 transition-colors"
    >
      <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
      <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
        {value.toLocaleString('pt-BR')}
      </div>
      <div className="text-xs text-slate-400 dark:text-slate-500 mt-1">{detail}</div>
    </button>
  );
}
