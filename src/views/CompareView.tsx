import React, { useState, useEffect } from 'react';
import {
  GitCompare,
  Loader2,
  FileDown,
  History,
  Trash2,
  Check,
  ExternalLink,
} from 'lucide-react';
import { api, formatCompactNumber } from '../lib/api';
import { exportComparisonPdf } from '../lib/pdf';
import type { ComparisonResult, Repository, SavedAnalysis } from '../types';

interface CompareViewProps {
  repositories: Repository[];
  initialRepoIds?: number[];
  onConsumeInitialRepoIds: () => void;
}

export function CompareView({
  repositories,
  initialRepoIds,
  onConsumeInitialRepoIds,
}: CompareViewProps) {
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [scenario, setScenario] = useState('');
  const [filterText, setFilterText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ComparisonResult | null>(null);
  const [history, setHistory] = useState<SavedAnalysis[]>([]);

  const loadHistory = async () => {
    try {
      const res = await api.listAnalyses('comparison');
      setHistory(res.analyses);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  useEffect(() => {
    if (initialRepoIds && initialRepoIds.length >= 2) {
      setSelectedIds(initialRepoIds.slice(0, 5));
      onConsumeInitialRepoIds();
    }
  }, [initialRepoIds, onConsumeInitialRepoIds]);

  const toggleId = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 5 ? [...prev, id] : prev
    );
  };

  const applyCodingAgentsPreset = () => {
    const names = ['all-hands-ai/openhands', 'aider-ai/aider', 'cline/cline'];
    const ids = repositories
      .filter((r) => names.includes(r.full_name.toLowerCase()))
      .map((r) => r.id);
    if (ids.length >= 2) {
      setSelectedIds(ids);
      setScenario('Desenvolvimento autônomo e assistido por IA para projetos TypeScript e Python.');
    }
  };

  const handleCompare = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (selectedIds.length < 2) {
      setError('Selecione pelo menos 2 repositórios para comparar.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.compareRepositories(selectedIds, scenario);
      setResult(res.result);
      loadHistory();
    } catch (err: any) {
      setError(err.message || 'Erro ao gerar comparação.');
    } finally {
      setLoading(false);
    }
  };

  const filteredRepos = repositories.filter((r) => {
    const q = filterText.trim().toLowerCase();
    if (!q) return true;
    return (
      r.full_name.toLowerCase().includes(q) ||
      r.description.toLowerCase().includes(q) ||
      (r.category_name || '').toLowerCase().includes(q)
    );
  });

  const hasCodingPreset =
    repositories.filter((r) =>
      ['all-hands-ai/openhands', 'aider-ai/aider', 'cline/cline'].includes(r.full_name.toLowerCase())
    ).length >= 2;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Comparar Ferramentas
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Selecione de 2 a 5 repositórios da sua biblioteca para gerar uma matriz comparativa em 9 critérios técnicos.
          </p>
        </div>

        {hasCodingPreset && (
          <button
            type="button"
            onClick={applyCodingAgentsPreset}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
          >
            Exemplo: OpenHands vs Aider vs Cline
          </button>
        )}
      </div>

      {/* Selector Panel */}
      <form
        onSubmit={handleCompare}
        className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-400">
            Selecionados ({selectedIds.length}/5):{' '}
            <strong className="text-slate-900 dark:text-slate-100">
              {selectedIds.length > 0
                ? selectedIds
                    .map((id) => repositories.find((r) => r.id === id)?.name)
                    .filter(Boolean)
                    .join(' · ')
                : 'Nenhum selecionado'}
            </strong>
          </div>
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filtrar lista de repositórios..."
            className="sm:w-64 px-3 py-1.5 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
          {filteredRepos.map((repo) => {
            const active = selectedIds.includes(repo.id);
            return (
              <button
                key={repo.id}
                type="button"
                onClick={() => toggleId(repo.id)}
                className={`text-left px-3 py-2.5 rounded-lg border text-xs transition-colors flex items-start justify-between gap-2 ${
                  active
                    ? 'border-blue-500 bg-blue-500/10 text-slate-900 dark:text-slate-100'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B0E14]/50 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-medium truncate">{repo.full_name}</div>
                  <div className="text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {repo.language || '—'} · {formatCompactNumber(repo.stars)} ★
                  </div>
                </div>
                {active && <Check className="w-3.5 h-3.5 text-blue-500 shrink-0 mt-0.5" />}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <input
            type="text"
            value={scenario}
            onChange={(e) => setScenario(e.target.value)}
            placeholder="Cenário de uso (opcional): ex. 'Agente autônomo para produção com baixo custo de setup'"
            className="flex-1 px-3.5 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={loading || selectedIds.length < 2}
            className="inline-flex items-center justify-center gap-2 px-5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GitCompare className="w-3.5 h-3.5" />}
            {loading ? 'Comparando...' : 'Gerar comparação'}
          </button>
        </div>
      </form>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading && (
        <div className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-3">
          <Loader2 className="w-6 h-6 animate-spin text-blue-500 mx-auto" />
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Montando matriz comparativa nos 9 critérios técnicos...
          </p>
        </div>
      )}

      {!loading && result && (
        <div className="space-y-6">
          {/* Comparison Matrix */}
          <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Matriz Comparativa — {result.repositories.map((r) => r.full_name).join(' vs ')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Cenário: {result.scenario}
                </p>
              </div>
              <button
                type="button"
                onClick={() => exportComparisonPdf(result)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-800 dark:text-slate-200 whitespace-nowrap"
              >
                <FileDown className="w-3.5 h-3.5" />
                Exportar PDF
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0E14]/70 text-xs">
                    <th className="py-3 px-4 font-semibold text-slate-700 dark:text-slate-300 w-36">
                      Critério
                    </th>
                    {result.repositories.map((repo) => (
                      <th key={repo.full_name} className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100 min-w-[220px]">
                        <a
                          href={repo.github_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 hover:text-blue-600 dark:hover:text-blue-400"
                        >
                          <span>{repo.full_name}</span>
                          <ExternalLink className="w-3 h-3 opacity-60" />
                        </a>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {result.matrix.map((row) => (
                    <tr key={row.criterion} className="align-top">
                      <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-slate-100 bg-slate-50/30 dark:bg-[#0B0E14]/30">
                        {row.criterion}
                      </td>
                      {result.repositories.map((repo) => (
                        <td
                          key={repo.full_name}
                          className="py-3.5 px-4 text-slate-700 dark:text-slate-300 leading-relaxed"
                        >
                          {row.values[repo.full_name] || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Final Recommendation */}
          <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div>
              <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                Recomendação para o cenário informado
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-1">
                {result.recommendation.winner_full_name}
              </h3>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed mt-2">
                {result.recommendation.justification}
              </p>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              <strong className="text-slate-900 dark:text-slate-100">Quando optar pelas alternativas: </strong>
              {result.recommendation.when_to_choose_others}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs">
              <div>
                <div className="font-semibold text-emerald-600 dark:text-emerald-400 mb-1.5">
                  Fatos confirmados na documentação
                </div>
                <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                  {(result.confirmed_facts || []).map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="font-semibold text-blue-600 dark:text-blue-400 mb-1.5">
                  Avaliações e inferências da IA
                </div>
                <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                  {(result.ai_assessments || []).map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Saved Comparisons */}
      {history.length > 0 && (
        <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
            <History className="w-3.5 h-3.5 text-slate-400" />
            <span>Comparações salvas</span>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
            {history.slice(0, 6).map((h) => (
              <div key={h.id} className="py-2.5 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setResult(h.result as ComparisonResult)}
                  className="text-xs text-left text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 truncate"
                >
                  <strong>{h.title}</strong> · {h.query}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteAnalysis(h.id).catch(() => null);
                    setHistory((prev) => prev.filter((x) => x.id !== h.id));
                  }}
                  className="p-1 text-slate-400 hover:text-rose-500 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
