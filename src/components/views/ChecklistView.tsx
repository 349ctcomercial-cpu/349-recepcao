import { AlertTriangle, Save } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../../lib/api';
import { formatDateTimeBR, labelStatusItem } from '../../lib/format';
import type {
  AppStatePayload,
  MomentoChecklist,
  StatusItem,
  Turno,
} from '../../types/domain';

interface ChecklistViewProps {
  state: AppStatePayload;
  turnoAtivo: Turno | null;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
}

const STATUS_OPTIONS: Array<{ value: StatusItem; label: string }> = [
  { value: 'OK', label: 'OK' },
  { value: 'COM_NOVIDADE', label: 'Com novidade' },
  { value: 'NAO_VERIFICADO', label: 'Não verificado' },
  { value: 'NAO_SE_APLICA', label: 'Não se aplica' },
];

export function ChecklistView({ state, turnoAtivo, onRefresh, onNotify }: ChecklistViewProps) {
  const [momento, setMomento] = useState<MomentoChecklist>('ABERTURA');
  const [draft, setDraft] = useState<Record<number, { status: StatusItem; descricao: string }>>({});
  const [saving, setSaving] = useState(false);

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
  }, [turnoAtivo?.id, momento, itensAtivos, state.registros_checklist]);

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

  async function handleSave() {
    if (!turnoAtivo) {
      onNotify('Abra um turno antes de salvar o checklist.', 'err');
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
        onNotify(`Descreva a novidade encontrada em "${nome}".`, 'err');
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
        `Checklist de ${momento === 'ABERTURA' ? 'abertura' : 'encerramento'} salvo.`,
        'ok'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar checklist.', 'err');
    } finally {
      setSaving(false);
    }
  }

  const getUserName = (id: number) =>
    state.usuarios.find((u) => u.id === id)?.funcionario_nome || `#${id}`;

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Conferência de materiais e equipamentos
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {turnoAtivo
                ? `Turno #${turnoAtivo.id} em andamento — selecione "Com novidade" para descrever qualquer avaria ou pendência.`
                : 'Abra um turno para registrar a conferência de abertura e encerramento.'}
            </p>
          </div>

          <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-[#140E2A] rounded-lg border border-[#E4E1F0] dark:border-[#2F2357] self-start">
            <button
              type="button"
              onClick={() => setMomento('ABERTURA')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                momento === 'ABERTURA'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Abertura
            </button>
            <button
              type="button"
              onClick={() => setMomento('ENCERRAMENTO')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                momento === 'ENCERRAMENTO'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Encerramento
            </button>
          </div>
        </div>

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

            return (
              <div key={item.id} className="py-4 space-y-2.5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
                      <span>{item.nome}</span>
                      {recCount >= 2 && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-normal text-amber-700 dark:text-amber-400">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Recorrente ({recCount} turnos)</span>
                        </span>
                      )}
                    </div>
                    {savedOpposite && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Na {savedOpposite.momento === 'ABERTURA' ? 'abertura' : 'encerramento'}:{' '}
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
                          disabled={!turnoAtivo || turnoAtivo.status === 'ENCERRADO'}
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
                      disabled={!turnoAtivo || turnoAtivo.status === 'ENCERRADO'}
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
                          ? 'Descrição obrigatória da novidade encontrada...'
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

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            disabled={!turnoAtivo || turnoAtivo.status === 'ENCERRADO' || saving}
            onClick={handleSave}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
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
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F7F5FC] dark:bg-[#140E2A]/80 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left font-medium px-4 py-2.5">Turno</th>
                <th className="text-left font-medium px-4 py-2.5">Momento</th>
                <th className="text-left font-medium px-4 py-2.5">Item</th>
                <th className="text-left font-medium px-4 py-2.5">Descrição</th>
                <th className="text-left font-medium px-4 py-2.5">Conferido por</th>
                <th className="text-left font-medium px-4 py-2.5">Data/Hora</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
              {state.registros_checklist.filter((r) => r.status === 'COM_NOVIDADE').length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-slate-500 dark:text-slate-400">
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
