import { jsPDF } from 'jspdf';
import type { ArchitectResult, ComparisonResult, Repository } from '../types';

function createDoc(title: string, subtitle: string) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 44;
  const pageWidth = doc.internal.pageSize.getWidth();
  const maxWidth = pageWidth - margin * 2;
  let y = 52;

  const ensureSpace = (needed: number) => {
    const pageHeight = doc.internal.pageSize.getHeight();
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 52;
    }
  };

  const addHeading = (text: string) => {
    ensureSpace(28);
    y += 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(20, 28, 42);
    const lines = doc.splitTextToSize(text, maxWidth);
    doc.text(lines, margin, y);
    y += lines.length * 15 + 4;
  };

  const addParagraph = (text: string, muted = false) => {
    if (!text) return;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(muted ? 100 : 40, muted ? 110 : 50, muted ? 125 : 65);
    const lines = doc.splitTextToSize(text, maxWidth);
    ensureSpace(lines.length * 14 + 6);
    doc.text(lines, margin, y);
    y += lines.length * 14 + 6;
  };

  const addBullets = (items: string[]) => {
    for (const item of items) {
      addParagraph(`• ${item}`);
    }
  };

  // Document header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(title, maxWidth);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 20 + 2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text(subtitle, margin, y);
  y += 14;

  doc.setDrawColor(203, 213, 225);
  doc.line(margin, y, pageWidth - margin, y);
  y += 14;

  return { doc, addHeading, addParagraph, addBullets };
}

export function exportRepoAnalysisPdf(repo: Repository) {
  if (!repo.ai_analysis) return;
  const a = repo.ai_analysis;
  const { doc, addHeading, addParagraph, addBullets } = createDoc(
    `Análise Técnica — ${repo.full_name}`,
    `Gerado pelo RepoMind em ${new Date().toLocaleDateString('pt-BR')} · ${repo.github_url}`
  );

  addParagraph(
    `Linguagem: ${repo.language || 'N/A'} | Licença: ${repo.license_spdx || 'Não informada'} | Estrelas: ${repo.stars.toLocaleString('pt-BR')} | Forks: ${repo.forks.toLocaleString('pt-BR')}`,
    true
  );

  addHeading('1. O que esta ferramenta faz');
  addParagraph(a.o_que_faz);

  addHeading('2. Problema que resolve');
  addParagraph(a.problema_que_resolve);

  addHeading('3. Para quem é indicada');
  addParagraph(a.para_quem_indicada);

  addHeading('4. Principais funcionalidades');
  addBullets(a.principais_funcionalidades || []);

  addHeading('5. Como utilizar em projetos');
  addParagraph(a.como_utilizar);

  addHeading('6. Requisitos técnicos');
  addBullets(a.requisitos_tecnicos || []);

  addHeading('7. Uso comercial e licença');
  addParagraph(a.uso_comercial_licenca);

  addHeading('8. Atividade e manutenção do projeto');
  addParagraph(a.atividade_projeto);

  addHeading('9. Principais limitações');
  addBullets(a.principais_limitacoes || []);

  if (a.ferramentas_semelhantes_biblioteca?.length) {
    addHeading('10. Ferramentas semelhantes na biblioteca');
    addBullets(a.ferramentas_semelhantes_biblioteca.map((s) => `${s.full_name}: ${s.motivo}`));
  }

  addHeading('Fatos confirmados na documentação');
  addBullets(a.fatos_confirmados || []);

  addHeading('Sugestões e inferências da IA');
  addBullets(a.sugestoes_ia || []);

  doc.save(`analise-${repo.name.toLowerCase().replace(/[^a-z0-9-_]/g, '-')}.pdf`);
}

export function exportArchitectPdf(result: ArchitectResult) {
  const { doc, addHeading, addParagraph, addBullets } = createDoc(
    `Plano de Arquitetura — ${result.project_title_suggestion}`,
    `Gerado pelo RepoMind em ${new Date().toLocaleDateString('pt-BR')}`
  );

  addHeading('Ideia do projeto');
  addParagraph(result.idea);

  addHeading('Visão geral');
  addParagraph(result.executive_overview);

  addHeading('Arquitetura sugerida');
  for (const layer of result.architecture_suggestion?.layers || []) {
    addParagraph(`${layer.layer} [${layer.tools.join(', ')}]: ${layer.responsibility}`);
  }
  addParagraph(`Fluxo de dados: ${result.architecture_suggestion?.data_flow || ''}`);

  addHeading('Repositórios recomendados da sua biblioteca');
  for (const rec of result.recommended_repositories || []) {
    addParagraph(
      `${rec.full_name} (${rec.github_url}) — Compatibilidade: ${rec.compatibility_level}`
    );
    addParagraph(`Papel no projeto: ${rec.role_in_project}`);
    addParagraph(`Integrações: ${rec.integration_possibilities}`);
    addParagraph(`Licença / uso comercial: ${rec.license_commercial_note}`);
    addParagraph(`Fatos confirmados: ${rec.confirmed_facts}`, true);
    addParagraph(`Sugestão da IA: ${rec.ai_suggestion}`, true);
  }

  if (result.gaps_in_library?.length) {
    addHeading('Lacunas identificadas na biblioteca');
    addBullets(result.gaps_in_library);
  }

  addHeading('Separação entre fatos confirmados e sugestões');
  addParagraph(result.confirmed_vs_inferred_notice, true);

  doc.save(
    `arquitetura-${result.project_title_suggestion.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}.pdf`
  );
}

export function exportComparisonPdf(result: ComparisonResult) {
  const names = result.repositories.map((r) => r.full_name).join(' vs ');
  const { doc, addHeading, addParagraph, addBullets } = createDoc(
    `Comparação Técnica — ${names}`,
    `Cenário: ${result.scenario} · Gerado em ${new Date().toLocaleDateString('pt-BR')}`
  );

  for (const row of result.matrix || []) {
    addHeading(row.criterion);
    for (const repo of result.repositories) {
      addParagraph(`${repo.full_name}: ${row.values[repo.full_name] || 'Não informado'}`);
    }
  }

  addHeading(`Recomendação para o cenário: ${result.recommendation.winner_full_name}`);
  addParagraph(result.recommendation.justification);
  addParagraph(`Quando escolher alternativas: ${result.recommendation.when_to_choose_others}`);

  if (result.confirmed_facts?.length) {
    addHeading('Fatos confirmados na documentação');
    addBullets(result.confirmed_facts);
  }
  if (result.ai_assessments?.length) {
    addHeading('Avaliações e inferências da IA');
    addBullets(result.ai_assessments);
  }

  doc.save('comparacao-ferramentas-repomind.pdf');
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadCsv(filename: string, repos: Repository[]) {
  const headers = [
    'full_name',
    'github_url',
    'description',
    'language',
    'license_spdx',
    'stars',
    'forks',
    'status',
    'favorite',
    'category',
    'subcategory',
    'tags',
    'github_pushed_at',
    'personal_notes',
    'project_ideas',
  ];

  const escapeCell = (val: unknown) => {
    const str = String(val ?? '').replace(/"/g, '""');
    return `"${str}"`;
  };

  const rows = repos.map((r) =>
    [
      r.full_name,
      r.github_url,
      r.description,
      r.language,
      r.license_spdx,
      r.stars,
      r.forks,
      r.status,
      r.favorite ? 'sim' : 'nao',
      r.category_name || '',
      r.subcategory,
      r.tags.join('; '),
      r.github_pushed_at,
      r.personal_notes,
      r.project_ideas,
    ]
      .map(escapeCell)
      .join(',')
  );

  const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
