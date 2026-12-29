import { Plus, ShieldCheck } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { apiRequest } from '../../lib/api';
import {
  calcularResumoFinanceiro,
  formatBRL,
  formatDateTimeBR,
  gerarUUID,
  labelTipoMov,
  parseBRLToCentavos,
} from '../../lib/format';
import type { AppStatePayload, TipoMovimentacao, Turno } from '../../types/domain';

interface FinanceiroViewProps {
  state: AppStatePayload;
  turnoAtivo: Turno | null;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
}

export function FinanceiroView({
  state,
  turnoAtivo,
  onRefresh,
  onNotify,
}: FinanceiroViewProps) {
  const [tipo, setTipo] = useState<TipoMovimentacao>('ENTRADA');
  const [valorStr, setValorStr] = useState('');
  const [descricao, setDescricao] = useState('');
  const [justificativa, setJustificativa] = useState('');
  const [cliente, setCliente] = useState('');
  const [matricula, setMatricula] = useState('');
  const [plano, setPlano] = useState('');
  const [operacaoId, setOperacaoId] = useState(() => gerarUUID());
  const [submitting, setSubmitting] = useState(false);

  const movsTurno = useMemo(() => {
    if (!turnoAtivo) return state.movimentacoes_financeiras;
    return state.movimentacoes_financeiras.filter((m) => m.turno_id === turnoAtivo.id);
  }, [state.movimentacoes_financeiras, turnoAtivo]);

  const resumo = useMemo(() => {
    if (!turnoAtivo) return null;
    return calcularResumoFinanceiro(turnoAtivo.valor_inicial, movsTurno);
  }, [turnoAtivo, movsTurno]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!turnoAtivo) {
      onNotify('Abra um turno antes de registrar movimentações financeiras.', 'err');
      return;
    }
    const valorCentavos = parseBRLToCentavos(valorStr);
    if (valorCentavos === null || valorCentavos === 0) {
      onNotify('Informe um valor válido em reais (diferente de zero).', 'err');
      return;
    }
    if (tipo !== 'AJUSTE' && valorCentavos < 0) {
      onNotify('Use valores positivos para recebimentos, vendas e retiradas.', 'err');
      return;
    }
    if (tipo === 'AJUSTE' && !justificativa.trim()) {
      onNotify('Ajustes financeiros exigem justificativa obrigatória.', 'err');
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest('/api/movimentacoes', {
        method: 'POST',
        body: {
          operacao_id: operacaoId,
          turno_id: turnoAtivo.id,
          tipo,
          valor: valorCentavos,
          descricao: descricao.trim(),
          justificativa: justificativa.trim() || null,
          venda_plano:
            tipo === 'VENDA_PLANO'
              ? {
                  cliente: cliente.trim(),
                  matricula: matricula.trim(),
                  plano: plano.trim(),
                }
              : undefined,
        },
      });
      setValorStr('');
      setDescricao('');
      setJustificativa('');
      setCliente('');
      setMatricula('');
      setPlano('');
      setOperacaoId(gerarUUID());
      await onRefresh();
      onNotify('Movimentação financeira registrada e confirmada pelo servidor.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao registrar movimentação.', 'err');
    } finally {
      setSubmitting(false);
    }
  }

  const getUserName = (id: number) =>
    state.usuarios.find((u) => u.id === id)?.funcionario_nome || `#${id}`;

  return (
    <div className="space-y-6">
      {/* Financial Summary Strip */}
      {resumo && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Valor inicial</div>
            <div className="mt-1 text-lg font-mono font-semibold tabular-nums">
              {formatBRL(resumo.valor_inicial)}
            </div>
          </div>
          <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Recebimentos</div>
            <div className="mt-1 text-lg font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatBRL(resumo.entradas)}
            </div>
          </div>
          <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Vendas de planos</div>
            <div className="mt-1 text-lg font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatBRL(resumo.vendas_planos)}
            </div>
          </div>
          <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Retiradas</div>
            <div className="mt-1 text-lg font-mono font-semibold tabular-nums text-red-700 dark:text-red-400">
              {formatBRL(resumo.retiradas)}
            </div>
          </div>
          <div className="col-span-2 lg:col-span-1 bg-[#362569] dark:bg-[#2B1D56] border border-[#362569] dark:border-[#493485] rounded-xl p-4 text-white">
            <div className="text-[11px] text-slate-300">Saldo esperado</div>
            <div className="mt-1 text-lg font-mono font-semibold tabular-nums">
              {formatBRL(resumo.saldo_esperado)}
            </div>
          </div>
        </div>
      )}

      {/* New Movement Form */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Registrar movimentação financeira
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Lançamentos são imutáveis, auditáveis e protegidos contra duplicidade por ID único.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span className="font-mono">{operacaoId.slice(0, 8)}</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Tipo de operação
              </label>
              <select
                value={tipo}
                onChange={(e) => setTipo(e.target.value as TipoMovimentacao)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              >
                <option value="ENTRADA">Recebimento em dinheiro</option>
                <option value="VENDA_PLANO">Venda de plano em espécie</option>
                <option value="RETIRADA">Retirada de caixa</option>
                <option value="AJUSTE">Ajuste financeiro autorizado</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Valor (R$) {tipo === 'AJUSTE' ? '(aceita sinal negativo)' : ''}
              </label>
              <input
                type="text"
                required
                inputMode="decimal"
                value={valorStr}
                onChange={(e) => setValorStr(e.target.value)}
                placeholder="Ex.: 99,90"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Descrição
              </label>
              <input
                type="text"
                required
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Ex.: Mensalidade plano anual"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
            </div>
          </div>

          {tipo === 'VENDA_PLANO' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A]/60 border border-[#E4E1F0] dark:border-[#2F2357]">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Nome do cliente
                </label>
                <input
                  type="text"
                  required
                  value={cliente}
                  onChange={(e) => setCliente(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Matrícula
                </label>
                <input
                  type="text"
                  required
                  value={matricula}
                  onChange={(e) => setMatricula(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Tipo de plano
                </label>
                <input
                  type="text"
                  required
                  value={plano}
                  onChange={(e) => setPlano(e.target.value)}
                  placeholder="Ex.: Mensal / Anual"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                />
              </div>
            </div>
          )}

          {(tipo === 'AJUSTE' || tipo === 'RETIRADA') && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Justificativa {tipo === 'AJUSTE' ? '(obrigatória)' : '(opcional)'}
              </label>
              <input
                type="text"
                required={tipo === 'AJUSTE'}
                value={justificativa}
                onChange={(e) => setJustificativa(e.target.value)}
                placeholder="Motivo ou autorização da operação..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={!turnoAtivo || turnoAtivo.status === 'ENCERRADO' || submitting}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{submitting ? 'Confirmando no servidor...' : 'Registrar lançamento'}</span>
          </button>
        </form>
      </section>

      {/* Immutable Financial Ledger Table */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E1F0] dark:border-[#2F2357] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {turnoAtivo
              ? `Extrato do turno #${turnoAtivo.id}`
              : 'Extrato geral de movimentações'}
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {movsTurno.length} registro(s)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F7F5FC] dark:bg-[#140E2A]/80 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left font-medium px-4 py-2.5">Data/Hora</th>
                <th className="text-left font-medium px-4 py-2.5">Tipo</th>
                <th className="text-left font-medium px-4 py-2.5">Descrição / Detalhes</th>
                <th className="text-left font-medium px-4 py-2.5">Responsável</th>
                <th className="text-left font-medium px-4 py-2.5">Terminal</th>
                <th className="text-right font-medium px-4 py-2.5">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
              {movsTurno.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-slate-500 dark:text-slate-400">
                    Nenhuma movimentação financeira registrada.
                  </td>
                </tr>
              ) : (
                movsTurno.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                      {formatDateTimeBR(m.criado_em)}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap font-medium">
                      {labelTipoMov(m.tipo)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div>{m.descricao}</div>
                      {m.venda_plano && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Cliente: {m.venda_plano.cliente} · Matrícula {m.venda_plano.matricula} ·{' '}
                          {m.venda_plano.plano}
                        </div>
                      )}
                      {m.justificativa && (
                        <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                          Justificativa: {m.justificativa}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5">{getUserName(m.usuario_id)}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-500">{m.terminal}</td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        m.tipo === 'RETIRADA' || m.valor < 0
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {m.tipo === 'RETIRADA'
                        ? `-${formatBRL(m.valor)}`
                        : m.valor > 0
                          ? `+${formatBRL(m.valor)}`
                          : formatBRL(m.valor)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
