import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { getProvider, generateJsonViaCli } from './llm.ts';

const MODEL = 'gemini-4-hydrogen';

export { isAiConfigured, getAiInfo } from './llm.ts';

/**
 * Retorna um cliente com a mesma interface usada nas chamadas (`models.generateContent` -> `{ text }`).
 * Provedores "claude" e "codex" usam o CLI da assinatura; "gemini-api" usa o SDK com API key.
 */
function getClient(): Pick<GoogleGenAI, 'models'> {
  if (getProvider() !== 'gemini-api') {
    return {
      models: {
        generateContent: async (params: any) => ({
          text: await generateJsonViaCli(String(params.contents), params.config?.responseSchema),
        }),
      },
    } as unknown as Pick<GoogleGenAI, 'models'>;
  }
  return getGeminiApiClient();
}

function getGeminiApiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'Chave GEMINI_API_KEY não configurada no ambiente do servidor. Configure-a em Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function callWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastError = err;
      const status = err?.status || err?.code;
      const retryable = status === 429 || status === 503 || status === 500;
      if (!retryable || attempt === maxRetries) break;
      await new Promise((r) => setTimeout(r, 800 * Math.pow(2, attempt)));
    }
  }
  const msg = (lastError as Error)?.message || 'Falha ao consultar o modelo de IA.';
  throw new Error(msg);
}

function compactRepoContext(repo: any) {
  return {
    id: repo.id,
    full_name: repo.full_name,
    github_url: repo.github_url,
    description: repo.description,
    language: repo.language,
    languages: repo.languages,
    license: repo.license_spdx || repo.license_name || 'Não informada',
    stars: repo.stars,
    forks: repo.forks,
    archived: repo.archived,
    latest_release: repo.latest_release_tag || 'Sem release',
    last_push: repo.github_pushed_at || repo.github_updated_at || '',
    category: repo.category_name || 'Sem categoria',
    subcategory: repo.subcategory || '',
    status: repo.status,
    topics: repo.topics,
    tags: repo.tags,
    personal_notes: repo.personal_notes,
    project_ideas: repo.project_ideas,
    ai_purpose: repo.ai_purpose,
    ai_summary: repo.ai_summary,
    readme_excerpt: (repo.readme_content || '').slice(0, 1400),
  };
}

/**
 * 1. Memória Inteligente na entrada: enriquece um novo repositório relacionando-o à biblioteca e projetos existentes.
 */
export async function enrichRepositoryMemory(
  repo: any,
  libraryRepos: any[],
  categories: Array<{ name: string }>,
  projects: Array<{ name: string; description: string; goal: string }>
) {
  const ai = getClient();
  const others = libraryRepos
    .filter((r) => r.id !== repo.id)
    .slice(0, 60)
    .map((r) => ({
      full_name: r.full_name,
      description: r.description,
      category: r.category_name,
      tags: r.tags,
      ai_purpose: r.ai_purpose,
    }));

  const prompt = `Você é a memória tecnológica pessoal de um engenheiro de software.
Analise o repositório recém-adicionado abaixo e relacione-o com as categorias, projetos e demais repositórios já existentes na biblioteca pessoal.

REGRAS ESTRITAS:
- Responda sempre em português brasileiro técnico, claro e objetivo.
- Nunca invente funcionalidades que não constem nos metadados ou README fornecidos.
- Sugira categorias existentes quando fizer sentido, ou proponha uma nova categoria curta se nenhuma se encaixar.
- Identifique projetos existentes que podem aproveitar esta ferramenta, ferramentas semelhantes já salvas e combinações/integrações úteis com outros repositórios da biblioteca.

REPOSITÓRIO NOVO:
${JSON.stringify({ ...compactRepoContext(repo), readme_excerpt: (repo.readme_content || '').slice(0, 5000) }, null, 2)}

CATEGORIAS EXISTENTES:
${JSON.stringify(categories.map((c) => c.name))}

PROJETOS EXISTENTES:
${JSON.stringify(projects)}

OUTROS REPOSITÓRIOS NA BIBLIOTECA:
${JSON.stringify(others)}`;

  return callWithRetry(async () => {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            ai_purpose: { type: Type.STRING, description: 'Finalidade principal em 1 frase objetiva.' },
            ai_summary: { type: Type.STRING, description: 'Resumo técnico de 2 a 3 frases para consultas futuras.' },
            suggested_category: { type: Type.STRING },
            suggested_subcategory: { type: Type.STRING },
            suggested_tags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '3 a 6 etiquetas curtas em minúsculas e com hífen se necessário.',
            },
            matching_projects: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  project_name: { type: Type.STRING },
                  reason: { type: Type.STRING },
                },
                required: ['project_name', 'reason'],
              },
            },
            similar_repos: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  full_name: { type: Type.STRING },
                  reason: { type: Type.STRING },
                },
                required: ['full_name', 'reason'],
              },
            },
            suggested_integrations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  full_name: { type: Type.STRING },
                  how: { type: Type.STRING },
                },
                required: ['full_name', 'how'],
              },
            },
          },
          required: [
            'ai_purpose',
            'ai_summary',
            'suggested_category',
            'suggested_subcategory',
            'suggested_tags',
            'matching_projects',
            'similar_repos',
            'suggested_integrations',
          ],
        },
      },
    });
    return JSON.parse((response.text ?? '{}').trim());
  });
}

/**
 * 2. Busca Inteligente Híbrida (Keyword + Metadados + Semântica via Gemini) exclusivamente na biblioteca pessoal.
 */
export async function semanticLibrarySearch(query: string, libraryRepos: any[]) {
  const ai = getClient();

  // Hybrid lexical pre-scoring so large libraries prioritize strong textual matches while still sending rich context
  const terms = query
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);

  const scored = libraryRepos.map((repo) => {
    const haystack = [
      repo.full_name,
      repo.description,
      repo.language,
      repo.category_name,
      repo.subcategory,
      ...(repo.tags || []),
      ...(repo.topics || []),
      repo.personal_notes,
      repo.project_ideas,
      repo.ai_purpose,
      repo.ai_summary,
    ]
      .join(' ')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    let lexicalScore = 0;
    for (const term of terms) {
      if (haystack.includes(term)) lexicalScore += 1;
    }
    return { repo, lexicalScore };
  });

  // Keep up to 80 repos (all for typical personal libraries, or top 80 hybrid candidates for huge ones)
  scored.sort((a, b) => b.lexicalScore - a.lexicalScore || b.repo.stars - a.repo.stars);
  const candidates = scored.slice(0, 80).map((item) => ({
    ...compactRepoContext(item.repo),
    lexical_hits: item.lexicalScore,
  }));

  const prompt = `Você é o motor de busca semântica da biblioteca pessoal de repositórios GitHub do usuário.
O usuário descreveu o que pretende desenvolver em linguagem natural. Pesquise EXCLUSIVAMENTE nos repositórios fornecidos da biblioteca pessoal dele.

INTENÇÃO DO USUÁRIO:
"${query}"

REGRAS ESTRITAS:
- Compreenda conceitos, sinônimos e necessidades arquiteturais mesmo quando as palavras exatas não apareçam nas etiquetas (ex: "atendimento WhatsApp com IA" relaciona gateways WhatsApp, plataformas omnichannel, frameworks de agentes, memória conversacional, bancos vetoriais e automação de fluxos; "agentes de programação" relaciona agentes autônomos de código, frameworks de orquestração, sandboxes seguros de execução de código, observabilidade).
- Retorne apenas repositórios que realmente existam na lista fornecida, usando o repo_id e full_name exatos.
- Separe explicitamente em cada resultado:
  1) confirmed_evidence: o que está confirmado nos metadados, descrição, README ou notas pessoais do repositório.
  2) ai_inference: a sugestão/conexão inferida pela IA de como ele ajuda na intenção do usuário.
- Em combination_strategy, explique de forma prática como os repositórios encontrados podem trabalhar juntos.
- Em missing_capabilities, liste lacunas caso falte algum componente importante na biblioteca pessoal para essa intenção.
- Responda em português brasileiro claro e técnico.

BIBLIOTECA PESSOAL DISPONÍVEL:
${JSON.stringify(candidates)}`;

  return callWithRetry(async () => {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            intent_summary: { type: Type.STRING },
            matches: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  repo_id: { type: Type.INTEGER },
                  full_name: { type: Type.STRING },
                  relevance_label: {
                    type: Type.STRING,
                    enum: ['Alta relevância', 'Média relevância', 'Complementar'],
                  },
                  why_relevant: { type: Type.STRING },
                  role_in_intent: { type: Type.STRING },
                  confirmed_evidence: { type: Type.STRING },
                  ai_inference: { type: Type.STRING },
                },
                required: [
                  'repo_id',
                  'full_name',
                  'relevance_label',
                  'why_relevant',
                  'role_in_intent',
                  'confirmed_evidence',
                  'ai_inference',
                ],
              },
            },
            combination_strategy: { type: Type.STRING },
            missing_capabilities: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['intent_summary', 'matches', 'combination_strategy', 'missing_capabilities'],
        },
      },
    });
    const parsed = JSON.parse((response.text ?? '{}').trim());
    return { query, ...parsed };
  });
}

/**
 * 3. "O que posso construir?" — Arquiteto de projetos com base na biblioteca pessoal.
 */
export async function generateProjectArchitecture(idea: string, libraryRepos: any[]) {
  const ai = getClient();
  const candidates = libraryRepos.slice(0, 80).map((r) => compactRepoContext(r));

  const prompt = `Você é um arquiteto de software sênior analisando a biblioteca pessoal de repositórios open source do usuário para planejar um projeto.

IDEIA DE PROJETO DO USUÁRIO:
"${idea}"

REGRAS ESTRITAS:
- Utilize APENAS os repositórios cadastrados na biblioteca fornecida para as recomendações (use repo_id, full_name e github_url exatos).
- Cubra todos os 10 pontos essenciais: repositórios recomendados, descrição resumida, papel/funcionalidade no projeto, possibilidades de integração entre ferramentas, vantagens e limitações, linguagens e tecnologias, licença e possíveis restrições de uso comercial, sugestão de arquitetura tecnológica em camadas, nível de compatibilidade entre repositórios e links originais.
- Distinga RIGOROSAMENTE informações confirmadas na documentação/metadados (confirmed_facts) de sugestões ou inferências da IA (ai_suggestion). Nunca apresente suposições como fato confirmado.
- Se alguma licença tiver restrição comercial (ex: Fair-code, Sustainable Use, AGPL, BSD modificada ou licença ausente), alerte com precisão.
- Responda em português brasileiro claro e técnico.

BIBLIOTECA PESSOAL:
${JSON.stringify(candidates)}`;

  return callWithRetry(async () => {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            project_title_suggestion: { type: Type.STRING },
            executive_overview: { type: Type.STRING },
            recommended_repositories: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  repo_id: { type: Type.INTEGER },
                  full_name: { type: Type.STRING },
                  github_url: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  role_in_project: { type: Type.STRING },
                  integration_possibilities: { type: Type.STRING },
                  advantages: { type: Type.ARRAY, items: { type: Type.STRING } },
                  limitations: { type: Type.ARRAY, items: { type: Type.STRING } },
                  technologies: { type: Type.ARRAY, items: { type: Type.STRING } },
                  license_commercial_note: { type: Type.STRING },
                  compatibility_level: {
                    type: Type.STRING,
                    enum: ['Alta', 'Média', 'Requer adaptação'],
                  },
                  confirmed_facts: { type: Type.STRING },
                  ai_suggestion: { type: Type.STRING },
                },
                required: [
                  'repo_id',
                  'full_name',
                  'github_url',
                  'summary',
                  'role_in_project',
                  'integration_possibilities',
                  'advantages',
                  'limitations',
                  'technologies',
                  'license_commercial_note',
                  'compatibility_level',
                  'confirmed_facts',
                  'ai_suggestion',
                ],
              },
            },
            architecture_suggestion: {
              type: Type.OBJECT,
              properties: {
                layers: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      layer: { type: Type.STRING },
                      tools: { type: Type.ARRAY, items: { type: Type.STRING } },
                      responsibility: { type: Type.STRING },
                    },
                    required: ['layer', 'tools', 'responsibility'],
                  },
                },
                data_flow: { type: Type.STRING },
              },
              required: ['layers', 'data_flow'],
            },
            compatibility_summary: { type: Type.STRING },
            gaps_in_library: { type: Type.ARRAY, items: { type: Type.STRING } },
            confirmed_vs_inferred_notice: { type: Type.STRING },
          },
          required: [
            'project_title_suggestion',
            'executive_overview',
            'recommended_repositories',
            'architecture_suggestion',
            'compatibility_summary',
            'gaps_in_library',
            'confirmed_vs_inferred_notice',
          ],
        },
      },
    });
    const parsed = JSON.parse((response.text ?? '{}').trim());
    return { idea, ...parsed };
  });
}

/**
 * 4. "Analisar com IA" — Análise técnica aprofundada de 1 repositório (10 perguntas + fatos vs sugestões).
 */
export async function analyzeSingleRepository(repo: any, libraryRepos: any[]) {
  const ai = getClient();
  const peers = libraryRepos
    .filter((r) => r.id !== repo.id)
    .slice(0, 60)
    .map((r) => ({
      full_name: r.full_name,
      description: r.description,
      category: r.category_name,
      tags: r.tags,
      language: r.language,
    }));

  const prompt = `Você é um engenheiro especialista analisando um repositório open source do GitHub para uma base de conhecimento técnica pessoal.
Examine cuidadosamente os metadados, licença, atividade recente e o README completo fornecido.

REGRAS ESTRITAS:
- Responda em português brasileiro claro, objetivo e técnico.
- Nunca invente recursos que não tenham evidência nos metadados ou README. Quando uma informação não estiver explícita no README/metadados, diga claramente que não está documentada nos dados importados.
- Separe fatos confirmados (fatos_confirmados) de interpretações/sugestões de uso da IA (sugestoes_ia).
- Indique se existem ferramentas semelhantes na lista de outros repositórios da biblioteca pessoal do usuário.

DADOS DO REPOSITÓRIO:
${JSON.stringify(
  {
    full_name: repo.full_name,
    github_url: repo.github_url,
    description: repo.description,
    homepage: repo.homepage,
    language: repo.language,
    languages: repo.languages,
    license_spdx: repo.license_spdx,
    license_name: repo.license_name,
    stars: repo.stars,
    forks: repo.forks,
    open_issues: repo.open_issues,
    archived: repo.archived,
    latest_release_tag: repo.latest_release_tag,
    latest_release_date: repo.latest_release_date,
    github_pushed_at: repo.github_pushed_at,
    github_updated_at: repo.github_updated_at,
    topics: repo.topics,
    personal_notes: repo.personal_notes,
    readme_content: (repo.readme_content || '').slice(0, 14000),
  },
  null,
  2
)}

OUTROS REPOSITÓRIOS NA BIBLIOTECA DO USUÁRIO:
${JSON.stringify(peers)}`;

  return callWithRetry(async () => {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            o_que_faz: { type: Type.STRING },
            problema_que_resolve: { type: Type.STRING },
            para_quem_indicada: { type: Type.STRING },
            principais_funcionalidades: { type: Type.ARRAY, items: { type: Type.STRING } },
            como_utilizar: { type: Type.STRING },
            requisitos_tecnicos: { type: Type.ARRAY, items: { type: Type.STRING } },
            uso_comercial_licenca: { type: Type.STRING },
            atividade_projeto: { type: Type.STRING },
            principais_limitacoes: { type: Type.ARRAY, items: { type: Type.STRING } },
            ferramentas_semelhantes_biblioteca: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  full_name: { type: Type.STRING },
                  motivo: { type: Type.STRING },
                },
                required: ['full_name', 'motivo'],
              },
            },
            fatos_confirmados: { type: Type.ARRAY, items: { type: Type.STRING } },
            sugestoes_ia: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: [
            'o_que_faz',
            'problema_que_resolve',
            'para_quem_indicada',
            'principais_funcionalidades',
            'como_utilizar',
            'requisitos_tecnicos',
            'uso_comercial_licenca',
            'atividade_projeto',
            'principais_limitacoes',
            'ferramentas_semelhantes_biblioteca',
            'fatos_confirmados',
            'sugestoes_ia',
          ],
        },
      },
    });
    const parsed = JSON.parse((response.text ?? '{}').trim());
    return { ...parsed, gerado_em: new Date().toISOString() };
  });
}

/**
 * 5. Comparação Inteligente de Ferramentas (9 critérios + recomendação justificada para o cenário).
 */
export async function compareRepositoriesAI(repos: any[], scenario: string) {
  const ai = getClient();
  const repoPayload = repos.map((r) => ({
    ...compactRepoContext(r),
    readme_excerpt: (r.readme_content || '').slice(0, 4500),
  }));

  const criteriaList = [
    'Objetivo',
    'Funcionalidades',
    'Linguagem',
    'Instalação',
    'Integrações',
    'Licença',
    'Comunidade',
    'Aplicações',
    'Limitações',
  ];

  const prompt = `Você é um arquiteto de software comparando tecnicamente ${repos.length} repositórios GitHub selecionados pelo usuário.

CENÁRIO INFORMADO PELO USUÁRIO:
"${scenario || 'Uso geral em projetos de desenvolvimento e automação com IA'}"

REPOSITÓRIOS PARA COMPARAR:
${JSON.stringify(repoPayload, null, 2)}

REGRAS ESTRITAS:
- Produza uma matriz com EXATAMENTE os 9 critérios nesta ordem: ${criteriaList.join(', ')}.
- Para cada critério, forneça uma entrada para CADA repositório usando o full_name exato.
- Baseie-se nas evidências dos metadados e README fornecidos. Quando algum dado (ex: complexidade de instalação) não estiver explícito, sinalize claramente como estimativa baseada na stack/README.
- Ao final, indique qual ferramenta é mais adequada ao cenário informado, justificando de forma objetiva, e explique em que casos escolher as alternativas.
- Separe fatos confirmados (confirmed_facts) de avaliações/sugestões da IA (ai_assessments).
- Responda em português brasileiro claro e técnico.`;

  return callWithRetry(async () => {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            matrix: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  criterion: {
                    type: Type.STRING,
                    enum: criteriaList,
                  },
                  entries: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        full_name: { type: Type.STRING },
                        detail: { type: Type.STRING },
                      },
                      required: ['full_name', 'detail'],
                    },
                  },
                },
                required: ['criterion', 'entries'],
              },
            },
            recommendation: {
              type: Type.OBJECT,
              properties: {
                winner_full_name: { type: Type.STRING },
                justification: { type: Type.STRING },
                when_to_choose_others: { type: Type.STRING },
              },
              required: ['winner_full_name', 'justification', 'when_to_choose_others'],
            },
            confirmed_facts: { type: Type.ARRAY, items: { type: Type.STRING } },
            ai_assessments: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['matrix', 'recommendation', 'confirmed_facts', 'ai_assessments'],
        },
      },
    });

    const raw = JSON.parse((response.text ?? '{}').trim());
    const matrix = (raw.matrix || []).map((row: any) => {
      const values: Record<string, string> = {};
      for (const entry of row.entries || []) {
        values[entry.full_name] = entry.detail;
      }
      return { criterion: row.criterion, values };
    });

    return {
      scenario: scenario || 'Uso geral em projetos de desenvolvimento e automação com IA',
      repositories: repos.map((r) => ({ id: r.id, full_name: r.full_name, github_url: r.github_url })),
      matrix,
      recommendation: raw.recommendation,
      confirmed_facts: raw.confirmed_facts || [],
      ai_assessments: raw.ai_assessments || [],
    };
  });
}

/**
 * 6. Resumo em português em lote: gera apenas ai_purpose e ai_summary para vários repositórios de uma vez.
 * Não classifica nem sugere tags (isso é papel do enrich completo).
 */
export async function summarizeRepositoriesBatch(repos: any[]) {
  const ai = getClient();
  const payload = repos.map((r) => ({
    repo_id: r.id,
    full_name: r.full_name,
    description: r.description,
    language: r.language,
    topics: r.topics,
    license: r.license_spdx || r.license_name || '',
    readme_excerpt: (r.readme_content || '').slice(0, 1500),
  }));

  const prompt = `Você escreve resumos curtos em português brasileiro para uma biblioteca pessoal de repositórios GitHub.
Para CADA repositório abaixo, produza:
- ai_purpose: UMA frase objetiva (máx. 140 caracteres) dizendo o que o repositório faz.
- ai_summary: 2 a 3 frases explicando o que é, para que serve e qual o diferencial ou público-alvo.

REGRAS ESTRITAS:
- Baseie-se somente na descrição, tópicos e trecho do README fornecidos. Nunca invente funcionalidades.
- Se os dados forem insuficientes, diga isso de forma breve (ex: "Descrição pública limitada") em vez de supor.
- Não traduza nomes próprios, produtos ou termos técnicos consagrados (ex: "framework", "CLI", "RAG").
- Devolva exatamente um item por repositório, usando o repo_id fornecido.

REPOSITÓRIOS:
${JSON.stringify(payload)}`;

  return callWithRetry(async () => {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summaries: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  repo_id: { type: Type.INTEGER },
                  ai_purpose: { type: Type.STRING },
                  ai_summary: { type: Type.STRING },
                },
                required: ['repo_id', 'ai_purpose', 'ai_summary'],
              },
            },
          },
          required: ['summaries'],
        },
      },
    });
    const parsed = JSON.parse((response.text ?? '{}').trim());
    return (parsed.summaries || []) as Array<{ repo_id: number; ai_purpose: string; ai_summary: string }>;
  });
}
