import { CheckCircle2, Lock, Plus, Trash2 } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { apiRequest } from '../../lib/api';
import {
  calcularResumoFinanceiro,
  formatBRL,
  formatDateBR,
  formatDateTimeBR,
  labelStatusTurno,
  parseBRLToCentavos,
  todayISO,
} from '../../lib/format';
import type { AppStatePayload, Turno, UsuarioPublico } from '../../types/domain';

interface TurnoViewProps {
  state: AppStatePayload;
  usuario: UsuarioPublico;
  turnoAtivo: Turno | null;
  onSelectTurno: (id: number) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
}

export function TurnoView({
  state,
  usuario,
  turnoAtivo,
  onSelectTurno,
  onRefresh,
  onNotify,
}: TurnoViewProps) {
  const [dataOp, setDataOp] = useState(todayISO());
  const [configId, setConfigId] = useState<number>(state.configuracoes_turnos[0]?.id || 1);
  const [valorInicial, setValorInicial] = useState('150,00');
  const [entreguePor, setEntreguePor] = useState<string>('');
  const [obsIniciais, setObsIniciais] = useState('');
  const [submittingOpen, setSubmittingOpen] = useState(false);

  // Closing shift state
  const [valorEntregue, setValorEntregue] = useState('');
  const [justificativa, setJustificativa] = useState('');
  const [obsFinais, setObsFinais] = useState('');
  const [pendenciaInput, setPendenciaInput] = useState('');
  const [pendencias, setPendencias] = useState<string[]>([]);
  const [confirmCloseModal, setConfirmCloseModal] = useState(false);
  const [submittingClose, setSubmittingClose] = useState(false);

  const resumoAtivo = useMemo(() => {
    if (!turnoAtivo) return null;
    const movs = state.movimentacoes_financeiras.filter((m) => m.turno_id === turnoAtivo.id);
    return calcularResumoFinanceiro(turnoAtivo.valor_inicial, movs);
  }, [state.movimentacoes_financeiras, turnoAtivo]);

  const valorEntregueCentavos = parseBRLToCentavos(valorEntregue);
  const diferencaPrevista =
    resumoAtivo && valorEntregueCentavos !== null
      ? valorEntregueCentavos - resumoAtivo.saldo_esperado
      : null;

  async function handleAbrirTurno(e: React.FormEvent) {
    e.preventDefault();
    const centavos = parseBRLToCentavos(valorInicial);
    if (centavos === null || centavos < 0) {
      onNotify('Informe um valor inicial válido em reais (ex.: 150,00).', 'err');
      return;
    }
    setSubmittingOpen(true);
    try {
      const criado = await apiRequest<Turno>('/api/turnos/abrir', {
        method: 'POST',
        body: {
          data_operacao: dataOp,
          configuracao_id: configId,
          valor_inicial: centavos,
          entregue_por: entreguePor ? Number(entreguePor) : null,
          observacoes: obsIniciais.trim() || null,
        },
      });
      setObsIniciais('');
      onSelectTurno(criado.id);
      await onRefresh();
      onNotify(`Turno #${criado.id} aberto com sucesso.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao abrir turno.', 'err');
    } finally {
      setSubmittingOpen(false);
    }
  }

  function addPendencia() {
    const clean = pendenciaInput.trim();
    if (!clean) return;
    setPendencias((prev) => [...prev, clean]);
    setPendenciaInput('');
  }

  async function handleEncerrarTurno() {
    if (!turnoAtivo || !resumoAtivo) return;
    if (valorEntregueCentavos === null || valorEntregueCentavos < 0) {
      onNotify('Informe o valor efetivamente entregue em dinheiro.', 'err');
      return;
    }
    if (diferencaPrevista !== 0 && !justificativa.trim()) {
      onNotify('Há divergência de caixa. Preencha a justificativa obrigatória.', 'err');
      return;
    }
    setSubmittingClose(true);
    try {
      await apiRequest(`/api/turnos/${turnoAtivo.id}/encerrar`, {
        method: 'POST',
        body: {
          valor_entregue: valorEntregueCentavos,
          justificativa: justificativa.trim() || null,
          observacoes_finais: obsFinais.trim() || null,
          pendencias_transmitidas: pendencias,
        },
      });
      setConfirmCloseModal(false);
      setValorEntregue('');
      setJustificativa('');
      setObsFinais('');
      setPendencias([]);
      await onRefresh();
      onNotify('Turno encerrado e passagem de serviço gerada.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao encerrar turno.', 'err');
    } finally {
      setSubmittingClose(false);
    }
  }

  const getUserName = (id: number | null | undefined) => {
    if (!id) return '—';
    return state.usuarios.find((u) => u.id === id)?.funcionario_nome || `#${id}`;
  };
  const getCfgName = (id: number) => {
    const c = state.configuracoes_turnos.find((x) => x.id === id);
    return c ? `${c.nome} (${c.entrada}–${c.saida})` : `#${id}`;
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Open New Shift */}
        <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6">
          <div className="mb-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Abrir novo turno
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Responsável automático: <span className="font-medium">{usuario.funcionario_nome}</span>.
              O servidor bloqueia turnos duplicados na mesma data e período.
            </p>
          </div>

          <form onSubmit={handleAbrirTurno} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Data de operação
                </label>
                <input
                  type="date"
                  required
                  value={dataOp}
                  onChange={(e) => setDataOp(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Período / Turno
                </label>
                <select
                  value={configId}
                  onChange={(e) => setConfigId(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                >
                  {state.configuracoes_turnos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome} ({c.entrada}–{c.saida})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Assunção de caixa (R$)
                </label>
                <input
                  type="text"
                  required
                  inputMode="decimal"
                  value={valorInicial}
                  onChange={(e) => setValorInicial(e.target.value)}
                  placeholder="150,00"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Caixa entregue por
                </label>
                <select
                  value={entreguePor}
                  onChange={(e) => setEntreguePor(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                >
                  <option value="">Não especificado</option>
                  {state.funcionarios
                    .filter((f) => f.ativo)
                    .map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.nome}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Observações iniciais
              </label>
              <textarea
                rows={3}
                value={obsIniciais}
                onChange={(e) => setObsIniciais(e.target.value)}
                placeholder="Condições encontradas ao assumir o serviço..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
            </div>

            <button
              type="submit"
              disabled={submittingOpen}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{submittingOpen ? 'Abrindo...' : 'Abrir turno'}</span>
            </button>
          </form>
        </section>

        {/* Close Active Shift */}
        <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6">
          <div className="mb-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Encerramento do turno selecionado
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              O saldo esperado é apurado exclusivamente pelo servidor. Após encerrado, o turno é
              bloqueado contra alterações.
            </p>
          </div>

          {!turnoAtivo || !resumoAtivo ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-[#E4E1F0] dark:border-[#2F2357] rounded-lg">
              Nenhum turno aberto selecionado. Abra um turno ou selecione um registro em andamento
              na tabela abaixo.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A]/60 border border-[#E4E1F0] dark:border-[#2F2357] space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Turno</span>
                  <span className="font-semibold">
                    #{turnoAtivo.id} · {formatDateBR(turnoAtivo.data_operacao)} ·{' '}
                    {getCfgName(turnoAtivo.configuracao_id)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Valor inicial</span>
                  <span className="font-mono tabular-nums">{formatBRL(resumoAtivo.valor_inicial)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">
                    Entradas + Vendas de planos
                  </span>
                  <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    +{formatBRL(resumoAtivo.entradas + resumoAtivo.vendas_planos)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Retiradas</span>
                  <span className="font-mono tabular-nums text-red-700 dark:text-red-400">
                    -{formatBRL(resumoAtivo.retiradas)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Ajustes autorizados</span>
                  <span className="font-mono tabular-nums">{formatBRL(resumoAtivo.ajustes)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#DFDCEB] dark:border-[#372866] text-sm font-semibold">
                  <span>Saldo esperado</span>
                  <span className="font-mono tabular-nums">
                    {formatBRL(resumoAtivo.saldo_esperado)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Valor efetivamente entregue (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={valorEntregue}
                    onChange={(e) => setValorEntregue(e.target.value)}
                    placeholder="Ex.: 250,00"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Diferença calculada
                  </label>
                  <div
                    className={`px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-[#F7F5FC] dark:bg-[#140E2A]/60 ${
                      diferencaPrevista === null
                        ? 'text-slate-400'
                        : diferencaPrevista === 0
                          ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                          : 'text-red-700 dark:text-red-400 font-semibold'
                    }`}
                  >
                    {diferencaPrevista === null ? '—' : formatBRL(diferencaPrevista)}
                  </div>
                </div>
              </div>

              {diferencaPrevista !== null && diferencaPrevista !== 0 && (
                <div>
                  <label className="block text-xs font-medium text-red-700 dark:text-red-400 mb-1.5">
                    Justificativa obrigatória da divergência
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={justificativa}
                    onChange={(e) => setJustificativa(e.target.value)}
                    placeholder="Explique o motivo da diferença apurada..."
                    className="w-full px-3 py-2 text-sm rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-red-500/30"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Pendências transmitidas ao próximo turno
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={pendenciaInput}
                    onChange={(e) => setPendenciaInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addPendencia();
                      }
                    }}
                    placeholder="Ex.: Verificar impressora sem toner"
                    className="flex-1 px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addPendencia}
                    className="px-3 py-2 text-xs font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] cursor-pointer"
                  >
                    Adicionar
                  </button>
                </div>
                {pendencias.length > 0 && (
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {pendencias.map((p, idx) => (
                      <li
                        key={idx}
                        className="flex items-center justify-between gap-2 px-3 py-1.5 rounded bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357]"
                      >
                        <span>{p}</span>
                        <button
                          type="button"
                          onClick={() => setPendencias((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Observações finais
                </label>
                <textarea
                  rows={2}
                  value={obsFinais}
                  onChange={(e) => setObsFinais(e.target.value)}
                  placeholder="Resumo geral para quem assumir o próximo turno..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none"
                />
              </div>

              <button
                type="button"
                disabled={valorEntregueCentavos === null}
                onClick={() => setConfirmCloseModal(true)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>Encerrar turno e gerar passagem</span>
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Shifts Table */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E1F0] dark:border-[#2F2357]">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Turnos registrados
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F7F5FC] dark:bg-[#140E2A]/80 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left font-medium px-4 py-2.5">Turno</th>
                <th className="text-left font-medium px-4 py-2.5">Data</th>
                <th className="text-left font-medium px-4 py-2.5">Responsável</th>
                <th className="text-left font-medium px-4 py-2.5">Status</th>
                <th className="text-left font-medium px-4 py-2.5">Terminal</th>
                <th className="text-right font-medium px-4 py-2.5">Inicial</th>
                <th className="text-right font-medium px-4 py-2.5">Esperado</th>
                <th className="text-right font-medium px-4 py-2.5">Entregue</th>
                <th className="text-right font-medium px-4 py-2.5">Diferença</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
              {state.turnos.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-8 text-slate-500 dark:text-slate-400">
                    Nenhum turno registrado até o momento.
                  </td>
                </tr>
              ) : (
                state.turnos.map((t) => {
                  const selected = turnoAtivo?.id === t.id;
                  return (
                    <tr
                      key={t.id}
                      onClick={() => onSelectTurno(t.id)}
                      className={`cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[#EFEAFA] dark:bg-[#2A1E52]/65'
                          : 'hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B]/40'
                      }`}
                    >
                      <td className="px-4 py-2.5 font-medium whitespace-nowrap">
                        <span className="font-mono text-slate-400 mr-1.5">#{t.id}</span>
                        {getCfgName(t.configuracao_id).split(' (')[0]}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">
                        {formatDateBR(t.data_operacao)}
                      </td>
                      <td className="px-4 py-2.5">{getUserName(t.usuario_id)}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span
                          className={`font-medium ${
                            t.status === 'ENCERRADO'
                              ? 'text-slate-500 dark:text-slate-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {labelStatusTurno(t.status)}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-500">{t.terminal}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatBRL(t.valor_inicial)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {t.saldo_esperado !== null ? formatBRL(t.saldo_esperado) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {t.valor_entregue !== null ? formatBRL(t.valor_entregue) : '—'}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums font-medium ${
                          t.diferenca === null || t.diferenca === 0
                            ? 'text-slate-500'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {t.diferenca !== null ? formatBRL(t.diferenca) : '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Confirmation Modal */}
      {confirmCloseModal && turnoAtivo && resumoAtivo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Confirmar encerramento do turno #{turnoAtivo.id}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Esta ação é irreversível. O caixa será conferido com saldo esperado de{' '}
              <strong className="font-mono">{formatBRL(resumoAtivo.saldo_esperado)}</strong> e valor
              entregue de{' '}
              <strong className="font-mono">{formatBRL(valorEntregueCentavos ?? 0)}</strong>
              {diferencaPrevista !== 0 && (
                <>
                  {' '}
                  (divergência de{' '}
                  <strong className="font-mono text-red-700 dark:text-red-400">
                    {formatBRL(diferencaPrevista ?? 0)}
                  </strong>
                  )
                </>
              )}
              . Aberto em {formatDateTimeBR(turnoAtivo.aberto_em)}.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmCloseModal(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={submittingClose}
                onClick={handleEncerrarTurno}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-red-700 hover:bg-red-800 text-white disabled:opacity-60 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{submittingClose ? 'Encerrando...' : 'Confirmar encerramento'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
