import { AlertCircle, AlertTriangle, ArrowRight, CheckCheck, Save, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../../lib/api';
import { formatDateTimeBR, labelStatusItem } from '../../lib/format';
import type {
  AppStatePayload,
  FocusTarget,
  MomentoChecklist,
  StatusItem,
  Turno,
  UsuarioPublico,
  ViewRoute,
} from '../../types/domain';

interface ChecklistViewProps {
  state: AppStatePayload;
  usuario: UsuarioPublico;
  turnoAtivo: Turno | null;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
  onNavigate?: (route: ViewRoute) => void;
  focusTarget?: FocusTarget | null;
}

const STATUS_OPTIONS: Array<{ value: StatusItem; label: string }> = [
  { value: 'OK', label: 'OK' },
  { value: 'COM_NOVIDADE', label: 'Com novidade' },
  { value: 'NAO_VERIFICADO', label: 'Não verificado' },
  { value: 'NAO_SE_APLICA', label: 'Não se aplica' },
];

export function ChecklistView({
  state,
  usuario,
  turnoAtivo,
  onRefresh,
  onNotify,
  onNavigate,
  focusTarget,
}: ChecklistViewProps) {
  const [momento, setMomento] = useState<MomentoChecklist>('ABERTURA');
  const [draft, setDraft] = useState<Record<number, { status: StatusItem; descricao: string }>>({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteRegId, setConfirmDeleteRegId] = useState<number | null>(null);
  const [deletingRegId, setDeletingRegId] = useState<number | null>(null);
  const [highlightedItemId, setHighlightedItemId] = useState<number | null>(null);

  const isAdmin = usuario.perfil === 'ADMINISTRADOR';

  useEffect(() => {
    if (focusTarget?.tipo === 'checklist') {
      setHighlightedItemId(focusTarget.id);
      const timer = window.setTimeout(() => {
        const el = document.getElementById(`checklist-item-${focusTarget.id}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
      const clearTimer = window.setTimeout(() => setHighlightedItemId(null), 5000);
      return () => {
        window.clearTimeout(timer);
        window.clearTimeout(clearTimer);
      };
    }
  }, [focusTarget?.nonce, focusTarget?.tipo, focusTarget?.id]);

  const itensAtivos = useMemo(
    () => state.itens_checklist.filter((i) => i.ativo).sort((a, b) => a.ordem - b.ordem),
    [state.itens_checklist]
  );

  // Sync draft from server records whenever selected shift or moment changes
  useEffect(() => {
    const next: Record<number, { status: StatusItem; descricao: string }> = {};
    for (const item of itensAtivos) {
      const existing = turnoAtivo
        ? state.registros_checklist.find(
            (r) =>
              r.turno_id === turnoAtivo.id && r.item_id === item.id && r.momento === momento
          )
        : undefined;
      next[item.id] = {
        status: existing?.status || 'NAO_VERIFICADO',
        descricao: existing?.descricao || '',
      };
    }
    setDraft(next);
    setFormError(null);
  }, [turnoAtivo?.id, momento, itensAtivos, state.registros_checklist]);

  const conferidosCount = useMemo(() => {
    return itensAtivos.filter((item) => {
      const st = draft[item.id]?.status || 'NAO_VERIFICADO';
      return st !== 'NAO_VERIFICADO';
    }).length;
  }, [itensAtivos, draft]);

  const novidadesCount = useMemo(() => {
    return itensAtivos.filter((item) => draft[item.id]?.status === 'COM_NOVIDADE').length;
  }, [itensAtivos, draft]);

  // Recurring alerts across last 4 shifts
  const recurringMap = useMemo(() => {
    const m = new Map<number, number>();
    const recent = state.turnos.slice(0, 4).map((t) => t.id);
    for (const tId of recent) {
      const seen = new Set(
        state.registros_checklist
          .filter((r) => r.turno_id === tId && r.status === 'COM_NOVIDADE')
          .map((r) => r.item_id)
      );
      for (const id of seen) {
        m.set(id, (m.get(id) || 0) + 1);
      }
    }
    return m;
  }, [state.turnos, state.registros_checklist]);

  function marcarTodosOk() {
    setFormError(null);
    setDraft((prev) => {
      const next = { ...prev };
      for (const item of itensAtivos) {
        // Keep items already marked as COM_NOVIDADE so nothing important is accidentally overwritten
        if (next[item.id]?.status !== 'COM_NOVIDADE') {
          next[item.id] = {
            status: 'OK',
            descricao: next[item.id]?.descricao || '',
          };
        }
      }
      return next;
    });
  }

  async function handleSave() {
    setFormError(null);
    if (!turnoAtivo) {
      setFormError('Abra um turno antes de salvar o checklist.');
      return;
    }
    const payloadItens = itensAtivos.map((item) => {
      const entry = draft[item.id] || { status: 'NAO_VERIFICADO' as StatusItem, descricao: '' };
      return {
        item_id: item.id,
        status: entry.status,
        descricao: entry.descricao.trim() || null,
      };
    });

    for (const entry of payloadItens) {
      if (entry.status === 'COM_NOVIDADE' && !entry.descricao) {
        const nome = itensAtivos.find((i) => i.id === entry.item_id)?.nome || 'item';
        const msg = `Descreva rapidamente o problema encontrado em "${nome}".`;
        setFormError(msg);
        onNotify(msg, 'err');
        return;
      }
    }

    setSaving(true);
    try {
      await apiRequest('/api/checklist', {
        method: 'POST',
        body: {
          turno_id: turnoAtivo.id,
          momento,
          itens: payloadItens,
        },
      });
      await onRefresh();
      onNotify(
        `Checklist de ${momento === 'ABERTURA' ? 'abertura' : 'encerramento'} salvo com sucesso!`,
        'ok'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar checklist.';
      setFormError(msg);
      onNotify(msg, 'err');
    } finally {
      setSaving(false);
    }
  }

  async function handleAdminExcluirRegistro(id: number) {
    setDeletingRegId(id);
    try {
      await apiRequest(`/api/admin/checklist/${id}`, { method: 'DELETE' });
      setConfirmDeleteRegId(null);
      await onRefresh();
      onNotify(`Registro de checklist #${id} excluído.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir registro.', 'err');
    } finally {
      setDeletingRegId(null);
    }
  }

  const getUserName = (id: number) =>
    state.usuarios.find((u) => u.id === id)?.funcionario_nome || `#${id}`;

  const canEdit = Boolean(turnoAtivo && turnoAtivo.status !== 'ENCERRADO');

  return (
    <div className="space-y-6">
      {!turnoAtivo && (
        <section className="bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/60 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-xs text-amber-900 dark:text-amber-200 space-y-1">
            <div className="font-semibold text-sm">Nenhum turno aberto no momento</div>
            <p>
              Para preencher o checklist de equipamentos e recepção, primeiro abra o seu turno.
            </p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('turno')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <span>Ir para Abrir Turno</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </section>
      )}

      <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Conferência de equipamentos e estrutura
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
              Faça a conferência na <strong>Abertura</strong> (ao chegar) e no <strong>Encerramento</strong> (ao sair).
              Quando algo estiver quebrado, faltando ou diferente do normal, marque <strong>Com novidade</strong> — esse alerta aparece automaticamente na passagem de turno.
            </p>
          </div>

          <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-[#140E2A] rounded-lg border border-[#E4E1F0] dark:border-[#2F2357] self-start">
            <button
              type="button"
              onClick={() => setMomento('ABERTURA')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                momento === 'ABERTURA'
                  ? 'bg-white dark:bg-[#2A1E52] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Abertura
            </button>
            <button
              type="button"
              onClick={() => setMomento('ENCERRAMENTO')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                momento === 'ENCERRAMENTO'
                  ? 'bg-white dark:bg-[#2A1E52] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Encerramento
            </button>
          </div>
        </div>

        {/* Progress and quick action */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 p-3 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357] text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600 dark:text-slate-300">
            <span>
              Progresso:{' '}
              <strong className="font-mono text-slate-900 dark:text-white">
                {conferidosCount} de {itensAtivos.length}
              </strong>{' '}
              conferidos
            </span>
            {novidadesCount > 0 && (
              <span className="text-amber-700 dark:text-amber-400 font-semibold">
                {novidadesCount} com novidade
              </span>
            )}
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={marcarTodosOk}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-semibold whitespace-nowrap self-start cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Marcar todos como OK</span>
            </button>
          )}
        </div>

        {formError && (
          <div className="mb-4 flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <div className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A] border-t border-b border-[#EEEBF6] dark:border-[#281E4A]">
          {itensAtivos.map((item) => {
            const val = draft[item.id] || { status: 'NAO_VERIFICADO' as StatusItem, descricao: '' };
            const recCount = recurringMap.get(item.id) || 0;
            const savedOpposite = turnoAtivo
              ? state.registros_checklist.find(
                  (r) =>
                    r.turno_id === turnoAtivo.id &&
                    r.item_id === item.id &&
                    r.momento === (momento === 'ABERTURA' ? 'ENCERRAMENTO' : 'ABERTURA')
                )
              : null;

            const isHighlighted = highlightedItemId === item.id;
            return (
              <div
                key={item.id}
                id={`checklist-item-${item.id}`}
                className={`py-4 px-2 rounded-lg space-y-2.5 transition-colors ${
                  isHighlighted
                    ? 'bg-amber-50 dark:bg-amber-900/30 ring-2 ring-inset ring-amber-500'
                    : ''
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
                      <span>{item.nome}</span>
                      {recCount >= 2 && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-normal text-amber-700 dark:text-amber-400">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Problema recorrente ({recCount} turnos)</span>
                        </span>
                      )}
                    </div>
                    {savedOpposite && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {savedOpposite.momento === 'ABERTURA' ? 'Na abertura' : 'No encerramento'}:{' '}
                        {labelStatusItem(savedOpposite.status)}
                        {savedOpposite.descricao ? ` — ${savedOpposite.descricao}` : ''}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {STATUS_OPTIONS.map((opt) => {
                      const active = val.status === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={!canEdit}
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              [item.id]: {
                                status: opt.value,
                                descricao: prev[item.id]?.descricao || '',
                              },
                            }))
                          }
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                            active
                              ? opt.value === 'OK'
                                ? 'bg-emerald-700 border-emerald-700 text-white'
                                : opt.value === 'COM_NOVIDADE'
                                  ? 'bg-amber-600 border-amber-600 text-white'
                                  : 'bg-[#362569] border-[#362569] text-white dark:bg-[#E4FE43] dark:border-[#E4FE43] dark:text-[#1D123D]'
                              : 'border-[#DFDCEB] dark:border-[#372866] text-slate-600 dark:text-slate-300 hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {(val.status === 'COM_NOVIDADE' || val.descricao) && (
                  <div>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={val.descricao}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          [item.id]: {
                            status: prev[item.id]?.status || 'COM_NOVIDADE',
                            descricao: e.target.value,
                          },
                        }))
                      }
                      placeholder={
                        val.status === 'COM_NOVIDADE'
                          ? 'Descreva o problema encontrado (obrigatório)...'
                          : 'Observação opcional...'
                      }
                      className={`w-full px-3 py-2 text-xs rounded-lg border bg-white dark:bg-[#140E2A] focus:outline-none ${
                        val.status === 'COM_NOVIDADE' && !val.descricao.trim()
                          ? 'border-amber-400 dark:border-amber-600'
                          : 'border-[#DFDCEB] dark:border-[#372866]'
                      }`}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Você pode salvar e atualizar o checklist quantas vezes precisar enquanto o turno estiver aberto.
          </span>
          <button
            type="button"
            disabled={!canEdit || saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>
              {saving
                ? 'Salvando...'
                : `Salvar checklist de ${momento === 'ABERTURA' ? 'abertura' : 'encerramento'}`}
            </span>
          </button>
        </div>
      </div>

      {/* Recent Checklist Records */}
      <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E1F0] dark:border-[#2F2357]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Histórico recente de novidades
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Itens que apresentaram algum problema nos últimos turnos.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F7F5FC] dark:bg-[#140E2A]/80 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left font-medium px-4 py-2.5">Turno</th>
                <th className="text-left font-medium px-4 py-2.5">Momento</th>
                <th className="text-left font-medium px-4 py-2.5">Item</th>
                <th className="text-left font-medium px-4 py-2.5">O que foi encontrado</th>
                <th className="text-left font-medium px-4 py-2.5">Conferido por</th>
                <th className="text-left font-medium px-4 py-2.5">Data/Hora</th>
                {isAdmin && <th className="text-right font-medium px-4 py-2.5">Admin</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
              {state.registros_checklist.filter((r) => r.status === 'COM_NOVIDADE').length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 7 : 6} className="text-center py-8 text-slate-500 dark:text-slate-400">
                    Nenhuma novidade registrada no checklist até o momento.
                  </td>
                </tr>
              ) : (
                state.registros_checklist
                  .filter((r) => r.status === 'COM_NOVIDADE')
                  .slice()
                  .reverse()
                  .slice(0, 20)
                  .map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-2.5 font-mono">#{r.turno_id}</td>
                      <td className="px-4 py-2.5">
                        {r.momento === 'ABERTURA' ? 'Abertura' : 'Encerramento'}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-amber-700 dark:text-amber-400">
                        {state.itens_checklist.find((i) => i.id === r.item_id)?.nome || `#${r.item_id}`}
                      </td>
                      <td className="px-4 py-2.5">{r.descricao || '—'}</td>
                      <td className="px-4 py-2.5">{getUserName(r.usuario_id)}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-500">
                        {formatDateTimeBR(r.criado_em)}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {confirmDeleteRegId === r.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingRegId === r.id}
                                onClick={() => void handleAdminExcluirRegistro(r.id)}
                                className="px-2 py-1 text-[11px] font-semibold rounded bg-red-700 hover:bg-red-800 text-white disabled:opacity-50 cursor-pointer"
                              >
                                {deletingRegId === r.id ? '...' : 'Confirmar'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteRegId(null)}
                                className="px-2 py-1 text-[11px] font-medium rounded border border-[#DFDCEB] dark:border-[#372866] cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRegId(r.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Excluir</span>
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
