import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  X,
  Star,
  RefreshCw,
  ExternalLink,
  Trash2,
  Sparkles,
  FileDown,
  Loader2,
  FolderPlus,
  AlertTriangle,
  Save,
} from 'lucide-react';
import { api, formatCompactNumber, formatDatePtBR, getStatusTextColor } from '../lib/api';
import { exportRepoAnalysisPdf } from '../lib/pdf';
import { REPO_STATUS_LABELS, type Category, type Project, type RepoStatus, type Repository } from '../types';

interface RepoDetailDrawerProps {
  repo: Repository | null;
  categories: Category[];
  projects: Project[];
  onClose: () => void;
  onUpdated: (repo: Repository) => void;
  onDeleted: (id: number) => void;
  onProjectsRefresh: () => void;
}

export function RepoDetailDrawer({
  repo,
  categories,
  projects,
  onClose,
  onUpdated,
  onDeleted,
  onProjectsRefresh,
}: RepoDetailDrawerProps) {
  const [tab, setTab] = useState<'overview' | 'analysis' | 'readme'>('overview');
  const [status, setStatus] = useState<RepoStatus>('nao_analisado');
  const [categoryId, setCategoryId] = useState<string>('');
  const [subcategory, setSubcategory] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [personalNotes, setPersonalNotes] = useState('');
  const [projectIdeas, setProjectIdeas] = useState('');

  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [projectRoleNote, setProjectRoleNote] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (repo) {
      setStatus(repo.status);
      setCategoryId(repo.category_id ? String(repo.category_id) : '');
      setSubcategory(repo.subcategory || '');
      setTagsInput(repo.tags.join(', '));
      setPersonalNotes(repo.personal_notes || '');
      setProjectIdeas(repo.project_ideas || '');
      setFeedback(null);
      setError(null);
      setConfirmDelete(false);
    }
  }, [repo?.id, repo?.updated_at]);

  // Análise em andamento no servidor (sobrevive a fechar/reabrir o drawer)
  const [serverRunning, setServerRunning] = useState(false);
  const [pollKey, setPollKey] = useState(0);
  const repoRef = useRef(repo);
  const onUpdatedRef = useRef(onUpdated);
  repoRef.current = repo;
  onUpdatedRef.current = onUpdated;

  // Ao abrir: recarrega o repositório do banco e acompanha análise em curso até terminar
  useEffect(() => {
    const id = repo?.id;
    if (!id) {
      setServerRunning(false);
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const reload = async (force: boolean) => {
      try {
        const res = await api.getRepository(id);
        const cur = repoRef.current;
        const changed =
          !cur ||
          cur.id !== id ||
          cur.ai_analyzed_at !== res.repository.ai_analyzed_at ||
          cur.updated_at !== res.repository.updated_at;
        if (!cancelled && (force || changed)) onUpdatedRef.current(res.repository);
      } catch {
        // mantém o que já está na tela
      }
    };

    const poll = async (wasRunning: boolean) => {
      try {
        const s = await api.analysisStatus(id);
        if (cancelled) return;
        if (s.running) {
          setServerRunning(true);
          timer = setTimeout(() => poll(true), 3000);
        } else {
          if (wasRunning) await reload(true);
          if (!cancelled) setServerRunning(false);
        }
      } catch {
        if (!cancelled) setServerRunning(false);
      }
    };

    reload(false).then(() => poll(false));
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [repo?.id, pollKey]);

  if (!repo) return null;

  const handleSaveMeta = async () => {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const res = await api.updateRepository(repo.id, {
        status,
        category_id: categoryId ? Number(categoryId) : null,
        subcategory: subcategory.trim(),
        tags,
        personal_notes: personalNotes,
        project_ideas: projectIdeas,
      });
      onUpdated(res.repository);
      setFeedback('Alterações salvas.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFavorite = async () => {
    try {
      const res = await api.updateRepository(repo.id, { favorite: !repo.favorite });
      onUpdated(res.repository);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await api.syncRepository(repo.id);
      onUpdated(res.repository);
      if (res.unavailable) {
        setError('Repositório não encontrado ou tornado privado no GitHub.');
      } else if (res.licenseChanged) {
        setFeedback(`Sincronizado! Atenção: licença alterada de ${res.previousLicense} para ${res.repository.license_spdx}.`);
      } else {
        setFeedback('Metadados, métricas, release e README sincronizados com o GitHub.');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSyncing(false);
    }
  };

  const handleAnalyze = async () => {
    setAnalyzing(true);
    setError(null);
    setTab('analysis');
    try {
      const res = await api.analyzeRepository(repo.id);
      onUpdated(res.repository);
    } catch (err: any) {
      if (err.status === 409) {
        // Já está rodando no servidor: só acompanha até terminar
        setServerRunning(true);
        setPollKey((k) => k + 1);
      } else {
        setError(err.message);
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const handleEnrichMemory = async () => {
    setEnriching(true);
    setError(null);
    try {
      const res = await api.enrichRepository(repo.id);
      onUpdated(res.repository);
      setFeedback('Memória inteligente atualizada com conexões da sua biblioteca.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setEnriching(false);
    }
  };

  const handleLinkProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId) return;
    try {
      await api.linkRepoToProject(Number(selectedProjectId), repo.id, projectRoleNote.trim());
      const fresh = await api.getRepository(repo.id);
      onUpdated(fresh.repository);
      onProjectsRefresh();
      setSelectedProjectId('');
      setProjectRoleNote('');
      setFeedback('Repositório vinculado ao projeto.');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleUnlinkProject = async (projectId: number) => {
    try {
      await api.unlinkRepoFromProject(projectId, repo.id);
      const fresh = await api.getRepository(repo.id);
      onUpdated(fresh.repository);
      onProjectsRefresh();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDelete = async () => {
    try {
      await api.deleteRepository(repo.id);
      onDeleted(repo.id);
      onClose();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const analysis = repo.ai_analysis;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-white dark:bg-[#11151E] border-l border-slate-200 dark:border-slate-800 h-full flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{repo.owner}</span>
              <span>/</span>
              <span className={getStatusTextColor(repo.status)}>{REPO_STATUS_LABELS[repo.status]}</span>
              {repo.archived && <span className="text-amber-600 dark:text-amber-400">· Arquivado</span>}
              {repo.unavailable && <span className="text-rose-600 dark:text-rose-400">· Indisponível no GitHub</span>}
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5">
              {repo.name}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
              {repo.description || 'Sem descrição cadastrada no GitHub.'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleFavorite}
              title={repo.favorite ? 'Remover dos favoritos' : 'Marcar como favorito'}
              className={`p-2 rounded-lg border transition-colors ${
                repo.favorite
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-500'
                  : 'border-slate-200 dark:border-slate-800 text-slate-400 hover:text-amber-500'
              }`}
            >
              <Star className={`w-4 h-4 ${repo.favorite ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={handleSync}
              disabled={syncing}
              title="Sincronizar com GitHub agora"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            </button>
            <a
              href={repo.github_url}
              target="_blank"
              rel="noreferrer"
              title="Abrir no GitHub"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar painel"
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Clean unboxed metrics strip */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0E14]/60 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400">
          <span>
            Linguagem: <strong className="text-slate-900 dark:text-slate-200 font-medium">{repo.language || '—'}</strong>
          </span>
          <span>
            Licença: <strong className="font-mono text-slate-900 dark:text-slate-200 font-medium">{repo.license_spdx || 'Não informada'}</strong>
          </span>
          <span>
            Estrelas: <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-200 font-medium">{formatCompactNumber(repo.stars)}</strong>
          </span>
          <span>
            Forks: <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-200 font-medium">{formatCompactNumber(repo.forks)}</strong>
          </span>
          {repo.latest_release_tag && (
            <span>
              Release: <strong className="font-mono text-slate-900 dark:text-slate-200 font-medium">{repo.latest_release_tag}</strong>
            </span>
          )}
          <span>
            Último push: <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-200 font-medium">{formatDatePtBR(repo.github_pushed_at || repo.github_updated_at)}</strong>
          </span>
        </div>

        {/* Navigation tabs + primary AI action */}
        <div className="px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0B0E14] rounded-lg">
            {(
              [
                ['overview', 'Visão Geral e Notas'],
                ['analysis', 'Análise com IA'],
                ['readme', 'README'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === key
                    ? 'bg-white dark:bg-[#181E2B] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleAnalyze}
            disabled={analyzing || serverRunning}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {analyzing || serverRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {analysis ? 'Atualizar análise IA' : 'Analisar com IA'}
          </button>
        </div>

        {/* Alerts */}
        {(error || feedback) && (
          <div className="px-6 pt-3">
            {error && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {feedback && (
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
                {feedback}
              </div>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {tab === 'overview' && (
            <div className="space-y-6">
              {/* AI Memory section */}
              <section className="pb-6 border-b border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Memória inteligente da biblioteca
                  </h3>
                  <button
                    type="button"
                    onClick={handleEnrichMemory}
                    disabled={enriching}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50 whitespace-nowrap"
                  >
                    {enriching && <Loader2 className="w-3 h-3 animate-spin" />}
                    {repo.ai_summary ? 'Recalcular conexões' : 'Gerar resumo e conexões'}
                  </button>
                </div>

                {repo.ai_purpose || repo.ai_summary ? (
                  <div className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {repo.ai_purpose && (
                      <p className="font-medium text-slate-900 dark:text-slate-100">{repo.ai_purpose}</p>
                    )}
                    {repo.ai_summary && <p>{repo.ai_summary}</p>}

                    {repo.ai_suggested_integrations.length > 0 && (
                      <div className="pt-2">
                        <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Integrações sugeridas com sua biblioteca
                        </div>
                        <ul className="space-y-1 text-xs">
                          {repo.ai_suggested_integrations.map((it, idx) => (
                            <li key={idx}>
                              <span className="font-mono text-slate-900 dark:text-slate-100">{it.full_name}</span> — {it.how}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {repo.ai_similar_repos.length > 0 && (
                      <div className="pt-2">
                        <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Semelhantes na sua biblioteca
                        </div>
                        <ul className="space-y-1 text-xs">
                          {repo.ai_similar_repos.map((s, idx) => (
                            <li key={idx}>
                              <span className="font-mono text-slate-900 dark:text-slate-100">{s.full_name}</span> — {s.reason}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Ainda sem resumo de memória. Clique em “Gerar resumo e conexões” para relacionar este repositório ao restante da sua biblioteca.
                  </p>
                )}
              </section>

              {/* Editable organization & notes */}
              <section className="pb-6 border-b border-slate-200 dark:border-slate-800 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Classificação e anotações pessoais
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Status</label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as RepoStatus)}
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                    >
                      {(Object.keys(REPO_STATUS_LABELS) as RepoStatus[]).map((k) => (
                        <option key={k} value={k}>
                          {REPO_STATUS_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Categoria</label>
                    <select
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                    >
                      <option value="">Sem categoria</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Subcategoria</label>
                    <input
                      type="text"
                      value={subcategory}
                      onChange={(e) => setSubcategory(e.target.value)}
                      placeholder="Subcategoria"
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Etiquetas (separadas por vírgula)
                  </label>
                  <input
                    type="text"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="agentes, whatsapp, rag..."
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Notas pessoais sobre a ferramenta
                  </label>
                  <textarea
                    rows={3}
                    value={personalNotes}
                    onChange={(e) => setPersonalNotes(e.target.value)}
                    placeholder="Observações técnicas, pontos fortes, cuidados de licença..."
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 resize-y"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Possíveis aplicações e ideias de projetos
                  </label>
                  <textarea
                    rows={3}
                    value={projectIdeas}
                    onChange={(e) => setProjectIdeas(e.target.value)}
                    placeholder="Como você imagina usar este repositório em projetos futuros?"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 resize-y"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveMeta}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 rounded-lg transition-opacity whitespace-nowrap"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    Salvar alterações
                  </button>
                </div>
              </section>

              {/* Linked Projects */}
              <section className="pb-6 border-b border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Projetos vinculados ({repo.projects?.length || 0})
                </h3>

                {repo.projects && repo.projects.length > 0 ? (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {repo.projects.map((p) => (
                      <div key={p.id} className="py-2.5 flex items-start justify-between gap-3">
                        <div className="text-xs">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{p.name}</div>
                          {p.role_note && (
                            <p className="text-slate-600 dark:text-slate-400 mt-0.5">{p.role_note}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleUnlinkProject(p.id)}
                          className="text-xs text-slate-400 hover:text-rose-500 whitespace-nowrap"
                        >
                          Desvincular
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Ainda não vinculado a nenhum projeto.
                  </p>
                )}

                {projects.length > 0 && (
                  <form onSubmit={handleLinkProject} className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2">
                    <select
                      value={selectedProjectId}
                      onChange={(e) => setSelectedProjectId(e.target.value)}
                      className="sm:col-span-4 px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                    >
                      <option value="">Selecionar projeto...</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={projectRoleNote}
                      onChange={(e) => setProjectRoleNote(e.target.value)}
                      placeholder="Papel desta ferramenta no projeto..."
                      className="sm:col-span-6 px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={!selectedProjectId}
                      className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 rounded-lg text-slate-800 dark:text-slate-200 whitespace-nowrap"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      Vincular
                    </button>
                  </form>
                )}
              </section>

              {/* Languages & Danger Zone */}
              <section className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {Object.keys(repo.languages || {}).length > 0 && (
                    <span>
                      Stack:{' '}
                      {Object.entries(repo.languages)
                        .slice(0, 5)
                        .map(([lang, pct]) => `${lang} ${pct}%`)
                        .join(' · ')}
                    </span>
                  )}
                </div>
                {confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-rose-600 dark:text-rose-400">Remover da biblioteca?</span>
                    <button
                      type="button"
                      onClick={handleDelete}
                      className="px-3 py-1.5 text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white rounded-md"
                    >
                      Confirmar exclusão
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-1.5 text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400 hover:underline"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Excluir repositório
                  </button>
                )}
              </section>
            </div>
          )}

          {tab === 'analysis' && (
            <div className="space-y-6">
              {analyzing || serverRunning ? (
                <div className="py-16 text-center space-y-3">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-500 mx-auto" />
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Analisando README, licença, atividade e comparando com sua biblioteca...
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    O resultado será salvo localmente para consultas futuras.
                  </p>
                </div>
              ) : analysis ? (
                <div className="space-y-6">
                  <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Análise armazenada · Atualizada em{' '}
                      <span className="font-mono">{formatDatePtBR(repo.ai_analyzed_at || analysis.gerado_em)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => exportRepoAnalysisPdf(repo)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-800 dark:text-slate-200 whitespace-nowrap"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      Exportar PDF
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-5 text-sm leading-relaxed">
                    <AnalysisBlock title="1. O que esta ferramenta faz?" text={analysis.o_que_faz} />
                    <AnalysisBlock title="2. Qual problema ela resolve?" text={analysis.problema_que_resolve} />
                    <AnalysisBlock title="3. Para quem é indicada?" text={analysis.para_quem_indicada} />
                    <AnalysisListBlock title="4. Principais funcionalidades" items={analysis.principais_funcionalidades} />
                    <AnalysisBlock title="5. Como utilizar em seus projetos" text={analysis.como_utilizar} />
                    <AnalysisListBlock title="6. Requisitos técnicos" items={analysis.requisitos_tecnicos} />
                    <AnalysisBlock title="7. Uso comercial e licença" text={analysis.uso_comercial_licenca} />
                    <AnalysisBlock title="8. Atividade e saúde do projeto" text={analysis.atividade_projeto} />
                    <AnalysisListBlock title="9. Principais limitações" items={analysis.principais_limitacoes} />

                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                        10. Ferramentas semelhantes na sua biblioteca
                      </h4>
                      {analysis.ferramentas_semelhantes_biblioteca?.length > 0 ? (
                        <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                          {analysis.ferramentas_semelhantes_biblioteca.map((item, idx) => (
                            <li key={idx}>
                              <span className="font-mono text-slate-900 dark:text-slate-100">{item.full_name}</span> — {item.motivo}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Nenhuma alternativa direta identificada na sua biblioteca atual.
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-5 border-t border-slate-200 dark:border-slate-800">
                      <div>
                        <h4 className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 mb-2">
                          Informações confirmadas na documentação
                        </h4>
                        <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                          {(analysis.fatos_confirmados || []).map((f, i) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <h4 className="text-xs font-semibold text-blue-600 dark:text-blue-400 mb-2">
                          Sugestões e inferências da IA
                        </h4>
                        <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                          {(analysis.sugestoes_ia || []).map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="py-16 text-center space-y-4">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Nenhuma análise aprofundada salva para este repositório.
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    A IA examinará o README, licença, métricas de atividade e sua biblioteca pessoal para responder às 10 questões técnicas essenciais.
                  </p>
                  <button
                    type="button"
                    onClick={handleAnalyze}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Analisar com IA agora
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'readme' && (
            <div>
              {repo.readme_content ? (
                <div className="markdown-body text-sm text-slate-800 dark:text-slate-200">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{repo.readme_content}</ReactMarkdown>
                </div>
              ) : (
                <div className="py-12 text-center space-y-3">
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    README ainda não carregado localmente.
                  </p>
                  <button
                    type="button"
                    onClick={handleSync}
                    disabled={syncing}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                    Buscar README do GitHub
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function AnalysisBlock({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">{title}</h4>
      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{text || 'Não documentado.'}</p>
    </div>
  );
}

function AnalysisListBlock({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1.5">{title}</h4>
      <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700 dark:text-slate-300">
        {(items || []).map((item, idx) => (
          <li key={idx}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
