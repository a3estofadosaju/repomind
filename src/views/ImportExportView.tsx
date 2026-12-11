import React, { useState } from 'react';
import {
  Upload,
  Download,
  Loader2,
  Star,
  Check,
  Bookmark,
  Copy,
  FileJson,
  FileSpreadsheet,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { api, formatCompactNumber } from '../lib/api';
import { downloadCsv, downloadJson } from '../lib/pdf';
import type { GitHubDiscoverItem, Repository } from '../types';

interface ImportExportViewProps {
  repositories: Repository[];
  githubTokenActive?: boolean;
  onLibraryChanged: () => void;
}

export function ImportExportView({
  repositories,
  githubTokenActive = false,
  onLibraryChanged,
}: ImportExportViewProps) {
  // Bulk URL paste
  const [urlsText, setUrlsText] = useState('');
  const [bulkAutoEnrich, setBulkAutoEnrich] = useState(false);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkResults, setBulkResults] = useState<
    Array<{ url: string; status: 'added' | 'duplicate' | 'error'; full_name?: string; message?: string }>
  >([]);

  // GitHub Starred import
  const [ghUsername, setGhUsername] = useState('');
  const [starredLoading, setStarredLoading] = useState(false);
  const [starredItems, setStarredItems] = useState<GitHubDiscoverItem[]>([]);
  const [selectedStarUrls, setSelectedStarUrls] = useState<string[]>([]);
  const [importingStars, setImportingStars] = useState(false);
  const [starredFeedback, setStarredFeedback] = useState<string | null>(null);
  const [syncingTokenStars, setSyncingTokenStars] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resettingDb, setResettingDb] = useState(false);

  // Backup / Restore
  const [restoreFeedback, setRestoreFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const bookmarkletCode = `javascript:(function(){var u=window.location.href;window.open('${origin}/?add='+encodeURIComponent(u),'_blank');})();`;

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const urls = urlsText
      .split(/[\n,\s]+/)
      .map((s) => s.trim())
      .filter((s) => s.includes('github.com/') || /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(s));
    if (urls.length === 0) {
      setError('Cole pelo menos um link válido do GitHub (um por linha).');
      return;
    }

    setBulkLoading(true);
    setError(null);
    setBulkResults([]);
    try {
      const res = await api.bulkAddRepositories(urls, bulkAutoEnrich);
      setBulkResults(res.results);
      onLibraryChanged();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBulkLoading(false);
    }
  };

  const handleFetchStarred = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ghUsername.trim()) return;
    setStarredLoading(true);
    setError(null);
    setStarredFeedback(null);
    try {
      const res = await api.fetchStarredGitHub(ghUsername.trim());
      setStarredItems(res.items);
      setSelectedStarUrls(
        res.items.filter((i) => !i.already_in_library).slice(0, 10).map((i) => i.github_url)
      );
    } catch (err: any) {
      setError(err.message);
    } finally {
      setStarredLoading(false);
    }
  };

  const handleImportSelectedStars = async () => {
    if (selectedStarUrls.length === 0) return;
    setImportingStars(true);
    setError(null);
    try {
      const res = await api.bulkAddRepositories(selectedStarUrls, false);
      const added = res.results.filter((r) => r.status === 'added').length;
      const dupes = res.results.filter((r) => r.status === 'duplicate').length;
      setStarredFeedback(`${added} repositório(s) importado(s) · ${dupes} já existente(s).`);
      setStarredItems((prev) =>
        prev.map((item) =>
          selectedStarUrls.includes(item.github_url) ? { ...item, already_in_library: true } : item
        )
      );
      setSelectedStarUrls([]);
      onLibraryChanged();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setImportingStars(false);
    }
  };

  const handleImportAllMyStars = async (resetFirst = false) => {
    setSyncingTokenStars(true);
    setError(null);
    setStarredFeedback(null);
    try {
      const res = await api.importMyStars({
        username: ghUsername.trim() || undefined,
        resetFirst,
      });
      setStarredFeedback(
        `Sincronização concluída${res.login ? ` (@${res.login})` : ''}: ${res.added} repositório(s) importado(s) de ${res.totalFound} com estrela (${res.skipped} já existente(s)).`
      );
      onLibraryChanged();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSyncingTokenStars(false);
    }
  };

  const handleResetDatabase = async () => {
    setResettingDb(true);
    setError(null);
    try {
      await api.resetDatabase();
      setConfirmReset(false);
      setRestoreFeedback('Banco SQLite zerado com sucesso.');
      onLibraryChanged();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setResettingDb(false);
    }
  };

  const handleExportFullBackup = async () => {
    try {
      const backup = await api.exportBackup();
      const dateStamp = new Date().toISOString().slice(0, 10);
      downloadJson(`repomind-backup-completo-${dateStamp}.json`, backup);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setRestoreFeedback(null);

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await api.restoreBackup(parsed);
      setRestoreFeedback(
        `Backup restaurado sem duplicações: ${res.summary.addedRepos} repositório(s) novo(s), ${res.summary.skippedRepos} ignorado(s) por já existirem, ${res.summary.addedCategories} categoria(s) e ${res.summary.addedProjects} projeto(s).`
      );
      onLibraryChanged();
    } catch (err: any) {
      setError(err.message || 'Arquivo JSON de backup inválido.');
    } finally {
      e.target.value = '';
    }
  };

  const handleCopyBookmarklet = async () => {
    await navigator.clipboard.writeText(bookmarkletCode).catch(() => null);
    setCopiedBookmarklet(true);
    setTimeout(() => setCopiedBookmarklet(false), 2500);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Importar e Exportar
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Cadastre vários links de uma vez, importe seus favoritos do GitHub, realize backups completos sem duplicação ou configure o atalho de captura rápida.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Bulk URL Paste */}
      <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Importação em lote por lista de links
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Cole uma lista de URLs do GitHub (um por linha). Duplicados são detectados e ignorados automaticamente.
          </p>
        </div>

        <form onSubmit={handleBulkImport} className="space-y-3">
          <textarea
            rows={5}
            value={urlsText}
            onChange={(e) => setUrlsText(e.target.value)}
            placeholder={`https://github.com/vercel/ai\nhttps://github.com/pydantic/pydantic-ai\nhttps://github.com/modelcontextprotocol/servers`}
            className="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 resize-y"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkAutoEnrich}
                onChange={(e) => setBulkAutoEnrich(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700 text-blue-600"
              />
              Classificar cada link automaticamente com IA (mais lento para listas grandes)
            </label>
            <button
              type="submit"
              disabled={bulkLoading || !urlsText.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg whitespace-nowrap"
            >
              {bulkLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              {bulkLoading ? 'Importando lote...' : 'Importar links'}
            </button>
          </div>
        </form>

        {bulkResults.length > 0 && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800/80 text-xs">
            {bulkResults.map((r, i) => (
              <div key={i} className="py-2 flex items-center justify-between gap-3">
                <span className="font-mono text-slate-800 dark:text-slate-200 truncate">
                  {r.full_name || r.url}
                </span>
                <span
                  className={
                    r.status === 'added'
                      ? 'text-emerald-600 dark:text-emerald-400 font-medium shrink-0'
                      : r.status === 'duplicate'
                      ? 'text-amber-600 dark:text-amber-400 shrink-0'
                      : 'text-rose-600 dark:text-rose-400 shrink-0'
                  }
                >
                  {r.status === 'added'
                    ? 'Importado'
                    : r.status === 'duplicate'
                    ? 'Já cadastrado'
                    : r.message || 'Erro'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Import Starred Repositories from GitHub */}
      <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Importar repositórios com estrela (Stars) da sua conta GitHub
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {githubTokenActive
                ? 'Token GITHUB_TOKEN ativo no servidor. Importe todos os seus Stars em um clique ou informe outro usuário público.'
                : 'Informe seu usuário do GitHub para carregar seus repositórios públicos marcados com estrela e selecionar quais deseja importar.'}
            </p>
          </div>
          {githubTokenActive && (
            <button
              type="button"
              onClick={() => handleImportAllMyStars(false)}
              disabled={syncingTokenStars}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg whitespace-nowrap shrink-0"
            >
              {syncingTokenStars ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Star className="w-3.5 h-3.5" />
              )}
              {syncingTokenStars ? 'Importando Stars...' : 'Importar todos os meus Stars'}
            </button>
          )}
        </div>

        <form onSubmit={handleFetchStarred} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={ghUsername}
            onChange={(e) => setGhUsername(e.target.value)}
            placeholder={
              githubTokenActive
                ? 'Opcional: outro usuário do GitHub (vazio usa sua conta do token)'
                : 'Nome de usuário do GitHub (ex: andersondev)'
            }
            className="flex-1 px-3.5 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={starredLoading || (!ghUsername.trim() && !githubTokenActive)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 rounded-lg whitespace-nowrap"
          >
            {starredLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Star className="w-3.5 h-3.5" />}
            Listar estrelas
          </button>
        </form>

        {starredFeedback && (
          <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
            {starredFeedback}
          </div>
        )}

        {starredItems.length > 0 && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                {starredItems.length} repositórios carregados · {selectedStarUrls.length} selecionado(s)
              </span>
              <button
                type="button"
                onClick={handleImportSelectedStars}
                disabled={importingStars || selectedStarUrls.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg whitespace-nowrap"
              >
                {importingStars && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Importar selecionados ({selectedStarUrls.length})
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {starredItems.map((item) => {
                const checked = selectedStarUrls.includes(item.github_url);
                return (
                  <label
                    key={item.full_name}
                    className="p-3 flex items-start justify-between gap-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/30 cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        disabled={item.already_in_library}
                        checked={checked}
                        onChange={() =>
                          setSelectedStarUrls((prev) =>
                            prev.includes(item.github_url)
                              ? prev.filter((u) => u !== item.github_url)
                              : [...prev, item.github_url]
                          )
                        }
                        className="mt-0.5 rounded border-slate-300 dark:border-slate-700 text-blue-600"
                      />
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {item.full_name}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {item.description || 'Sem descrição'}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {item.already_in_library ? (
                        <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                          <Check className="w-3 h-3" /> Salvo
                        </span>
                      ) : (
                        <span>{formatCompactNumber(item.stars)} ★</span>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Export & Backup / Restore */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Exportar biblioteca e backup completo
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Exporte seus {repositories.length} repositórios em CSV/JSON ou gere um backup completo com categorias, etiquetas, notas, projetos e análises.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() =>
                downloadCsv(`repomind-biblioteca-${new Date().toISOString().slice(0, 10)}.csv`, repositories)
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-800 dark:text-slate-200 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Exportar CSV
            </button>
            <button
              type="button"
              onClick={() =>
                downloadJson(
                  `repomind-repositorios-${new Date().toISOString().slice(0, 10)}.json`,
                  repositories
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-800 dark:text-slate-200 whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5" />
              Exportar JSON
            </button>
            <button
              type="button"
              onClick={handleExportFullBackup}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Backup completo (.json)
            </button>
          </div>
        </section>

        <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Restaurar backup sem duplicações
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Carregue um arquivo de backup gerado pelo RepoMind. Repositórios, categorias e projetos já existentes são preservados sem duplicar.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-800 dark:text-slate-200 cursor-pointer">
            <RotateCcw className="w-3.5 h-3.5" />
            Selecionar arquivo de backup (.json)
            <input type="file" accept="application/json,.json" onChange={handleRestoreFile} className="hidden" />
          </label>
          {restoreFeedback && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 leading-relaxed">{restoreFeedback}</p>
          )}
        </section>
      </div>

      {/* Quick-save Bookmarklet */}
      <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2">
          <Bookmark className="w-4 h-4 text-blue-500" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Atalho rápido do navegador (Bookmarklet)
          </h2>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Arraste o botão abaixo para a barra de favoritos do seu navegador ou copie o código. Quando estiver navegando em qualquer repositório do GitHub, basta clicar no favorito para abrir o RepoMind com o link pronto para salvar.
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <a
            href={bookmarkletCode}
            onClick={(e) => e.preventDefault()}
            draggable
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg cursor-grab active:cursor-grabbing whitespace-nowrap"
          >
            <Bookmark className="w-3.5 h-3.5" />
            Salvar no RepoMind
          </a>
          <button
            type="button"
            onClick={handleCopyBookmarklet}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-700 dark:text-slate-300 whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            {copiedBookmarklet ? 'Código copiado' : 'Copiar código do bookmarklet'}
          </button>
        </div>
      </section>

      {/* Reset Local SQLite Database */}
      <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Zerar banco de dados local (SQLite)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Remove todos os repositórios, categorias, etiquetas, projetos e análises salvas para começar do zero.
          </p>
        </div>
        {confirmReset ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetDatabase}
              disabled={resettingDb}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white rounded-lg whitespace-nowrap"
            >
              {resettingDb && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Confirmar exclusão total
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="px-3 py-2 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Cancelar
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 rounded-lg whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Zerar banco de dados
          </button>
        )}
      </section>
    </div>
  );
}
