import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'repomind.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      parent_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
      description TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tags (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS repositories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      github_url TEXT NOT NULL,
      owner TEXT NOT NULL,
      name TEXT NOT NULL,
      full_name TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '',
      homepage TEXT DEFAULT '',
      language TEXT DEFAULT '',
      languages_json TEXT DEFAULT '{}',
      license_spdx TEXT DEFAULT '',
      license_name TEXT DEFAULT '',
      stars INTEGER DEFAULT 0,
      forks INTEGER DEFAULT 0,
      open_issues INTEGER DEFAULT 0,
      archived INTEGER DEFAULT 0,
      unavailable INTEGER DEFAULT 0,
      default_branch TEXT DEFAULT 'main',
      latest_release_tag TEXT DEFAULT '',
      latest_release_date TEXT DEFAULT '',
      github_updated_at TEXT DEFAULT '',
      github_pushed_at TEXT DEFAULT '',
      readme_content TEXT DEFAULT '',
      topics_json TEXT DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'nao_analisado',
      favorite INTEGER NOT NULL DEFAULT 0,
      category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
      subcategory TEXT DEFAULT '',
      personal_notes TEXT DEFAULT '',
      project_ideas TEXT DEFAULT '',
      ai_summary TEXT DEFAULT '',
      ai_purpose TEXT DEFAULT '',
      ai_suggested_integrations_json TEXT DEFAULT '[]',
      ai_similar_repos_json TEXT DEFAULT '[]',
      ai_analysis_json TEXT DEFAULT NULL,
      ai_analyzed_at TEXT DEFAULT NULL,
      last_synced_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS repository_tags (
      repo_id INTEGER NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
      tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
      PRIMARY KEY (repo_id, tag_id)
    );

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '',
      goal TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Planejamento',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS project_repositories (
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      repo_id INTEGER NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
      role_note TEXT DEFAULT '',
      added_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (project_id, repo_id)
    );

    CREATE TABLE IF NOT EXISTS saved_analyses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      query TEXT NOT NULL,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Ensure default settings
  const defaultSettings: Record<string, unknown> = {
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

  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [key, val] of Object.entries(defaultSettings)) {
    insertSetting.run(key, JSON.stringify(val));
  }
}

export function resetDatabase() {
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM project_repositories').run();
    db.prepare('DELETE FROM repository_tags').run();
    db.prepare('DELETE FROM repositories').run();
    db.prepare('DELETE FROM projects').run();
    db.prepare('DELETE FROM tags').run();
    db.prepare('DELETE FROM categories').run();
    db.prepare('DELETE FROM saved_analyses').run();
    db.prepare(
      "DELETE FROM sqlite_sequence WHERE name IN ('repositories', 'projects', 'tags', 'categories', 'saved_analyses')"
    ).run();
  });
  tx();
}

function seedInitialLibrary() {
  const categoriesSeed = [
    { name: 'Agentes de IA', description: 'Frameworks e agentes autônomos de programação, navegação e orquestração.' },
    { name: 'Comunicação e Atendimento', description: 'Integrações de WhatsApp, plataformas omnichannel e APIs de mensageria.' },
    { name: 'Automação e Workflows', description: 'Orquestradores visuais, webhooks e automação de processos de negócio.' },
    { name: 'Dados e Memória', description: 'Bancos vetoriais, memória conversacional e recuperação semântica (RAG).' },
    { name: 'Infraestrutura e Sandbox', description: 'Execução isolada de código, autenticação e fundações para aplicações.' },
    { name: 'Observabilidade e Interfaces', description: 'Monitoramento de LLMs, tracing e interfaces web para chat e agentes.' },
  ];

  const insertCat = db.prepare('INSERT OR IGNORE INTO categories (name, description) VALUES (?, ?)');
  for (const c of categoriesSeed) {
    insertCat.run(c.name, c.description);
  }

  const getCatId = (name: string): number | null => {
    const row = db.prepare('SELECT id FROM categories WHERE name = ?').get(name) as { id: number } | undefined;
    return row ? row.id : null;
  };

  const insertTag = db.prepare('INSERT OR IGNORE INTO tags (name) VALUES (?)');
  const getTagId = (name: string): number => {
    insertTag.run(name);
    const row = db.prepare('SELECT id FROM tags WHERE name = ?').get(name) as { id: number };
    return row.id;
  };

  const linkTag = db.prepare('INSERT OR IGNORE INTO repository_tags (repo_id, tag_id) VALUES (?, ?)');

  const seedRepos = [
    {
      github_url: 'https://github.com/All-Hands-AI/OpenHands',
      owner: 'All-Hands-AI',
      name: 'OpenHands',
      full_name: 'All-Hands-AI/OpenHands',
      description: 'OpenHands: Code Less, Make More — plataforma open source de agentes autônomos de engenharia de software com execução em sandbox.',
      homepage: 'https://docs.all-hands.dev',
      language: 'Python',
      languages_json: JSON.stringify({ Python: 78, TypeScript: 20, Shell: 2 }),
      license_spdx: 'MIT',
      license_name: 'MIT License',
      stars: 52400,
      forks: 5800,
      open_issues: 410,
      archived: 0,
      default_branch: 'main',
      latest_release_tag: '0.32.0',
      latest_release_date: '2026-10-15T14:20:00Z',
      github_updated_at: '2026-11-16T18:30:00Z',
      github_pushed_at: '2026-11-17T09:10:00Z',
      topics_json: JSON.stringify(['ai-agents', 'coding-agent', 'software-engineering', 'llm', 'autonomous-agents']),
      status: 'aprovado',
      favorite: 1,
      category: 'Agentes de IA',
      subcategory: 'Agentes de Programação',
      personal_notes: 'Excelente arquitetura baseada em eventos com runtime Docker isolado. Bom para tarefas longas de engenharia de software.',
      project_ideas: 'Usar como motor de agentes autônomos para resolver issues e abrir PRs em repositórios internos.',
      ai_purpose: 'Plataforma completa para agentes autônomos de engenharia de software que escrevem, executam comandos e corrigem código.',
      ai_summary: 'Permite delegar tarefas completas de desenvolvimento (edição, terminal, navegador) para agentes controlados por LLMs dentro de containers isolados.',
      readme_content: '# OpenHands\n\nOpenHands (anteriormente OpenDevin) é uma plataforma para agentes autônomos de desenvolvimento de software capazes de modificar código, rodar comandos no terminal, navegar na web e chamar APIs.\n\n## Principais Recursos\n- Execução isolada em sandbox Docker\n- Arquitetura orientada a eventos com delegação multiagente\n- Suporte a diversos provedores de LLM\n- Interface web e modo headless via CLI/API',
      tags: ['agentes-codigo', 'engenharia-ia', 'sandbox', 'multiagente', 'python'],
    },
    {
      github_url: 'https://github.com/Aider-AI/aider',
      owner: 'Aider-AI',
      name: 'aider',
      full_name: 'Aider-AI/aider',
      description: 'Aider is AI pair programming in your terminal — edição assistida por LLM integrada diretamente ao Git.',
      homepage: 'https://aider.chat',
      language: 'Python',
      languages_json: JSON.stringify({ Python: 95, JavaScript: 5 }),
      license_spdx: 'Apache-2.0',
      license_name: 'Apache License 2.0',
      stars: 31200,
      forks: 2890,
      open_issues: 320,
      archived: 0,
      default_branch: 'main',
      latest_release_tag: 'v0.82.0',
      latest_release_date: '2026-11-01T12:00:00Z',
      github_updated_at: '2026-11-18T10:15:00Z',
      github_pushed_at: '2026-11-18T08:40:00Z',
      topics_json: JSON.stringify(['ai', 'pair-programming', 'git', 'cli', 'coding-assistant']),
      status: 'aprovado',
      favorite: 1,
      category: 'Agentes de IA',
      subcategory: 'Agentes de Programação',
      personal_notes: 'Mapa de repositório via tree-sitter é muito eficiente para manter contexto enxuto. Commits automáticos bem estruturados.',
      project_ideas: 'Referência de design para geração de repo-map e aplicação confiável de diffs em arquivos grandes.',
      ai_purpose: 'Assistente de programação em linha de comando integrado ao Git para editar múltiplos arquivos com LLMs.',
      ai_summary: 'Constrói um mapa estrutural do código usando tree-sitter, aplica edições limpas e cria commits Git automaticamente após linting/testes.',
      readme_content: '# Aider\n\nAider permite programar em par com LLMs diretamente no terminal, trabalhando sobre repositórios Git locais.\n\n## Destaques\n- Mapeamento completo de codebase com tree-sitter\n- Commits automáticos com mensagens descritivas\n- Execução automática de linters e suítes de testes\n- Compatível com dezenas de linguagens de programação',
      tags: ['agentes-codigo', 'cli', 'git', 'pair-programming', 'python'],
    },
    {
      github_url: 'https://github.com/cline/cline',
      owner: 'cline',
      name: 'cline',
      full_name: 'cline/cline',
      description: 'Autonomous coding agent right in your IDE, capable of creating/editing files, running commands, using the browser, and MCP.',
      homepage: 'https://cline.bot',
      language: 'TypeScript',
      languages_json: JSON.stringify({ TypeScript: 92, CSS: 5, HTML: 3 }),
      license_spdx: 'Apache-2.0',
      license_name: 'Apache License 2.0',
      stars: 41800,
      forks: 4320,
      open_issues: 510,
      archived: 0,
      default_branch: 'main',
      latest_release_tag: 'v3.14.0',
      latest_release_date: '2026-11-10T16:40:00Z',
      github_updated_at: '2026-11-18T19:00:00Z',
      github_pushed_at: '2026-11-18T17:20:00Z',
      topics_json: JSON.stringify(['vscode', 'coding-agent', 'mcp', 'typescript', 'autonomous']),
      status: 'em_teste',
      favorite: 1,
      category: 'Agentes de IA',
      subcategory: 'Agentes de Programação',
      personal_notes: 'Excelente UX de aprovação passo a passo (human-in-the-loop) e suporte nativo ao protocolo MCP.',
      project_ideas: 'Estudar padrão de ferramentas MCP e fluxo Plan/Act para agentes corporativos.',
      ai_purpose: 'Agente autônomo de programação integrado à IDE com suporte a ferramentas MCP, terminal e navegador.',
      ai_summary: 'Opera dentro do VS Code com controle humano sobre cada ação (edição, comandos shell, inspeção web) e extensibilidade via Model Context Protocol.',
      readme_content: '# Cline\n\nAgente de programação autônomo dentro da IDE capaz de planejar tarefas, criar/editar arquivos, executar comandos e inspecionar aplicações no navegador.\n\n## Capacidades\n- Modos Plan & Act separados\n- Extensível via Model Context Protocol (MCP)\n- Controle granular de permissões e custos de tokens',
      tags: ['agentes-codigo', 'ide', 'mcp', 'typescript', 'automacao-dev'],
    },
    {
      github_url: 'https://github.com/e2b-dev/e2b',
      owner: 'e2b-dev',
      name: 'e2b',
      full_name: 'e2b-dev/e2b',
      description: 'Open-source, secure environment with real-world tools for enterprise-grade AI agents (Firecracker microVMs).',
      homepage: 'https://e2b.dev',
      language: 'TypeScript',
      languages_json: JSON.stringify({ TypeScript: 54, Go: 30, Python: 16 }),
      license_spdx: 'Apache-2.0',
      license_name: 'Apache License 2.0',
      stars: 9200,
      forks: 640,
      open_issues: 95,
      archived: 0,
      default_branch: 'main',
      latest_release_tag: 'v1.4.2',
      latest_release_date: '2026-10-28T11:00:00Z',
      github_updated_at: '2026-11-15T14:22:00Z',
      github_pushed_at: '2026-11-14T21:10:00Z',
      topics_json: JSON.stringify(['sandbox', 'code-interpreter', 'ai-agents', 'microvm', 'firecracker']),
      status: 'aprovado',
      favorite: 1,
      category: 'Infraestrutura e Sandbox',
      subcategory: 'Execução Segura de Código',
      personal_notes: 'MicroVMs sobem em menos de 200ms. Ideal para agentes que precisam rodar Python/Node gerado dinamicamente sem risco ao servidor.',
      project_ideas: 'Combinar com LangGraph ou OpenHands para criar um agente que escreve, executa testes e valida código com segurança.',
      ai_purpose: 'Ambiente isolado de execução segura de código em microVMs criado especificamente para agentes de IA.',
      ai_summary: 'Fornece sandboxes em nuvem ou self-hosted com SDKs em Python e TypeScript para agentes executarem código, shell e manipulação de arquivos sem expor o host.',
      readme_content: '# E2B — Code Interpreting & Sandboxes for AI Agents\n\nE2B oferece sandboxes seguros baseados em microVMs Firecracker para agentes de IA executarem código arbitrário em ambientes isolados.\n\n## Uso típico\n- Code Interpreter para análise de dados e gráficos\n- Execução de testes gerados por agentes de programação\n- Ambientes efêmeros com filesystem persistente por sessão',
      tags: ['sandbox', 'execucao-codigo', 'seguranca', 'typescript', 'python'],
    },
    {
      github_url: 'https://github.com/langchain-ai/langgraph',
      owner: 'langchain-ai',
      name: 'langgraph',
      full_name: 'langchain-ai/langgraph',
      description: 'Build resilient language agents as graphs — orquestração stateful de múltiplos agentes com checkpoints e human-in-the-loop.',
      homepage: 'https://langchain-ai.github.io/langgraph',
      language: 'Python',
      languages_json: JSON.stringify({ Python: 98, Shell: 2 }),
      license_spdx: 'MIT',
      license_name: 'MIT License',
      stars: 14800,
      forks: 2350,
      open_issues: 210,
      archived: 0,
      default_branch: 'main',
      latest_release_tag: '0.3.18',
      latest_release_date: '2026-11-08T19:00:00Z',
      github_updated_at: '2026-11-18T11:30:00Z',
      github_pushed_at: '2026-11-18T09:05:00Z',
      topics_json: JSON.stringify(['agents', 'multi-agent', 'state-machine', 'llm', 'orchestration']),
      status: 'aprovado',
      favorite: 1,
      category: 'Agentes de IA',
      subcategory: 'Orquestração de Agentes',
      personal_notes: 'Controle explícito de estado e ciclos. Muito melhor que cadeias lineares para atendimento com transbordo humano e agentes de código.',
      project_ideas: 'Orquestrador central para plataforma de agentes de atendimento omnichannel e agentes de desenvolvimento.',
      ai_purpose: 'Framework de baixo nível para construir fluxos cíclicos e multiagentes com estado persistente.',
      ai_summary: 'Modela agentes como grafos de estados com persistência de checkpoints, retomada após aprovação humana e coordenação de múltiplos especialistas.',
      readme_content: '# LangGraph\n\nFramework para criação de aplicações multiagente com estado usando grafos.\n\n## Benefícios\n- Ciclos e ramificações determinísticas + agênticas\n- Persistência automática de estado (checkpoints)\n- Suporte nativo a interrupção para aprovação humana (human-in-the-loop)\n- Streaming granular por nó do grafo',
      tags: ['framework-agentes', 'multiagente', 'orquestracao', 'python', 'llm'],
    },
    {
      github_url: 'https://github.com/EvolutionAPI/evolution-api',
      owner: 'EvolutionAPI',
      name: 'evolution-api',
      full_name: 'EvolutionAPI/evolution-api',
      description: 'API open source de integração com WhatsApp (Baileys e Cloud API oficial) com webhooks, RabbitMQ, Chatwoot e Typebot.',
      homepage: 'https://doc.evolution-api.com',
      language: 'TypeScript',
      languages_json: JSON.stringify({ TypeScript: 94, JavaScript: 4, Dockerfile: 2 }),
      license_spdx: 'Apache-2.0',
      license_name: 'Apache License 2.0',
      stars: 4600,
      forks: 1950,
      open_issues: 185,
      archived: 0,
      default_branch: 'main',
      latest_release_tag: 'v2.2.3',
      latest_release_date: '2026-10-20T15:00:00Z',
      github_updated_at: '2026-11-17T20:10:00Z',
      github_pushed_at: '2026-11-16T18:00:00Z',
      topics_json: JSON.stringify(['whatsapp', 'whatsapp-api', 'chatwoot', 'chatbot', 'webhooks']),
      status: 'aprovado',
      favorite: 1,
      category: 'Comunicação e Atendimento',
      subcategory: 'WhatsApp',
      personal_notes: 'Padrão de facto no Brasil para integrar WhatsApp com n8n, Chatwoot e agentes de IA. Suporta API oficial da Meta e multi-instância.',
      project_ideas: 'Gateway de WhatsApp para plataforma de atendimento inteligente voltada a PMEs.',
      ai_purpose: 'Gateway REST e WebSocket para automação e integração do WhatsApp com sistemas de atendimento e IA.',
      ai_summary: 'Conecta múltiplas contas WhatsApp via Cloud API oficial ou Baileys, emitindo webhooks estruturados e integrando nativamente com Chatwoot e filas.',
      readme_content: '# Evolution API\n\nAPI open source focada em WhatsApp com suporte a múltiplas instâncias, envio de mídia, áudios, botões e integração nativa com Chatwoot, RabbitMQ e Webhooks.\n\n## Integrações nativas\n- Chatwoot (sincronização de conversas)\n- Webhooks HTTP e WebSocket\n- Filas via RabbitMQ / SQS\n- Suporte à WhatsApp Business Cloud API oficial',
      tags: ['whatsapp', 'atendimento', 'webhooks', 'mensageria', 'typescript'],
    },
    {
      github_url: 'https://github.com/chatwoot/chatwoot',
      owner: 'chatwoot',
      name: 'chatwoot',
      full_name: 'chatwoot/chatwoot',
      description: 'Open-source live-chat, email support, omni-channel desk. An alternative to Intercom, Zendesk, Salesforce Service Cloud.',
      homepage: 'https://www.chatwoot.com',
      language: 'Ruby',
      languages_json: JSON.stringify({ Ruby: 52, Vue: 38, JavaScript: 8, SCSS: 2 }),
      license_spdx: 'MIT',
      license_name: 'MIT License',
      stars: 23400,
      forks: 4120,
      open_issues: 640,
      archived: 0,
      default_branch: 'develop',
      latest_release_tag: 'v3.16.0',
      latest_release_date: '2026-11-05T10:30:00Z',
      github_updated_at: '2026-11-18T14:50:00Z',
      github_pushed_at: '2026-11-18T14:12:00Z',
      topics_json: JSON.stringify(['omnichannel', 'customer-support', 'live-chat', 'helpdesk', 'whatsapp']),
      status: 'interessante',
      favorite: 1,
      category: 'Comunicação e Atendimento',
      subcategory: 'Omnichannel',
      personal_notes: 'Permite transbordo suave entre agente de IA (Agent Bots API) e atendente humano. Muito maduro para PMEs.',
      project_ideas: 'Painel de atendimento omnichannel conectado à Evolution API e agentes LangGraph.',
      ai_purpose: 'Central de atendimento omnichannel open source com caixas de entrada unificadas e API de Agent Bots.',
      ai_summary: 'Centraliza WhatsApp, Instagram, e-mail e chat web em uma interface única com suporte a bots de IA e transferência para operadores humanos.',
      readme_content: '# Chatwoot\n\nPlataforma de atendimento ao cliente omnichannel self-hosted.\n\n## Recursos principais\n- Canais: WhatsApp, chat web, e-mail, Instagram, Telegram e API customizada\n- Agent Bots para delegar triagem a agentes de IA antes do humano\n- Etiquetas, macros, relatórios de SLA e multi-atendentes',
      tags: ['omnichannel', 'atendimento', 'crm', 'whatsapp', 'self-hosted'],
    },
    {
      github_url: 'https://github.com/n8n-io/n8n',
      owner: 'n8n-io',
      name: 'n8n',
      full_name: 'n8n-io/n8n',
      description: 'Fair-code workflow automation platform with native AI capabilities — combine visual building with custom code and 400+ integrations.',
      homepage: 'https://n8n.io',
      language: 'TypeScript',
      languages_json: JSON.stringify({ TypeScript: 91, Vue: 7, SCSS: 2 }),
      license_spdx: 'Sustainable-Use-License',
      license_name: 'Sustainable Use License (Fair-code)',
      stars: 72500,
      forks: 18900,
      open_issues: 580,
      archived: 0,
      default_branch: 'master',
      latest_release_tag: 'n8n@1.84.0',
      latest_release_date: '2026-11-12T09:00:00Z',
      github_updated_at: '2026-11-18T22:00:00Z',
      github_pushed_at: '2026-11-18T21:45:00Z',
      topics_json: JSON.stringify(['workflow-automation', 'ai-agents', 'low-code', 'integrations', 'webhooks']),
      status: 'aprovado',
      favorite: 1,
      category: 'Automação e Workflows',
      subcategory: 'Orquestração Visual',
      personal_notes: 'Atenção à licença Sustainable Use para uso comercial como SaaS multi-tenant (uso interno/agência tem regras específicas).',
      project_ideas: 'Orquestrar webhooks de WhatsApp, agendamentos, CRM e gatilhos de notificação para clientes PME.',
      ai_purpose: 'Plataforma de automação de fluxos de trabalho com nós de IA, webhooks e centenas de conectores.',
      ai_summary: 'Conecta APIs, bancos de dados, WhatsApp e agentes de IA em fluxos visuais com suporte a código JavaScript/Python customizado.',
      readme_content: '# n8n\n\nPlataforma de automação de workflows com capacidades nativas de IA e mais de 400 integrações.\n\n## Atenção de Licença\nDistribuído sob Sustainable Use License (fair-code). Uso interno gratuito; revenda como plataforma hospedada requer licença comercial.',
      tags: ['automacao', 'workflows', 'webhooks', 'no-code', 'typescript'],
    },
    {
      github_url: 'https://github.com/qdrant/qdrant',
      owner: 'qdrant',
      name: 'qdrant',
      full_name: 'qdrant/qdrant',
      description: 'Qdrant - High-performance, massive-scale Vector Database and Vector Search Engine for the next generation of AI.',
      homepage: 'https://qdrant.tech',
      language: 'Rust',
      languages_json: JSON.stringify({ Rust: 96, Python: 2, Shell: 2 }),
      license_spdx: 'Apache-2.0',
      license_name: 'Apache License 2.0',
      stars: 23100,
      forks: 1580,
      open_issues: 140,
      archived: 0,
      default_branch: 'master',
      latest_release_tag: 'v1.13.4',
      latest_release_date: '2026-10-30T13:00:00Z',
      github_updated_at: '2026-11-17T16:40:00Z',
      github_pushed_at: '2026-11-17T15:10:00Z',
      topics_json: JSON.stringify(['vector-database', 'semantic-search', 'rag', 'rust', 'embeddings']),
      status: 'aprovado',
      favorite: 0,
      category: 'Dados e Memória',
      subcategory: 'Banco Vetorial',
      personal_notes: 'Leve em memória com quantização, ótima filtragem por payload (tenant_id) e licença Apache-2.0 permissiva.',
      project_ideas: 'Base de conhecimento vetorial (RAG) por cliente para bots de WhatsApp e busca semântica.',
      ai_purpose: 'Banco de dados vetorial de alta performance em Rust para busca semântica, recomendações e RAG.',
      ai_summary: 'Armazena embeddings com filtros estruturados de metadados e busca híbrida (densa + esparsa), ideal para bases de conhecimento multi-tenant.',
      readme_content: '# Qdrant\n\nMotor de busca vetorial escrito em Rust com API REST e gRPC.\n\n## Diferenciais\n- Filtros ricos por payload combinados com HNSW\n- Busca híbrida (vetores densos e esparsos)\n- Baixo consumo de RAM com quantização escalar e binária\n- Licença Apache-2.0 amigável a uso comercial',
      tags: ['banco-vetorial', 'rag', 'busca-semantica', 'rust', 'memoria'],
    },
    {
      github_url: 'https://github.com/mem0ai/mem0',
      owner: 'mem0ai',
      name: 'mem0',
      full_name: 'mem0ai/mem0',
      description: 'The Memory layer for your AI apps — memória conversacional persistente por usuário, sessão e agente.',
      homepage: 'https://mem0.ai',
      language: 'Python',
      languages_json: JSON.stringify({ Python: 84, TypeScript: 16 }),
      license_spdx: 'Apache-2.0',
      license_name: 'Apache License 2.0',
      stars: 28900,
      forks: 2740,
      open_issues: 190,
      archived: 0,
      default_branch: 'main',
      latest_release_tag: 'v0.1.72',
      latest_release_date: '2026-11-09T18:00:00Z',
      github_updated_at: '2026-11-18T08:00:00Z',
      github_pushed_at: '2026-11-17T23:20:00Z',
      topics_json: JSON.stringify(['ai-memory', 'personalization', 'agents', 'llm', 'rag']),
      status: 'em_teste',
      favorite: 0,
      category: 'Dados e Memória',
      subcategory: 'Memória Conversacional',
      personal_notes: 'Integra bem com Qdrant como backend vetorial. Extrai fatos e preferências do cliente ao longo de várias conversas.',
      project_ideas: 'Dar memória de longo prazo para agentes de atendimento WhatsApp lembrarem histórico e preferências de cada cliente.',
      ai_purpose: 'Camada de memória inteligente e adaptativa para agentes e assistentes de IA.',
      ai_summary: 'Extrai, consolida e recupera memórias de longo prazo por usuário ou agente, reduzindo tokens de histórico bruto e personalizando respostas.',
      readme_content: '# Mem0\n\nCamada de memória auto-aprimorável para aplicações de IA.\n\n## Capacidades\n- Memória em múltiplos níveis (usuário, sessão, agente)\n- Extração automática de fatos relevantes de conversas\n- Compatível com Qdrant, pgvector, Neo4j e outros storages',
      tags: ['memoria', 'agentes', 'rag', 'python', 'personalizacao'],
    },
    {
      github_url: 'https://github.com/langfuse/langfuse',
      owner: 'langfuse',
      name: 'langfuse',
      full_name: 'langfuse/langfuse',
      description: 'Open source LLM engineering platform: LLM Observability, metrics, evals, prompt management, playground, datasets.',
      homepage: 'https://langfuse.com',
      language: 'TypeScript',
      languages_json: JSON.stringify({ TypeScript: 95, Python: 3, Shell: 2 }),
      license_spdx: 'MIT',
      license_name: 'MIT License',
      stars: 11600,
      forks: 1120,
      open_issues: 130,
      archived: 0,
      default_branch: 'main',
      latest_release_tag: 'v3.48.0',
      latest_release_date: '2026-11-14T11:20:00Z',
      github_updated_at: '2026-11-18T16:10:00Z',
      github_pushed_at: '2026-11-18T15:55:00Z',
      topics_json: JSON.stringify(['llm-observability', 'tracing', 'evals', 'prompt-management', 'opentelemetry']),
      status: 'interessante',
      favorite: 0,
      category: 'Observabilidade e Interfaces',
      subcategory: 'Observabilidade de LLMs',
      personal_notes: 'Essencial para auditar custos de tokens, latência por etapa de agente e versionar prompts em produção.',
      project_ideas: 'Monitorar todos os fluxos de LangGraph e bots de atendimento em produção.',
      ai_purpose: 'Plataforma open source de observabilidade, rastreamento, avaliação e gestão de prompts para sistemas com LLMs.',
      ai_summary: 'Registra traces completos de chamadas de agentes e ferramentas, mede custos/latências e permite avaliar qualidade com datasets.',
      readme_content: '# Langfuse\n\nPlataforma de engenharia e observabilidade para aplicações LLM.\n\n## Módulos\n- Tracing detalhado de cadeias e agentes multi-etapa\n- Versionamento de prompts sem redeploy\n- Avaliações automatizadas (LLM-as-a-judge) e feedback de usuários',
      tags: ['observabilidade', 'llm', 'tracing', 'avaliacao', 'typescript'],
    },
    {
      github_url: 'https://github.com/open-webui/open-webui',
      owner: 'open-webui',
      name: 'open-webui',
      full_name: 'open-webui/open-webui',
      description: 'User-friendly AI Interface (Supports Ollama, OpenAI API, RAG, Pipelines and Tools) — interface web completa de chat IA.',
      homepage: 'https://openwebui.com',
      language: 'Python',
      languages_json: JSON.stringify({ Svelte: 50, Python: 42, TypeScript: 8 }),
      license_spdx: 'BSD-3-Clause',
      license_name: 'BSD 3-Clause License (Open WebUI License)',
      stars: 86400,
      forks: 10900,
      open_issues: 480,
      archived: 0,
      default_branch: 'main',
      latest_release_tag: 'v0.6.4',
      latest_release_date: '2026-11-11T08:00:00Z',
      github_updated_at: '2026-11-18T20:40:00Z',
      github_pushed_at: '2026-11-18T19:30:00Z',
      topics_json: JSON.stringify(['chat-ui', 'ollama', 'rag', 'llm-interface', 'self-hosted']),
      status: 'em_analise',
      favorite: 0,
      category: 'Observabilidade e Interfaces',
      subcategory: 'Interface de Chat',
      personal_notes: 'Verificar termos de marca da licença BSD modificada caso vá fazer white-label.',
      project_ideas: 'Interface pronta para times internos testarem agentes e bases RAG.',
      ai_purpose: 'Interface web extensível para interação com modelos locais e APIs de LLM com suporte a RAG e Pipelines.',
      ai_summary: 'Fornece chat completo com upload de documentos, ferramentas customizadas, controle de usuários e integração com APIs compatíveis.',
      readme_content: '# Open WebUI\n\nInterface web auto-hospedável para modelos de linguagem com suporte a RAG local, funções Python, pipelines e múltiplos provedores.',
      tags: ['chat-ui', 'interface', 'rag', 'self-hosted', 'python'],
    },
    {
      github_url: 'https://github.com/better-auth/better-auth',
      owner: 'better-auth',
      name: 'better-auth',
      full_name: 'better-auth/better-auth',
      description: 'The most comprehensive authentication framework for TypeScript — multi-tenant, RBAC, OAuth, API keys e plugins.',
      homepage: 'https://www.better-auth.com',
      language: 'TypeScript',
      languages_json: JSON.stringify({ TypeScript: 98, JavaScript: 2 }),
      license_spdx: 'MIT',
      license_name: 'MIT License',
      stars: 13200,
      forks: 890,
      open_issues: 165,
      archived: 0,
      default_branch: 'main',
      latest_release_tag: 'v1.2.5',
      latest_release_date: '2026-11-06T17:00:00Z',
      github_updated_at: '2026-11-18T13:20:00Z',
      github_pushed_at: '2026-11-18T12:45:00Z',
      topics_json: JSON.stringify(['authentication', 'typescript', 'oauth', 'rbac', 'multi-tenant']),
      status: 'nao_analisado',
      favorite: 0,
      category: 'Infraestrutura e Sandbox',
      subcategory: 'Autenticação',
      personal_notes: 'Suporte nativo a organizações e chaves de API via plugins sem depender de SaaS pago.',
      project_ideas: 'Autenticação e controle de organizações na plataforma SaaS de agentes.',
      ai_purpose: 'Framework completo de autenticação e autorização em TypeScript com plugins para organizações e chaves de API.',
      ai_summary: 'Substitui serviços pagos de auth oferecendo sessões, OAuth, 2FA, multi-tenancy e adaptadores para SQLite/PostgreSQL.',
      readme_content: '# Better Auth\n\nFramework de autenticação agnóstico de framework para TypeScript com plugins para Organizações, RBAC, 2FA, Passkeys e API Keys.',
      tags: ['autenticacao', 'typescript', 'multi-tenant', 'seguranca'],
    },
    {
      github_url: 'https://github.com/browser-use/browser-use',
      owner: 'browser-use',
      name: 'browser-use',
      full_name: 'browser-use/browser-use',
      description: 'Make websites accessible for AI agents — controle autônomo de navegador via Playwright com visão e DOM estruturado.',
      homepage: 'https://browser-use.com',
      language: 'Python',
      languages_json: JSON.stringify({ Python: 96, JavaScript: 4 }),
      license_spdx: 'MIT',
      license_name: 'MIT License',
      stars: 56100,
      forks: 6100,
      open_issues: 280,
      archived: 0,
      default_branch: 'main',
      latest_release_tag: '0.1.45',
      latest_release_date: '2026-11-02T14:00:00Z',
      github_updated_at: '2026-11-17T22:15:00Z',
      github_pushed_at: '2026-11-17T20:05:00Z',
      topics_json: JSON.stringify(['browser-automation', 'playwright', 'ai-agents', 'web-agent', 'python']),
      status: 'nao_analisado',
      favorite: 0,
      category: 'Agentes de IA',
      subcategory: 'Automação Web',
      personal_notes: 'Promissor para agentes que precisam testar frontends ou interagir com sistemas legados sem API.',
      project_ideas: 'Agente de QA automatizado ou coleta de dados para pequenas empresas.',
      ai_purpose: 'Biblioteca que permite a agentes de IA navegar, clicar, preencher formulários e extrair dados de páginas web.',
      ai_summary: 'Conecta LLMs ao Playwright combinando captura visual e elementos interativos do DOM para executar tarefas complexas no navegador.',
      readme_content: '# browser-use\n\nPermite que agentes de IA controlem navegadores reais usando Playwright.\n\n## Casos de uso\n- Testes end-to-end conduzidos por IA\n- Automação de portais sem API\n- Pesquisa autônoma e preenchimento de formulários',
      tags: ['automacao-web', 'agentes', 'playwright', 'python'],
    },
    {
      github_url: 'https://github.com/WPPConnect-Team/wppconnect',
      owner: 'WPPConnect-Team',
      name: 'wppconnect',
      full_name: 'WPPConnect-Team/wppconnect',
      description: 'Open source library for WhatsApp automation using browser automation — histórico de referência (baixa manutenção recente).',
      homepage: 'https://wppconnect.io',
      language: 'TypeScript',
      languages_json: JSON.stringify({ TypeScript: 92, JavaScript: 8 }),
      license_spdx: 'Apache-2.0',
      license_name: 'Apache License 2.0',
      stars: 3450,
      forks: 760,
      open_issues: 290,
      archived: 0,
      default_branch: 'master',
      latest_release_tag: '1.31.0',
      latest_release_date: '2025-02-14T10:00:00Z',
      github_updated_at: '2025-05-10T09:00:00Z',
      github_pushed_at: '2025-04-22T11:30:00Z',
      topics_json: JSON.stringify(['whatsapp', 'bot', 'automation', 'nodejs']),
      status: 'descartado',
      favorite: 0,
      category: 'Comunicação e Atendimento',
      subcategory: 'WhatsApp',
      personal_notes: 'Consome mais memória que Evolution API (usa Puppeteer). Mantido apenas como referência histórica.',
      project_ideas: 'Substituído pela Evolution API nos projetos atuais.',
      ai_purpose: 'Biblioteca Node.js para automação de WhatsApp baseada em controle de navegador.',
      ai_summary: 'Automatiza o WhatsApp Web via navegador headless; apresenta menor frequência de atualização recente em comparação a alternativas modernas.',
      readme_content: '# WPPConnect\n\nBiblioteca open source para criação de bots de WhatsApp utilizando automação de navegador.',
      tags: ['whatsapp', 'bot', 'typescript'],
    },
  ];

  const insertRepo = db.prepare(`
    INSERT INTO repositories (
      github_url, owner, name, full_name, description, homepage, language, languages_json,
      license_spdx, license_name, stars, forks, open_issues, archived, default_branch,
      latest_release_tag, latest_release_date, github_updated_at, github_pushed_at,
      readme_content, topics_json, status, favorite, category_id, subcategory,
      personal_notes, project_ideas, ai_summary, ai_purpose, last_synced_at
    ) VALUES (
      @github_url, @owner, @name, @full_name, @description, @homepage, @language, @languages_json,
      @license_spdx, @license_name, @stars, @forks, @open_issues, @archived, @default_branch,
      @latest_release_tag, @latest_release_date, @github_updated_at, @github_pushed_at,
      @readme_content, @topics_json, @status, @favorite, @category_id, @subcategory,
      @personal_notes, @project_ideas, @ai_summary, @ai_purpose, datetime('now')
    )
  `);

  const repoIdByFullName = new Map<string, number>();

  for (const r of seedRepos) {
    const res = insertRepo.run({
      ...r,
      category_id: getCatId(r.category),
    });
    const repoId = Number(res.lastInsertRowid);
    repoIdByFullName.set(r.full_name, repoId);
    for (const t of r.tags) {
      linkTag.run(repoId, getTagId(t));
    }
  }

  // Seed 2 starter projects
  const insertProj = db.prepare(
    'INSERT OR IGNORE INTO projects (name, description, goal, status) VALUES (?, ?, ?, ?)'
  );
  const linkProjRepo = db.prepare(
    'INSERT OR IGNORE INTO project_repositories (project_id, repo_id, role_note) VALUES (?, ?, ?)'
  );

  const p1 = insertProj.run(
    'Plataforma de Agentes de IA',
    'Arquitetura modular para criar, executar e monitorar agentes autônomos com memória e sandbox seguro.',
    'Unificar orquestração multiagente, execução segura de código, observabilidade e autenticação em uma base reutilizável.',
    'Em arquitetura'
  );
  const p1Id = Number(p1.lastInsertRowid);
  const p1Links: Array<[string, string]> = [
    ['langchain-ai/langgraph', 'Orquestrador de grafos multiagente e controle de estado/checkpoints.'],
    ['e2b-dev/e2b', 'Sandbox seguro para execução de código Python/JS gerado pelos agentes.'],
    ['qdrant/qdrant', 'Armazenamento vetorial para base de conhecimento e busca híbrida.'],
    ['mem0ai/mem0', 'Camada de memória de longo prazo por usuário e sessão.'],
    ['langfuse/langfuse', 'Observabilidade, rastreamento de custos e avaliação de prompts.'],
    ['open-webui/open-webui', 'Interface de chat para operação e validação rápida.'],
    ['better-auth/better-auth', 'Autenticação, organizações multi-tenant e gestão de chaves.'],
  ];
  for (const [fn, note] of p1Links) {
    const rid = repoIdByFullName.get(fn);
    if (rid) linkProjRepo.run(p1Id, rid, note);
  }

  const p2 = insertProj.run(
    'Atendimento WhatsApp com IA para PMEs',
    'Sistema omnichannel com triagem por IA, memória do cliente e transbordo para atendentes humanos.',
    'Reduzir tempo de resposta no WhatsApp integrando catálogo RAG, automação de agendamentos e painel de equipe.',
    'Em validação'
  );
  const p2Id = Number(p2.lastInsertRowid);
  const p2Links: Array<[string, string]> = [
    ['EvolutionAPI/evolution-api', 'Conexão com WhatsApp e disparo de webhooks de mensagens recebidas.'],
    ['chatwoot/chatwoot', 'Painel omnichannel para equipe humana assumir conversas quando necessário.'],
    ['n8n-io/n8n', 'Automação de fluxos auxiliares, notificações e integração com CRM/agenda.'],
    ['langchain-ai/langgraph', 'Fluxo conversacional estruturado com regras de negócio e transbordo.'],
    ['qdrant/qdrant', 'Base RAG com catálogo de produtos, políticas e FAQs de cada empresa.'],
    ['mem0ai/mem0', 'Memória persistente de preferências e histórico de cada cliente no WhatsApp.'],
  ];
  for (const [fn, note] of p2Links) {
    const rid = repoIdByFullName.get(fn);
    if (rid) linkProjRepo.run(p2Id, rid, note);
  }
}

export function hydrateRepository(row: any) {
  if (!row) return null;
  const tagsRows = db
    .prepare(
      `SELECT t.name FROM tags t
       INNER JOIN repository_tags rt ON rt.tag_id = t.id
       WHERE rt.repo_id = ?
       ORDER BY t.name ASC`
    )
    .all(row.id) as Array<{ name: string }>;

  const projRows = db
    .prepare(
      `SELECT p.id, p.name, pr.role_note FROM projects p
       INNER JOIN project_repositories pr ON pr.project_id = p.id
       WHERE pr.repo_id = ?
       ORDER BY p.name ASC`
    )
    .all(row.id) as Array<{ id: number; name: string; role_note: string }>;

  let category_name: string | null = null;
  if (row.category_id) {
    const cat = db.prepare('SELECT name FROM categories WHERE id = ?').get(row.category_id) as
      | { name: string }
      | undefined;
    category_name = cat?.name ?? null;
  }

  return {
    id: row.id,
    github_url: row.github_url,
    owner: row.owner,
    name: row.name,
    full_name: row.full_name,
    description: row.description || '',
    homepage: row.homepage || '',
    language: row.language || '',
    languages: safeJsonParse(row.languages_json, {}),
    license_spdx: row.license_spdx || '',
    license_name: row.license_name || '',
    stars: Number(row.stars || 0),
    forks: Number(row.forks || 0),
    open_issues: Number(row.open_issues || 0),
    archived: Boolean(row.archived),
    unavailable: Boolean(row.unavailable),
    default_branch: row.default_branch || 'main',
    latest_release_tag: row.latest_release_tag || '',
    latest_release_date: row.latest_release_date || '',
    github_updated_at: row.github_updated_at || '',
    github_pushed_at: row.github_pushed_at || '',
    readme_content: row.readme_content || '',
    topics: safeJsonParse(row.topics_json, []),
    status: row.status,
    favorite: Boolean(row.favorite),
    category_id: row.category_id ?? null,
    category_name,
    subcategory: row.subcategory || '',
    personal_notes: row.personal_notes || '',
    project_ideas: row.project_ideas || '',
    ai_summary: row.ai_summary || '',
    ai_purpose: row.ai_purpose || '',
    ai_suggested_integrations: safeJsonParse(row.ai_suggested_integrations_json, []),
    ai_similar_repos: safeJsonParse(row.ai_similar_repos_json, []),
    ai_analysis: row.ai_analysis_json ? safeJsonParse(row.ai_analysis_json, null) : null,
    ai_analyzed_at: row.ai_analyzed_at || null,
    last_synced_at: row.last_synced_at || null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    tags: tagsRows.map((t) => t.name),
    projects: projRows,
  };
}

export function setRepositoryTags(repoId: number, tagNames: string[]) {
  db.prepare('DELETE FROM repository_tags WHERE repo_id = ?').run(repoId);
  const insertTag = db.prepare('INSERT OR IGNORE INTO tags (name) VALUES (?)');
  const getTag = db.prepare('SELECT id FROM tags WHERE name = ?');
  const link = db.prepare('INSERT OR IGNORE INTO repository_tags (repo_id, tag_id) VALUES (?, ?)');

  const cleaned = Array.from(
    new Set(
      tagNames
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t.length > 0 && t.length <= 48)
    )
  );

  for (const name of cleaned) {
    insertTag.run(name);
    const row = getTag.get(name) as { id: number } | undefined;
    if (row) link.run(repoId, row.id);
  }
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
