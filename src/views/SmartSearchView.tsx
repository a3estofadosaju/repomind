import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  Loader2,
  ArrowRight,
  ExternalLink,
  History,
  Trash2,
  Compass,
  GitCompare,
  Copy,
  Check,
  Bot,
} from 'lucide-react';
import { api, formatCompactNumber } from '../lib/api';
import type { Repository, SavedAnalysis, SemanticSearchResult } from '../types';
import { buildLlmPrompt, isGithubRepoUrl } from '../lib/llmPrompt';

interface SmartSearchViewProps {
  initialQuery?: string;
  onConsumeInitialQuery: () => void;
  onSelectRepo: (repo: Repository) => void;
  onSearchExternal: (query: string) => void;
  onCompareRepos: (repoIds: number[]) => void;
}

const EXAMPLE_INTENTS = [
  'Quero desenvolver agentes de IA especializados em programação.',
  'Quero desenvolver um sistema de atendimento por WhatsApp utilizando inteligência artificial.',
  'Quais ferramentas da minha biblioteca posso combinar para desenvolver um agente de programação que escreva e execute código com segurança?',
  'Preciso dar memória de longo prazo e busca semântica para assistentes corporativos.',
];

function LlmPromptBox({ result }: { result: SemanticSearchResult }) {
  const [prompt, setPrompt] = useState(() => buildLlmPrompt(result));
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setPrompt(buildLlmPrompt(result));
    setCopyState('idle');
  }, [result]);

  useEffect(() => () => {
    if (resetTimer.current) clearTimeout(resetTimer.current);
  }, []);

  const copyWithFallback = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      document.body.removeChild(ta);
      return ok;
    }
  };

  const handleCopy = async () => {
    const ok = await copyWithFallback(prompt);
    setCopyState(ok ? 'copied' : 'failed');
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setCopyState('idle'), ok ? 2000 : 4000);
  };

  return (
    <div data-testid="llm-prompt-box" className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <Bot className="w-3.5 h-3.5 text-blue-500" />
            Prompt para uma LLM instalar e usar essas ferramentas
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Cole no Claude Code, Cursor, Codex ou outro agente. Inclui os links do GitHub de cada ferramenta. Você pode editar antes de copiar.
          </p>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg whitespace-nowrap"
        >
          {copyState === 'copied' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          {copyState === 'copied'
            ? 'Copiado!'
            : copyState === 'failed'
            ? 'Falha ao copiar — selecione e use Ctrl+C'
            : 'Copiar prompt'}
        </button>
      </div>
      <textarea
        aria-label="Prompt para LLM"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        rows={12}
        spellCheck={false}
        className="w-full px-3 py-2.5 text-xs font-mono leading-relaxed bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 resize-y"
      />
      {result.matches.some((m) => m.repo && isGithubRepoUrl(m.repo.github_url)) && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {result.matches
            .filter((m) => m.repo && isGithubRepoUrl(m.repo.github_url))
            .map((m) => (
              <a
                key={m.repo!.id}
                href={m.repo!.github_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
              >
                <ExternalLink className="w-3 h-3" />
                {m.repo!.full_name}
              </a>
            ))}
        </div>
      )}
    </div>
  );
}

export function SmartSearchView({
  initialQuery,
  onConsumeInitialQuery,
  onSelectRepo,
  onSearchExternal,
  onCompareRepos,
}: SmartSearchViewProps) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SemanticSearchResult | null>(null);
  const [history, setHistory] = useState<SavedAnalysis[]>([]);
  const [aiInfo, setAiInfo] = useState<Awaited<ReturnType<typeof api.aiInfo>>['info'] | null>(null);

  const loadAiInfo = () => {
    api.aiInfo().then((r) => setAiInfo(r.info)).catch(() => null);
  };

  useEffect(() => {
    loadAiInfo();
  }, []);

  const loadHistory = async () => {
    try {
      const res = await api.listAnalyses('search');
      setHistory(res.analyses);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const runSearch = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setQuery(clean);
    setLoading(true);
    setError(null);

    try {
      const res = await api.semanticSearch(clean);
      setResult(res.result);
      loadHistory();
      loadAiInfo(); // atualiza o modelo que de fato respondeu
    } catch (err: any) {
      setError(err.message || 'Erro ao executar busca semântica.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery) {
      const q = initialQuery;
      onConsumeInitialQuery();
      runSearch(q);
    }
  }, [initialQuery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(query);
  };

  const handleDeleteHistory = async (id: number) => {
    await api.deleteAnalysis(id).catch(() => null);
    setHistory((prev) => prev.filter((h) => h.id !== id));
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Busca Inteligente na Biblioteca
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Pesquisa híbrida (palavras-chave, metadados e similaridade semântica) exclusivamente nos repositórios que você salvou.
        </p>
        {aiInfo && (
          <p
            className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-md px-2.5 py-1"
            title={`Fonte do modelo: ${aiInfo.model_source}`}
          >
            <span className="font-medium">IA:</span>
            <span>{aiInfo.provider_label}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{aiInfo.model ?? 'modelo padrão da assinatura'}</span>
            <span aria-hidden="true">·</span>
            <span>via {aiInfo.billing}</span>
          </p>
        )}
      </div>

      {/* Natural Language Search Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
            <textarea
              rows={2}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  runSearch(query);
                }
              }}
              placeholder="Descreva em linguagem natural o que você pretende desenvolver..."
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 resize-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 self-stretch sm:self-start"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
            {loading ? 'Pesquisando...' : 'Pesquisar biblioteca'}
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Exemplos de intenção:</div>
          <div className="flex flex-wrap gap-x-5 gap-y-1.5">
            {EXAMPLE_INTENTS.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => runSearch(ex)}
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

      {loading && (
        <div className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-3">
          <Loader2 className="w-6 h-6 animate-spin text-blue-500 mx-auto" />
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Analisando sua intenção e relacionando ferramentas da sua biblioteca...
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Combinando palavras-chave, metadados, notas pessoais e compreensão semântica.
          </p>
        </div>
      )}

      {!loading && result && (
        <div className="space-y-6">
          {/* Intent Understanding + Combination Strategy */}
          <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Interpretação da busca e estratégia de combinação
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {result.matches.length} ferramenta(s) encontrada(s) na sua biblioteca pessoal
                </p>
              </div>
              {result.matches.length >= 2 && (
                <button
                  type="button"
                  onClick={() =>
                    onCompareRepos(
                      result.matches
                        .slice(0, 4)
                        .map((m) => m.repo?.id || m.repo_id)
                        .filter(Boolean)
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-800 dark:text-slate-200 whitespace-nowrap"
                >
                  <GitCompare className="w-3.5 h-3.5" />
                  Comparar resultados
                </button>
              )}
            </div>

            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {result.intent_summary}
            </p>

            {result.combination_strategy && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
                  Como combinar essas ferramentas juntas
                </h3>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {result.combination_strategy}
                </p>
              </div>
            )}

            {result.matches.length > 0 && <LlmPromptBox result={result} />}

            {result.missing_capabilities?.length > 0 && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h3 className="text-xs font-semibold text-amber-600 dark:text-amber-400 mb-1.5">
                    Possíveis lacunas na sua biblioteca para esta necessidade
                  </h3>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                    {result.missing_capabilities.map((gap, i) => (
                      <li key={i}>{gap}</li>
                    ))}
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => onSearchExternal(result.missing_capabilities[0] || result.query)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-800 dark:text-slate-200 whitespace-nowrap"
                >
                  <Compass className="w-3.5 h-3.5" />
                  Descobrir novas ferramentas no GitHub
                </button>
              </div>
            )}
          </section>

          {/* Ranked Library Matches */}
          <section className="space-y-3">
            {result.matches.length === 0 ? (
              <div className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
                <p className="text-sm text-slate-700 dark:text-slate-300">
                  Nenhum repositório salvo corresponde diretamente a esta intenção.
                </p>
                <button
                  type="button"
                  onClick={() => onSearchExternal(result.query)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg"
                >
                  <Compass className="w-3.5 h-3.5" />
                  Pesquisar externamente no GitHub
                </button>
              </div>
            ) : (
              result.matches.map((match) => {
                const repo = match.repo;
                if (!repo) return null;
                return (
                  <article
                    key={repo.id}
                    className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                          <span
                            className={
                              match.relevance_label === 'Alta relevância'
                                ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                                : match.relevance_label === 'Média relevância'
                                ? 'font-semibold text-blue-600 dark:text-blue-400'
                                : 'font-medium text-slate-600 dark:text-slate-400'
                            }
                          >
                            {match.relevance_label}
                          </span>
                          <span>·</span>
                          <span>{repo.category_name || 'Sem categoria'}</span>
                          <span>·</span>
                          <span>{repo.language || '—'}</span>
                          <span>·</span>
                          <span className="font-mono">{repo.license_spdx || 'Sem licença'}</span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">{formatCompactNumber(repo.stars)} ★</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onSelectRepo(repo)}
                          className="text-base font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 transition-colors mt-1 text-left"
                        >
                          {repo.full_name}
                        </button>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onSelectRepo(repo)}
                          className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-800 dark:text-slate-200 whitespace-nowrap"
                        >
                          Abrir detalhes
                        </button>
                        <a
                          href={repo.github_url}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                          title="Abrir no GitHub"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>

                    <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                      <strong>Papel na sua necessidade:</strong> {match.role_in_intent} — {match.why_relevant}
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                      <div>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          Confirmado na documentação/metadados:{' '}
                        </span>
                        <span className="text-slate-600 dark:text-slate-400">{match.confirmed_evidence}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-blue-600 dark:text-blue-400">
                          Conexão sugerida pela IA:{' '}
                        </span>
                        <span className="text-slate-600 dark:text-slate-400">{match.ai_inference}</span>
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </section>
        </div>
      )}

      {/* Search History */}
      {history.length > 0 && (
        <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
            <History className="w-3.5 h-3.5 text-slate-400" />
            <span>Buscas recentes salvas</span>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
            {history.slice(0, 6).map((item) => (
              <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setQuery(item.query);
                    setResult(item.result as SemanticSearchResult);
                  }}
                  className="text-xs text-left text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 truncate"
                >
                  {item.query}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteHistory(item.id)}
                  className="p-1 text-slate-400 hover:text-rose-500 shrink-0"
                  aria-label="Remover histórico"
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
