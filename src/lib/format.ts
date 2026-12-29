export function formatBRL(centavos: number): string {
  const reais = (centavos || 0) / 100;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
  }).format(reais);
}

/** Parse Brazilian currency string ("150,00", "1.250,50", "150.5", "-20,00") into integer centavos */
export function parseBRLToCentavos(raw: string): number | null {
  const cleaned = raw
    .trim()
    .replace(/\s+/g, '')
    .replace(/^R\$\s*/i, '');
  if (!cleaned) return null;

  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  }

  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  return Math.round(parsed * 100);
}

export function formatDateBR(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return '—';
  // Handle YYYY-MM-DD directly to avoid timezone shift
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) {
    const [y, m, d] = isoOrDate.split('-');
    return `${d}/${m}/${y}`;
  }
  const dt = new Date(isoOrDate);
  if (Number.isNaN(dt.getTime())) return String(isoOrDate);
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(dt);
}

export function formatTimeBR(iso: string | null | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso);
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(dt);
}

export function formatDateTimeBR(iso: string | null | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso);
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(dt);
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function labelPerfil(perfil: string): string {
  switch (perfil) {
    case 'ADMINISTRADOR':
      return 'Administrador';
    case 'GERENCIA':
      return 'Gerência';
    case 'FUNCIONARIO':
      return 'Funcionário';
    default:
      return perfil;
  }
}

export function labelStatusTurno(status: string): string {
  switch (status) {
    case 'ABERTO':
      return 'Aberto';
    case 'EM_ANDAMENTO':
      return 'Em andamento';
    case 'ENCERRADO':
      return 'Encerrado';
    default:
      return status;
  }
}

export function labelStatusItem(status: string): string {
  switch (status) {
    case 'OK':
      return 'OK';
    case 'COM_NOVIDADE':
      return 'Com novidade';
    case 'NAO_VERIFICADO':
      return 'Não verificado';
    case 'NAO_SE_APLICA':
      return 'Não se aplica';
    default:
      return status;
  }
}

export function labelTipoMov(tipo: string): string {
  switch (tipo) {
    case 'ENTRADA':
      return 'Recebimento';
    case 'RETIRADA':
      return 'Retirada';
    case 'VENDA_PLANO':
      return 'Venda de plano';
    case 'AJUSTE':
      return 'Ajuste autorizado';
    default:
      return tipo;
  }
}

export function labelStatusPassagem(status: string): string {
  switch (status) {
    case 'AGUARDANDO':
      return 'Aguardando recebimento';
    case 'RECEBIDA':
      return 'Recebida';
    case 'RECEBIDA_COM_RESSALVAS':
      return 'Recebida com ressalvas';
    default:
      return status;
  }
}

export function labelSituacaoOcorrencia(sit: string): string {
  switch (sit) {
    case 'PENDENTE':
      return 'Pendente';
    case 'EM_ANDAMENTO':
      return 'Em andamento';
    case 'RESOLVIDA':
      return 'Resolvida';
    default:
      return sit;
  }
}

export function labelGravidade(g: string): string {
  switch (g) {
    case 'BAIXA':
      return 'Baixa';
    case 'MEDIA':
      return 'Média';
    case 'ALTA':
      return 'Alta';
    case 'CRITICA':
      return 'Crítica';
    default:
      return g;
  }
}

export function calcularResumoFinanceiro(
  valorInicial: number,
  movs: Array<{ tipo: string; valor: number }>
) {
  let entradas = 0;
  let vendas_planos = 0;
  let retiradas = 0;
  let ajustes = 0;

  for (const m of movs) {
    if (m.tipo === 'ENTRADA') entradas += m.valor;
    else if (m.tipo === 'VENDA_PLANO') vendas_planos += m.valor;
    else if (m.tipo === 'RETIRADA') retiradas += m.valor;
    else if (m.tipo === 'AJUSTE') ajustes += m.valor;
  }

  const saldo_esperado = valorInicial + entradas + vendas_planos - retiradas + ajustes;
  return {
    valor_inicial: valorInicial,
    entradas,
    vendas_planos,
    retiradas,
    ajustes,
    saldo_esperado,
  };
}

export function gerarUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
