import React, { useState, useEffect } from 'react';
import {
  Plus,
  Trash2,
  ExternalLink,
  GitCompare,
  FolderKanban,
  Save,
  X,
} from 'lucide-react';
import { api, formatCompactNumber } from '../lib/api';
import type { Project, Repository } from '../types';

interface ProjectsViewProps {
  projects: Project[];
  repositories: Repository[];
  onRefreshProjects: () => void;
  onSelectRepo: (repo: Repository) => void;
  onCompareRepos: (repoIds: number[]) => void;
}

export function ProjectsView({
  projects,
  repositories,
  onRefreshProjects,
  onSelectRepo,
  onCompareRepos,
}: ProjectsViewProps) {
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(
    projects[0]?.id ?? null
  );
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newGoal, setNewGoal] = useState('');
  const [newStatus, setNewStatus] = useState('Planejamento');

  const [addRepoId, setAddRepoId] = useState('');
  const [addRoleNote, setAddRoleNote] = useState('');
  const [editingNoteRepoId, setEditingNoteRepoId] = useState<number | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedProjectId && projects.length > 0) {
      setSelectedProjectId(projects[0].id);
    } else if (selectedProjectId && !projects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(projects[0]?.id ?? null);
    }
  }, [projects, selectedProjectId]);

  const activeProject = projects.find((p) => p.id === selectedProjectId) || null;

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setError(null);
    try {
      const res = await api.createProject({
        name: newName.trim(),
        description: newDesc.trim(),
        goal: newGoal.trim(),
        status: newStatus,
      });
      onRefreshProjects();
      setSelectedProjectId(res.project.id);
      setNewName('');
      setNewDesc('');
      setNewGoal('');
      setShowCreateForm(false);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeleteProject = async (id: number) => {
    await api.deleteProject(id).catch(() => null);
    onRefreshProjects();
  };

  const handleLinkRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || !addRepoId) return;
    setError(null);
    try {
      await api.linkRepoToProject(activeProject.id, Number(addRepoId), addRoleNote.trim());
      setAddRepoId('');
      setAddRoleNote('');
      onRefreshProjects();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSaveRoleNote = async (repoId: number) => {
    if (!activeProject) return;
    await api.linkRepoToProject(activeProject.id, repoId, editingNoteText.trim());
    setEditingNoteRepoId(null);
    setEditingNoteText('');
    onRefreshProjects();
  };

  const handleUnlinkRepo = async (repoId: number) => {
    if (!activeProject) return;
    await api.unlinkRepoFromProject(activeProject.id, repoId);
    onRefreshProjects();
  };

  const linkedIds = new Set((activeProject?.repositories || []).map((r) => r.repo_id));
  const availableToLink = repositories.filter((r) => !linkedIds.has(r.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Meus Projetos</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Organize coleções de repositórios por iniciativa, reutilizando ferramentas em múltiplos projetos sem duplicar cadastros.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Novo projeto
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {showCreateForm && (
        <form
          onSubmit={handleCreateProject}
          className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Criar coleção de projeto
            </h2>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nome do projeto (ex: Plataforma de Agentes de IA)"
              className="md:col-span-2 px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
            />
            <select
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value)}
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
            >
              <option value="Planejamento">Planejamento</option>
              <option value="Em arquitetura">Em arquitetura</option>
              <option value="Em validação">Em validação</option>
              <option value="Em desenvolvimento">Em desenvolvimento</option>
              <option value="Concluído">Concluído</option>
            </select>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <textarea
              rows={2}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Descrição resumida do projeto..."
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 resize-none"
            />
            <textarea
              rows={2}
              value={newGoal}
              onChange={(e) => setNewGoal(e.target.value)}
              placeholder="Objetivo técnico ou resultado esperado..."
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 resize-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-3.5 py-2 text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg"
            >
              Criar projeto
            </button>
          </div>
        </form>
      )}

      {projects.length === 0 ? (
        <div className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl py-16 px-6 text-center space-y-3">
          <FolderKanban className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Nenhum projeto cadastrado ainda.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Crie uma coleção para reunir frameworks, bancos de dados e ferramentas para um projeto específico.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Project List */}
          <aside className="lg:col-span-4 bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
            {projects.map((p) => {
              const active = p.id === activeProject?.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedProjectId(p.id)}
                  className={`w-full text-left p-4 transition-colors ${
                    active
                      ? 'bg-blue-500/8 dark:bg-blue-500/12'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-sm font-semibold truncate ${
                        active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {p.name}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      {p.repositories.length}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5">
                    <span>{p.status}</span>
                    {p.description && (
                      <>
                        <span>·</span>
                        <span className="truncate">{p.description}</span>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </aside>

          {/* Active Project Workspace */}
          {activeProject && (
            <section className="lg:col-span-8 bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                <div className="space-y-1.5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {activeProject.status} ·{' '}
                    <span className="font-mono tabular-nums">{activeProject.repositories.length}</span> ferramentas vinculadas
                  </div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    {activeProject.name}
                  </h2>
                  {activeProject.description && (
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {activeProject.description}
                    </p>
                  )}
                  {activeProject.goal && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      <strong>Objetivo:</strong> {activeProject.goal}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {activeProject.repositories.length >= 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        onCompareRepos(activeProject.repositories.slice(0, 5).map((r) => r.repo_id))
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-800 dark:text-slate-200 whitespace-nowrap"
                    >
                      <GitCompare className="w-3.5 h-3.5" />
                      Comparar stack
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDeleteProject(activeProject.id)}
                    className="p-2 text-slate-400 hover:text-rose-500 rounded-lg border border-slate-200 dark:border-slate-800"
                    title="Excluir projeto"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Add Existing Repo to Project */}
              <form onSubmit={handleLinkRepo} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <select
                  value={addRepoId}
                  onChange={(e) => setAddRepoId(e.target.value)}
                  className="sm:col-span-5 px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  <option value="">Vincular repositório da biblioteca...</option>
                  {availableToLink.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.full_name} ({r.category_name || r.language || 'Geral'})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={addRoleNote}
                  onChange={(e) => setAddRoleNote(e.target.value)}
                  placeholder="Como esta ferramenta contribuirá para o projeto?"
                  className="sm:col-span-5 px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={!addRepoId}
                  className="sm:col-span-2 px-3 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white rounded-lg whitespace-nowrap"
                >
                  Vincular
                </button>
              </form>

              {/* Linked Repositories */}
              {activeProject.repositories.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                  Nenhuma ferramenta vinculada a este projeto ainda. Selecione repositórios acima para montar a stack.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {activeProject.repositories.map((item) => {
                    const fullRepo = repositories.find((r) => r.id === item.repo_id);
                    const isEditing = editingNoteRepoId === item.repo_id;
                    return (
                      <div key={item.repo_id} className="py-4 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                              <span>{item.category_name || 'Sem categoria'}</span>
                              <span>·</span>
                              <span>{item.language || '—'}</span>
                              <span>·</span>
                              <span className="font-mono">{item.license_spdx || 'Sem licença'}</span>
                              <span>·</span>
                              <span className="font-mono tabular-nums">{formatCompactNumber(item.stars)} ★</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => fullRepo && onSelectRepo(fullRepo)}
                              className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 mt-0.5 text-left"
                            >
                              {item.full_name}
                            </button>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 text-xs">
                            <a
                              href={item.github_url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                              title="GitHub"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => handleUnlinkRepo(item.repo_id)}
                              className="text-slate-400 hover:text-rose-500"
                            >
                              Remover
                            </button>
                          </div>
                        </div>

                        {isEditing ? (
                          <div className="flex items-center gap-2 pt-1">
                            <input
                              type="text"
                              value={editingNoteText}
                              onChange={(e) => setEditingNoteText(e.target.value)}
                              className="flex-1 px-3 py-1.5 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveRoleNote(item.repo_id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-md"
                            >
                              <Save className="w-3 h-3" />
                              Salvar
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingNoteRepoId(null)}
                              className="px-2 py-1.5 text-xs text-slate-500"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-3 text-xs">
                            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                              <strong className="text-slate-800 dark:text-slate-200">Contribuição: </strong>
                              {item.role_note || 'Sem observação registrada.'}
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingNoteRepoId(item.repo_id);
                                setEditingNoteText(item.role_note || '');
                              }}
                              className="text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                            >
                              Editar nota
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
