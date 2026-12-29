import { FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { useState } from 'react';
import {
  exportRelatorioExcel,
  exportRelatorioPDF,
  type TipoRelatorio,
} from '../../lib/exports';
import { formatDateBR } from '../../lib/format';
import type { AppStatePayload } from '../../types/domain';

interface RelatoriosViewProps {
  state: AppStatePayload;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
}

const CATALOGO_RELATORIOS: Array<{ id: TipoRelatorio; titulo: string; descricao: string }> = [
  {
    id: 'livro_completo',
    titulo: 'Livro de passagem de serviço completo',
    descricao: 'Consolidado oficial com turnos, caixa, checklist, ocorrências e confirmações.',
  },
  {
    id: 'turno_individual',
    titulo: 'Relatório individual de turno',
    descricao: 'Demonstrativo detalhado de um turno específico selecionado abaixo.',
  },
  {
    id: 'financeiro',
    titulo: 'Relatório financeiro',
    descricao: 'Todas as entradas, vendas de planos, retiradas e ajustes do período.',
  },
  {
    id: 'checklist',
    titulo: 'Relatório de checklist',
    descricao: 'Conferências de abertura e encerramento com descrição das novidades.',
  },
  {
    id: 'ocorrencias',
    titulo: 'Relatório de ocorrências',
    descricao: 'Histórico completo por categoria, gravidade, situação e providências.',
  },
  {
    id: 'divergencias',
    titulo: 'Relatório de divergências financeiras',
    descricao: 'Turnos encerrados com diferença de caixa e justificativa registrada.',
  },
  {
    id: 'pendencias',
    titulo: 'Relatório de pendências',
    descricao: 'Pendências transmitidas entre turnos e status de resolução.',
  },
  {
    id: 'funcionarios',
    titulo: 'Histórico de funcionários',
    descricao: 'Resumo de turnos, movimentações e ocorrências por colaborador.',
  },
];

export function RelatoriosView({ state, onNotify }: RelatoriosViewProps) {
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [turnoId, setTurnoId] = useState<string>('');
  const [exporting, setExporting] = useState<string | null>(null);

  const filter = {
    dataInicio: dataInicio || undefined,
    dataFim: dataFim || undefined,
    turnoId: turnoId ? Number(turnoId) : null,
  };

  function handlePdf(tipo: TipoRelatorio) {
    try {
      exportRelatorioPDF(state, tipo, filter);
      onNotify('Relatório PDF gerado com sucesso.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao gerar PDF.', 'err');
    }
  }

  async function handleExcel(tipo: TipoRelatorio) {
    setExporting(tipo);
    try {
      await exportRelatorioExcel(state, tipo, filter);
      onNotify('Planilha Excel (.xlsx) exportada com sucesso.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao gerar Excel.', 'err');
    } finally {
      setExporting(null);
    }
  }

  return (
    <div className="space-y-6 print-full">
      <section className="no-print bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Filtros de emissão
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Defina um intervalo de datas ou selecione um turno individual para exportação em PDF ou
              Excel (.xlsx).
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer self-start"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir página</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Data inicial
            </label>
            <input
              type="date"
              value={dataInicio}
              onChange={(e) => setDataInicio(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Data final
            </label>
            <input
              type="date"
              value={dataFim}
              onChange={(e) => setDataFim(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Turno específico (opcional)
            </label>
            <select
              value={turnoId}
              onChange={(e) => setTurnoId(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="">Todos os turnos do período</option>
              {state.turnos.map((t) => (
                <option key={t.id} value={t.id}>
                  #{t.id} · {formatDateBR(t.data_operacao)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {CATALOGO_RELATORIOS.map((rel) => (
          <div
            key={rel.id}
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{rel.titulo}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{rel.descricao}</p>
            </div>
            <div className="no-print flex items-center gap-2">
              <button
                type="button"
                onClick={() => handlePdf(rel.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0F172A] hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                disabled={exporting === rel.id}
                onClick={() => void handleExcel(rel.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{exporting === rel.id ? 'Exportando...' : 'Excel (.xlsx)'}</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
