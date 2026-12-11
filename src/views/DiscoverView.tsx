import React, { useState, useEffect } from 'react';
import {
  Search,
  Loader2,
  Plus,
  Check,
  ExternalLink,
  Compass,
} from 'lucide-react';
import { api, formatCompactNumber, formatDatePtBR } from '../lib/api';
import type { GitHubDiscoverItem, Repository } from '../types';

interface DiscoverViewProps {
  initialQuery?: string;
  onConsumeInitialQuery: () => void;
  onRepoAdded: (repo: Repository) => void;
}

export function DiscoverView({
  initialQuery,
  onConsumeInitialQuery,
  onRepoAdded,
}: DiscoverViewProps) {
  const [query, setQuery] = useState('');
  const [language, setLanguage] = useState('');
  const [sort, setSort] = useState<'stars' | 'updated' | 'forks'>('stars');
  const [items, setItems] = useState<GitHubDiscoverItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingMap, setSavingMap] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const runDiscover = async (q: string, lang = language, s = sort) => {
    if (!q.trim()) return;
    setQuery(q);
    setLoading(true);
    setError(null);
    setHasSearched(true);
    try {
      const res = await api.discoverGitHub(q.trim(), lang.trim(), s);
      setItems(res.items);
    } catch (err: any) {
      setError(err.message || 'Erro ao pesquisar no GitHub.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery) {
      const q = initialQuery;
      onConsumeInitialQuery();
      runDiscover(q);
    }
  }, [initialQuery]);

  const handleSave = async (item: GitHubDiscoverItem) => {
    setSavingMap((m) => ({ ...m, [item.full_name]: true }));
    setError(null);
    try {
      const res = await api.addRepository({
        github_url: item.github_url,
        autoEnrich: true,
      });
      onRepoAdded(res.repository);
      setItems((prev) =>
        prev.map((x) =>
          x.full_name === item.full_name ? { ...x, already_in_library: true } : x
        )
      );
    } catch (err: any) {
      if (err.status === 409) {
        setItems((prev) =>
          prev.map((x) =>
            x.full_name === item.full_name ? { ...x, already_in_library: true } : x
          )
        );
      } else {
        setError(err.message);
      }
    } finally {
      setSavingMap((m) => ({ ...m, [item.full_name]: false }));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Descobrir Repositórios no GitHub
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Pesquisa externa na API oficial do GitHub, separada da sua biblioteca pessoal. Salve descobertas com classificação automática por IA.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          runDiscover(query, language, sort);
        }}
        className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="relative md:col-span-6">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ex.: mcp server, whatsapp ai agent, code sandbox..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>
          <input
            type="text"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            placeholder="Linguagem (ex: TypeScript)"
            className="md:col-span-2 px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
          />
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as any)}
            className="md:col-span-2 px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
          >
            <option value="stars">Mais estrelas</option>
            <option value="updated">Atualizados</option>
            <option value="forks">Mais forks</option>
          </select>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg whitespace-nowrap"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Compass className="w-3.5 h-3.5" />}
            Explorar
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span>Sugestões de exploração:</span>
          {['ai coding agent', 'whatsapp bot api', 'llm memory framework', 'vector database rust'].map(
            (term) => (
              <button
                key={term}
                type="button"
                onClick={() => runDiscover(term, language, sort)}
                className="text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 underline underline-offset-4 decoration-slate-300 dark:decoration-slate-700"
              >
                {term}
              </button>
            )
          )}
        </div>
      </form>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-2">
          <Loader2 className="w-6 h-6 animate-spin text-blue-500 mx-auto" />
          <p className="text-sm text-slate-600 dark:text-slate-400">Consultando a API pública do GitHub...</p>
        </div>
      ) : hasSearched && items.length === 0 ? (
        <div className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
          Nenhum repositório público encontrado para esta busca.
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {items.map((item) => {
            const isSaving = savingMap[item.full_name];
            return (
              <div
                key={item.full_name}
                className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                    <span>{item.language || 'Sem linguagem'}</span>
                    <span>·</span>
                    <span className="font-mono">{item.license_spdx || 'Sem licença'}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">{formatCompactNumber(item.stars)} ★</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">{formatCompactNumber(item.forks)} forks</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">Atualizado em {formatDatePtBR(item.updated_at)}</span>
                  </div>

                  <a
                    href={item.github_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400"
                  >
                    <span>{item.full_name}</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-60" />
                  </a>

                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {item.description || 'Sem descrição.'}
                  </p>

                  {item.topics.length > 0 && (
                    <div className="text-xs text-slate-400 dark:text-slate-500">
                      {item.topics.join(' · ')}
                    </div>
                  )}
                </div>

                <div className="shrink-0">
                  {item.already_in_library ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                      <Check className="w-3.5 h-3.5" />
                      Na biblioteca
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSave(item)}
                      disabled={isSaving}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg transition-colors whitespace-nowrap"
                    >
                      {isSaving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      {isSaving ? 'Salvando...' : 'Salvar na biblioteca'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
