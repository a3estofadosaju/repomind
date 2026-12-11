import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Loader2,
  FileDown,
  FolderPlus,
  ExternalLink,
  History,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api';
import { exportArchitectPdf } from '../lib/pdf';
import type { ArchitectResult, Repository, SavedAnalysis } from '../types';

interface ArchitectViewProps {
  repositories: Repository[];
  onSelectRepo: (repo: Repository) => void;
  onProjectCreated: () => void;
}

const EXAMPLE_IDEAS = [
  'Quero criar uma plataforma de atendimento omnichannel com agentes de IA para pequenas empresas.',
  'Quero construir um agente autônomo de programação capaz de editar código, executar testes em sandbox seguro e registrar métricas de custo.',
  'Quero montar uma base de conhecimento interna com chat, busca semântica RAG e memória conversacional por equipe.',
];

export function ArchitectView({
  repositories,
  onSelectRepo,
  onProjectCreated,
}: ArchitectViewProps) {
  const [idea, setIdea] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ArchitectResult | null>(null);
  const [history, setHistory] = useState<SavedAnalysis[]>([]);
  const [savingProject, setSavingProject] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const loadHistory = async () => {
    try {
      const res = await api.listAnalyses('architect');
      setHistory(res.analyses);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleGenerate = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setIdea(clean);
    setLoading(true);
    setError(null);
    setSavedNotice(null);

    try {
      const res = await api.architectProject(clean);
      setResult(res.result);
      loadHistory();
    } catch (err: any) {
      setError(err.message || 'Falha ao gerar recomendações de projeto.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAsProject = async () => {
    if (!result) return;
    setSavingProject(true);
    setSavedNotice(null);
    setError(null);

    try {
      const repoLinks = (result.recommended_repositories || [])
        .map((rec) => {
          const found = repositories.find(
            (r) => r.id === rec.repo_id || r.full_name.toLowerCase() === rec.full_name.toLowerCase()
          );
          if (!found) return null;
          return { repo_id: found.id, role_note: rec.role_in_project };
        })
        .filter(Boolean) as Array<{ repo_id: number; role_note: string }>;

      await api.createProject({
        name: result.project_title_suggestion || idea.slice(0, 60),
        description: result.executive_overview,
        goal: result.idea,
        status: 'Planejamento',
        repoLinks,
      });
      onProjectCreated();
      setSavedNotice('Projeto criado em "Meus Projetos" com todos os repositórios recomendados já vinculados.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSavingProject(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          O que posso construir?
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Descreva uma ideia de projeto e a IA analisará sua biblioteca pessoal para propor ferramentas, integrações, licenças e arquitetura.
        </p>
      </div>

      {/* Idea Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleGenerate(idea);
        }}
        className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <textarea
          rows={3}
          value={idea}
          onChange={(e) => setIdea(e.target.value)}
          placeholder="Ex.: Quero criar uma plataforma de atendimento omnichannel com agentes de IA para pequenas empresas..."
          className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 resize-y"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Analisa <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">{repositories.length}</span> repositórios da sua biblioteca
          </div>
          <button
            type="submit"
            disabled={loading || !idea.trim()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg transition-colors whitespace-nowrap"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {loading ? 'Planejando arquitetura...' : 'Recomendar ferramentas e arquitetura'}
          </button>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Ideias de exemplo:</div>
          <div className="flex flex-col gap-1.5">
            {EXAMPLE_IDEAS.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => handleGenerate(ex)}
                className="text-xs text-left text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 underline underline-offset-4 decoration-slate-300 dark:decoration-slate-700 transition-colors"
              >
                {ex}
              </button>
            ))}
          </div>
        </div>
      </form>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {savedNotice && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {loading && (
        <div className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-3">
          <Loader2 className="w-6 h-6 animate-spin text-blue-500 mx-auto" />
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Avaliando compatibilidade, licenças comerciais e arquitetura com sua biblioteca...
          </p>
        </div>
      )}

      {!loading && result && (
        <div className="space-y-6">
          {/* Plan Header & Actions */}
          <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {result.project_title_suggestion}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed max-w-3xl">
                  {result.executive_overview}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleSaveAsProject}
                  disabled={savingProject}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 rounded-lg transition-opacity whitespace-nowrap"
                >
                  {savingProject ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FolderPlus className="w-3.5 h-3.5" />}
                  Salvar como Projeto
                </button>
                <button
                  type="button"
                  onClick={() => exportArchitectPdf(result)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-800 dark:text-slate-200 whitespace-nowrap"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  Exportar PDF
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <strong className="text-slate-800 dark:text-slate-200">Transparência metodológica:</strong>{' '}
              {result.confirmed_vs_inferred_notice}
            </div>
          </section>

          {/* Suggested Architecture */}
          <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Sugestão de arquitetura tecnológica
            </h3>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {(result.architecture_suggestion?.layers || []).map((layer, idx) => (
                <div key={idx} className="py-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 text-sm">
                  <div className="md:col-span-3 font-medium text-slate-900 dark:text-slate-100">
                    {idx + 1}. {layer.layer}
                  </div>
                  <div className="md:col-span-3 font-mono text-xs text-blue-600 dark:text-blue-400">
                    {layer.tools.join(' · ')}
                  </div>
                  <div className="md:col-span-6 text-slate-600 dark:text-slate-300 text-xs leading-relaxed">
                    {layer.responsibility}
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs leading-relaxed">
              <div>
                <span className="font-semibold text-slate-900 dark:text-slate-100">Fluxo operacional sugerido: </span>
                <span className="text-slate-700 dark:text-slate-300">{result.architecture_suggestion?.data_flow}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-900 dark:text-slate-100">Compatibilidade entre as ferramentas: </span>
                <span className="text-slate-700 dark:text-slate-300">{result.compatibility_summary}</span>
              </div>
            </div>
          </section>

          {/* Recommended Repositories (All 10 Criteria Covered) */}
          <section className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Repositórios recomendados ({result.recommended_repositories?.length || 0})
            </h3>

            {(result.recommended_repositories || []).map((rec, idx) => {
              const localRepo = repositories.find(
                (r) => r.id === rec.repo_id || r.full_name.toLowerCase() === rec.full_name.toLowerCase()
              );
              return (
                <article
                  key={`${rec.full_name}-${idx}`}
                  className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                        <span>
                          Compatibilidade:{' '}
                          <strong
                            className={
                              rec.compatibility_level === 'Alta'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : rec.compatibility_level === 'Média'
                                ? 'text-blue-600 dark:text-blue-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }
                          >
                            {rec.compatibility_level}
                          </strong>
                        </span>
                        <span>·</span>
                        <span>{rec.technologies.join(', ')}</span>
                      </div>
                      <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-1">
                        {rec.full_name}
                      </h4>
                      <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{rec.summary}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {localRepo && (
                        <button
                          type="button"
                          onClick={() => onSelectRepo(localRepo)}
                          className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-800 dark:text-slate-200 whitespace-nowrap"
                        >
                          Ver na biblioteca
                        </button>
                      )}
                      <a
                        href={rec.github_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-700 dark:text-slate-300 whitespace-nowrap"
                      >
                        GitHub
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
                        Funcionalidade no projeto
                      </div>
                      <p className="text-slate-700 dark:text-slate-300">{rec.role_in_project}</p>
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
                        Integrações com as outras ferramentas
                      </div>
                      <p className="text-slate-700 dark:text-slate-300">{rec.integration_possibilities}</p>
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Vantagens</div>
                      <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                        {(rec.advantages || []).map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Limitações</div>
                      <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                        {(rec.limitations || []).map((l, i) => (
                          <li key={i}>{l}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Licença e uso comercial:{' '}
                    </span>
                    <span className="text-slate-700 dark:text-slate-300">{rec.license_commercial_note}</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                    <div>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        Informações confirmadas:{' '}
                      </span>
                      <span className="text-slate-600 dark:text-slate-400">{rec.confirmed_facts}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-blue-600 dark:text-blue-400">
                        Sugestão da IA:{' '}
                      </span>
                      <span className="text-slate-600 dark:text-slate-400">{rec.ai_suggestion}</span>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>

          {result.gaps_in_library?.length > 0 && (
            <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="text-xs font-semibold text-amber-600 dark:text-amber-400 mb-2">
                O que ainda não existe na sua biblioteca para completar este projeto
              </h3>
              <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700 dark:text-slate-300">
                {result.gaps_in_library.map((g, i) => (
                  <li key={i}>{g}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* History */}
      {history.length > 0 && (
        <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
            <History className="w-3.5 h-3.5 text-slate-400" />
            <span>Planos de arquitetura gerados anteriormente</span>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
            {history.slice(0, 6).map((h) => (
              <div key={h.id} className="py-2.5 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setIdea(h.query);
                    setResult(h.result as ArchitectResult);
                  }}
                  className="text-xs text-left text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 truncate"
                >
                  <strong>{h.title}</strong> — {h.query}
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
