import { useMemo, useState } from 'react';
import { formatDateTimeBR } from '../../lib/format';
import type { AppStatePayload } from '../../types/domain';

interface AuditoriaViewProps {
  state: AppStatePayload;
}

const AREA_LABELS: Record<string, string> = {
  turnos: 'Turnos',
  movimentacoes_financeiras: 'Caixa',
  vendas_planos: 'Vendas de planos',
  registros_checklist: 'Checklist',
  ocorrencias: 'Ocorrências',
  passagens_servico: 'Passagens',
  pendencias: 'Pendências',
  usuarios: 'Usuários',
  configuracoes_sistema: 'Configurações',
  backups: 'Sistema',
};

const ACAO_LABELS: Record<string, string> = {
  INSERT: 'Registro criado',
  UPDATE: 'Registro atualizado',
  DELETE: 'Registro excluído',
  ENCERRAR: 'Turno encerrado',
  CONFIRMAR: 'Passagem confirmada',
  EXCLUIR_TURNO_ADMIN: 'Turno excluído pelo admin',
  EXCLUIR_MOVIMENTACAO_ADMIN: 'Lançamento de caixa excluído pelo admin',
  EXCLUIR_OCORRENCIA_ADMIN: 'Ocorrência excluída pelo admin',
  EXCLUIR_PASSAGEM_ADMIN: 'Passagem excluída pelo admin',
  EXCLUIR_PENDENCIA_ADMIN: 'Pendência excluída pelo admin',
  EXCLUIR_CHECKLIST_ADMIN: 'Item de checklist excluído pelo admin',
  EXCLUIR_CONTA: 'Conta de usuário excluída',
  CRIAR_PLANO_ADMIN: 'Plano adicionado',
  EXCLUIR_PLANO_ADMIN: 'Plano excluído',
  ADICIONAR_PARTICIPANTE_TURNO: 'Participante adicionado ao turno',
  REMOVER_PARTICIPANTE_TURNO: 'Participante removido do turno',
  CONFIRMAR_PARTICIPACAO_TURNO: 'Fechamento confirmado por participante',
  PRIMEIRO_ACESSO_SENHA: 'Senha pessoal definida no 1º acesso',
  SENHA_REDEFINIDA: 'Senha redefinida pelo usuário',
  ENVIAR_RESET_SENHA: 'Link de nova senha enviado',
  RESOLVER_PENDENCIA: 'Pendência resolvida',
};

function labelArea(area: string): string {
  return AREA_LABELS[area] || area;
}

function labelAcao(acao: string): string {
  return ACAO_LABELS[acao] || acao.replace(/_/g, ' ').toLowerCase();
}

function resumoDetalhe(novo: Record<string, unknown> | null): string {
  if (!novo) return '—';
  const partes: string[] = [];
  if (novo.turno_id) partes.push(`Turno #${String(novo.turno_id)}`);
  else if (novo.id) partes.push(`Registro #${String(novo.id)}`);
  if (novo.nome && typeof novo.nome === 'string') partes.push(novo.nome);
  if (novo.titulo && typeof novo.titulo === 'string') partes.push(novo.titulo);
  if (novo.descricao && typeof novo.descricao === 'string') partes.push(novo.descricao);
  if (novo.objecao && typeof novo.objecao === 'string') partes.push(`Objeção: ${novo.objecao}`);
  if (novo.data_operacao && typeof novo.data_operacao === 'string') {
    partes.push(`Data: ${novo.data_operacao}`);
  }
  return partes.length > 0 ? partes.join(' · ') : 'Ação concluída';
}

export function AuditoriaView({ state }: AuditoriaViewProps) {
  const [areaFiltro, setAreaFiltro] = useState('TODAS');

  const areas = useMemo(() => {
    const s = new Set(state.auditoria.map((a) => a.tabela));
    return ['TODAS', ...Array.from(s)];
  }, [state.auditoria]);

  const rows = useMemo(() => {
    return state.auditoria.filter((a) =>
      areaFiltro === 'TODAS' ? true : a.tabela === areaFiltro
    );
  }, [state.auditoria, areaFiltro]);

  return (
    <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-[#E4E1F0] dark:border-[#2F2357] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Histórico de atividades
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Últimas {rows.length} ações realizadas no sistema em linguagem simples.
          </p>
        </div>
        <select
          value={areaFiltro}
          onChange={(e) => setAreaFiltro(e.target.value)}
          className="px-3 py-1.5 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
        >
          {areas.map((t) => (
            <option key={t} value={t}>
              {t === 'TODAS' ? 'Todas as áreas' : labelArea(t)}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-[#F7F5FC] dark:bg-[#140E2A]/80 text-slate-500 dark:text-slate-400">
            <tr>
              <th className="text-left font-medium px-4 py-2.5">Data/Hora</th>
              <th className="text-left font-medium px-4 py-2.5">Área</th>
              <th className="text-left font-medium px-4 py-2.5">Ação</th>
              <th className="text-left font-medium px-4 py-2.5">Responsável</th>
              <th className="text-left font-medium px-4 py-2.5">Resumo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="text-center py-8 text-slate-500 dark:text-slate-400">
                  Nenhuma atividade registrada.
                </td>
              </tr>
            ) : (
              rows.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                    {formatDateTimeBR(a.criado_em)}
                  </td>
                  <td className="px-4 py-2.5 font-medium whitespace-nowrap">
                    {labelArea(a.tabela)}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">{labelAcao(a.operacao)}</td>
                  <td className="px-4 py-2.5">{a.usuario_login || 'Sistema'}</td>
                  <td className="px-4 py-2.5 max-w-md truncate text-slate-600 dark:text-slate-300">
                    {resumoDetalhe(a.novo)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
