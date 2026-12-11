import React, { useState } from 'react';
import { Moon, Sun, RefreshCw, Loader2, CheckCircle2 } from 'lucide-react';
import type { AppSettings, DashboardWidgetsConfig } from '../types';

interface SettingsViewProps {
  settings: AppSettings;
  rateLimit: { remaining: number | null; limit: number | null; resetAt: string | null };
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onSyncAll: () => Promise<void>;
  syncingAll: boolean;
  syncFeedback: string | null;
}

const WIDGET_NAMES: Record<keyof DashboardWidgetsConfig, string> = {
  kpis: 'Indicadores principais (totais e favoritos)',
  languageDist: 'Distribuição por linguagem de programação',
  categoryDist: 'Distribuição por categoria',
  recentAdded: 'Ferramentas adicionadas recentemente',
  recentUpdated: 'Projetos com atualizações recentes no GitHub',
  unmaintained: 'Alerta de repositórios sem manutenção aparente',
  awaitingAnalysis: 'Fila de repositórios aguardando análise',
};

export function SettingsView({
  settings,
  rateLimit,
  onUpdateSettings,
  onSyncAll,
  syncingAll,
  syncFeedback,
}: SettingsViewProps) {
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const savePatch = async (patch: Partial<AppSettings>) => {
    await onUpdateSettings(patch);
    setSavedMsg('Preferências salvas.');
    setTimeout(() => setSavedMsg(null), 2200);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Configurações</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Personalize aparência, sincronização automática com o GitHub e componentes do painel inicial.
          </p>
        </div>
        {savedMsg && (
          <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {savedMsg}
          </span>
        )}
      </div>

      {/* Theme */}
      <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Aparência</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Tema escuro como padrão para longas sessões de pesquisa técnica, com opção clara de alto contraste.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => savePatch({ theme: 'dark' })}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg border transition-colors ${
              settings.theme === 'dark'
                ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Moon className="w-4 h-4" />
            Tema escuro
          </button>
          <button
            type="button"
            onClick={() => savePatch({ theme: 'light' })}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg border transition-colors ${
              settings.theme === 'light'
                ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Sun className="w-4 h-4" />
            Tema claro
          </button>
        </div>
      </section>

      {/* GitHub Auto Sync */}
      <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Sincronização com a API do GitHub
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Atualiza estrelas, forks, releases, status de arquivamento e alterações de licença respeitando os limites da API.
            </p>
          </div>
          <button
            type="button"
            onClick={onSyncAll}
            disabled={syncingAll}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg whitespace-nowrap"
          >
            {syncingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            {syncingAll ? 'Sincronizando...' : 'Sincronizar agora'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1.5">
              Intervalo de atualização em segundo plano
            </label>
            <select
              value={settings.sync_interval_minutes}
              onChange={(e) => savePatch({ sync_interval_minutes: Number(e.target.value) })}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
            >
              <option value={0}>Desativado (apenas manual)</option>
              <option value={30}>A cada 30 minutos</option>
              <option value={60}>A cada 1 hora</option>
              <option value={360}>A cada 6 horas (recomendado)</option>
              <option value={1440}>Uma vez por dia</option>
            </select>
          </div>

          <div className="text-xs space-y-1">
            <div className="text-slate-500 dark:text-slate-400">Cota da API do GitHub</div>
            <div className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
              {rateLimit.remaining !== null && rateLimit.limit !== null
                ? `${rateLimit.remaining} / ${rateLimit.limit} requisições restantes`
                : settings.github_token_env_active
                ? 'Modo autenticado via variável de ambiente GITHUB_TOKEN'
                : 'Modo público (60 req/hora com cache de 10 min)'}
            </div>
            {rateLimit.resetAt && (
              <div className="text-slate-400 dark:text-slate-500">
                Renovação da janela: {new Date(rateLimit.resetAt).toLocaleTimeString('pt-BR')}
              </div>
            )}
          </div>
        </div>

        {syncFeedback && (
          <div className="text-xs text-emerald-600 dark:text-emerald-400">{syncFeedback}</div>
        )}
      </section>

      {/* Dashboard Customization */}
      <section className="bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Componentes do Dashboard
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Escolha quais painéis aparecem na tela inicial.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(Object.keys(WIDGET_NAMES) as Array<keyof DashboardWidgetsConfig>).map((key) => (
            <label
              key={key}
              className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer py-1"
            >
              <input
                type="checkbox"
                checked={settings.dashboard_widgets[key]}
                onChange={(e) =>
                  savePatch({
                    dashboard_widgets: {
                      ...settings.dashboard_widgets,
                      [key]: e.target.checked,
                    },
                  })
                }
                className="rounded border-slate-300 dark:border-slate-700 text-blue-600"
              />
              <span>{WIDGET_NAMES[key]}</span>
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}
