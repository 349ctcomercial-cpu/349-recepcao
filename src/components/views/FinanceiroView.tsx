import {
  AlertCircle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  CreditCard,
  Plus,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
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
import type {
  AppStatePayload,
  TipoMovimentacao,
  Turno,
  UsuarioPublico,
  ViewRoute,
} from '../../types/domain';

interface FinanceiroViewProps {
  state: AppStatePayload;
  usuario: UsuarioPublico;
  turnoAtivo: Turno | null;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
  onNavigate?: (route: ViewRoute) => void;
}

const OPERACOES: Array<{
  tipo: TipoMovimentacao;
  titulo: string;
  ajuda: string;
  icon: typeof ArrowDownLeft;
}> = [
  {
    tipo: 'ENTRADA',
    titulo: 'Entrada / Recebimento',
    ajuda: 'Dinheiro que entrou no caixa (diária, água, taxa, etc.).',
    icon: ArrowDownLeft,
  },
  {
    tipo: 'VENDA_PLANO',
    titulo: 'Venda de plano',
    ajuda: 'Pagamento de plano em espécie com dados do aluno.',
    icon: CreditCard,
  },
  {
    tipo: 'RETIRADA',
    titulo: 'Retirada / Sangria',
    ajuda: 'Dinheiro que saiu do caixa (coleta, despesa, troco).',
    icon: ArrowUpRight,
  },
  {
    tipo: 'AJUSTE',
    titulo: 'Ajuste de caixa',
    ajuda: 'Correção autorizada (aceita valor positivo ou negativo).',
    icon: SlidersHorizontal,
  },
];

export function FinanceiroView({
  state,
  usuario,
  turnoAtivo,
  onRefresh,
  onNotify,
  onNavigate,
}: FinanceiroViewProps) {
  const [tipo, setTipo] = useState<TipoMovimentacao>('ENTRADA');
  const [valorStr, setValorStr] = useState('');
  const [valorRecebidoStr, setValorRecebidoStr] = useState('');
  const [descricao, setDescricao] = useState('');
  const [justificativa, setJustificativa] = useState('');
  const [cliente, setCliente] = useState('');
  const [matricula, setMatricula] = useState('');
  const [plano, setPlano] = useState('');
  const [operacaoId, setOperacaoId] = useState(() => gerarUUID());
  const [filtroTipo, setFiltroTipo] = useState<'TODOS' | TipoMovimentacao>('TODOS');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteMovId, setConfirmDeleteMovId] = useState<number | null>(null);
  const [deletingMovId, setDeletingMovId] = useState<number | null>(null);

  const isAdmin = usuario.perfil === 'ADMINISTRADOR';
  const planosAtivos = useMemo(
    () => (state.planos || []).filter((p) => p.ativo),
    [state.planos]
  );

  const movsTurno = useMemo(() => {
    if (!turnoAtivo) return state.movimentacoes_financeiras;
    return state.movimentacoes_financeiras.filter((m) => m.turno_id === turnoAtivo.id);
  }, [state.movimentacoes_financeiras, turnoAtivo]);

  const movsFiltradas = useMemo(() => {
    if (filtroTipo === 'TODOS') return movsTurno;
    return movsTurno.filter((m) => m.tipo === filtroTipo);
  }, [movsTurno, filtroTipo]);

  const resumo = useMemo(() => {
    if (!turnoAtivo) return null;
    return calcularResumoFinanceiro(turnoAtivo.valor_inicial, movsTurno);
  }, [turnoAtivo, movsTurno]);

  const valorDigitadoCentavos = parseBRLToCentavos(valorStr);
  const valorRecebidoCentavos = parseBRLToCentavos(valorRecebidoStr);

  const infoTroco = useMemo(() => {
    if (tipo !== 'ENTRADA' && tipo !== 'VENDA_PLANO') return null;
    if (valorDigitadoCentavos === null || valorDigitadoCentavos <= 0) return null;
    if (!valorRecebidoStr.trim() || valorRecebidoCentavos === null || valorRecebidoCentavos <= 0) {
      return null;
    }
    const troco = valorRecebidoCentavos - valorDigitadoCentavos;
    return {
      recebido: valorRecebidoCentavos,
      troco,
      insuficienteCliente: troco < 0,
      insuficienteGaveta: troco > 0 && resumo !== null && troco > resumo.saldo_esperado,
    };
  }, [tipo, valorDigitadoCentavos, valorRecebidoStr, valorRecebidoCentavos, resumo]);

  const notasRapidas = useMemo(() => {
    if (valorDigitadoCentavos === null || valorDigitadoCentavos <= 0) return [];
    const base = [2000, 5000, 10000, 15000, 20000, 30000, 50000];
    const above = base.filter((b) => b > valorDigitadoCentavos);
    const nextFifty = Math.ceil((valorDigitadoCentavos + 1) / 5000) * 5000;
    const nextHundred = Math.ceil((valorDigitadoCentavos + 1) / 10000) * 10000;
    const merged = Array.from(new Set([...above, nextFifty, nextHundred]))
      .filter((v) => v > valorDigitadoCentavos)
      .sort((a, b) => a - b)
      .slice(0, 4);
    return merged;
  }, [valorDigitadoCentavos]);

  const previsaoAposLancamento = useMemo(() => {
    if (!resumo || valorDigitadoCentavos === null || valorDigitadoCentavos === 0) return null;
    if (tipo !== 'AJUSTE' && valorDigitadoCentavos < 0) return null;
    const delta = tipo === 'RETIRADA' ? -valorDigitadoCentavos : valorDigitadoCentavos;
    return {
      delta,
      novoSaldo: resumo.saldo_esperado + delta,
    };
  }, [resumo, valorDigitadoCentavos, tipo]);

  const opAtual = OPERACOES.find((o) => o.tipo === tipo)!;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!turnoAtivo) {
      setFormError('Você precisa abrir um turno antes de lançar valores no caixa.');
      return;
    }
    const valorCentavos = parseBRLToCentavos(valorStr);
    if (valorCentavos === null || valorCentavos === 0) {
      setFormError('Informe um valor válido em reais (diferente de zero, ex.: 50,00).');
      return;
    }
    if (tipo !== 'AJUSTE' && valorCentavos < 0) {
      setFormError('Digite apenas valores positivos. Para retirar dinheiro, escolha "Retirada / Sangria".');
      return;
    }
    if (tipo === 'AJUSTE' && !justificativa.trim()) {
      setFormError('Ajustes de caixa exigem preencher o motivo / autorização.');
      return;
    }
    if (!descricao.trim()) {
      setFormError('Escreva uma descrição curta para identificar este lançamento.');
      return;
    }

    let recebidoParaEnviar: number | null = null;
    if ((tipo === 'ENTRADA' || tipo === 'VENDA_PLANO') && valorRecebidoStr.trim()) {
      if (valorRecebidoCentavos === null || valorRecebidoCentavos <= 0) {
        setFormError('Informe um valor válido em "Dinheiro entregue pelo cliente" ou deixe em branco.');
        return;
      }
      if (valorRecebidoCentavos < valorCentavos) {
        setFormError('O valor entregue pelo cliente não pode ser menor que o valor cobrado.');
        return;
      }
      recebidoParaEnviar = valorRecebidoCentavos;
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
          valor_recebido_cliente: recebidoParaEnviar,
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
      setValorRecebidoStr('');
      setDescricao('');
      setJustificativa('');
      setCliente('');
      setMatricula('');
      setPlano('');
      setOperacaoId(gerarUUID());
      await onRefresh();
      onNotify(
        recebidoParaEnviar && recebidoParaEnviar > valorCentavos
          ? `Lançamento salvo! Troco a devolver: ${formatBRL(recebidoParaEnviar - valorCentavos)}.`
          : 'Lançamento registrado no caixa com sucesso.',
        'ok'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao registrar movimentação.';
      setFormError(msg);
      onNotify(msg, 'err');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAdminExcluirMov(id: number) {
    setDeletingMovId(id);
    setFormError(null);
    try {
      await apiRequest(`/api/admin/movimentacoes/${id}`, { method: 'DELETE' });
      setConfirmDeleteMovId(null);
      await onRefresh();
      onNotify(`Lançamento #${id} excluído e saldo recalculado.`, 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao excluir lançamento.';
      setFormError(msg);
      onNotify(msg, 'err');
    } finally {
      setDeletingMovId(null);
    }
  }

  const getUserName = (id: number) =>
    state.usuarios.find((u) => u.id === id)?.funcionario_nome || `#${id}`;

  return (
    <div className="space-y-6 view-enter">
      {/* Empty Shift Guidance */}
      {!turnoAtivo && (
        <section className="bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/60 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-xs text-amber-900 dark:text-amber-200 space-y-1">
            <div className="font-semibold text-sm">Nenhum turno aberto no momento</div>
            <p>
              Para lançar entradas, vendas ou retiradas no caixa, primeiro abra o seu turno informando o valor inicial da gaveta.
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

      {/* Financial Summary Strip */}
      {resumo && (
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Valor inicial</div>
            <div className="mt-1 text-base font-mono font-semibold tabular-nums">
              {formatBRL(resumo.valor_inicial)}
            </div>
          </div>
          <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Entradas</div>
            <div className="mt-1 text-base font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              +{formatBRL(resumo.entradas)}
            </div>
          </div>
          <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Vendas de planos</div>
            <div className="mt-1 text-base font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              +{formatBRL(resumo.vendas_planos)}
            </div>
          </div>
          <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Retiradas</div>
            <div className="mt-1 text-base font-mono font-semibold tabular-nums text-red-700 dark:text-red-400">
              -{formatBRL(resumo.retiradas)}
            </div>
          </div>
          <div
            className={`border rounded-xl p-4 ${
              resumo.ajustes !== 0
                ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-300 dark:border-amber-800'
                : 'bg-white dark:bg-[#1B1336] border-[#E4E1F0] dark:border-[#2F2357]'
            }`}
          >
            <div className="text-[11px] text-slate-600 dark:text-slate-300">Ajustes aplicados</div>
            <div
              className={`mt-1 text-base font-mono font-semibold tabular-nums ${
                resumo.ajustes !== 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500'
              }`}
            >
              {resumo.ajustes > 0 ? `+${formatBRL(resumo.ajustes)}` : formatBRL(resumo.ajustes)}
            </div>
          </div>
          <div className="col-span-2 lg:col-span-1 bg-[#362569] dark:bg-[#2B1D56] border border-[#362569] dark:border-[#493485] rounded-xl p-4 text-white">
            <div className="text-[11px] text-slate-200">Saldo esperado</div>
            <div className="mt-1 text-base font-mono font-bold tabular-nums text-[#E4FE43]">
              {formatBRL(resumo.saldo_esperado)}
            </div>
            {resumo.ajustes !== 0 && (
              <div className="text-[10px] text-[#E4FE43]/85 mt-0.5">Já recalculado com ajustes</div>
            )}
          </div>
        </div>
      )}

      {/* New Movement Form */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6">
        <div className="mb-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Lançar no caixa
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Escolha abaixo o tipo de movimentação, informe o valor e uma descrição simples.
            Cada lançamento fica salvo com data, hora e responsável (sem possibilidade de exclusão).
          </p>
        </div>

        {/* One-click operation type cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
          {OPERACOES.map((op) => {
            const Icon = op.icon;
            const active = tipo === op.tipo;
            return (
              <button
                key={op.tipo}
                type="button"
                onClick={() => {
                  setTipo(op.tipo);
                  setValorRecebidoStr('');
                  setFormError(null);
                }}
                className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#362569] border-[#362569] text-white dark:bg-[#E4FE43] dark:border-[#E4FE43] dark:text-[#1D123D]'
                    : 'bg-[#F7F5FC] dark:bg-[#140E2A] border-[#E4E1F0] dark:border-[#2F2357] text-slate-800 dark:text-slate-200 hover:border-[#4E3596]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{op.titulo}</span>
                </div>
                <p
                  className={`text-[11px] mt-1 leading-snug ${
                    active ? 'opacity-90' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {op.ajuda}
                </p>
              </button>
            );
          })}
        </div>

        {formError && (
          <div className="mb-4 flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Valor (R$) {tipo === 'AJUSTE' ? '(ex.: 10,00 ou -10,00)' : ''}
              </label>
              <input
                type="text"
                required
                inputMode="decimal"
                value={valorStr}
                onChange={(e) => setValorStr(e.target.value)}
                placeholder={tipo === 'RETIRADA' ? 'Ex.: 100,00' : 'Ex.: 99,90'}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-[#4E3596]/30"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Descrição ({opAtual.titulo})
              </label>
              <input
                type="text"
                required
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder={
                  tipo === 'ENTRADA'
                    ? 'Ex.: Diária visitante, garrafa de água...'
                    : tipo === 'VENDA_PLANO'
                      ? 'Ex.: Mensalidade paga em dinheiro'
                      : tipo === 'RETIRADA'
                        ? 'Ex.: Sangria enviada ao cofre / pagamento motoboy'
                        : 'Ex.: Correção de troco digitado errado'
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-[#4E3596]/30"
              />
            </div>
          </div>

          {tipo === 'VENDA_PLANO' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A]/60 border border-[#E4E1F0] dark:border-[#2F2357]">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Nome do aluno / cliente
                </label>
                <input
                  type="text"
                  required
                  value={cliente}
                  onChange={(e) => setCliente(e.target.value)}
                  placeholder="Nome completo"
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
                  placeholder="Ex.: 1042"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Plano vendido (lista do Admin)
                </label>
                <select
                  required
                  value={planosAtivos.some((p) => p.nome === plano) ? plano : plano ? '__OUTRO__' : ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__OUTRO__') {
                      setPlano('');
                      return;
                    }
                    const found = planosAtivos.find((p) => p.nome === val);
                    setPlano(val);
                    if (found && found.valor_padrao !== null) {
                      setValorStr((found.valor_padrao / 100).toFixed(2).replace('.', ','));
                    }
                    if (found && !descricao.trim()) {
                      setDescricao(`Venda plano ${found.nome}`);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                >
                  <option value="">Selecione um plano...</option>
                  {planosAtivos.map((p) => (
                    <option key={p.id} value={p.nome}>
                      {p.nome}
                      {p.valor_padrao !== null ? ` — ${formatBRL(p.valor_padrao)}` : ''}
                    </option>
                  ))}
                  <option value="__OUTRO__">Outro (digitar manualmente)</option>
                </select>
                {!planosAtivos.some((p) => p.nome === plano) && (
                  <input
                    type="text"
                    required
                    value={plano}
                    onChange={(e) => setPlano(e.target.value)}
                    placeholder="Digite o nome do plano"
                    className="mt-2 w-full px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                  />
                )}
              </div>
            </div>
          )}

          {(tipo === 'ENTRADA' || tipo === 'VENDA_PLANO') && (
            <div className="p-4 rounded-xl bg-[#FAF9FE] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                  <Banknote className="w-4 h-4 text-brand shrink-0" />
                  <span>Dinheiro físico e cálculo de troco (opcional)</span>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Informe quanto o cliente entregou para calcular o troco e registrar no extrato.
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Quanto o cliente deu em dinheiro (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={valorRecebidoStr}
                    onChange={(e) => setValorRecebidoStr(e.target.value)}
                    placeholder={
                      valorDigitadoCentavos && valorDigitadoCentavos > 0
                        ? `Ex.: ${((Math.ceil(valorDigitadoCentavos / 5000) * 5000) / 100)
                            .toFixed(2)
                            .replace('.', ',')}`
                        : 'Ex.: 200,00'
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336]"
                  />
                </div>

                <div className="md:col-span-2 flex flex-wrap gap-1.5">
                  {valorDigitadoCentavos !== null && valorDigitadoCentavos > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setValorRecebidoStr(
                          (valorDigitadoCentavos / 100).toFixed(2).replace('.', ',')
                        )
                      }
                      className="px-2.5 py-2 text-[11px] font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336] hover:bg-[#F2EFFB] dark:hover:bg-[#261B4B] cursor-pointer whitespace-nowrap"
                    >
                      Exato ({formatBRL(valorDigitadoCentavos)})
                    </button>
                  )}
                  {notasRapidas.map((nota) => (
                    <button
                      key={nota}
                      type="button"
                      onClick={() =>
                        setValorRecebidoStr((nota / 100).toFixed(2).replace('.', ','))
                      }
                      className="px-2.5 py-2 text-[11px] font-mono tabular-nums font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336] hover:bg-[#F2EFFB] dark:hover:bg-[#261B4B] cursor-pointer whitespace-nowrap"
                    >
                      {formatBRL(nota)}
                    </button>
                  ))}
                  {valorRecebidoStr && (
                    <button
                      type="button"
                      onClick={() => setValorRecebidoStr('')}
                      className="px-2.5 py-2 text-[11px] font-medium rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                    >
                      Limpar
                    </button>
                  )}
                </div>
              </div>

              {infoTroco && (
                <div
                  className={`p-3 rounded-lg border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    infoTroco.insuficienteCliente
                      ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300'
                      : infoTroco.insuficienteGaveta
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                        : 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900/60 text-emerald-900 dark:text-emerald-200'
                  }`}
                >
                  {infoTroco.insuficienteCliente ? (
                    <span>
                      Faltam{' '}
                      <strong className="font-mono tabular-nums">
                        {formatBRL(Math.abs(infoTroco.troco))}
                      </strong>{' '}
                      para completar o valor cobrado.
                    </span>
                  ) : (
                    <>
                      <div className="flex flex-wrap gap-x-4 gap-y-1">
                        <span>
                          Entra no caixa:{' '}
                          <strong className="font-mono tabular-nums">
                            +{formatBRL(infoTroco.recebido)}
                          </strong>
                        </span>
                        <span>
                          Sai de troco:{' '}
                          <strong className="font-mono tabular-nums">
                            -{formatBRL(infoTroco.troco)}
                          </strong>
                        </span>
                        {valorDigitadoCentavos !== null && (
                          <span>
                            Fica líquido:{' '}
                            <strong className="font-mono tabular-nums">
                              +{formatBRL(valorDigitadoCentavos)}
                            </strong>
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-mono tabular-nums font-bold whitespace-nowrap">
                        {infoTroco.troco > 0
                          ? `Devolver ${formatBRL(infoTroco.troco)}`
                          : 'Sem troco'}
                      </div>
                    </>
                  )}
                </div>
              )}

              {infoTroco?.insuficienteGaveta && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                  Atenção: o troco de {formatBRL(infoTroco.troco)} é maior que o saldo atual em
                  gaveta ({resumo ? formatBRL(resumo.saldo_esperado) : 'R$ 0,00'}). Confira se há
                  notas menores disponíveis antes de confirmar.
                </p>
              )}
            </div>
          )}

          {previsaoAposLancamento && resumo && (
            <div className="p-3 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#372866] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-600 dark:text-slate-300">
                <strong>Previsão inteligente:</strong> com este lançamento líquido de{' '}
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    previsaoAposLancamento.delta < 0
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {previsaoAposLancamento.delta > 0
                    ? `+${formatBRL(previsaoAposLancamento.delta)}`
                    : formatBRL(previsaoAposLancamento.delta)}
                </span>
                , o saldo esperado passa de{' '}
                <span className="font-mono tabular-nums">{formatBRL(resumo.saldo_esperado)}</span>{' '}
                para:
              </span>
              <span className="font-mono tabular-nums text-sm font-bold text-brand">
                {formatBRL(previsaoAposLancamento.novoSaldo)}
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {tipo === 'AJUSTE'
                ? 'Motivo e quem autorizou o ajuste (obrigatório)'
                : tipo === 'RETIRADA'
                  ? 'Quem recebeu o dinheiro / observação (opcional, recomendado)'
                  : 'Observação sobre o pagamento ou troco (opcional)'}
            </label>
            <input
              type="text"
              required={tipo === 'AJUSTE'}
              value={justificativa}
              onChange={(e) => setJustificativa(e.target.value)}
              placeholder={
                tipo === 'AJUSTE'
                  ? 'Ex.: Autorizado pela gerência para corrigir lançamento anterior'
                  : tipo === 'RETIRADA'
                    ? 'Ex.: Entregue para o gerente / colocado no cofre'
                    : 'Ex.: Devolvido em moedas, cliente ficou com crédito de R$ 0,10...'
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={!turnoAtivo || turnoAtivo.status === 'ENCERRADO' || submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{submitting ? 'Salvando...' : `Registrar ${opAtual.titulo.toLowerCase()}`}</span>
            </button>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Se precisar corrigir um valor depois, faça um novo lançamento de <strong>Ajuste de caixa</strong>.
            </span>
          </div>
        </form>
      </section>

      {/* Immutable Financial Ledger Table */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E1F0] dark:border-[#2F2357] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {turnoAtivo
                ? `Extrato do turno #${turnoAtivo.id}`
                : 'Extrato geral de movimentações'}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {movsFiltradas.length} lançamento(s) exibido(s)
            </p>
          </div>
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#140E2A] rounded-lg border border-[#E4E1F0] dark:border-[#2F2357]">
            {(
              [
                { value: 'TODOS', label: 'Todos' },
                { value: 'ENTRADA', label: 'Entradas' },
                { value: 'VENDA_PLANO', label: 'Planos' },
                { value: 'RETIRADA', label: 'Retiradas' },
                { value: 'AJUSTE', label: 'Ajustes' },
              ] as const
            ).map((f) => (
              <button
                key={f.value}
                type="button"
                onClick={() => setFiltroTipo(f.value)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  filtroTipo === f.value
                    ? 'bg-white dark:bg-[#2A1E52] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F7F5FC] dark:bg-[#140E2A]/80 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left font-medium px-4 py-2.5">Data/Hora</th>
                <th className="text-left font-medium px-4 py-2.5">Tipo</th>
                <th className="text-left font-medium px-4 py-2.5">Descrição e detalhes</th>
                <th className="text-left font-medium px-4 py-2.5">Responsável</th>
                <th className="text-right font-medium px-4 py-2.5">Valor</th>
                {isAdmin && <th className="text-right font-medium px-4 py-2.5">Admin</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
              {movsFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} className="text-center py-8 text-slate-500 dark:text-slate-400">
                    Nenhum lançamento encontrado para este filtro.
                  </td>
                </tr>
              ) : (
                movsFiltradas.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                      {formatDateTimeBR(m.criado_em)}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap font-medium">
                      {labelTipoMov(m.tipo)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="text-slate-900 dark:text-slate-100">{m.descricao}</div>
                      {m.venda_plano && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Aluno: {m.venda_plano.cliente} · Matrícula {m.venda_plano.matricula} ·{' '}
                          {m.venda_plano.plano}
                        </div>
                      )}
                      {m.justificativa && (
                        <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                          Obs.: {m.justificativa}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5">{getUserName(m.usuario_id)}</td>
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
                    {isAdmin && (
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        {confirmDeleteMovId === m.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingMovId === m.id}
                              onClick={() => void handleAdminExcluirMov(m.id)}
                              className="px-2 py-1 text-[11px] font-semibold rounded bg-red-700 hover:bg-red-800 text-white disabled:opacity-50 cursor-pointer"
                            >
                              {deletingMovId === m.id ? '...' : 'Confirmar'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMovId(null)}
                              className="px-2 py-1 text-[11px] font-medium rounded border border-[#DFDCEB] dark:border-[#372866] cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMovId(m.id)}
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
      </section>
    </div>
  );
}
