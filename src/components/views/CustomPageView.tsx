import { CheckSquare, ExternalLink, FileText, Plus, Save, Square, Trash2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';
import { formatDateTimeBR } from '../../lib/format';
import { isSafeHttpUrl } from '../../lib/permissions';
import type { PaginaCustomizada } from '../../types/domain';

interface CustomPageViewProps {
  pagina: PaginaCustomizada;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
}

export function CustomPageView({ pagina, onRefresh, onNotify }: CustomPageViewProps) {
  const [conteudo, setConteudo] = useState(pagina.conteudo || '');
  const [savingNota, setSavingNota] = useState(false);
  const [novoItem, setNovoItem] = useState('');
  const [addingItem, setAddingItem] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  useEffect(() => {
    setConteudo(pagina.conteudo || '');
  }, [pagina.id, pagina.conteudo]);

  async function handleSaveConteudo(e: React.FormEvent) {
    e.preventDefault();
    setSavingNota(true);
    try {
      await apiRequest(`/api/paginas-custom/${encodeURIComponent(pagina.id)}/conteudo`, {
        method: 'PATCH',
        body: { conteudo },
      });
      await onRefresh();
      onNotify('Anotações salvas e sincronizadas.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar anotações.', 'err');
    } finally {
      setSavingNota(false);
    }
  }

  async function handleAddItem(e: React.FormEvent) {
    e.preventDefault();
    const texto = novoItem.trim();
    if (!texto) return;
    setAddingItem(true);
    try {
      await apiRequest(`/api/paginas-custom/${encodeURIComponent(pagina.id)}/itens`, {
        method: 'POST',
        body: { texto },
      });
      setNovoItem('');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao adicionar item.', 'err');
    } finally {
      setAddingItem(false);
    }
  }

  async function handleToggleItem(itemId: string, feito: boolean) {
    setBusyItemId(itemId);
    try {
      await apiRequest(
        `/api/paginas-custom/${encodeURIComponent(pagina.id)}/itens/${encodeURIComponent(itemId)}`,
        {
          method: 'PATCH',
          body: { feito: !feito },
        }
      );
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao atualizar item.', 'err');
    } finally {
      setBusyItemId(null);
    }
  }

  async function handleDeleteItem(itemId: string) {
    setBusyItemId(itemId);
    try {
      await apiRequest(
        `/api/paginas-custom/${encodeURIComponent(pagina.id)}/itens/${encodeURIComponent(itemId)}`,
        { method: 'DELETE' }
      );
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao remover item.', 'err');
    } finally {
      setBusyItemId(null);
    }
  }

  const concluidos = (pagina.itens || []).filter((i) => i.feito).length;
  const totalItens = (pagina.itens || []).length;

  return (
    <div className="space-y-6 view-enter">
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-2xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-[#EEEBF6] dark:border-[#281E4A] pb-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              {pagina.tipo === 'ANOTACOES' && <FileText className="w-4 h-4 text-brand" />}
              {pagina.tipo === 'LISTA_TAREFAS' && <CheckSquare className="w-4 h-4 text-brand" />}
              {pagina.tipo === 'LINK' && <ExternalLink className="w-4 h-4 text-brand" />}
              <span>{pagina.titulo}</span>
            </h2>
            {pagina.descricao && (
              <p className="text-xs text-slate-500 dark:text-slate-400">{pagina.descricao}</p>
            )}
          </div>
          {pagina.tipo === 'LISTA_TAREFAS' && totalItens > 0 && (
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {concluidos}/{totalItens} feitos
            </span>
          )}
        </div>

        {pagina.tipo === 'ANOTACOES' && (
          <form onSubmit={handleSaveConteudo} className="space-y-3">
            <textarea
              rows={10}
              maxLength={8000}
              value={conteudo}
              onChange={(e) => setConteudo(e.target.value)}
              placeholder="Escreva avisos, procedimentos, contatos úteis ou lembretes para toda a equipe..."
              className="w-full px-4 py-3 text-sm leading-relaxed rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-[#FAF9FE] dark:bg-[#140E2A]"
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {conteudo.length}/8000 caracteres
              </span>
              <button
                type="submit"
                disabled={savingNota}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-xl btn-brand disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingNota ? 'Salvando...' : 'Salvar anotações'}</span>
              </button>
            </div>
          </form>
        )}

        {pagina.tipo === 'LISTA_TAREFAS' && (
          <div className="space-y-4">
            <form onSubmit={handleAddItem} className="flex gap-2">
              <input
                type="text"
                required
                maxLength={200}
                value={novoItem}
                onChange={(e) => setNovoItem(e.target.value)}
                placeholder="Adicionar nova tarefa ou item..."
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
              />
              <button
                type="submit"
                disabled={addingItem}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl btn-brand disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{addingItem ? '...' : 'Adicionar'}</span>
              </button>
            </form>

            {totalItens === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-[#E4E1F0] dark:border-[#2F2357] rounded-xl">
                Nenhum item na lista ainda. Adicione o primeiro acima.
              </div>
            ) : (
              <div className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
                {(pagina.itens || []).map((it) => (
                  <div key={it.id} className="py-3 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      disabled={busyItemId === it.id}
                      onClick={() => void handleToggleItem(it.id, it.feito)}
                      className="flex items-start gap-2.5 text-left flex-1 min-w-0 cursor-pointer disabled:opacity-50"
                    >
                      {it.feito ? (
                        <CheckSquare className="w-4 h-4 mt-0.5 text-emerald-600 dark:text-[#E4FE43] shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 mt-0.5 text-slate-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div
                          className={`text-sm ${
                            it.feito
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {it.texto}
                        </div>
                        {it.atualizado_em && (
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Atualizado em {formatDateTimeBR(it.atualizado_em)}
                          </div>
                        )}
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={busyItemId === it.id}
                      onClick={() => void handleDeleteItem(it.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer shrink-0"
                      aria-label="Remover item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {pagina.tipo === 'LINK' && (
          <div className="py-6 space-y-4">
            {pagina.conteudo && (
              <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                {pagina.conteudo}
              </p>
            )}
            {pagina.url_externa && isSafeHttpUrl(pagina.url_externa) ? (
              <a
                href={pagina.url_externa}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl btn-brand text-xs font-semibold"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Abrir {pagina.titulo}</span>
              </a>
            ) : (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Nenhum link válido foi configurado para esta página ainda.
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
