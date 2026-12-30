import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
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

interface ExportOptions {
  emitidoPor?: string;
}

interface LogoAsset {
  dataUrl: string;
  base64: string;
  ratio: number; // width / height
}

// Soft 349 CT Academia brand palette (RGB tuples for jsPDF)
const C = {
  brand: [54, 37, 105] as [number, number, number], // #362569
  brandDeep: [40, 27, 82] as [number, number, number], // #281B52
  brandSoft: [245, 243, 251] as [number, number, number], // #F5F3FB
  brandHead: [234, 229, 246] as [number, number, number], // #EAE5F6
  brandBorder: [219, 212, 236] as [number, number, number], // #DBD4EC
  brandMuted: [107, 99, 134] as [number, number, number], // #6B6386
  lime: [214, 235, 58] as [number, number, number], // toned accent bar
  ink: [30, 27, 46] as [number, number, number], // #1E1B2E
  muted: [100, 96, 118] as [number, number, number], // #646076
  zebra: [250, 249, 253] as [number, number, number], // #FAF9FD
  white: [255, 255, 255] as [number, number, number],
  okBg: [236, 253, 245] as [number, number, number],
  okText: [6, 95, 70] as [number, number, number],
  warnBg: [255, 251, 235] as [number, number, number],
  warnText: [146, 64, 14] as [number, number, number],
  errBg: [254, 242, 242] as [number, number, number],
  errText: [153, 27, 27] as [number, number, number],
};

// Excel ARGB colors (light & elegant, 349 CT Academia)
const XL = {
  brand: 'FF362569',
  brandDeep: 'FF281B52',
  brandSoft: 'FFF5F3FB',
  brandHead: 'FFEAE5F6',
  brandBorder: 'FFDBD4EC',
  lime: 'FFD6EB3A',
  ink: 'FF1E1B2E',
  muted: 'FF646076',
  zebra: 'FFFAF9FD',
  white: 'FFFFFFFF',
  okBg: 'FFECFDF5',
  okText: 'FF065F46',
  warnBg: 'FFFFFBEB',
  warnText: 'FF92400E',
  errBg: 'FFFEF2F2',
  errText: 'FF991B1B',
};

const TITULOS: Record<TipoRelatorio, string> = {
  livro_completo: 'Livro de Passagem de Serviço',
  turno_individual: 'Relatório Individual de Turno',
  financeiro: 'Demonstrativo Financeiro',
  checklist: 'Relatório de Checklist de Materiais',
  ocorrencias: 'Relatório de Ocorrências',
  divergencias: 'Relatório de Divergências de Caixa',
  pendencias: 'Relatório de Pendências',
  funcionarios: 'Resumo de Atividades da Equipe',
};

const SUBTITULOS: Record<TipoRelatorio, string> = {
  livro_completo: 'Consolidado oficial de turnos, caixa, conferências, ocorrências e passagens.',
  turno_individual: 'Detalhamento completo da operação, movimentações e passagem de um turno.',
  financeiro: 'Extrato organizado de entradas, vendas de planos, retiradas, ajustes e trocos.',
  checklist: 'Conferências de abertura e encerramento com novidades registradas pela equipe.',
  ocorrencias: 'Registros operacionais classificados por categoria, gravidade e providências.',
  divergencias: 'Turnos encerrados com diferença entre saldo esperado e valor entregue.',
  pendencias: 'Avisos e tarefas repassadas entre turnos com status de resolução.',
  funcionarios: 'Quantitativo de turnos, movimentações e ocorrências por colaborador.',
};

let cachedLogoPromise: Promise<LogoAsset | null> | null = null;

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Loads `/assets/349ct-logo.webp`, crops excess purple margins around the mark,
 * frames it inside a clean rounded PNG badge, and caches it for PDF/Excel.
 */
function loadBrandLogo(): Promise<LogoAsset | null> {
  if (cachedLogoPromise) return cachedLogoPromise;
  cachedLogoPromise = new Promise((resolve) => {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const outW = 360;
          const outH = 160;
          const canvas = document.createElement('canvas');
          canvas.width = outW;
          canvas.height = outH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          // Smart crop focused on the centered "349 CT" mark in 640x360 asset
          const sx = Math.round(img.width * 0.22);
          const sy = Math.round(img.height * 0.25);
          const sw = Math.round(img.width * 0.56);
          const sh = Math.round(img.height * 0.5);

          ctx.clearRect(0, 0, outW, outH);
          drawRoundedRectPath(ctx, 0, 0, outW, outH, 24);
          ctx.clip();
          ctx.fillStyle = '#362569';
          ctx.fillRect(0, 0, outW, outH);
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

          const dataUrl = canvas.toDataURL('image/png');
          const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
          resolve({ dataUrl, base64, ratio: outW / outH });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = '/assets/349ct-logo.webp';
    } catch {
      resolve(null);
    }
  });
  return cachedLogoPromise;
}

function getNomeUsuario(state: AppStatePayload, userId: number | null | undefined): string {
  if (!userId) return '—';
  const u = state.usuarios.find((x) => x.id === userId);
  return u ? u.funcionario_nome : `Usuário #${userId}`;
}

function getNomesUsuarios(state: AppStatePayload, ids: number[] | null | undefined): string {
  if (!ids || ids.length === 0) return '—';
  return ids.map((id) => getNomeUsuario(state, id)).join(', ');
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

function getPeriodoStr(state: AppStatePayload, turnos: Turno[], filter: ReportFilter): string {
  if (filter.turnoId && turnos[0]) {
    return `Turno #${turnos[0].id} · ${formatDateBR(turnos[0].data_operacao)} (${getNomeConfigTurno(state, turnos[0].configuracao_id)})`;
  }
  const ini = filter.dataInicio ? formatDateBR(filter.dataInicio) : 'Início dos registros';
  const fim = filter.dataFim ? formatDateBR(filter.dataFim) : 'Data atual';
  return `${ini} até ${fim}`;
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

/** Prevents spreadsheet formula-injection on user-entered free text cells. */
function safeExcelText(raw: string | null | undefined): string {
  const val = raw ?? '';
  if (!val) return '';
  if (/^[=+\-@\t\r]/.test(val)) return `'${val}`;
  return val;
}

function getLastTableY(doc: jsPDF, fallback: number): number {
  const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  return last?.finalY ?? fallback;
}

function drawPdfLogoBadge(
  doc: jsPDF,
  logo: LogoAsset | null,
  x: number,
  y: number,
  width: number
) {
  const height = width / (logo?.ratio || 2.25);
  if (logo) {
    doc.addImage(logo.dataUrl, 'PNG', x, y, width, height);
  } else {
    doc.setFillColor(...C.brand);
    doc.roundedRect(x, y, width, height, 2, 2, 'F');
    doc.setTextColor(...C.lime);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('349 CT', x + width / 2, y + height / 2 + 1.2, { align: 'center' });
  }
}

function ensureSpace(doc: jsPDF, y: number, needed: number, pageTop = 20): number {
  const maxBottom = doc.internal.pageSize.getHeight() - 16;
  if (y + needed > maxBottom) {
    doc.addPage();
    return pageTop;
  }
  return y;
}

function drawSectionTitle(doc: jsPDF, title: string, x: number, y: number, width: number): number {
  const safeY = ensureSpace(doc, y, 16);
  doc.setFillColor(...C.brandSoft);
  doc.roundedRect(x, safeY, width, 8, 1.5, 1.5, 'F');
  doc.setFillColor(...C.brand);
  doc.rect(x, safeY, 1.6, 8, 'F');
  doc.setTextColor(...C.brandDeep);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(title, x + 5, safeY + 5.4);
  return safeY + 11;
}

function baseTableOptions(marginX = 15) {
  return {
    margin: { left: marginX, right: marginX, top: 20, bottom: 16 },
    theme: 'grid' as const,
    rowPageBreak: 'avoid' as const,
    showHead: 'everyPage' as const,
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: { top: 3.4, right: 3, bottom: 3.4, left: 3 },
      overflow: 'linebreak' as const,
      valign: 'middle' as const,
      textColor: C.ink,
      lineColor: C.brandBorder,
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: C.brandHead,
      textColor: C.brandDeep,
      fontStyle: 'bold' as const,
      fontSize: 7.4,
      cellPadding: { top: 4, right: 3, bottom: 4, left: 3 },
      lineColor: C.brandBorder,
      lineWidth: 0.25,
    },
    alternateRowStyles: {
      fillColor: C.zebra,
    },
  };
}

function buildExecutiveKpis(
  state: AppStatePayload,
  tipo: TipoRelatorio,
  turnos: Turno[],
  turnoIds: Set<number>
): Array<{ label: string; value: string; tone?: 'ok' | 'warn' | 'err' }> {
  const movs = state.movimentacoes_financeiras.filter((m) => turnoIds.has(m.turno_id));
  const ocs = state.ocorrencias.filter((o) => turnoIds.has(o.turno_id));
  const pends = state.pendencias.filter((p) => turnoIds.has(p.turno_id));
  const divs = turnos.filter((t) => t.diferenca !== null && t.diferenca !== 0);
  const totalEntradas = movs
    .filter((m) => m.tipo === 'ENTRADA' || m.tipo === 'VENDA_PLANO')
    .reduce((acc, m) => acc + m.valor, 0);
  const totalRetiradas = movs
    .filter((m) => m.tipo === 'RETIRADA')
    .reduce((acc, m) => acc + m.valor, 0);
  const totalAjustes = movs
    .filter((m) => m.tipo === 'AJUSTE')
    .reduce((acc, m) => acc + m.valor, 0);
  const totalVendasPlanos = movs
    .filter((m) => m.tipo === 'VENDA_PLANO')
    .reduce((acc, m) => acc + m.valor, 0);

  if (tipo === 'financeiro') {
    const items: Array<{ label: string; value: string; tone?: 'ok' | 'warn' | 'err' }> = [
      { label: 'Entradas + Planos', value: formatBRL(totalEntradas), tone: 'ok' },
      { label: 'Vendas de Planos', value: formatBRL(totalVendasPlanos) },
      { label: 'Retiradas', value: formatBRL(totalRetiradas), tone: totalRetiradas > 0 ? 'warn' : undefined },
      totalAjustes !== 0
        ? { label: 'Ajustes', value: formatBRL(totalAjustes) }
        : { label: 'Lançamentos', value: String(movs.length) },
    ];
    return items;
  }
  if (tipo === 'divergencias') {
    const somaDif = divs.reduce((acc, t) => acc + (t.diferenca ?? 0), 0);
    return [
      { label: 'Turnos analisados', value: String(turnos.length) },
      { label: 'Com divergência', value: String(divs.length), tone: divs.length > 0 ? 'err' : 'ok' },
      { label: 'Diferença líquida', value: formatBRL(somaDif), tone: somaDif !== 0 ? 'err' : 'ok' },
    ];
  }
  if (tipo === 'ocorrencias') {
    const abertas = ocs.filter((o) => o.situacao !== 'RESOLVIDA').length;
    const criticas = ocs.filter((o) => o.gravidade === 'CRITICA' || o.gravidade === 'ALTA').length;
    return [
      { label: 'Total de ocorrências', value: String(ocs.length) },
      { label: 'Em aberto', value: String(abertas), tone: abertas > 0 ? 'warn' : 'ok' },
      { label: 'Alta / Crítica', value: String(criticas), tone: criticas > 0 ? 'err' : 'ok' },
      { label: 'Resolvidas', value: String(ocs.length - abertas), tone: 'ok' },
    ];
  }
  if (tipo === 'checklist') {
    const regs = state.registros_checklist.filter((r) => turnoIds.has(r.turno_id));
    const novs = regs.filter((r) => r.status === 'COM_NOVIDADE').length;
    const oks = regs.filter((r) => r.status === 'OK').length;
    return [
      { label: 'Conferências', value: String(regs.length) },
      { label: 'Itens OK', value: String(oks), tone: 'ok' },
      { label: 'Com novidade', value: String(novs), tone: novs > 0 ? 'warn' : 'ok' },
    ];
  }
  if (tipo === 'pendencias') {
    const abertas = pends.filter((p) => !p.resolvida_em).length;
    return [
      { label: 'Total de pendências', value: String(pends.length) },
      { label: 'Em aberto', value: String(abertas), tone: abertas > 0 ? 'warn' : 'ok' },
      { label: 'Resolvidas', value: String(pends.length - abertas), tone: 'ok' },
    ];
  }
  if (tipo === 'funcionarios') {
    const ativos = state.usuarios.filter((u) => u.ativo).length;
    return [
      { label: 'Colaboradores', value: String(state.usuarios.length) },
      { label: 'Contas ativas', value: String(ativos), tone: 'ok' },
      { label: 'Turnos no período', value: String(turnos.length) },
    ];
  }
  return [
    { label: 'Turnos incluídos', value: String(turnos.length) },
    { label: 'Movimentações', value: String(movs.length) },
    { label: 'Ocorrências', value: String(ocs.length), tone: ocs.length > 0 ? 'warn' : undefined },
    { label: 'Divergências de caixa', value: String(divs.length), tone: divs.length > 0 ? 'err' : 'ok' },
  ];
}

function drawPdfCoverPage(
  doc: jsPDF,
  logo: LogoAsset | null,
  params: {
    estabelecimento: string;
    titulo: string;
    subtitulo: string;
    periodoStr: string;
    emitidoPor: string;
    emitidoEm: string;
    totalRegistrosLabel: string;
    kpis: Array<{ label: string; value: string; tone?: 'ok' | 'warn' | 'err' }>;
  }
) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const padX = 18;
  const contentW = pageW - padX * 2;
  const isLandscape = pageW > pageH;

  // Delicate top accent bar (brand purple + subtle lime line)
  doc.setFillColor(...C.brand);
  doc.rect(0, 0, pageW, 3.2, 'F');
  doc.setFillColor(...C.lime);
  doc.rect(0, 3.2, pageW * 0.28, 1.1, 'F');

  // Top header row: soft label left + logo badge tucked cleanly in top-right corner
  const logoW = isLandscape ? 38 : 34;
  drawPdfLogoBadge(doc, logo, pageW - padX - logoW, 14, logoW);

  doc.setTextColor(...C.brand);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(params.estabelecimento.toUpperCase(), padX, 20);
  doc.setTextColor(...C.muted);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Livro Digital de Passagem de Serviço', padX, 25.5);

  // Thin divider under top header
  const divY = 34;
  doc.setDrawColor(...C.brandBorder);
  doc.setLineWidth(0.3);
  doc.line(padX, divY, pageW - padX, divY);

  // Main Cover Title block (generous calm vertical rhythm)
  const titleY = isLandscape ? 54 : 66;
  doc.setTextColor(...C.brandMuted);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('RELATÓRIO OPERACIONAL', padX, titleY);

  doc.setTextColor(...C.brandDeep);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isLandscape ? 23 : 21);
  const titleLines = doc.splitTextToSize(params.titulo, contentW);
  doc.text(titleLines, padX, titleY + 11);

  const afterTitleY = titleY + 11 + (titleLines.length - 1) * 9.5 + 8;
  doc.setTextColor(...C.muted);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  const subLines = doc.splitTextToSize(params.subtitulo, contentW * 0.85);
  doc.text(subLines, padX, afterTitleY);

  // Soft purple hairline accent
  const ruleY = afterTitleY + subLines.length * 5.2 + 8;
  doc.setFillColor(...C.lime);
  doc.rect(padX, ruleY, 22, 1.4, 'F');

  // Harmonious metadata panel ONLY on the first page (replaces old bottom footer)
  const metaY = ruleY + 12;
  const metaH = 38;
  doc.setFillColor(...C.brandSoft);
  doc.setDrawColor(...C.brandBorder);
  doc.setLineWidth(0.25);
  doc.roundedRect(padX, metaY, contentW, metaH, 3, 3, 'FD');

  const halfW = contentW / 2;
  const drawMetaCell = (label: string, value: string, cx: number, cy: number, maxW: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...C.brandMuted);
    doc.text(label.toUpperCase(), cx, cy);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...C.ink);
    const wrapped = doc.splitTextToSize(value, maxW);
    doc.text(wrapped.slice(0, 2), cx, cy + 5.2);
  };

  drawMetaCell('Período / Referência', params.periodoStr, padX + 7, metaY + 10, halfW - 14);
  drawMetaCell('Data e hora de emissão', params.emitidoEm, padX + halfW + 7, metaY + 10, halfW - 14);
  drawMetaCell('Emitido por', params.emitidoPor, padX + 7, metaY + 25.5, halfW - 14);
  drawMetaCell('Volume neste documento', params.totalRegistrosLabel, padX + halfW + 7, metaY + 25.5, halfW - 14);

  // Executive KPI Summary Cards
  if (params.kpis.length > 0) {
    const kpiTitleY = metaY + metaH + 14;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...C.brandMuted);
    doc.text('RESUMO EXECUTIVO', padX, kpiTitleY);

    const kpiY = kpiTitleY + 5;
    const gap = 4.5;
    const cardW = (contentW - gap * (params.kpis.length - 1)) / params.kpis.length;
    const cardH = 24;

    params.kpis.forEach((k, idx) => {
      const cx = padX + idx * (cardW + gap);
      const bg =
        k.tone === 'ok' ? C.okBg : k.tone === 'warn' ? C.warnBg : k.tone === 'err' ? C.errBg : C.white;
      const fg =
        k.tone === 'ok' ? C.okText : k.tone === 'warn' ? C.warnText : k.tone === 'err' ? C.errText : C.brandDeep;

      doc.setFillColor(...bg);
      doc.setDrawColor(...C.brandBorder);
      doc.setLineWidth(0.25);
      doc.roundedRect(cx, kpiY, cardW, cardH, 2.5, 2.5, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...C.muted);
      doc.text(k.label, cx + 5, kpiY + 8.5, { maxWidth: cardW - 10 });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(...fg);
      doc.text(k.value, cx + 5, kpiY + 18, { maxWidth: cardW - 10 });
    });
  }

  // Subtle calm note on cover bottom ONLY (never repeated on interior pages)
  doc.setDrawColor(...C.brandBorder);
  doc.setLineWidth(0.2);
  doc.line(padX, pageH - 22, pageW - padX, pageH - 22);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...C.muted);
  doc.text(`Documento interno · ${params.estabelecimento}`, padX, pageH - 15.5);
  doc.text('Uso exclusivo da equipe autorizada', pageW - padX, pageH - 15.5, { align: 'right' });
}

/**
 * Adds a minimal, quiet top running header on interior pages (page 2+) only,
 * keeping the bottom of every content page completely free of default emission footers.
 */
function addCleanInteriorHeaders(doc: jsPDF, titulo: string, logo: LogoAsset | null) {
  const total = doc.getNumberOfPages();
  for (let i = 2; i <= total; i++) {
    doc.setPage(i);
    const w = doc.internal.pageSize.getWidth();
    const padX = 15;

    // Subtle hairline + tiny logo/title top strip
    doc.setFillColor(...C.brand);
    doc.rect(0, 0, w, 1.4, 'F');

    drawPdfLogoBadge(doc, logo, w - padX - 16, 4.5, 16);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...C.muted);
    doc.text(titulo, padX, 9.2);
    doc.text(`Página ${i - 1} de ${total - 1}`, w - padX - 20, 9.2, { align: 'right' });

    doc.setDrawColor(...C.brandBorder);
    doc.setLineWidth(0.2);
    doc.line(padX, 13, w - padX, 13);
  }
}

export async function exportRelatorioPDF(
  state: AppStatePayload,
  tipo: TipoRelatorio,
  filter: ReportFilter,
  options?: ExportOptions
) {
  const isLandscape =
    tipo === 'financeiro' ||
    tipo === 'divergencias' ||
    tipo === 'checklist' ||
    tipo === 'ocorrencias';

  const doc = new jsPDF({
    orientation: isLandscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const logo = await loadBrandLogo();
  const turnos = filterTurnos(state, filter).sort((a, b) => a.id - b.id);
  const turnoIds = new Set(turnos.map((t) => t.id));
  const periodoStr = getPeriodoStr(state, turnos, filter);
  const emitidoEm = formatDateTimeBR(new Date().toISOString());
  const emitidoPor = options?.emitidoPor || state.estabelecimento;
  const kpis = buildExecutiveKpis(state, tipo, turnos, turnoIds);

  const countLabels: Record<TipoRelatorio, string> = {
    livro_completo: `${turnos.length} turno(s) consolidado(s)`,
    turno_individual: `${turnos.length} turno(s) selecionado(s)`,
    financeiro: `${state.movimentacoes_financeiras.filter((m) => turnoIds.has(m.turno_id)).length} movimentação(ões)`,
    checklist: `${state.registros_checklist.filter((r) => turnoIds.has(r.turno_id)).length} item(ns) conferido(s)`,
    ocorrencias: `${state.ocorrencias.filter((o) => turnoIds.has(o.turno_id)).length} ocorrência(s)`,
    divergencias: `${turnos.filter((t) => t.diferenca !== null && t.diferenca !== 0).length} divergência(s)`,
    pendencias: `${state.pendencias.filter((p) => turnoIds.has(p.turno_id)).length} pendência(s)`,
    funcionarios: `${state.usuarios.length} colaborador(es)`,
  };

  // Page 1 — Harmonious Cover Page (contains emission info, logo, period, and KPI summary)
  drawPdfCoverPage(doc, logo, {
    estabelecimento: state.estabelecimento,
    titulo: TITULOS[tipo],
    subtitulo: SUBTITULOS[tipo],
    periodoStr,
    emitidoPor,
    emitidoEm,
    totalRegistrosLabel: countLabels[tipo],
    kpis,
  });

  // Page 2+ — Clean spacious report body
  doc.addPage();
  const padX = 15;
  const pageW = doc.internal.pageSize.getWidth();
  const contentW = pageW - padX * 2;
  let y = 20;

  if (tipo === 'livro_completo' || tipo === 'turno_individual') {
    if (turnos.length === 0) {
      doc.setFontSize(10);
      doc.setTextColor(...C.muted);
      doc.text('Nenhum turno encontrado no período selecionado.', padX, y + 8);
    } else {
      turnos.forEach((turno, idx) => {
        if (idx > 0) {
          doc.addPage();
          y = 20;
        }
        const movs = state.movimentacoes_financeiras
          .filter((m) => m.turno_id === turno.id)
          .sort((a, b) => a.id - b.id);
        const resumo = calcularResumoFinanceiro(turno.valor_inicial, movs);
        const passagem = state.passagens_servico.find((p) => p.turno_id === turno.id);
        const checks = state.registros_checklist.filter((r) => r.turno_id === turno.id);
        const ocs = state.ocorrencias.filter((o) => o.turno_id === turno.id);
        const pends = state.pendencias.filter((p) => p.turno_id === turno.id);
        const achadosTurno = (state.achados_perdidos || []).filter((a) => a.turno_id === turno.id);
        const participantesIds = (state.turnos_participantes?.[String(turno.id)] || []).map(
          (p) => p.usuario_id
        );
        const recebidoDeIds = state.turnos_recebido_de?.[String(turno.id)] || [];
        const hasDiff = turno.diferenca !== null && turno.diferenca !== 0;

        // Soft shift identity card
        doc.setFillColor(...C.brandSoft);
        doc.setDrawColor(...C.brandBorder);
        doc.setLineWidth(0.25);
        const cardH = 30;
        doc.roundedRect(padX, y, contentW, cardH, 2.5, 2.5, 'FD');
        doc.setFillColor(...(hasDiff ? C.errText : C.brand));
        doc.rect(padX, y, 2, cardH, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.setTextColor(...C.brandDeep);
        doc.text(
          `Turno #${turno.id} — ${formatDateBR(turno.data_operacao)} · ${getNomeConfigTurno(state, turno.configuracao_id)}`,
          padX + 6,
          y + 8
        );

        // Status pill top-right inside shift card
        const statusTxt = labelStatusTurno(turno.status).toUpperCase();
        const statusW = Math.max(24, doc.getTextWidth(statusTxt) * 0.65 + 8);
        doc.setFillColor(...(turno.status === 'ENCERRADO' ? C.okBg : C.warnBg));
        doc.roundedRect(padX + contentW - statusW - 5, y + 3.8, statusW, 6.2, 1.5, 1.5, 'F');
        doc.setFontSize(6.8);
        doc.setTextColor(...(turno.status === 'ENCERRADO' ? C.okText : C.warnText));
        doc.text(statusTxt, padX + contentW - statusW / 2 - 5, y + 8, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.2);
        doc.setTextColor(...C.ink);
        doc.text(
          `Responsável: ${getNomeUsuario(state, turno.usuario_id)}   ·   Terminal: ${turno.terminal}`,
          padX + 6,
          y + 15.5
        );
        doc.text(
          `Abertura: ${formatDateTimeBR(turno.aberto_em)}   ·   Encerramento: ${formatDateTimeBR(turno.encerrado_em)}`,
          padX + 6,
          y + 21
        );
        if (recebidoDeIds.length || participantesIds.length) {
          doc.setTextColor(...C.muted);
          doc.setFontSize(7.6);
          const extraParts: string[] = [];
          if (recebidoDeIds.length) {
            extraParts.push(`Recebido de: ${getNomesUsuarios(state, recebidoDeIds)}`);
          }
          if (participantesIds.length) {
            extraParts.push(`Equipe: ${getNomesUsuarios(state, participantesIds)}`);
          }
          doc.text(extraParts.join('   ·   '), padX + 6, y + 26.2, { maxWidth: contentW - 12 });
        }
        y += cardH + 7;

        // Resumo financeiro (spacious 2-row grid instead of cramped 8 columns)
        y = drawSectionTitle(doc, 'Resumo financeiro do turno', padX, y, contentW);
        autoTable(doc, {
          ...baseTableOptions(padX),
          startY: y,
          head: [['Valor inicial', 'Entradas', 'Vendas de planos', 'Retiradas']],
          body: [[
            formatBRL(resumo.valor_inicial),
            formatBRL(resumo.entradas),
            formatBRL(resumo.vendas_planos),
            formatBRL(resumo.retiradas),
          ]],
          styles: { ...baseTableOptions(padX).styles, halign: 'center', fontSize: 8.6 },
          headStyles: { ...baseTableOptions(padX).headStyles, halign: 'center' },
        });
        y = getLastTableY(doc, y) + 2.5;
        autoTable(doc, {
          ...baseTableOptions(padX),
          startY: y,
          head: [['Ajustes', 'Saldo esperado', 'Valor entregue', 'Diferença']],
          body: [[
            formatBRL(resumo.ajustes),
            formatBRL(resumo.saldo_esperado),
            turno.valor_entregue !== null ? formatBRL(turno.valor_entregue) : '—',
            turno.diferenca !== null ? formatBRL(turno.diferenca) : '—',
          ]],
          styles: { ...baseTableOptions(padX).styles, halign: 'center', fontSize: 8.6, fontStyle: 'bold' },
          headStyles: { ...baseTableOptions(padX).headStyles, halign: 'center' },
          didParseCell: (hook) => {
            if (hook.section === 'body' && hook.column.index === 3 && turno.diferenca !== null) {
              if (turno.diferenca !== 0) {
                hook.cell.styles.fillColor = C.errBg;
                hook.cell.styles.textColor = C.errText;
              } else {
                hook.cell.styles.fillColor = C.okBg;
                hook.cell.styles.textColor = C.okText;
              }
            }
          },
        });
        y = getLastTableY(doc, y) + 6;

        if (turno.justificativa) {
          const lines = doc.splitTextToSize(`Justificativa da diferença: ${turno.justificativa}`, contentW - 10);
          const boxH = lines.length * 4.4 + 6;
          y = ensureSpace(doc, y, boxH + 4);
          doc.setFillColor(...(hasDiff ? C.errBg : C.brandSoft));
          doc.setDrawColor(...C.brandBorder);
          doc.roundedRect(padX, y, contentW, boxH, 2, 2, 'FD');
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8);
          doc.setTextColor(...(hasDiff ? C.errText : C.ink));
          doc.text(lines, padX + 5, y + 5.5);
          y += boxH + 6;
        }

        // Movimentações financeiras do turno
        if (movs.length > 0) {
          y = drawSectionTitle(doc, `Movimentações de caixa (${movs.length})`, padX, y, contentW);
          autoTable(doc, {
            ...baseTableOptions(padX),
            startY: y,
            head: [['Hora', 'Tipo', 'Descrição e detalhes', 'Responsável', 'Valor']],
            body: movs.map((m) => {
              const parts = [m.descricao];
              if (m.venda_plano) {
                parts.push(`Plano: ${m.venda_plano.plano} · Aluno: ${m.venda_plano.cliente} (Mat. ${m.venda_plano.matricula})`);
              }
              if (m.justificativa) parts.push(m.justificativa);
              return [
                formatDateTimeBR(m.criado_em).split(' ')[1] || formatDateTimeBR(m.criado_em),
                labelTipoMov(m.tipo),
                parts.join('\n'),
                getNomeUsuario(state, m.usuario_id),
                formatBRL(m.tipo === 'RETIRADA' ? -m.valor : m.valor),
              ];
            }),
            columnStyles: {
              0: { cellWidth: 16, halign: 'center' },
              1: { cellWidth: 25 },
              2: { cellWidth: 'auto' },
              3: { cellWidth: 32 },
              4: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
            },
          });
          y = getLastTableY(doc, y) + 7;
        }

        // Checklist
        if (checks.length > 0) {
          y = drawSectionTitle(doc, `Checklist de materiais (${checks.length})`, padX, y, contentW);
          autoTable(doc, {
            ...baseTableOptions(padX),
            startY: y,
            head: [['Momento', 'Item', 'Status', 'Observação']],
            body: checks.map((c) => [
              c.momento === 'ABERTURA' ? 'Abertura' : 'Encerramento',
              state.itens_checklist.find((i) => i.id === c.item_id)?.nome || `#${c.item_id}`,
              labelStatusItem(c.status),
              c.descricao || '—',
            ]),
            columnStyles: {
              0: { cellWidth: 26 },
              1: { cellWidth: 50 },
              2: { cellWidth: 28, halign: 'center' },
              3: { cellWidth: 'auto' },
            },
            didParseCell: (hook) => {
              if (hook.section === 'body' && hook.column.index === 2) {
                const raw = String(hook.cell.raw || '');
                if (raw.includes('Novidade')) {
                  hook.cell.styles.fillColor = C.warnBg;
                  hook.cell.styles.textColor = C.warnText;
                  hook.cell.styles.fontStyle = 'bold';
                } else if (raw === 'OK') {
                  hook.cell.styles.fillColor = C.okBg;
                  hook.cell.styles.textColor = C.okText;
                }
              }
            },
          });
          y = getLastTableY(doc, y) + 7;
        }

        // Ocorrências
        if (ocs.length > 0) {
          y = drawSectionTitle(doc, `Ocorrências registradas (${ocs.length})`, padX, y, contentW);
          autoTable(doc, {
            ...baseTableOptions(padX),
            startY: y,
            head: [['Data/Hora', 'Ocorrência', 'Categoria', 'Gravidade', 'Situação']],
            body: ocs.map((o) => [
              formatDateTimeBR(o.criado_em),
              [o.titulo, o.descricao, o.providencias ? `Providências: ${o.providencias}` : '']
                .filter(Boolean)
                .join('\n'),
              o.categoria,
              labelGravidade(o.gravidade),
              labelSituacaoOcorrencia(o.situacao),
            ]),
            columnStyles: {
              0: { cellWidth: 27 },
              1: { cellWidth: 'auto' },
              2: { cellWidth: 26 },
              3: { cellWidth: 20, halign: 'center' },
              4: { cellWidth: 23, halign: 'center' },
            },
          });
          y = getLastTableY(doc, y) + 7;
        }

        // Pendências
        if (pends.length > 0) {
          y = drawSectionTitle(doc, `Pendências transmitidas (${pends.length})`, padX, y, contentW);
          autoTable(doc, {
            ...baseTableOptions(padX),
            startY: y,
            head: [['Descrição', 'Situação', 'Resolvida em']],
            body: pends.map((p) => [
              p.descricao,
              p.resolvida_em ? 'Resolvida' : 'Em aberto',
              p.resolvida_em ? formatDateTimeBR(p.resolvida_em) : '—',
            ]),
            columnStyles: {
              0: { cellWidth: 'auto' },
              1: { cellWidth: 26, halign: 'center' },
              2: { cellWidth: 32, halign: 'center' },
            },
          });
          y = getLastTableY(doc, y) + 7;
        }

        // Achados e perdidos vinculados ao turno
        if (achadosTurno.length > 0) {
          y = drawSectionTitle(doc, `Achados e perdidos do turno (${achadosTurno.length})`, padX, y, contentW);
          autoTable(doc, {
            ...baseTableOptions(padX),
            startY: y,
            head: [['Objeto', 'Local / Descrição', 'Provável dono', 'Status']],
            body: achadosTurno.map((a) => [
              a.titulo,
              [a.local_encontrado, a.descricao].filter(Boolean).join(' · ') || '—',
              a.provavel_dono || '—',
              a.status === 'DEVOLVIDO'
                ? `Devolvido${a.entregue_para ? ` (${a.entregue_para})` : ''}`
                : 'Guardado na recepção',
            ]),
          });
          y = getLastTableY(doc, y) + 7;
        }

        // Passagem de serviço card
        y = drawSectionTitle(doc, 'Confirmação de passagem de serviço', padX, y, contentW);
        const passLines: string[] = [];
        if (passagem) {
          passLines.push(`Status: ${labelStatusPassagem(passagem.status)}`);
          passLines.push(`Entregue por: ${getNomeUsuario(state, passagem.entregue_por)}`);
          passLines.push(
            `Recebido por: ${getNomeUsuario(state, passagem.recebido_por)}${passagem.recebida_em ? ` (${formatDateTimeBR(passagem.recebida_em)})` : ''}`
          );
          if (passagem.observacoes) passLines.push(`Observações: ${passagem.observacoes}`);
          if (passagem.ressalvas) passLines.push(`Ressalvas: ${passagem.ressalvas}`);
        } else {
          passLines.push('Passagem ainda não gerada (turno em andamento).');
        }
        const wrappedPass = doc.splitTextToSize(passLines.join('\n'), contentW - 10);
        const passBoxH = wrappedPass.length * 4.5 + 8;
        y = ensureSpace(doc, y, passBoxH + 4);
        doc.setFillColor(...C.zebra);
        doc.setDrawColor(...C.brandBorder);
        doc.roundedRect(padX, y, contentW, passBoxH, 2, 2, 'FD');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.3);
        doc.setTextColor(...C.ink);
        doc.text(wrappedPass, padX + 5, y + 6);
        y += passBoxH + 6;

        // Comentários / contestações na passagem
        const interacoes = state.passagens_interacoes?.[String(turno.id)] || [];
        if (interacoes.length > 0) {
          y = drawSectionTitle(doc, `Comentários e contestações (${interacoes.length})`, padX, y, contentW);
          autoTable(doc, {
            ...baseTableOptions(padX),
            startY: y,
            head: [['Tipo', 'Colaborador', 'Mensagem', 'Data/Hora']],
            body: interacoes.map((it) => [
              it.tipo === 'CONTESTACAO' ? 'Contestação' : 'Comentário',
              getNomeUsuario(state, it.usuario_id),
              it.texto,
              formatDateTimeBR(it.criado_em),
            ]),
            columnStyles: {
              0: { cellWidth: 26, halign: 'center' },
              1: { cellWidth: 32 },
              2: { cellWidth: 'auto' },
              3: { cellWidth: 30, halign: 'center' },
            },
          });
          y = getLastTableY(doc, y) + 6;
        }
      });
    }
  } else if (tipo === 'financeiro') {
    const movs = state.movimentacoes_financeiras
      .filter((m) => turnoIds.has(m.turno_id))
      .sort((a, b) => a.id - b.id);
    y = drawSectionTitle(doc, `Extrato completo de movimentações (${movs.length})`, padX, y, contentW);
    if (movs.length === 0) {
      doc.setFontSize(9.5);
      doc.setTextColor(...C.muted);
      doc.text('Nenhuma movimentação registrada no período selecionado.', padX, y + 6);
    } else {
      const totalLiquido = movs.reduce(
        (acc, m) => acc + (m.tipo === 'RETIRADA' ? -m.valor : m.valor),
        0
      );
      const bodyRows: RowInput[] = movs.map((m) => {
        const descParts = [m.descricao];
        if (m.venda_plano) {
          descParts.push(
            `Plano: ${m.venda_plano.plano} · Cliente: ${m.venda_plano.cliente} (Mat. ${m.venda_plano.matricula})`
          );
        }
        if (m.justificativa) descParts.push(m.justificativa);
        return [
          formatDateTimeBR(m.criado_em),
          `#${m.turno_id}`,
          labelTipoMov(m.tipo),
          descParts.join('\n'),
          getNomeUsuario(state, m.usuario_id),
          m.terminal,
          formatBRL(m.tipo === 'RETIRADA' ? -m.valor : m.valor),
        ];
      });
      autoTable(doc, {
        ...baseTableOptions(padX),
        startY: y,
        head: [['Data/Hora', 'Turno', 'Tipo', 'Descrição, troco e observações', 'Responsável', 'Terminal', 'Valor']],
        body: bodyRows,
        foot: [['', '', '', 'SALDO LÍQUIDO DAS MOVIMENTAÇÕES DO PERÍODO', '', '', formatBRL(totalLiquido)]],
        footStyles: {
          fillColor: C.brandHead,
          textColor: C.brandDeep,
          fontStyle: 'bold',
          fontSize: 8.2,
          cellPadding: { top: 4, right: 3, bottom: 4, left: 3 },
        },
        columnStyles: {
          0: { cellWidth: 30 },
          1: { cellWidth: 16, halign: 'center' },
          2: { cellWidth: 28 },
          3: { cellWidth: 'auto' },
          4: { cellWidth: 36 },
          5: { cellWidth: 24 },
          6: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
        },
        didParseCell: (hook) => {
          if (hook.section === 'body' && hook.column.index === 6) {
            const m = movs[hook.row.index];
            if (m?.tipo === 'RETIRADA') hook.cell.styles.textColor = C.errText;
            else if (m?.tipo === 'ENTRADA' || m?.tipo === 'VENDA_PLANO') hook.cell.styles.textColor = C.okText;
          }
        },
      });
    }
  } else if (tipo === 'divergencias') {
    const divs = turnos.filter((t) => t.diferenca !== null && t.diferenca !== 0);
    y = drawSectionTitle(doc, `Turnos com divergência de caixa (${divs.length})`, padX, y, contentW);
    if (divs.length === 0) {
      doc.setFontSize(9.5);
      doc.setTextColor(...C.okText);
      doc.text('Nenhuma divergência financeira encontrada no período selecionado.', padX, y + 6);
    } else {
      autoTable(doc, {
        ...baseTableOptions(padX),
        startY: y,
        head: [['Data', 'Turno', 'Responsável', 'Saldo esperado', 'Valor entregue', 'Diferença', 'Justificativa']],
        body: divs.map((t) => [
          formatDateBR(t.data_operacao),
          `#${t.id} · ${getNomeConfigTurno(state, t.configuracao_id)}`,
          getNomeUsuario(state, t.usuario_id),
          formatBRL(t.saldo_esperado ?? 0),
          formatBRL(t.valor_entregue ?? 0),
          formatBRL(t.diferenca ?? 0),
          t.justificativa || 'Sem justificativa registrada',
        ]),
        columnStyles: {
          0: { cellWidth: 24 },
          1: { cellWidth: 46 },
          2: { cellWidth: 36 },
          3: { cellWidth: 27, halign: 'right' },
          4: { cellWidth: 27, halign: 'right' },
          5: { cellWidth: 25, halign: 'right', fontStyle: 'bold', textColor: C.errText, fillColor: C.errBg },
          6: { cellWidth: 'auto' },
        },
      });
    }
  } else if (tipo === 'checklist') {
    const regs = state.registros_checklist.filter((r) => turnoIds.has(r.turno_id));
    y = drawSectionTitle(doc, `Conferências registradas (${regs.length})`, padX, y, contentW);
    if (regs.length === 0) {
      doc.setFontSize(9.5);
      doc.setTextColor(...C.muted);
      doc.text('Nenhum item de checklist registrado no período selecionado.', padX, y + 6);
    } else {
      autoTable(doc, {
        ...baseTableOptions(padX),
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
        columnStyles: {
          0: { cellWidth: 16, halign: 'center' },
          1: { cellWidth: 26 },
          2: { cellWidth: 50 },
          3: { cellWidth: 28, halign: 'center' },
          4: { cellWidth: 'auto' },
          5: { cellWidth: 34 },
          6: { cellWidth: 30 },
        },
        didParseCell: (hook) => {
          if (hook.section === 'body' && hook.column.index === 3) {
            const raw = String(hook.cell.raw || '');
            if (raw.includes('Novidade')) {
              hook.cell.styles.fillColor = C.warnBg;
              hook.cell.styles.textColor = C.warnText;
              hook.cell.styles.fontStyle = 'bold';
            } else if (raw === 'OK') {
              hook.cell.styles.fillColor = C.okBg;
              hook.cell.styles.textColor = C.okText;
            }
          }
        },
      });
    }
  } else if (tipo === 'ocorrencias') {
    const ocs = state.ocorrencias.filter((o) => turnoIds.has(o.turno_id));
    y = drawSectionTitle(doc, `Lista de ocorrências (${ocs.length})`, padX, y, contentW);
    if (ocs.length === 0) {
      doc.setFontSize(9.5);
      doc.setTextColor(...C.muted);
      doc.text('Nenhuma ocorrência registrada no período selecionado.', padX, y + 6);
    } else {
      autoTable(doc, {
        ...baseTableOptions(padX),
        startY: y,
        head: [['Data/Hora', 'Turno', 'Título e descrição', 'Categoria', 'Gravidade', 'Situação', 'Providências']],
        body: ocs.map((o) => [
          formatDateTimeBR(o.criado_em),
          `#${o.turno_id}`,
          `${o.titulo}\n${o.descricao}`,
          o.categoria,
          labelGravidade(o.gravidade),
          labelSituacaoOcorrencia(o.situacao),
          o.providencias || '—',
        ]),
        columnStyles: {
          0: { cellWidth: 29 },
          1: { cellWidth: 16, halign: 'center' },
          2: { cellWidth: 'auto' },
          3: { cellWidth: 28 },
          4: { cellWidth: 22, halign: 'center' },
          5: { cellWidth: 24, halign: 'center' },
          6: { cellWidth: 50 },
        },
      });
    }
  } else if (tipo === 'pendencias') {
    const pends = state.pendencias.filter((p) => turnoIds.has(p.turno_id));
    y = drawSectionTitle(doc, `Pendências do período (${pends.length})`, padX, y, contentW);
    if (pends.length === 0) {
      doc.setFontSize(9.5);
      doc.setTextColor(...C.muted);
      doc.text('Nenhuma pendência registrada no período selecionado.', padX, y + 6);
    } else {
      autoTable(doc, {
        ...baseTableOptions(padX),
        startY: y,
        head: [['Turno', 'Descrição', 'Criada em', 'Situação', 'Resolvida em']],
        body: pends.map((p) => [
          `#${p.turno_id}`,
          p.descricao,
          formatDateTimeBR(p.criado_em),
          p.resolvida_em ? 'Resolvida' : 'Em aberto',
          p.resolvida_em ? formatDateTimeBR(p.resolvida_em) : '—',
        ]),
        columnStyles: {
          0: { cellWidth: 18, halign: 'center' },
          1: { cellWidth: 'auto' },
          2: { cellWidth: 32, halign: 'center' },
          3: { cellWidth: 24, halign: 'center' },
          4: { cellWidth: 32, halign: 'center' },
        },
      });
    }
  } else if (tipo === 'funcionarios') {
    y = drawSectionTitle(doc, `Colaboradores cadastrados (${state.usuarios.length})`, padX, y, contentW);
    const rows = state.usuarios.map((u) => {
      const qTurnos = turnos.filter((t) => t.usuario_id === u.id).length;
      const qMovs = state.movimentacoes_financeiras.filter((m) => m.usuario_id === u.id && turnoIds.has(m.turno_id)).length;
      const qOcs = state.ocorrencias.filter((o) => o.usuario_id === u.id && turnoIds.has(o.turno_id)).length;
      return [
        u.funcionario_nome,
        u.login,
        u.perfil,
        u.ativo ? 'Ativo' : 'Inativo',
        String(qTurnos),
        String(qMovs),
        String(qOcs),
      ];
    });
    autoTable(doc, {
      ...baseTableOptions(padX),
      startY: y,
      head: [['Colaborador', 'Login', 'Perfil', 'Status', 'Turnos', 'Movs.', 'Ocorr.']],
      body: rows,
      columnStyles: {
        0: { cellWidth: 'auto' },
        1: { cellWidth: 44 },
        2: { cellWidth: 26, halign: 'center' },
        3: { cellWidth: 18, halign: 'center' },
        4: { cellWidth: 16, halign: 'center' },
        5: { cellWidth: 16, halign: 'center' },
        6: { cellWidth: 16, halign: 'center' },
      },
    });
  }

  // Quiet top header on page 2+ ONLY — NO default emission footer at the bottom!
  addCleanInteriorHeaders(doc, TITULOS[tipo], logo);

  doc.save(`349ct_${tipo}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

function estimateRowHeight(values: unknown[], widths: number[], minHeight = 22): number {
  let maxLines = 1;
  values.forEach((v, idx) => {
    const str = String(v ?? '');
    if (!str) return;
    const colW = Math.max(8, widths[idx] ?? 18);
    const charsPerLine = Math.max(8, Math.floor(colW * 1.12));
    const lines = str
      .split('\n')
      .reduce((sum, part) => sum + Math.max(1, Math.ceil(part.length / charsPerLine)), 0);
    if (lines > maxLines) maxLines = lines;
  });
  return Math.max(minHeight, maxLines * 15 + 10);
}

function applyThinBorder(cell: ExcelJS.Cell) {
  cell.border = {
    top: { style: 'thin', color: { argb: XL.brandBorder } },
    left: { style: 'thin', color: { argb: XL.brandBorder } },
    bottom: { style: 'thin', color: { argb: XL.brandBorder } },
    right: { style: 'thin', color: { argb: XL.brandBorder } },
  };
}

function configurePrintSheet(sheet: ExcelJS.Worksheet, landscape = true) {
  sheet.pageSetup = {
    paperSize: 9, // A4
    orientation: landscape ? 'landscape' : 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0, // expands naturally to multiple pages vertically
    margins: {
      left: 0.4,
      right: 0.4,
      top: 0.45,
      bottom: 0.45,
      header: 0.2,
      footer: 0.2,
    },
  };
  // Clean print with no default emission date footer
  sheet.headerFooter = { oddFooter: '', evenFooter: '', firstFooter: '' };
}

function buildStyledDataSheet(
  wb: ExcelJS.Workbook,
  logoId: number | null,
  sheetName: string,
  title: string,
  columns: Array<{ header: string; key: string; minWidth?: number; maxWidth?: number; isCurrency?: boolean; align?: 'left' | 'center' | 'right' }>,
  rows: Array<Record<string, unknown>>,
  options?: {
    totalRow?: Record<string, unknown>;
    colorStatusColKey?: string;
    colorDiffColKey?: string;
  }
) {
  const sh = wb.addWorksheet(sheetName, {
    views: [{ showGridLines: true, state: 'frozen', ySplit: 4 }],
  });
  const colCount = columns.length;
  const lastCol = Math.max(1, colCount);

  // Soft branded header band on rows 1–2 (light lavender, logo tucked in top-right)
  sh.mergeCells(1, 1, 1, lastCol);
  sh.mergeCells(2, 1, 2, lastCol);
  const titleCell = sh.getCell(1, 1);
  titleCell.value = title;
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: XL.brandDeep } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.brandSoft } };

  const subCell = sh.getCell(2, 1);
  subCell.value = `349 CT Academia · ${rows.length} registro(s)`;
  subCell.font = { name: 'Calibri', size: 9.5, color: { argb: XL.muted } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.brandSoft } };

  sh.getRow(1).height = 24;
  sh.getRow(2).height = 18;
  sh.getRow(3).height = 10; // breathing room spacer

  // Accent hairline under header band
  for (let c = 1; c <= lastCol; c++) {
    sh.getCell(2, c).border = {
      bottom: { style: 'medium', color: { argb: XL.brand } },
    };
  }

  if (logoId !== null) {
    sh.addImage(logoId, {
      tl: { col: Math.max(0, lastCol - 1.35), row: 0.15 },
      ext: { width: 96, height: 42 },
    });
  }

  // Table Header row (row 4)
  const headerRow = sh.getRow(4);
  headerRow.height = 28;
  columns.forEach((col, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = col.header;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: XL.brandDeep } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.brandHead } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: col.isCurrency ? 'right' : col.align || 'left',
      wrapText: true,
    };
    applyThinBorder(cell);
  });

  // Compute generous readable column widths
  const computedWidths = columns.map((col) => {
    let maxLen = col.header.length;
    rows.forEach((r) => {
      const val = r[col.key];
      if (val === null || val === undefined) return;
      const longestLine = String(val)
        .split('\n')
        .reduce((m, s) => Math.max(m, s.length), 0);
      if (longestLine > maxLen) maxLen = longestLine;
    });
    const minW = col.minWidth ?? 13;
    const maxW = col.maxWidth ?? 52;
    return Math.min(maxW, Math.max(minW, maxLen + 5));
  });
  computedWidths.forEach((w, i) => {
    sh.getColumn(i + 1).width = w;
  });

  // Data rows with generous height, wrapText, soft zebra striping & semantic tints
  rows.forEach((r, rowIdx) => {
    const excelRow = sh.getRow(5 + rowIdx);
    const isEven = rowIdx % 2 === 1;
    const vals = columns.map((col) => r[col.key]);
    excelRow.height = estimateRowHeight(vals, computedWidths, 22);

    columns.forEach((col, colIdx) => {
      const cell = excelRow.getCell(colIdx + 1);
      const rawVal = r[col.key];
      cell.value = typeof rawVal === 'string' ? safeExcelText(rawVal) : (rawVal as ExcelJS.CellValue);
      cell.font = { name: 'Calibri', size: 10, color: { argb: XL.ink } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isEven ? XL.zebra : XL.white },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: col.isCurrency ? 'right' : col.align || 'left',
        wrapText: true,
      };
      if (col.isCurrency && typeof rawVal === 'number') {
        cell.numFmt = 'R$ #,##0.00;[Red]-R$ #,##0.00;"R$ 0,00"';
      }

      if (options?.colorDiffColKey === col.key && typeof rawVal === 'number') {
        if (rawVal !== 0) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.errBg } };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: XL.errText } };
        } else {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.okBg } };
          cell.font = { name: 'Calibri', size: 10, color: { argb: XL.okText } };
        }
      }

      if (options?.colorStatusColKey === col.key && typeof rawVal === 'string') {
        const lower = rawVal.toLowerCase();
        if (lower.includes('novidade') || lower.includes('ressalva') || lower.includes('aberto') || lower.includes('andamento') || lower.includes('alta')) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.warnBg } };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: XL.warnText } };
        } else if (lower.includes('crítica') || lower.includes('pendente')) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.errBg } };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: XL.errText } };
        } else if (lower === 'ok' || lower.includes('resolvid') || lower.includes('encerrad') || lower.includes('recebida') || lower === 'sim' || lower.includes('devolvido')) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.okBg } };
          cell.font = { name: 'Calibri', size: 10, color: { argb: XL.okText } };
        }
      }

      applyThinBorder(cell);
    });
  });

  // Optional Totals Row
  if (options?.totalRow && rows.length > 0) {
    const tRow = sh.getRow(5 + rows.length);
    tRow.height = 26;
    columns.forEach((col, colIdx) => {
      const cell = tRow.getCell(colIdx + 1);
      const v = options.totalRow?.[col.key];
      cell.value = v !== undefined ? (v as ExcelJS.CellValue) : '';
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: XL.brandDeep } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.brandHead } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: col.isCurrency ? 'right' : col.align || 'left',
      };
      if (col.isCurrency && typeof v === 'number') {
        cell.numFmt = 'R$ #,##0.00;[Red]-R$ #,##0.00;"R$ 0,00"';
      }
      applyThinBorder(cell);
    });
  }

  if (rows.length > 0) {
    sh.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: 4 + rows.length, column: lastCol },
    };
  }

  configurePrintSheet(sh, true);
  return sh;
}

export async function exportRelatorioExcel(
  state: AppStatePayload,
  tipo: TipoRelatorio,
  filter: ReportFilter,
  options?: ExportOptions
) {
  const wb = new ExcelJS.Workbook();
  wb.creator = state.estabelecimento;
  wb.created = new Date();

  const logo = await loadBrandLogo();
  const logoId = logo
    ? wb.addImage({ base64: logo.base64, extension: 'png' })
    : null;

  const turnos = filterTurnos(state, filter).sort((a, b) => a.id - b.id);
  const turnoIds = new Set(turnos.map((t) => t.id));
  const periodoStr = getPeriodoStr(state, turnos, filter);
  const emitidoEm = formatDateTimeBR(new Date().toISOString());
  const emitidoPor = options?.emitidoPor || state.estabelecimento;
  const kpis = buildExecutiveKpis(state, tipo, turnos, turnoIds);

  // Sheet 1: Harmonious Cover & Summary Sheet ("Capa e Resumo")
  const cover = wb.addWorksheet('Capa e Resumo', {
    views: [{ showGridLines: false }],
  });
  cover.columns = [
    { width: 4 },
    { width: 26 },
    { width: 26 },
    { width: 26 },
    { width: 26 },
    { width: 4 },
  ];

  // Top accent bar
  for (let c = 1; c <= 6; c++) {
    cover.getCell(1, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.brand } };
  }
  cover.getRow(1).height = 8;
  cover.getRow(2).height = 14;

  cover.mergeCells('B3:D3');
  const brandCell = cover.getCell('B3');
  brandCell.value = state.estabelecimento.toUpperCase();
  brandCell.font = { name: 'Calibri', size: 12, bold: true, color: { argb: XL.brand } };
  brandCell.alignment = { vertical: 'middle' };

  cover.mergeCells('B4:D4');
  const brandSub = cover.getCell('B4');
  brandSub.value = 'Livro Digital de Passagem de Serviço';
  brandSub.font = { name: 'Calibri', size: 10, color: { argb: XL.muted } };

  if (logoId !== null) {
    cover.addImage(logoId, {
      tl: { col: 4.05, row: 2.2 },
      ext: { width: 138, height: 61 },
    });
  }
  cover.getRow(3).height = 24;
  cover.getRow(4).height = 22;
  cover.getRow(5).height = 18;

  cover.mergeCells('B6:E6');
  const docTitle = cover.getCell('B6');
  docTitle.value = TITULOS[tipo];
  docTitle.font = { name: 'Calibri', size: 22, bold: true, color: { argb: XL.brandDeep } };
  docTitle.alignment = { vertical: 'middle', wrapText: true };
  cover.getRow(6).height = 38;

  cover.mergeCells('B7:E7');
  const docSub = cover.getCell('B7');
  docSub.value = SUBTITULOS[tipo];
  docSub.font = { name: 'Calibri', size: 11, color: { argb: XL.muted } };
  docSub.alignment = { vertical: 'middle', wrapText: true };
  cover.getRow(7).height = 26;
  cover.getRow(8).height = 14;

  // Ficha do documento (emission metadata lives ONLY here on Capa e Resumo!)
  const metaRows: Array<[string, string, string, string]> = [
    ['Período / Referência', periodoStr, 'Data de emissão', emitidoEm],
    ['Emitido por', emitidoPor, 'Estabelecimento', state.estabelecimento],
  ];
  metaRows.forEach((m, idx) => {
    const rLabel = 9 + idx * 3;
    const rVal = rLabel + 1;
    cover.mergeCells(rLabel, 2, rLabel, 3);
    cover.mergeCells(rLabel, 4, rLabel, 5);
    cover.mergeCells(rVal, 2, rVal, 3);
    cover.mergeCells(rVal, 4, rVal, 5);

    const l1 = cover.getCell(rLabel, 2);
    l1.value = m[0].toUpperCase();
    l1.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: XL.muted } };
    const l2 = cover.getCell(rLabel, 4);
    l2.value = m[2].toUpperCase();
    l2.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: XL.muted } };

    const v1 = cover.getCell(rVal, 2);
    v1.value = m[1];
    v1.font = { name: 'Calibri', size: 11, color: { argb: XL.ink } };
    v1.alignment = { vertical: 'middle', wrapText: true };
    const v2 = cover.getCell(rVal, 4);
    v2.value = m[3];
    v2.font = { name: 'Calibri', size: 11, color: { argb: XL.ink } };
    v2.alignment = { vertical: 'middle', wrapText: true };

    for (let c = 2; c <= 5; c++) {
      cover.getCell(rLabel, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.brandSoft } };
      cover.getCell(rVal, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.brandSoft } };
      cover.getCell(rVal, c).border = { bottom: { style: 'thin', color: { argb: XL.brandBorder } } };
    }
    cover.getRow(rLabel).height = 18;
    cover.getRow(rVal).height = 24;
    cover.getRow(rVal + 1).height = 6;
  });

  cover.getRow(15).height = 14;
  cover.mergeCells('B16:E16');
  const kpiHead = cover.getCell('B16');
  kpiHead.value = 'RESUMO EXECUTIVO';
  kpiHead.font = { name: 'Calibri', size: 9, bold: true, color: { argb: XL.brand } };
  cover.getRow(16).height = 20;

  kpis.slice(0, 4).forEach((k, idx) => {
    const col = 2 + idx;
    const bg = k.tone === 'ok' ? XL.okBg : k.tone === 'warn' ? XL.warnBg : k.tone === 'err' ? XL.errBg : XL.white;
    const fg = k.tone === 'ok' ? XL.okText : k.tone === 'warn' ? XL.warnText : k.tone === 'err' ? XL.errText : XL.brandDeep;
    const cl = cover.getCell(17, col);
    cl.value = k.label;
    cl.font = { name: 'Calibri', size: 9.5, color: { argb: XL.muted } };
    cl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
    cl.alignment = { vertical: 'bottom', horizontal: 'center', wrapText: true };
    cl.border = {
      top: { style: 'thin', color: { argb: XL.brandBorder } },
      left: { style: 'thin', color: { argb: XL.brandBorder } },
      right: { style: 'thin', color: { argb: XL.brandBorder } },
    };

    const cv = cover.getCell(18, col);
    cv.value = k.value;
    cv.font = { name: 'Calibri', size: 15, bold: true, color: { argb: fg } };
    cv.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
    cv.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cv.border = {
      bottom: { style: 'thin', color: { argb: XL.brandBorder } },
      left: { style: 'thin', color: { argb: XL.brandBorder } },
      right: { style: 'thin', color: { argb: XL.brandBorder } },
    };
  });
  cover.getRow(17).height = 22;
  cover.getRow(18).height = 34;

  configurePrintSheet(cover, true);

  // Track sheets added for a clean index note on cover
  const abasCriadas: string[] = [];

  if (tipo === 'livro_completo' || tipo === 'turno_individual' || tipo === 'divergencias') {
    const list =
      tipo === 'divergencias'
        ? turnos.filter((t) => t.diferenca !== null && t.diferenca !== 0)
        : turnos;
    const sheetLabel = tipo === 'divergencias' ? 'Divergências' : 'Turnos';
    abasCriadas.push(sheetLabel);
    buildStyledDataSheet(
      wb,
      logoId,
      sheetLabel,
      tipo === 'divergencias' ? 'Turnos com Divergência de Caixa' : 'Resumo de Turnos',
      [
        { header: 'Turno', key: 'id', minWidth: 10, align: 'center' },
        { header: 'Data', key: 'data', minWidth: 13, align: 'center' },
        { header: 'Horário / Período', key: 'turno', minWidth: 22 },
        { header: 'Responsável', key: 'resp', minWidth: 22 },
        { header: 'Status', key: 'status', minWidth: 15, align: 'center' },
        { header: 'Valor Inicial', key: 'ini', minWidth: 15, isCurrency: true },
        { header: 'Saldo Esperado', key: 'esp', minWidth: 16, isCurrency: true },
        { header: 'Valor Entregue', key: 'ent', minWidth: 16, isCurrency: true },
        { header: 'Diferença', key: 'dif', minWidth: 15, isCurrency: true },
        { header: 'Justificativa / Observações', key: 'just', minWidth: 28, maxWidth: 48 },
        { header: 'Terminal', key: 'term', minWidth: 13, align: 'center' },
      ],
      list.map((t) => ({
        id: `#${t.id}`,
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
      })),
      {
        colorStatusColKey: 'status',
        colorDiffColKey: 'dif',
        totalRow: {
          id: 'TOTAL',
          dif: list.reduce((acc, t) => acc + (t.diferenca ?? 0), 0) / 100,
        },
      }
    );
  }

  if (tipo === 'livro_completo' || tipo === 'financeiro') {
    const movs = state.movimentacoes_financeiras
      .filter((m) => turnoIds.has(m.turno_id))
      .sort((a, b) => a.id - b.id);
    abasCriadas.push('Financeiro');
    buildStyledDataSheet(
      wb,
      logoId,
      'Financeiro',
      'Movimentações Financeiras e Trocos',
      [
        { header: 'Data/Hora', key: 'dt', minWidth: 19, align: 'center' },
        { header: 'Turno', key: 'turno', minWidth: 10, align: 'center' },
        { header: 'Tipo', key: 'tipo', minWidth: 17 },
        { header: 'Descrição', key: 'desc', minWidth: 26, maxWidth: 42 },
        { header: 'Troco / Observação', key: 'just', minWidth: 26, maxWidth: 46 },
        { header: 'Cliente', key: 'cli', minWidth: 20 },
        { header: 'Matrícula', key: 'mat', minWidth: 13, align: 'center' },
        { header: 'Plano', key: 'plano', minWidth: 18 },
        { header: 'Valor', key: 'valor', minWidth: 15, isCurrency: true },
        { header: 'Responsável', key: 'resp', minWidth: 20 },
      ],
      movs.map((m) => ({
        dt: formatDateTimeBR(m.criado_em),
        turno: `#${m.turno_id}`,
        tipo: labelTipoMov(m.tipo),
        desc: m.descricao,
        just: m.justificativa || '',
        cli: m.venda_plano?.cliente || '',
        mat: m.venda_plano?.matricula || '',
        plano: m.venda_plano?.plano || '',
        valor: (m.tipo === 'RETIRADA' ? -m.valor : m.valor) / 100,
        resp: getNomeUsuario(state, m.usuario_id),
      })),
      {
        totalRow: {
          dt: 'SALDO LÍQUIDO',
          valor:
            movs.reduce((acc, m) => acc + (m.tipo === 'RETIRADA' ? -m.valor : m.valor), 0) / 100,
        },
      }
    );
  }

  if (tipo === 'livro_completo' || tipo === 'checklist') {
    const regs = state.registros_checklist.filter((r) => turnoIds.has(r.turno_id));
    abasCriadas.push('Checklist');
    buildStyledDataSheet(
      wb,
      logoId,
      'Checklist',
      'Checklist de Materiais',
      [
        { header: 'Turno', key: 'turno', minWidth: 10, align: 'center' },
        { header: 'Momento', key: 'mom', minWidth: 16, align: 'center' },
        { header: 'Item Conferido', key: 'item', minWidth: 26 },
        { header: 'Status', key: 'status', minWidth: 18, align: 'center' },
        { header: 'Observação / Novidade', key: 'desc', minWidth: 28, maxWidth: 48 },
        { header: 'Conferido por', key: 'resp', minWidth: 20 },
        { header: 'Data/Hora', key: 'dt', minWidth: 19, align: 'center' },
      ],
      regs.map((r) => ({
        turno: `#${r.turno_id}`,
        mom: r.momento === 'ABERTURA' ? 'Abertura' : 'Encerramento',
        item: state.itens_checklist.find((i) => i.id === r.item_id)?.nome || `#${r.item_id}`,
        status: labelStatusItem(r.status),
        desc: r.descricao || '',
        resp: getNomeUsuario(state, r.usuario_id),
        dt: formatDateTimeBR(r.criado_em),
      })),
      { colorStatusColKey: 'status' }
    );
  }

  if (tipo === 'livro_completo' || tipo === 'ocorrencias') {
    const ocs = state.ocorrencias.filter((o) => turnoIds.has(o.turno_id));
    abasCriadas.push('Ocorrências');
    buildStyledDataSheet(
      wb,
      logoId,
      'Ocorrências',
      'Registro de Ocorrências',
      [
        { header: 'ID', key: 'id', minWidth: 8, align: 'center' },
        { header: 'Turno', key: 'turno', minWidth: 10, align: 'center' },
        { header: 'Título', key: 'titulo', minWidth: 24, maxWidth: 38 },
        { header: 'Descrição', key: 'desc', minWidth: 32, maxWidth: 52 },
        { header: 'Categoria', key: 'cat', minWidth: 18 },
        { header: 'Gravidade', key: 'grav', minWidth: 13, align: 'center' },
        { header: 'Situação', key: 'sit', minWidth: 15, align: 'center' },
        { header: 'Providências', key: 'prov', minWidth: 26, maxWidth: 46 },
        { header: 'Registrado em', key: 'dt', minWidth: 19, align: 'center' },
      ],
      ocs.map((o) => ({
        id: `#${o.id}`,
        turno: `#${o.turno_id}`,
        titulo: o.titulo,
        desc: o.descricao,
        cat: o.categoria,
        grav: labelGravidade(o.gravidade),
        sit: labelSituacaoOcorrencia(o.situacao),
        prov: o.providencias || '',
        dt: formatDateTimeBR(o.criado_em),
      })),
      { colorStatusColKey: 'sit' }
    );
  }

  if (tipo === 'livro_completo' && (state.achados_perdidos || []).some((a) => !a.turno_id || turnoIds.has(a.turno_id))) {
    const achados = (state.achados_perdidos || []).filter((a) => !a.turno_id || turnoIds.has(a.turno_id));
    abasCriadas.push('Achados e Perdidos');
    buildStyledDataSheet(
      wb,
      logoId,
      'Achados e Perdidos',
      'Achados e Perdidos',
      [
        { header: 'Data', key: 'data', minWidth: 13, align: 'center' },
        { header: 'Turno', key: 'turno', minWidth: 10, align: 'center' },
        { header: 'Objeto', key: 'titulo', minWidth: 22 },
        { header: 'Local', key: 'local', minWidth: 20 },
        { header: 'Descrição', key: 'desc', minWidth: 28, maxWidth: 46 },
        { header: 'Provável dono', key: 'dono', minWidth: 20 },
        { header: 'Status', key: 'status', minWidth: 22, align: 'center' },
      ],
      achados.map((a) => ({
        data: formatDateBR(a.data_perdido),
        turno: a.turno_id ? `#${a.turno_id}` : '—',
        titulo: a.titulo,
        local: a.local_encontrado || '',
        desc: a.descricao || '',
        dono: a.provavel_dono || '',
        status: a.status === 'DEVOLVIDO' ? `Devolvido${a.entregue_para ? ` (${a.entregue_para})` : ''}` : 'Guardado na recepção',
      })),
      { colorStatusColKey: 'status' }
    );
  }

  if (tipo === 'pendencias') {
    const pends = state.pendencias.filter((p) => turnoIds.has(p.turno_id));
    abasCriadas.push('Pendências');
    buildStyledDataSheet(
      wb,
      logoId,
      'Pendências',
      'Pendências Transmitidas',
      [
        { header: 'Turno', key: 'turno', minWidth: 10, align: 'center' },
        { header: 'Descrição', key: 'desc', minWidth: 38, maxWidth: 56 },
        { header: 'Situação', key: 'sit', minWidth: 15, align: 'center' },
        { header: 'Criada em', key: 'c', minWidth: 19, align: 'center' },
        { header: 'Resolvida em', key: 'r', minWidth: 19, align: 'center' },
      ],
      pends.map((p) => ({
        turno: `#${p.turno_id}`,
        desc: p.descricao,
        sit: p.resolvida_em ? 'Resolvida' : 'Em aberto',
        c: formatDateTimeBR(p.criado_em),
        r: p.resolvida_em ? formatDateTimeBR(p.resolvida_em) : '',
      })),
      { colorStatusColKey: 'sit' }
    );
  }

  if (tipo === 'funcionarios') {
    abasCriadas.push('Funcionários');
    buildStyledDataSheet(
      wb,
      logoId,
      'Funcionários',
      'Resumo de Atividades da Equipe',
      [
        { header: 'Colaborador', key: 'nome', minWidth: 26 },
        { header: 'Login', key: 'login', minWidth: 24 },
        { header: 'Perfil', key: 'perfil', minWidth: 16, align: 'center' },
        { header: 'Ativo', key: 'ativo', minWidth: 10, align: 'center' },
        { header: 'Turnos', key: 'turnos', minWidth: 12, align: 'center' },
        { header: 'Movimentações', key: 'movs', minWidth: 15, align: 'center' },
        { header: 'Ocorrências', key: 'ocs', minWidth: 14, align: 'center' },
      ],
      state.usuarios.map((u) => ({
        nome: u.funcionario_nome,
        login: u.login,
        perfil: u.perfil,
        ativo: u.ativo ? 'Sim' : 'Não',
        turnos: turnos.filter((t) => t.usuario_id === u.id).length,
        movs: state.movimentacoes_financeiras.filter((m) => m.usuario_id === u.id && turnoIds.has(m.turno_id)).length,
        ocs: state.ocorrencias.filter((o) => o.usuario_id === u.id && turnoIds.has(o.turno_id)).length,
      })),
      { colorStatusColKey: 'ativo' }
    );
  }

  // Add subtle list of sheets right below KPIs on Capa e Resumo
  if (abasCriadas.length > 0) {
    cover.getRow(19).height = 14;
    cover.mergeCells('B20:E20');
    const dirLabel = cover.getCell('B20');
    dirLabel.value = `CONTEÚDO DESTA PLANILHA:  ${abasCriadas.join('  ·  ')}`;
    dirLabel.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: XL.muted } };
    cover.getRow(20).height = 20;
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `349ct_${tipo}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
