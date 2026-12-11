import React, { useState } from 'react';
import { Plus, Trash2, ArrowRight } from 'lucide-react';
import { api } from '../lib/api';
import type { Category, Tag } from '../types';

interface TaxonomyViewProps {
  categories: Category[];
  tags: Tag[];
  onRefresh: () => void;
  onFilterByCategory: (categoryId: number) => void;
  onFilterByTag: (tagName: string) => void;
}

export function TaxonomyView({
  categories,
  tags,
  onRefresh,
  onFilterByCategory,
  onFilterByTag,
}: TaxonomyViewProps) {
  const [catName, setCatName] = useState('');
  const [catParentId, setCatParentId] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [tagName, setTagName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setError(null);
    try {
      await api.createCategory({
        name: catName.trim(),
        parent_id: catParentId ? Number(catParentId) : null,
        description: catDesc.trim(),
      });
      setCatName('');
      setCatParentId('');
      setCatDesc('');
      onRefresh();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeleteCategory = async (id: number) => {
    await api.deleteCategory(id).catch(() => null);
    onRefresh();
  };

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tagName.trim()) return;
    setError(null);
    try {
      await api.createTag(tagName.trim());
      setTagName('');
      onRefresh();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeleteTag = async (id: number) => {
    await api.deleteTag(id).catch(() => null);
    onRefresh();
  };

  const getParentName = (parentId: number | null) => {
    if (!parentId) return null;
    return categories.find((c) => c.id === parentId)?.name || null;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Categorias e Etiquetas
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Personalize a taxonomia da sua biblioteca por áreas tecnológicas, casos de uso e etiquetas transversais.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Categories */}
        <section className="lg:col-span-7 bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Categorias ({categories.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Suporta hierarquia com categoria pai opcional para estruturar subcategorias.
            </p>
          </div>

          <form onSubmit={handleAddCategory} className="space-y-2.5 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Nome da nova categoria"
                className="px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
              <select
                value={catParentId}
                onChange={(e) => setCatParentId(e.target.value)}
                className="px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="">Categoria raiz (sem pai)</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    Subcategoria de: {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2.5">
              <input
                type="text"
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Descrição breve (opcional)"
                className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Criar
              </button>
            </div>
          </form>

          <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
            {categories.map((cat) => {
              const parentName = getParentName(cat.parent_id);
              return (
                <div key={cat.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onFilterByCategory(cat.id)}
                        className="text-sm font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 text-left"
                      >
                        {parentName ? `${parentName} / ${cat.name}` : cat.name}
                      </button>
                      <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        ({cat.repo_count ?? 0})
                      </span>
                    </div>
                    {cat.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{cat.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onFilterByCategory(cat.id)}
                      className="text-xs text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 inline-flex items-center gap-1"
                    >
                      Ver
                      <ArrowRight className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCategory(cat.id)}
                      className="p-1 text-slate-400 hover:text-rose-500"
                      title="Excluir categoria"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Tags */}
        <section className="lg:col-span-5 bg-white dark:bg-[#11151E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Etiquetas personalizadas ({tags.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Clique em uma etiqueta para filtrar os repositórios correspondentes.
            </p>
          </div>

          <form onSubmit={handleAddTag} className="flex gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
            <input
              type="text"
              required
              value={tagName}
              onChange={(e) => setTagName(e.target.value)}
              placeholder="Nova etiqueta (ex: mcp, rag, whatsapp)"
              className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Criar
            </button>
          </form>

          <div className="divide-y divide-slate-200 dark:divide-slate-800/80 max-h-[520px] overflow-y-auto pr-1">
            {tags.map((tag) => (
              <div key={tag.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => onFilterByTag(tag.name)}
                  className="font-mono text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 truncate text-left"
                >
                  {tag.name}
                </button>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {tag.repo_count ?? 0} repos
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteTag(tag.id)}
                    className="p-1 text-slate-400 hover:text-rose-500"
                    title="Excluir etiqueta"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
