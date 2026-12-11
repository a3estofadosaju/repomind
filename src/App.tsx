import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  BookMarked,
  Sparkles,
  Lightbulb,
  FolderKanban,
  GitCompare,
  Compass,
  Tags,
  ArrowLeftRight,
  Settings,
  Plus,
  Menu,
  X,
  Moon,
  Sun,
  Loader2,
} from 'lucide-react';
import { api } from './lib/api';
import type {
  AppSettings,
  Category,
  DashboardWidgetsConfig,
  NavView,
  Project,
  Repository,
  Tag,
} from './types';
import { AddRepoModal } from './components/AddRepoModal';
import { RepoDetailDrawer } from './components/RepoDetailDrawer';
import { DashboardView } from './views/DashboardView';
import { RepositoriesView } from './views/RepositoriesView';
import { SmartSearchView } from './views/SmartSearchView';
import { ArchitectView } from './views/ArchitectView';
import { ProjectsView } from './views/ProjectsView';
import { CompareView } from './views/CompareView';
import { DiscoverView } from './views/DiscoverView';
import { TaxonomyView } from './views/TaxonomyView';
import { ImportExportView } from './views/ImportExportView';
import { SettingsView } from './views/SettingsView';

const NAV_ITEMS: Array<{ id: NavView; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'repositories', label: 'Meus Repositórios', icon: BookMarked },
  { id: 'search', label: 'Busca Inteligente', icon: Sparkles },
  { id: 'architect', label: 'O que posso construir?', icon: Lightbulb },
  { id: 'projects', label: 'Meus Projetos', icon: FolderKanban },
  { id: 'compare', label: 'Comparar Ferramentas', icon: GitCompare },
  { id: 'discover', label: 'Descobrir Repositórios', icon: Compass },
  { id: 'taxonomy', label: 'Categorias e Etiquetas', icon: Tags },
  { id: 'import_export', label: 'Importar e Exportar', icon: ArrowLeftRight },
  { id: 'settings', label: 'Configurações', icon: Settings },
];

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  sync_interval_minutes: 360,
  dashboard_widgets: {
    kpis: true,
    recentAdded: true,
    recentUpdated: true,
    unmaintained: true,
    languageDist: true,
    categoryDist: true,
    awaitingAnalysis: true,
  },
};

export default function App() {
  const [activeView, setActiveView] = useState<NavView>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [rateLimit, setRateLimit] = useState<{
    remaining: number | null;
    limit: number | null;
    resetAt: string | null;
  }>({ remaining: null, limit: null, resetAt: null });

  const [bootLoading, setBootLoading] = useState(true);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addInitialUrl, setAddInitialUrl] = useState('');
  const [selectedRepo, setSelectedRepo] = useState<Repository | null>(null);

  // Cross-view navigation handoffs
  const [repoFilterHandoff, setRepoFilterHandoff] = useState<{
    categoryId?: number;
    language?: string;
    status?: string;
    tag?: string;
  } | null>(null);
  const [searchQueryHandoff, setSearchQueryHandoff] = useState<string>('');
  const [discoverQueryHandoff, setDiscoverQueryHandoff] = useState<string>('');
  const [compareIdsHandoff, setCompareIdsHandoff] = useState<number[]>([]);

  const [syncingAll, setSyncingAll] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);

  const refreshAll = useCallback(async () => {
    try {
      const [repoRes, catRes, tagRes, projRes, setRes] = await Promise.all([
        api.listRepositories(),
        api.listCategories(),
        api.listTags(),
        api.listProjects(),
        api.getSettings(),
      ]);
      setRepositories(repoRes.repositories);
      setCategories(catRes.categories);
      setTags(tagRes.tags);
      setProjects(projRes.projects);
      setSettings(setRes.settings);
      setRateLimit(setRes.rateLimit);
    } catch (err) {
      console.error('Failed to load workspace data:', err);
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // Apply light/dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  // Handle bookmarklet quick-save parameter (?add=https://github.com/...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const addUrl = params.get('add');
    if (addUrl) {
      setAddInitialUrl(addUrl);
      setAddModalOpen(true);
      const cleanUrl = window.location.pathname;
      window.history.replaceState({}, '', cleanUrl);
    }
  }, []);

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    try {
      const res = await api.updateSettings(patch);
      setSettings(res.settings);
    } catch {
      // keep optimistic state
    }
  };

  const handleToggleTheme = () => {
    handleUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' });
  };

  const handleSyncAll = async () => {
    setSyncingAll(true);
    setSyncFeedback(null);
    try {
      const res = await api.syncAllRepositories();
      await refreshAll();
      setSyncFeedback(
        `${res.synced} repositório(s) sincronizado(s) com o GitHub.${
          res.errors.length > 0 ? ` Observações: ${res.errors[0]}` : ''
        }`
      );
    } catch (err: any) {
      setSyncFeedback(err.message);
    } finally {
      setSyncingAll(false);
    }
  };

  const handleRepoUpdated = (updated: Repository) => {
    setRepositories((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    if (selectedRepo?.id === updated.id) {
      setSelectedRepo(updated);
    }
    api.listCategories().then((r) => setCategories(r.categories)).catch(() => null);
    api.listTags().then((r) => setTags(r.tags)).catch(() => null);
  };

  const handleRepoAdded = (created: Repository) => {
    setRepositories((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
    api.listCategories().then((r) => setCategories(r.categories)).catch(() => null);
    api.listTags().then((r) => setTags(r.tags)).catch(() => null);
  };

  const handleRepoDeleted = (id: number) => {
    setRepositories((prev) => prev.filter((r) => r.id !== id));
    api.listProjects().then((r) => setProjects(r.projects)).catch(() => null);
    api.listCategories().then((r) => setCategories(r.categories)).catch(() => null);
  };

  const handleToggleFavorite = async (repo: Repository) => {
    try {
      const res = await api.updateRepository(repo.id, { favorite: !repo.favorite });
      handleRepoUpdated(res.repository);
    } catch {
      // ignore
    }
  };

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeView) || NAV_ITEMS[0];

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0E121A] sticky top-0 h-screen">
        <div className="h-14 px-5 flex items-center border-b border-slate-200 dark:border-slate-800/90">
          <button
            type="button"
            onClick={() => setActiveView('dashboard')}
            className="text-base font-bold font-display tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap"
          >
            RepoMind
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'repositories' && (
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      active ? 'opacity-80' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {repositories.length}
                  </span>
                )}
                {item.id === 'projects' && (
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      active ? 'opacity-80' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {projects.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800/90 flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400 truncate px-2">
            Biblioteca pessoal
          </span>
          <button
            type="button"
            onClick={handleToggleTheme}
            title={settings.theme === 'dark' ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
            className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            {settings.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-950/60 backdrop-blur-[2px] flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-64 bg-white dark:bg-[#0E121A] border-r border-slate-200 dark:border-slate-800 h-full flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="text-base font-bold font-display text-slate-900 dark:text-slate-100">
                RepoMind
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-0.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={handleToggleTheme}
                className="w-full flex items-center justify-center gap-2 py-2 text-xs font-medium border border-slate-200 dark:border-slate-800 rounded-lg text-slate-700 dark:text-slate-300"
              >
                {settings.theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                {settings.theme === 'dark' ? 'Tema claro' : 'Tema escuro'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Contextual Top Bar */}
        <header className="h-14 px-4 sm:px-6 lg:px-8 border-b border-slate-200 dark:border-slate-800/90 bg-white/90 dark:bg-[#0E121A]/90 backdrop-blur-sm sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              aria-label="Abrir menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
              <span className="hidden sm:inline">RepoMind</span>
              <span className="hidden sm:inline">/</span>
              <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                {activeNavMeta.label}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setAddInitialUrl('');
              setAddModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar repositório
          </button>
        </header>

        {/* Active Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1280px] w-full mx-auto">
          {bootLoading ? (
            <div className="py-24 text-center space-y-3">
              <Loader2 className="w-6 h-6 animate-spin text-blue-500 mx-auto" />
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Carregando sua biblioteca de repositórios...
              </p>
            </div>
          ) : (
            <>
              {activeView === 'dashboard' && (
                <DashboardView
                  repositories={repositories}
                  categories={categories}
                  widgets={settings.dashboard_widgets}
                  onUpdateWidgets={(next: DashboardWidgetsConfig) =>
                    handleUpdateSettings({ dashboard_widgets: next })
                  }
                  onSelectRepo={setSelectedRepo}
                  onRunSmartSearch={(q) => {
                    setSearchQueryHandoff(q);
                    setActiveView('search');
                  }}
                  onNavigate={(view, filter) => {
                    if (filter) setRepoFilterHandoff(filter);
                    setActiveView(view);
                  }}
                  onSyncAll={handleSyncAll}
                  syncingAll={syncingAll}
                />
              )}

              {activeView === 'repositories' && (
                <RepositoriesView
                  repositories={repositories}
                  categories={categories}
                  initialFilter={repoFilterHandoff}
                  onClearInitialFilter={() => setRepoFilterHandoff(null)}
                  onSelectRepo={setSelectedRepo}
                  onToggleFavorite={handleToggleFavorite}
                  onOpenAddModal={() => {
                    setAddInitialUrl('');
                    setAddModalOpen(true);
                  }}
                  onCompareSelected={(ids) => {
                    setCompareIdsHandoff(ids);
                    setActiveView('compare');
                  }}
                  onRepositoriesChanged={() =>
                    api.listRepositories().then((r) => setRepositories(r.repositories)).catch(() => null)
                  }
                />
              )}

              {activeView === 'search' && (
                <SmartSearchView
                  initialQuery={searchQueryHandoff}
                  onConsumeInitialQuery={() => setSearchQueryHandoff('')}
                  onSelectRepo={setSelectedRepo}
                  onSearchExternal={(q) => {
                    setDiscoverQueryHandoff(q);
                    setActiveView('discover');
                  }}
                  onCompareRepos={(ids) => {
                    setCompareIdsHandoff(ids);
                    setActiveView('compare');
                  }}
                />
              )}

              {activeView === 'architect' && (
                <ArchitectView
                  repositories={repositories}
                  onSelectRepo={setSelectedRepo}
                  onProjectCreated={() => {
                    api.listProjects().then((r) => setProjects(r.projects)).catch(() => null);
                  }}
                />
              )}

              {activeView === 'projects' && (
                <ProjectsView
                  projects={projects}
                  repositories={repositories}
                  onRefreshProjects={() => {
                    api.listProjects().then((r) => setProjects(r.projects)).catch(() => null);
                    api.listRepositories().then((r) => setRepositories(r.repositories)).catch(() => null);
                  }}
                  onSelectRepo={setSelectedRepo}
                  onCompareRepos={(ids) => {
                    setCompareIdsHandoff(ids);
                    setActiveView('compare');
                  }}
                />
              )}

              {activeView === 'compare' && (
                <CompareView
                  repositories={repositories}
                  initialRepoIds={compareIdsHandoff}
                  onConsumeInitialRepoIds={() => setCompareIdsHandoff([])}
                />
              )}

              {activeView === 'discover' && (
                <DiscoverView
                  initialQuery={discoverQueryHandoff}
                  onConsumeInitialQuery={() => setDiscoverQueryHandoff('')}
                  onRepoAdded={handleRepoAdded}
                />
              )}

              {activeView === 'taxonomy' && (
                <TaxonomyView
                  categories={categories}
                  tags={tags}
                  onRefresh={refreshAll}
                  onFilterByCategory={(categoryId) => {
                    setRepoFilterHandoff({ categoryId });
                    setActiveView('repositories');
                  }}
                  onFilterByTag={(tag) => {
                    setRepoFilterHandoff({ tag });
                    setActiveView('repositories');
                  }}
                />
              )}

              {activeView === 'import_export' && (
                <ImportExportView
                  repositories={repositories}
                  githubTokenActive={Boolean(settings.github_token_env_active)}
                  onLibraryChanged={refreshAll}
                />
              )}

              {activeView === 'settings' && (
                <SettingsView
                  settings={settings}
                  rateLimit={rateLimit}
                  onUpdateSettings={handleUpdateSettings}
                  onSyncAll={handleSyncAll}
                  syncingAll={syncingAll}
                  syncFeedback={syncFeedback}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Add Repository Modal */}
      <AddRepoModal
        open={addModalOpen}
        initialUrl={addInitialUrl}
        categories={categories}
        onClose={() => setAddModalOpen(false)}
        onAdded={handleRepoAdded}
        onOpenExisting={(repo) => setSelectedRepo(repo)}
      />

      {/* Repository Detail Drawer */}
      <RepoDetailDrawer
        repo={selectedRepo}
        categories={categories}
        projects={projects}
        onClose={() => setSelectedRepo(null)}
        onUpdated={handleRepoUpdated}
        onDeleted={handleRepoDeleted}
        onProjectsRefresh={() => {
          api.listProjects().then((r) => setProjects(r.projects)).catch(() => null);
        }}
      />
    </div>
  );
}
