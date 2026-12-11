export type RepoStatus =
  | 'nao_analisado'
  | 'em_analise'
  | 'interessante'
  | 'em_teste'
  | 'aprovado'
  | 'descartado';

export const REPO_STATUS_LABELS: Record<RepoStatus, string> = {
  nao_analisado: 'Não analisado',
  em_analise: 'Em análise',
  interessante: 'Interessante',
  em_teste: 'Em teste',
  aprovado: 'Aprovado',
  descartado: 'Descartado',
};

export interface Category {
  id: number;
  name: string;
  parent_id: number | null;
  description: string;
  repo_count?: number;
  created_at: string;
}

export interface Tag {
  id: number;
  name: string;
  repo_count?: number;
  created_at: string;
}

export interface RepoDeepAnalysis {
  o_que_faz: string;
  problema_que_resolve: string;
  para_quem_indicada: string;
  principais_funcionalidades: string[];
  como_utilizar: string;
  requisitos_tecnicos: string[];
  uso_comercial_licenca: string;
  atividade_projeto: string;
  principais_limitacoes: string[];
  ferramentas_semelhantes_biblioteca: Array<{
    full_name: string;
    motivo: string;
  }>;
  fatos_confirmados: string[];
  sugestoes_ia: string[];
  gerado_em?: string;
}

export interface RepoEnrichment {
  ai_purpose: string;
  ai_summary: string;
  suggested_category: string;
  suggested_subcategory: string;
  suggested_tags: string[];
  matching_projects: Array<{ project_name: string; reason: string }>;
  similar_repos: Array<{ full_name: string; reason: string }>;
  suggested_integrations: Array<{ full_name: string; how: string }>;
}

export interface Repository {
  id: number;
  github_url: string;
  owner: string;
  name: string;
  full_name: string;
  description: string;
  homepage: string;
  language: string;
  languages: Record<string, number>;
  license_spdx: string;
  license_name: string;
  stars: number;
  forks: number;
  open_issues: number;
  archived: boolean;
  unavailable: boolean;
  default_branch: string;
  latest_release_tag: string;
  latest_release_date: string;
  github_updated_at: string;
  github_pushed_at: string;
  readme_content: string;
  topics: string[];
  status: RepoStatus;
  favorite: boolean;
  category_id: number | null;
  category_name?: string | null;
  subcategory: string;
  personal_notes: string;
  project_ideas: string;
  ai_summary: string;
  ai_purpose: string;
  ai_suggested_integrations: Array<{ full_name: string; how: string }>;
  ai_similar_repos: Array<{ full_name: string; reason: string }>;
  ai_analysis: RepoDeepAnalysis | null;
  ai_analyzed_at: string | null;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
  tags: string[];
  projects?: Array<{ id: number; name: string; role_note: string }>;
}

export interface ProjectRepoLink {
  repo_id: number;
  full_name: string;
  name: string;
  owner: string;
  github_url: string;
  description: string;
  language: string;
  license_spdx: string;
  stars: number;
  status: RepoStatus;
  category_name: string | null;
  role_note: string;
  added_at: string;
}

export interface Project {
  id: number;
  name: string;
  description: string;
  goal: string;
  status: string;
  created_at: string;
  updated_at: string;
  repositories: ProjectRepoLink[];
}

export interface SemanticSearchMatch {
  repo_id: number;
  full_name: string;
  relevance_label: 'Alta relevância' | 'Média relevância' | 'Complementar';
  why_relevant: string;
  role_in_intent: string;
  confirmed_evidence: string;
  ai_inference: string;
  repo?: Repository;
}

export interface SemanticSearchResult {
  query: string;
  intent_summary: string;
  matches: SemanticSearchMatch[];
  combination_strategy: string;
  missing_capabilities: string[];
}

export interface ArchitectRecommendation {
  repo_id: number;
  full_name: string;
  github_url: string;
  summary: string;
  role_in_project: string;
  integration_possibilities: string;
  advantages: string[];
  limitations: string[];
  technologies: string[];
  license_commercial_note: string;
  compatibility_level: 'Alta' | 'Média' | 'Requer adaptação';
  confirmed_facts: string;
  ai_suggestion: string;
}

export interface ArchitectResult {
  idea: string;
  project_title_suggestion: string;
  executive_overview: string;
  recommended_repositories: ArchitectRecommendation[];
  architecture_suggestion: {
    layers: Array<{ layer: string; tools: string[]; responsibility: string }>;
    data_flow: string;
  };
  compatibility_summary: string;
  gaps_in_library: string[];
  confirmed_vs_inferred_notice: string;
}

export interface ComparisonRow {
  criterion:
    | 'Objetivo'
    | 'Funcionalidades'
    | 'Linguagem'
    | 'Instalação'
    | 'Integrações'
    | 'Licença'
    | 'Comunidade'
    | 'Aplicações'
    | 'Limitações';
  values: Record<string, string>;
}

export interface ComparisonResult {
  scenario: string;
  repositories: Array<{ id: number; full_name: string; github_url: string }>;
  matrix: ComparisonRow[];
  recommendation: {
    winner_full_name: string;
    justification: string;
    when_to_choose_others: string;
  };
  confirmed_facts: string[];
  ai_assessments: string[];
}

export interface SavedAnalysis {
  id: number;
  type: 'search' | 'architect' | 'comparison';
  title: string;
  query: string;
  result: SemanticSearchResult | ArchitectResult | ComparisonResult;
  created_at: string;
}

export interface DashboardWidgetsConfig {
  kpis: boolean;
  recentAdded: boolean;
  recentUpdated: boolean;
  unmaintained: boolean;
  languageDist: boolean;
  categoryDist: boolean;
  awaitingAnalysis: boolean;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  sync_interval_minutes: number;
  dashboard_widgets: DashboardWidgetsConfig;
  github_token_env_active?: boolean;
}

export interface GitHubDiscoverItem {
  full_name: string;
  owner: string;
  name: string;
  github_url: string;
  description: string;
  language: string;
  license_spdx: string;
  stars: number;
  forks: number;
  updated_at: string;
  archived: boolean;
  topics: string[];
  already_in_library: boolean;
}

export type NavView =
  | 'dashboard'
  | 'repositories'
  | 'search'
  | 'architect'
  | 'projects'
  | 'compare'
  | 'discover'
  | 'taxonomy'
  | 'import_export'
  | 'settings';
