import { CheckCircle2, Lock } from 'lucide-react';
import { useState } from 'react';
import { apiRequest } from '../../lib/api';
import {
  formatBRL,
  formatDateBR,
  formatDateTimeBR,
  labelStatusItem,
  labelStatusPassagem,
} from '../../lib/format';
import type { AppStatePayload, PassagemServico, UsuarioPublico } from '../../types/domain';

interface PassagemViewProps {
  state: AppStatePayload;
  usuario: UsuarioPublico;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
}

export function PassagemView({ state, usuario, onRefresh, onNotify }: PassagemViewProps) {
  const [ressalvasByTurno, setRessalvasByTurno] = useState<Record<number, string>>({});
  const [busyTurno, setBusyTurno] = useState<number | null>(null);

  const getUserName = (id: number | null | undefined) => {
    if (!id) return '—';
    return state.usuarios.find((u) => u.id === id)?.funcionario_nome || `#${id}`;
  };

  async function confirmar(
    p: PassagemServico,
    status: 'RECEBIDA' | 'RECEBIDA_COM_RESSALVAS'
  ) {
    const ressalvas = (ressalvasByTurno[p.turno_id] || '').trim();
    if (status === 'RECEBIDA_COM_RESSALVAS' && !ressalvas) {
      onNotify('Descreva as ressalvas para confirmar com ressalvas.', 'err');
      return;
    }
    setBusyTurno(p.turno_id);
    try {
      await apiRequest(`/api/passagens/${p.turno_id}/confirmar`, {
        method: 'POST',
        body: {
          status,
          ressalvas: ressalvas || null,
        },
      });
      await onRefresh();
      onNotify(`Passagem do turno #${p.turno_id} confirmada e bloqueada.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao confirmar passagem.', 'err');
    } finally {
      setBusyTurno(null);
    }
  }

  async function resolverPendencia(id: number) {
    try {
      await apiRequest(`/api/pendencias/${id}/resolver`, { method: 'POST' });
      await onRefresh();
      onNotify('Pendência marcada como resolvida.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao resolver pendência.', 'err');
    }
  }

  const pendenciasAbertas = state.pendencias.filter((p) => !p.resolvida_em);

  return (
    <div className="space-y-6">
      {/* Pending items transmitted across shifts */}
      {pendenciasAbertas.length > 0 && (
        <section className="bg-white dark:bg-[#1B1336] border border-amber-200 dark:border-amber-900/60 rounded-xl p-6">
          <h2 className="text-sm font-semibold text-amber-800 dark:text-amber-300 mb-3">
            Pendências transmitidas em aberto ({pendenciasAbertas.length})
          </h2>
          <div className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
            {pendenciasAbertas.map((pend) => (
              <div key={pend.id} className="py-2.5 flex items-center justify-between gap-4">
                <div className="text-xs">
                  <div className="text-slate-900 dark:text-slate-100 font-medium">
                    {pend.descricao}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    Turno #{pend.turno_id} · {formatDateTimeBR(pend.criado_em)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void resolverPendencia(pend.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 whitespace-nowrap cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Resolver</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Handover Records */}
      <section className="space-y-4">
        {state.passagens_servico.length === 0 ? (
          <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            Nenhuma passagem de serviço disponível. Ao encerrar um turno, a passagem é gerada
            automaticamente para confirmação pelo próximo funcionário.
          </div>
        ) : (
          state.passagens_servico.map((p) => {
            const turno = state.turnos.find((t) => t.id === p.turno_id);
            const checks = state.registros_checklist.filter(
              (r) => r.turno_id === p.turno_id && r.status === 'COM_NOVIDADE'
            );
            const ocs = state.ocorrencias.filter((o) => o.turno_id === p.turno_id);
            const pends = state.pendencias.filter((pd) => pd.turno_id === p.turno_id);
            const isOwner = p.entregue_por === usuario.id;
            const locked = p.status !== 'AGUARDANDO';

            return (
              <div
                key={p.id}
                className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#EEEBF6] dark:border-[#281E4A]">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Passagem #{p.id} · Turno #{p.turno_id}
                      {turno ? ` · ${formatDateBR(turno.data_operacao)}` : ''}
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                      Entregue por {getUserName(p.entregue_por)}
                    </h3>
                  </div>

                  <div
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                      p.status === 'RECEBIDA'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : p.status === 'AGUARDANDO'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {locked && <Lock className="w-3.5 h-3.5" />}
                    <span>{labelStatusPassagem(p.status)}</span>
                  </div>
                </div>

                {turno && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Saldo esperado</div>
                      <div className="font-mono font-semibold mt-0.5">
                        {formatBRL(turno.saldo_esperado ?? 0)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Valor entregue</div>
                      <div className="font-mono font-semibold mt-0.5">
                        {formatBRL(turno.valor_entregue ?? 0)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Diferença</div>
                      <div
                        className={`font-mono font-semibold mt-0.5 ${
                          (turno.diferenca ?? 0) !== 0 ? 'text-red-700 dark:text-red-400' : ''
                        }`}
                      >
                        {formatBRL(turno.diferenca ?? 0)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">
                        Novidades / Ocorrências
                      </div>
                      <div className="font-mono font-semibold mt-0.5">
                        {checks.length} item(ns) · {ocs.length} ocorrência(s)
                      </div>
                    </div>
                  </div>
                )}

                {p.observacoes && (
                  <div className="text-xs text-slate-700 dark:text-slate-300 bg-[#F7F5FC] dark:bg-[#140E2A]/60 p-3 rounded-lg border border-[#E4E1F0] dark:border-[#2F2357]">
                    <span className="font-semibold">Observações: </span>
                    {p.observacoes}
                  </div>
                )}

                {checks.length > 0 && (
                  <div className="text-xs space-y-1">
                    <div className="font-semibold text-slate-700 dark:text-slate-300">
                      Itens do checklist com novidade:
                    </div>
                    {checks.map((c) => (
                      <div key={c.id} className="text-slate-600 dark:text-slate-400">
                        •{' '}
                        {state.itens_checklist.find((i) => i.id === c.item_id)?.nome ||
                          `#${c.item_id}`}{' '}
                        ({labelStatusItem(c.status)}): {c.descricao}
                      </div>
                    ))}
                  </div>
                )}

                {pends.length > 0 && (
                  <div className="text-xs space-y-1">
                    <div className="font-semibold text-slate-700 dark:text-slate-300">
                      Pendências transmitidas:
                    </div>
                    {pends.map((pd) => (
                      <div key={pd.id} className="text-slate-600 dark:text-slate-400">
                        • {pd.descricao}{' '}
                        <span className="text-slate-400">
                          ({pd.resolvida_em ? 'Resolvida' : 'Em aberto'})
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {locked ? (
                  <div className="pt-3 border-t border-[#EEEBF6] dark:border-[#281E4A] text-xs text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-6 gap-y-1">
                    <span>
                      Recebido por:{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {getUserName(p.recebido_por)}
                      </strong>
                    </span>
                    <span className="font-mono">{formatDateTimeBR(p.recebida_em)}</span>
                    {p.ressalvas && (
                      <span className="text-red-700 dark:text-red-400">
                        Ressalvas: {p.ressalvas}
                      </span>
                    )}
                  </div>
                ) : isOwner ? (
                  <div className="pt-3 border-t border-[#EEEBF6] dark:border-[#281E4A] text-xs text-slate-500 dark:text-slate-400">
                    Aguardando confirmação digital por outro funcionário autenticado (auto-recebimento
                    bloqueado pelo servidor).
                  </div>
                ) : (
                  <div className="pt-3 border-t border-[#EEEBF6] dark:border-[#281E4A] space-y-3">
                    <textarea
                      rows={2}
                      value={ressalvasByTurno[p.turno_id] || ''}
                      onChange={(e) =>
                        setRessalvasByTurno((prev) => ({
                          ...prev,
                          [p.turno_id]: e.target.value,
                        }))
                      }
                      placeholder="Ressalvas opcionais (obrigatório caso escolha 'Receber com ressalvas')..."
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyTurno === p.turno_id}
                        onClick={() => void confirmar(p, 'RECEBIDA')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Confirmar recebimento</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyTurno === p.turno_id}
                        onClick={() => void confirmar(p, 'RECEBIDA_COM_RESSALVAS')}
                        className="px-4 py-2 text-xs font-semibold rounded-lg border border-amber-400 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 disabled:opacity-50 cursor-pointer"
                      >
                        Receber com ressalvas
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
