import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AppStatePayload, Turno } from '../types/domain';
import {
  calcularResumoFinanceiro,
  formatBRL,
  formatDateBR,
  formatDateTimeBR,
  labelGravidade,
  labelSituacaoOcorrencia,
  labelStatusItem,
  labelStatusPassagem,
  labelStatusTurno,
  labelTipoMov,
} from './format';

export type TipoRelatorio =
  | 'livro_completo'
  | 'turno_individual'
  | 'financeiro'
  | 'checklist'
  | 'ocorrencias'
  | 'divergencias'
  | 'pendencias'
  | 'funcionarios';

interface ReportFilter {
  dataInicio?: string;
  dataFim?: string;
  turnoId?: number | null;
}

function getNomeUsuario(state: AppStatePayload, userId: number | null | undefined): string {
  if (!userId) return '—';
  const u = state.usuarios.find((x) => x.id === userId);
  return u ? u.funcionario_nome : `Usuário #${userId}`;
}

function getNomeConfigTurno(state: AppStatePayload, configId: number): string {
  const c = state.configuracoes_turnos.find((x) => x.id === configId);
  return c ? `${c.nome} (${c.entrada}–${c.saida})` : `Turno #${configId}`;
}

function filterTurnos(state: AppStatePayload, filter: ReportFilter): Turno[] {
  return state.turnos.filter((t) => {
    if (filter.turnoId && t.id !== filter.turnoId) return false;
    if (filter.dataInicio && t.data_operacao < filter.dataInicio) return false;
    if (filter.dataFim && t.data_operacao > filter.dataFim) return false;
    return true;
  });
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function addPdfHeader(doc: jsPDF, estabelecimento: string, titulo: string, subtitulo: string) {
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(estabelecimento.toUpperCase(), 14, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${titulo}  |  ${subtitulo}`, 14, 18);
  doc.setTextColor(15, 23, 42);
}

function addPdfFooters(doc: jsPDF) {
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    const h = doc.internal.pageSize.getHeight();
    const w = doc.internal.pageSize.getWidth();
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Emitido em ${formatDateTimeBR(new Date().toISOString())} · Livro Digital de Passagem de Serviço`,
      14,
      h - 8
    );
    doc.text(`Página ${i} de ${total}`, w - 14, h - 8, { align: 'right' });
  }
}

export function exportRelatorioPDF(
  state: AppStatePayload,
  tipo: TipoRelatorio,
  filter: ReportFilter
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const turnos = filterTurnos(state, filter).sort((a, b) => a.id - b.id);
  const turnoIds = new Set(turnos.map((t) => t.id));
  const periodoStr =
    filter.turnoId && turnos[0]
      ? `${formatDateBR(turnos[0].data_operacao)} · ${getNomeConfigTurno(state, turnos[0].configuracao_id)}`
      : `${filter.dataInicio ? formatDateBR(filter.dataInicio) : 'Início'} até ${filter.dataFim ? formatDateBR(filter.dataFim) : 'Hoje'}`;

  const titulos: Record<TipoRelatorio, string> = {
    livro_completo: 'Livro de Passagem de Serviço Completo',
    turno_individual: 'Relatório Individual de Turno',
    financeiro: 'Demonstrativo Financeiro',
    checklist: 'Relatório de Checklist de Materiais',
    ocorrencias: 'Relatório de Ocorrências',
    divergencias: 'Relatório de Divergências Financeiras',
    pendencias: 'Relatório de Pendências',
    funcionarios: 'Histórico de Funcionários',
  };

  addPdfHeader(doc, state.estabelecimento, titulos[tipo], periodoStr);
  let y = 32;

  if (tipo === 'livro_completo' || tipo === 'turno_individual') {
    if (turnos.length === 0) {
      doc.setFontSize(10);
      doc.text('Nenhum turno encontrado no período selecionado.', 14, y);
    } else {
      turnos.forEach((turno, idx) => {
        if (idx > 0) {
          doc.addPage();
          addPdfHeader(doc, state.estabelecimento, titulos[tipo], periodoStr);
          y = 32;
        }
        const movs = state.movimentacoes_financeiras.filter((m) => m.turno_id === turno.id);
        const resumo = calcularResumoFinanceiro(turno.valor_inicial, movs);
        const passagem = state.passagens_servico.find((p) => p.turno_id === turno.id);
        const checks = state.registros_checklist.filter((r) => r.turno_id === turno.id);
        const ocs = state.ocorrencias.filter((o) => o.turno_id === turno.id);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text(
          `Turno #${turno.id} — ${formatDateBR(turno.data_operacao)} · ${getNomeConfigTurno(state, turno.configuracao_id)}`,
          14,
          y
        );
        y += 6;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.text(
          `Responsável: ${getNomeUsuario(state, turno.usuario_id)}  |  Status: ${labelStatusTurno(turno.status)}  |  Terminal: ${turno.terminal}`,
          14,
          y
        );
        y += 5;
        doc.text(
          `Abertura: ${formatDateTimeBR(turno.aberto_em)}  |  Encerramento: ${formatDateTimeBR(turno.encerrado_em)}`,
          14,
          y
        );
        y += 6;

        autoTable(doc, {
          startY: y,
          head: [['Valor Inicial', 'Entradas', 'Vendas Planos', 'Retiradas', 'Ajustes', 'Saldo Esperado', 'Entregue', 'Diferença']],
          body: [[
            formatBRL(resumo.valor_inicial),
            formatBRL(resumo.entradas),
            formatBRL(resumo.vendas_planos),
            formatBRL(resumo.retiradas),
            formatBRL(resumo.ajustes),
            formatBRL(resumo.saldo_esperado),
            turno.valor_entregue !== null ? formatBRL(turno.valor_entregue) : '—',
            turno.diferenca !== null ? formatBRL(turno.diferenca) : '—',
          ]],
          theme: 'grid',
          styles: { fontSize: 7.5, cellPadding: 2 },
          headStyles: { fillColor: [30, 41, 59] },
        });
        y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

        if (checks.length > 0) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9.5);
          doc.text('Checklist de Materiais', 14, y);
          y += 2;
          autoTable(doc, {
            startY: y,
            head: [['Momento', 'Item', 'Status', 'Observação']],
            body: checks.map((c) => [
              c.momento === 'ABERTURA' ? 'Abertura' : 'Encerramento',
              state.itens_checklist.find((i) => i.id === c.item_id)?.nome || `#${c.item_id}`,
              labelStatusItem(c.status),
              c.descricao || '—',
            ]),
            theme: 'striped',
            styles: { fontSize: 8, cellPadding: 2 },
            headStyles: { fillColor: [51, 65, 85] },
          });
          y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
        }

        if (ocs.length > 0) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9.5);
          doc.text('Ocorrências Registradas', 14, y);
          y += 2;
          autoTable(doc, {
            startY: y,
            head: [['Hora', 'Título', 'Categoria', 'Gravidade', 'Situação']],
            body: ocs.map((o) => [
              formatDateTimeBR(o.criado_em),
              o.titulo,
              o.categoria,
              labelGravidade(o.gravidade),
              labelSituacaoOcorrencia(o.situacao),
            ]),
            theme: 'striped',
            styles: { fontSize: 8, cellPadding: 2 },
            headStyles: { fillColor: [51, 65, 85] },
          });
          y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.text('Confirmação de Passagem de Serviço', 14, y);
        y += 5;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        if (passagem) {
          doc.text(`Status: ${labelStatusPassagem(passagem.status)}`, 14, y);
          y += 4.5;
          doc.text(`Entregue por: ${getNomeUsuario(state, passagem.entregue_por)}`, 14, y);
          doc.text(
            `Recebido por: ${getNomeUsuario(state, passagem.recebido_por)} ${passagem.recebida_em ? `(${formatDateTimeBR(passagem.recebida_em)})` : ''}`,
            105,
            y
          );
          if (passagem.ressalvas) {
            y += 5;
            doc.text(`Ressalvas: ${passagem.ressalvas}`, 14, y, { maxWidth: 180 });
          }
        } else {
          doc.text('Passagem ainda não gerada (turno aberto).', 14, y);
        }
      });
    }
  } else if (tipo === 'financeiro') {
    const movs = state.movimentacoes_financeiras
      .filter((m) => turnoIds.has(m.turno_id))
      .sort((a, b) => a.id - b.id);
    autoTable(doc, {
      startY: y,
      head: [['Data/Hora', 'Turno', 'Tipo', 'Descrição', 'Responsável', 'Terminal', 'Valor']],
      body: movs.map((m) => [
        formatDateTimeBR(m.criado_em),
        `#${m.turno_id}`,
        labelTipoMov(m.tipo),
        m.venda_plano ? `${m.descricao} (${m.venda_plano.cliente} - ${m.venda_plano.plano})` : m.descricao,
        getNomeUsuario(state, m.usuario_id),
        m.terminal,
        formatBRL(m.tipo === 'RETIRADA' ? -m.valor : m.valor),
      ]),
      theme: 'striped',
      styles: { fontSize: 7.5 },
      headStyles: { fillColor: [15, 23, 42] },
    });
  } else if (tipo === 'divergencias') {
    const divs = turnos.filter((t) => t.diferenca !== null && t.diferenca !== 0);
    autoTable(doc, {
      startY: y,
      head: [['Data', 'Turno', 'Responsável', 'Saldo Esperado', 'Valor Entregue', 'Diferença', 'Justificativa']],
      body: divs.map((t) => [
        formatDateBR(t.data_operacao),
        getNomeConfigTurno(state, t.configuracao_id),
        getNomeUsuario(state, t.usuario_id),
        formatBRL(t.saldo_esperado ?? 0),
        formatBRL(t.valor_entregue ?? 0),
        formatBRL(t.diferenca ?? 0),
        t.justificativa || '—',
      ]),
      theme: 'striped',
      styles: { fontSize: 7.5 },
      headStyles: { fillColor: [153, 27, 27] },
    });
  } else if (tipo === 'checklist') {
    const regs = state.registros_checklist.filter((r) => turnoIds.has(r.turno_id));
    autoTable(doc, {
      startY: y,
      head: [['Turno', 'Momento', 'Item', 'Status', 'Observação', 'Conferido por', 'Data/Hora']],
      body: regs.map((r) => [
        `#${r.turno_id}`,
        r.momento === 'ABERTURA' ? 'Abertura' : 'Encerramento',
        state.itens_checklist.find((i) => i.id === r.item_id)?.nome || `#${r.item_id}`,
        labelStatusItem(r.status),
        r.descricao || '—',
        getNomeUsuario(state, r.usuario_id),
        formatDateTimeBR(r.criado_em),
      ]),
      theme: 'striped',
      styles: { fontSize: 7.5 },
      headStyles: { fillColor: [15, 23, 42] },
    });
  } else if (tipo === 'ocorrencias') {
    const ocs = state.ocorrencias.filter((o) => turnoIds.has(o.turno_id));
    autoTable(doc, {
      startY: y,
      head: [['Data/Hora', 'Turno', 'Título', 'Categoria', 'Gravidade', 'Situação', 'Providências']],
      body: ocs.map((o) => [
        formatDateTimeBR(o.criado_em),
        `#${o.turno_id}`,
        o.titulo,
        o.categoria,
        labelGravidade(o.gravidade),
        labelSituacaoOcorrencia(o.situacao),
        o.providencias || '—',
      ]),
      theme: 'striped',
      styles: { fontSize: 7.5 },
      headStyles: { fillColor: [15, 23, 42] },
    });
  } else if (tipo === 'pendencias') {
    const pends = state.pendencias.filter((p) => turnoIds.has(p.turno_id));
    autoTable(doc, {
      startY: y,
      head: [['Turno', 'Descrição', 'Criada em', 'Situação', 'Resolvida em']],
      body: pends.map((p) => [
        `#${p.turno_id}`,
        p.descricao,
        formatDateTimeBR(p.criado_em),
        p.resolvida_em ? 'Resolvida' : 'Aberta',
        formatDateTimeBR(p.resolvida_em),
      ]),
      theme: 'striped',
      styles: { fontSize: 8 },
      headStyles: { fillColor: [15, 23, 42] },
    });
  } else if (tipo === 'funcionarios') {
    const rows = state.usuarios.map((u) => {
      const qTurnos = turnos.filter((t) => t.usuario_id === u.id).length;
      const qMovs = state.movimentacoes_financeiras.filter((m) => m.usuario_id === u.id && turnoIds.has(m.turno_id)).length;
      const qOcs = state.ocorrencias.filter((o) => o.usuario_id === u.id && turnoIds.has(o.turno_id)).length;
      return [u.funcionario_nome, u.login, u.perfil, u.ativo ? 'Ativo' : 'Inativo', String(qTurnos), String(qMovs), String(qOcs)];
    });
    autoTable(doc, {
      startY: y,
      head: [['Funcionário', 'Login', 'Perfil', 'Status', 'Turnos', 'Movimentações', 'Ocorrências']],
      body: rows,
      theme: 'striped',
      styles: { fontSize: 8 },
      headStyles: { fillColor: [15, 23, 42] },
    });
  }

  addPdfFooters(doc);
  doc.save(`relatorio_${tipo}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export async function exportRelatorioExcel(
  state: AppStatePayload,
  tipo: TipoRelatorio,
  filter: ReportFilter
) {
  const wb = new ExcelJS.Workbook();
  wb.creator = state.estabelecimento;
  wb.created = new Date();

  const turnos = filterTurnos(state, filter).sort((a, b) => a.id - b.id);
  const turnoIds = new Set(turnos.map((t) => t.id));

  const styleHeader = (sheet: ExcelJS.Worksheet) => {
    const row = sheet.getRow(1);
    row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    row.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F172A' },
    };
    sheet.columns.forEach((col) => {
      col.width = Math.max(14, (col.header ? String(col.header).length : 12) + 6);
    });
  };

  if (tipo === 'livro_completo' || tipo === 'turno_individual' || tipo === 'divergencias') {
    const sh = wb.addWorksheet(tipo === 'divergencias' ? 'Divergências' : 'Turnos');
    sh.columns = [
      { header: 'ID', key: 'id' },
      { header: 'Data', key: 'data' },
      { header: 'Turno', key: 'turno' },
      { header: 'Responsável', key: 'resp' },
      { header: 'Status', key: 'status' },
      { header: 'Valor Inicial (R$)', key: 'ini' },
      { header: 'Saldo Esperado (R$)', key: 'esp' },
      { header: 'Valor Entregue (R$)', key: 'ent' },
      { header: 'Diferença (R$)', key: 'dif' },
      { header: 'Justificativa', key: 'just' },
      { header: 'Terminal', key: 'term' },
    ];
    const list =
      tipo === 'divergencias'
        ? turnos.filter((t) => t.diferenca !== null && t.diferenca !== 0)
        : turnos;
    list.forEach((t) => {
      sh.addRow({
        id: t.id,
        data: formatDateBR(t.data_operacao),
        turno: getNomeConfigTurno(state, t.configuracao_id),
        resp: getNomeUsuario(state, t.usuario_id),
        status: labelStatusTurno(t.status),
        ini: t.valor_inicial / 100,
        esp: t.saldo_esperado !== null ? t.saldo_esperado / 100 : null,
        ent: t.valor_entregue !== null ? t.valor_entregue / 100 : null,
        dif: t.diferenca !== null ? t.diferenca / 100 : null,
        just: t.justificativa || '',
        term: t.terminal,
      });
    });
    styleHeader(sh);
  }

  if (tipo === 'livro_completo' || tipo === 'financeiro') {
    const sh = wb.addWorksheet('Financeiro');
    sh.columns = [
      { header: 'Data/Hora', key: 'dt' },
      { header: 'Turno', key: 'turno' },
      { header: 'Tipo', key: 'tipo' },
      { header: 'Descrição', key: 'desc' },
      { header: 'Cliente', key: 'cli' },
      { header: 'Matrícula', key: 'mat' },
      { header: 'Plano', key: 'plano' },
      { header: 'Valor (R$)', key: 'valor' },
      { header: 'Responsável', key: 'resp' },
      { header: 'Terminal', key: 'term' },
    ];
    state.movimentacoes_financeiras
      .filter((m) => turnoIds.has(m.turno_id))
      .forEach((m) => {
        sh.addRow({
          dt: formatDateTimeBR(m.criado_em),
          turno: m.turno_id,
          tipo: labelTipoMov(m.tipo),
          desc: m.descricao,
          cli: m.venda_plano?.cliente || '',
          mat: m.venda_plano?.matricula || '',
          plano: m.venda_plano?.plano || '',
          valor: (m.tipo === 'RETIRADA' ? -m.valor : m.valor) / 100,
          resp: getNomeUsuario(state, m.usuario_id),
          term: m.terminal,
        });
      });
    styleHeader(sh);
  }

  if (tipo === 'livro_completo' || tipo === 'checklist') {
    const sh = wb.addWorksheet('Checklist');
    sh.columns = [
      { header: 'Turno', key: 'turno' },
      { header: 'Momento', key: 'mom' },
      { header: 'Item', key: 'item' },
      { header: 'Status', key: 'status' },
      { header: 'Observação', key: 'desc' },
      { header: 'Conferido por', key: 'resp' },
      { header: 'Data/Hora', key: 'dt' },
    ];
    state.registros_checklist
      .filter((r) => turnoIds.has(r.turno_id))
      .forEach((r) => {
        sh.addRow({
          turno: r.turno_id,
          mom: r.momento,
          item: state.itens_checklist.find((i) => i.id === r.item_id)?.nome || r.item_id,
          status: labelStatusItem(r.status),
          desc: r.descricao || '',
          resp: getNomeUsuario(state, r.usuario_id),
          dt: formatDateTimeBR(r.criado_em),
        });
      });
    styleHeader(sh);
  }

  if (tipo === 'livro_completo' || tipo === 'ocorrencias') {
    const sh = wb.addWorksheet('Ocorrências');
    sh.columns = [
      { header: 'ID', key: 'id' },
      { header: 'Turno', key: 'turno' },
      { header: 'Título', key: 'titulo' },
      { header: 'Descrição', key: 'desc' },
      { header: 'Categoria', key: 'cat' },
      { header: 'Gravidade', key: 'grav' },
      { header: 'Situação', key: 'sit' },
      { header: 'Providências', key: 'prov' },
      { header: 'Registrado em', key: 'dt' },
    ];
    state.ocorrencias
      .filter((o) => turnoIds.has(o.turno_id))
      .forEach((o) => {
        sh.addRow({
          id: o.id,
          turno: o.turno_id,
          titulo: o.titulo,
          desc: o.descricao,
          cat: o.categoria,
          grav: labelGravidade(o.gravidade),
          sit: labelSituacaoOcorrencia(o.situacao),
          prov: o.providencias || '',
          dt: formatDateTimeBR(o.criado_em),
        });
      });
    styleHeader(sh);
  }

  if (tipo === 'pendencias') {
    const sh = wb.addWorksheet('Pendências');
    sh.columns = [
      { header: 'Turno', key: 'turno' },
      { header: 'Descrição', key: 'desc' },
      { header: 'Situação', key: 'sit' },
      { header: 'Criada em', key: 'c' },
      { header: 'Resolvida em', key: 'r' },
    ];
    state.pendencias
      .filter((p) => turnoIds.has(p.turno_id))
      .forEach((p) => {
        sh.addRow({
          turno: p.turno_id,
          desc: p.descricao,
          sit: p.resolvida_em ? 'Resolvida' : 'Aberta',
          c: formatDateTimeBR(p.criado_em),
          r: p.resolvida_em ? formatDateTimeBR(p.resolvida_em) : '',
        });
      });
    styleHeader(sh);
  }

  if (tipo === 'funcionarios') {
    const sh = wb.addWorksheet('Funcionários');
    sh.columns = [
      { header: 'Nome', key: 'nome' },
      { header: 'Login', key: 'login' },
      { header: 'Perfil', key: 'perfil' },
      { header: 'Ativo', key: 'ativo' },
      { header: 'Turnos', key: 'turnos' },
      { header: 'Movimentações', key: 'movs' },
      { header: 'Ocorrências', key: 'ocs' },
    ];
    state.usuarios.forEach((u) => {
      sh.addRow({
        nome: u.funcionario_nome,
        login: u.login,
        perfil: u.perfil,
        ativo: u.ativo ? 'Sim' : 'Não',
        turnos: turnos.filter((t) => t.usuario_id === u.id).length,
        movs: state.movimentacoes_financeiras.filter((m) => m.usuario_id === u.id && turnoIds.has(m.turno_id)).length,
        ocs: state.ocorrencias.filter((o) => o.usuario_id === u.id && turnoIds.has(o.turno_id)).length,
      });
    });
    styleHeader(sh);
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `relatorio_${tipo}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
