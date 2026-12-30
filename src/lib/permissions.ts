import type {
  ModuloOpcionalKey,
  PermissaoKey,
  PersonalizacoesAdmin,
  TemaDestaque,
  UsuarioPublico,
} from '../types/domain';

export const DEFAULT_PERMISSOES_FUNCIONARIO: Record<PermissaoKey, boolean> = {
  abrir_turno: true,
  fechar_turno: true,
  lancar_caixa: true,
  lancar_retirada: true,
  lancar_ajuste: true,
  preencher_checklist: true,
  registrar_ocorrencia: true,
  resolver_ocorrencia: true,
  confirmar_passagem: true,
  comentar_passagem: true,
  registrar_achados: true,
  editar_achados: true,
  devolver_achados: true,
  ver_historico: true,
  ver_relatorios: true,
  ver_auditoria: false,
  exportar_csv: true,
};

export const DEFAULT_PERMISSOES_GERENCIA: Record<PermissaoKey, boolean> = {
  abrir_turno: true,
  fechar_turno: true,
  lancar_caixa: true,
  lancar_retirada: true,
  lancar_ajuste: true,
  preencher_checklist: true,
  registrar_ocorrencia: true,
  resolver_ocorrencia: true,
  confirmar_passagem: true,
  comentar_passagem: true,
  registrar_achados: true,
  editar_achados: true,
  devolver_achados: true,
  ver_historico: true,
  ver_relatorios: true,
  ver_auditoria: true,
  exportar_csv: true,
};

export const DEFAULT_MODULOS_ATIVOS: Record<ModuloOpcionalKey, boolean> = {
  checklist: true,
  financeiro: true,
  ocorrencias: true,
  passagem: true,
  achados: true,
  historico: true,
  relatorios: true,
};

export function hasPerm(
  usuario: UsuarioPublico | null | undefined,
  pers: PersonalizacoesAdmin | null | undefined,
  key: PermissaoKey
): boolean {
  if (!usuario) return false;
  if (usuario.perfil === 'ADMINISTRADOR') return true;
  if (usuario.perfil === 'GERENCIA') {
    return pers?.permissoes?.GERENCIA?.[key] ?? DEFAULT_PERMISSOES_GERENCIA[key];
  }
  return pers?.permissoes?.FUNCIONARIO?.[key] ?? DEFAULT_PERMISSOES_FUNCIONARIO[key];
}

export function isModuleEnabled(
  usuario: UsuarioPublico | null | undefined,
  pers: PersonalizacoesAdmin | null | undefined,
  mod: ModuloOpcionalKey
): boolean {
  if (mod === 'achados' && pers?.habilitar_achados_perdidos === false) {
    return false;
  }
  if (!usuario) return true;
  if (usuario.perfil === 'ADMINISTRADOR') {
    // Admin always retains access to every module except explicitly hidden Achados
    return true;
  }
  const map = pers?.modulos_ativos;
  if (!map || typeof map[mod] !== 'boolean') return true;
  return map[mod];
}

export function getTabLabel(
  pers: PersonalizacoesAdmin | null | undefined,
  key: ModuloOpcionalKey | 'dashboard' | 'turno',
  fallback: string
): string {
  const custom = pers?.nomes_abas?.[key]?.trim();
  return custom && custom.length >= 2 ? custom : fallback;
}

export const TEMA_DESTAQUE_OPTIONS: Array<{
  id: TemaDestaque;
  nome: string;
  descricao: string;
  swatchPrimary: string;
  swatchAccent: string;
}> = [
  {
    id: 'roxo349',
    nome: 'Roxo 349 CT',
    descricao: 'Identidade oficial da academia',
    swatchPrimary: '#362569',
    swatchAccent: '#E4FE43',
  },
  {
    id: 'indigo',
    nome: 'Índigo Executivo',
    descricao: 'Visual sóbrio e corporativo',
    swatchPrimary: '#1E3A8A',
    swatchAccent: '#FDE047',
  },
  {
    id: 'grafite',
    nome: 'Grafite & Lima',
    descricao: 'Contraste moderno e minimalista',
    swatchPrimary: '#1F2937',
    swatchAccent: '#E4FE43',
  },
  {
    id: 'petroleo',
    nome: 'Verde Petróleo',
    descricao: 'Leitura leve para turnos longos',
    swatchPrimary: '#115E59',
    swatchAccent: '#D9F99D',
  },
];

export const PERMISSAO_GRUPOS: Array<{
  titulo: string;
  itens: Array<{ key: PermissaoKey; label: string }>;
}> = [
  {
    titulo: 'Turnos e equipe',
    itens: [
      { key: 'abrir_turno', label: 'Abrir novos turnos' },
      { key: 'fechar_turno', label: 'Encerrar turnos' },
      { key: 'confirmar_passagem', label: 'Confirmar recebimento da passagem' },
      { key: 'comentar_passagem', label: 'Comentar e contestar passagens' },
    ],
  },
  {
    titulo: 'Financeiro e caixa',
    itens: [
      { key: 'lancar_caixa', label: 'Lançar entradas e vendas de planos' },
      { key: 'lancar_retirada', label: 'Registrar retiradas / sangrias' },
      { key: 'lancar_ajuste', label: 'Lançar ajustes manuais de caixa' },
    ],
  },
  {
    titulo: 'Checklist e ocorrências',
    itens: [
      { key: 'preencher_checklist', label: 'Conferir e marcar checklist' },
      { key: 'registrar_ocorrencia', label: 'Registrar novas ocorrências' },
      { key: 'resolver_ocorrencia', label: 'Marcar ocorrências como resolvidas' },
    ],
  },
  {
    titulo: 'Achados e perdidos',
    itens: [
      { key: 'registrar_achados', label: 'Cadastrar objetos perdidos' },
      { key: 'editar_achados', label: 'Editar informações e fotos de objetos' },
      { key: 'devolver_achados', label: 'Marcar objetos como achados/devolvidos' },
    ],
  },
  {
    titulo: 'Consulta e relatórios',
    itens: [
      { key: 'ver_historico', label: 'Ver histórico e pesquisa completa' },
      { key: 'ver_relatorios', label: 'Acessar e imprimir relatórios' },
      { key: 'exportar_csv', label: 'Exportar planilhas (CSV)' },
      { key: 'ver_auditoria', label: 'Ver histórico de atividades' },
    ],
  },
];

export const MODULO_LABELS: Array<{ key: ModuloOpcionalKey; defaultLabel: string; descricao: string }> = [
  { key: 'checklist', defaultLabel: 'Checklist de materiais', descricao: 'Conferência diária de itens da academia' },
  { key: 'financeiro', defaultLabel: 'Controle financeiro', descricao: 'Entradas, planos, retiradas e saldo' },
  { key: 'ocorrencias', defaultLabel: 'Ocorrências', descricao: 'Problemas, registros e anexos' },
  { key: 'passagem', defaultLabel: 'Passagem de serviço', descricao: 'Confirmação e histórico entre turnos' },
  { key: 'achados', defaultLabel: 'Achados e perdidos', descricao: 'Objetos deixados na recepção ou salas' },
  { key: 'historico', defaultLabel: 'Histórico e pesquisa', descricao: 'Busca rápida de turnos antigos' },
  { key: 'relatorios', defaultLabel: 'Relatórios', descricao: 'Impressão e exportação de dados' },
];

/**
 * Encodes an HTMLCanvasElement to the smallest clean WebP (preferred) or JPEG
 * data URL below `maxTargetBytes`, stepping down quality/dimensions smoothly
 * so photos look crisp while staying tiny on free-tier storage.
 */
export function encodeCanvasCompact(
  canvas: HTMLCanvasElement,
  sourceCanvasOrImage?: CanvasImageSource,
  maxTargetBytes = 85 * 1024,
  initialQuality = 0.68
): { mime: 'image/jpeg' | 'image/webp'; dataUrl: string; bytes: number } {
  const estimateBytes = (dataUrl: string) => {
    const comma = dataUrl.indexOf(',');
    const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
    return Math.ceil((b64.length * 3) / 4);
  };

  // Prefer universal image/jpeg so Supabase Storage buckets, iOS/Safari,
  // PDF and Excel exports always accept and render uploaded photos cleanly.
  const mime: 'image/jpeg' = 'image/jpeg';

  const qualities = [initialQuality, 0.56, 0.44];
  let bestUrl = '';
  let bestBytes = Infinity;

  for (const q of qualities) {
    const candidate = canvas.toDataURL(mime, q);
    if (!candidate.startsWith('data:image/') || candidate.length < 50) continue;
    const bytes = estimateBytes(candidate);
    if (bytes < bestBytes) {
      bestUrl = candidate;
      bestBytes = bytes;
    }
    if (bytes <= maxTargetBytes) {
      return { mime, dataUrl: candidate, bytes };
    }
  }

  // Downscale passes if still heavier than target (e.g. high-detail photo)
  for (const maxSide of [720, 560]) {
    if (bestBytes > maxTargetBytes && (canvas.width > maxSide || canvas.height > maxSide)) {
      const scale = maxSide / Math.max(canvas.width, canvas.height);
      const small = document.createElement('canvas');
      small.width = Math.max(1, Math.round(canvas.width * scale));
      small.height = Math.max(1, Math.round(canvas.height * scale));
      const sctx = small.getContext('2d');
      if (sctx) {
        sctx.fillStyle = '#FFFFFF';
        sctx.fillRect(0, 0, small.width, small.height);
        sctx.drawImage(sourceCanvasOrImage || canvas, 0, 0, small.width, small.height);
        const smallerUrl = small.toDataURL(mime, 0.5);
        if (smallerUrl.startsWith('data:image/') && smallerUrl.length >= 50) {
          const smallerBytes = estimateBytes(smallerUrl);
          if (smallerBytes < bestBytes) {
            bestUrl = smallerUrl;
            bestBytes = smallerBytes;
          }
        }
      }
    }
  }

  if (!bestUrl) {
    bestUrl = canvas.toDataURL(mime, 0.6);
    bestBytes = estimateBytes(bestUrl);
  }

  return { mime, dataUrl: bestUrl, bytes: bestBytes };
}

function replaceExt(filename: string, mime: 'image/jpeg' | 'image/webp' | 'image/png'): string {
  const base = filename.replace(/\.[^.]+$/, '') || 'imagem';
  const ext = mime === 'image/webp' ? '.webp' : mime === 'image/png' ? '.png' : '.jpg';
  return `${base}${ext}`;
}

/**
 * Strongly compresses an image File via canvas re-encoding (strips EXIF/GPS
 * metadata, universal JPEG output, targets ~40–85 KB) to protect free-tier storage.
 */
export function compressImageFile(
  file: File,
  maxDimension = 900,
  quality = 0.68,
  maxTargetBytes = 85 * 1024
): Promise<{
  mime: 'image/jpeg' | 'image/webp' | 'image/png';
  base64: string;
  nome: string;
  bytes: number;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => {
        reject(new Error('Formato de imagem não suportado pelo navegador. Tente JPG ou PNG.'));
      };
      img.onload = () => {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        if (!width || !height) {
          reject(new Error('A imagem selecionada parece estar vazia ou corrompida.'));
          return;
        }
        const scale = Math.min(1, maxDimension / Math.max(width, height));
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Não foi possível otimizar a imagem neste navegador.'));
          return;
        }
        // White backing prevents transparent PNGs from turning black in JPEG
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const encoded = encodeCanvasCompact(canvas, img, maxTargetBytes, quality);
        if (!encoded.dataUrl || encoded.dataUrl.length < 50) {
          reject(new Error('Não foi possível compactar esta foto. Tente outra imagem.'));
          return;
        }
        resolve({
          mime: encoded.mime,
          base64: encoded.dataUrl,
          nome: replaceExt(file.name, encoded.mime),
          bytes: encoded.bytes,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const url = new URL(raw.trim());
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}
