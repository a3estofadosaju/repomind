import React, { useState, useEffect } from 'react';
import { X, Loader2, CheckCircle2, AlertTriangle, Sparkles, ArrowRight } from 'lucide-react';
import { api } from '../lib/api';
import { REPO_STATUS_LABELS, type Category, type RepoEnrichment, type RepoStatus, type Repository } from '../types';

interface AddRepoModalProps {
  open: boolean;
  initialUrl?: string;
  categories: Category[];
  onClose: () => void;
  onAdded: (repo: Repository) => void;
  onOpenExisting: (repo: Repository) => void;
}

export function AddRepoModal({
  open,
  initialUrl = '',
  categories,
  onClose,
  onAdded,
  onOpenExisting,
}: AddRepoModalProps) {
  const [url, setUrl] = useState(initialUrl);
  const [status, setStatus] = useState<RepoStatus>('nao_analisado');
  const [categoryId, setCategoryId] = useState<string>('');
  const [subcategory, setSubcategory] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [personalNotes, setPersonalNotes] = useState('');
  const [projectIdeas, setProjectIdeas] = useState('');
  const [autoEnrich, setAutoEnrich] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateRepo, setDuplicateRepo] = useState<Repository | null>(null);
  const [savedOutcome, setSavedOutcome] = useState<{
    repo: Repository;
    enrichment: RepoEnrichment | null;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setUrl(initialUrl);
      setError(null);
      setDuplicateRepo(null);
      setSavedOutcome(null);
    }
  }, [open, initialUrl]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setLoading(true);
    setError(null);
    setDuplicateRepo(null);

    try {
      const tags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const res = await api.addRepository({
        github_url: url.trim(),
        status,
        category_id: categoryId ? Number(categoryId) : null,
        subcategory: subcategory.trim(),
        tags,
        personal_notes: personalNotes.trim(),
        project_ideas: projectIdeas.trim(),
        autoEnrich,
      });

      onAdded(res.repository);
      setSavedOutcome({ repo: res.repository, enrichment: res.enrichment });
    } catch (err: any) {
      if (err.status === 409 && err.data?.repository) {
        setDuplicateRepo(err.data.repository);
      } else {
        setError(err.message || 'Não foi possível importar o repositório.');
      }
    } finally {
      setLoading(false);
    }
  };

  const resetAndClose = () => {
    setUrl('');
    setPersonalNotes('');
    setProjectIdeas('');
    setTagsText('');
    setCategoryId('');
    setSubcategory('');
    setSavedOutcome(null);
    setDuplicateRepo(null);
    setError(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4"
      onClick={resetAndClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Adicionar repositório do GitHub
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Importa metadados, licença, README e classifica automaticamente na sua memória técnica.
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto">
          {savedOutcome ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {savedOutcome.repo.full_name} salvo na sua biblioteca
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {savedOutcome.repo.language || 'Sem linguagem'} · {savedOutcome.repo.license_spdx || 'Licença não informada'} ·{' '}
                    <span className="font-mono tabular-nums">{savedOutcome.repo.stars.toLocaleString('pt-BR')}</span> estrelas
                  </p>
                </div>
              </div>

              {savedOutcome.enrichment && (
                <div className="space-y-4 text-sm">
                  <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Memória inteligente gerada automaticamente</span>
                  </div>

                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">Finalidade principal</div>
                    <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                      {savedOutcome.enrichment.ai_purpose}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">Categoria aplicada</div>
                      <p className="text-slate-800 dark:text-slate-200 font-medium">
                        {savedOutcome.repo.category_name || savedOutcome.enrichment.suggested_category}
                        {savedOutcome.repo.subcategory ? ` / ${savedOutcome.repo.subcategory}` : ''}
                      </p>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">Etiquetas</div>
                      <p className="text-slate-700 dark:text-slate-300 text-xs">
                        {savedOutcome.repo.tags.join(' · ') || '—'}
                      </p>
                    </div>
                  </div>

                  {savedOutcome.enrichment.matching_projects?.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                      <div className="text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                        Projetos compatíveis na sua biblioteca
                      </div>
                      <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                        {savedOutcome.enrichment.matching_projects.map((p, idx) => (
                          <li key={idx}>
                            <strong className="text-slate-900 dark:text-slate-100">{p.project_name}:</strong> {p.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {savedOutcome.enrichment.suggested_integrations?.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                      <div className="text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                        Possíveis integrações com suas ferramentas
                      </div>
                      <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                        {savedOutcome.enrichment.suggested_integrations.map((it, idx) => (
                          <li key={idx}>
                            <span className="font-mono text-slate-900 dark:text-slate-100">{it.full_name}</span> — {it.how}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {savedOutcome.enrichment.similar_repos?.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                      <div className="text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                        Ferramentas semelhantes já cadastradas
                      </div>
                      <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                        {savedOutcome.enrichment.similar_repos.map((s, idx) => (
                          <li key={idx}>
                            <span className="font-mono text-slate-900 dark:text-slate-100">{s.full_name}</span> — {s.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setSavedOutcome(null);
                    setUrl('');
                    setPersonalNotes('');
                    setProjectIdeas('');
                    setTagsText('');
                  }}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  Adicionar outro
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = savedOutcome.repo;
                    resetAndClose();
                    onOpenExisting(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors whitespace-nowrap"
                >
                  Abrir detalhes
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Link do repositório GitHub
                </label>
                <input
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://github.com/dono/repositorio ou dono/repositorio"
                  required
                  autoFocus
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
                />
              </div>

              {duplicateRepo && (
                <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <div className="text-xs text-amber-800 dark:text-amber-200">
                      <p className="font-medium">Link duplicado detectado</p>
                      <p className="mt-0.5 opacity-90">
                        <span className="font-mono">{duplicateRepo.full_name}</span> já faz parte da sua biblioteca.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const target = duplicateRepo;
                      resetAndClose();
                      onOpenExisting(target);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-amber-900 dark:text-amber-100 bg-amber-500/20 hover:bg-amber-500/30 rounded-md whitespace-nowrap shrink-0"
                  >
                    Abrir existente
                  </button>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Status inicial
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as RepoStatus)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  >
                    {(Object.keys(REPO_STATUS_LABELS) as RepoStatus[]).map((k) => (
                      <option key={k} value={k}>
                        {REPO_STATUS_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Categoria (opcional)
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  >
                    <option value="">Sugerir com IA</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Subcategoria
                  </label>
                  <input
                    type="text"
                    value={subcategory}
                    onChange={(e) => setSubcategory(e.target.value)}
                    placeholder="Ex: Sandbox, RAG..."
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Etiquetas personalizadas (separadas por vírgula)
                </label>
                <input
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="Deixe vazio para sugerir automaticamente via IA e tópicos do GitHub"
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Notas pessoais
                  </label>
                  <textarea
                    rows={3}
                    value={personalNotes}
                    onChange={(e) => setPersonalNotes(e.target.value)}
                    placeholder="Por que você salvou esta ferramenta?"
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 resize-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Ideias de projetos e aplicações
                  </label>
                  <textarea
                    rows={3}
                    value={projectIdeas}
                    onChange={(e) => setProjectIdeas(e.target.value)}
                    placeholder="Onde pretende aplicar esta ferramenta?"
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 resize-none"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoEnrich}
                  onChange={(e) => setAutoEnrich(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-xs text-slate-700 dark:text-slate-300">
                  Ativar memória inteligente ao cadastrar (classificar, gerar resumo e relacionar com projetos e ferramentas da biblioteca)
                </span>
              </label>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={loading || !url.trim()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg transition-colors whitespace-nowrap"
                >
                  {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {loading ? 'Importando e classificando...' : 'Importar repositório'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
