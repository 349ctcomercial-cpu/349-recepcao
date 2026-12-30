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
 * Compresses an image File to a lightweight JPEG/WebP data URL so uploads and
 * rendering stay snappy without freezing the browser.
 */
export function compressImageFile(
  file: File,
  maxDimension = 1280,
  quality = 0.84
): Promise<{ mime: 'image/jpeg' | 'image/webp' | 'image/png'; base64: string; nome: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => {
        // Fallback to raw image if decoding fails
        resolve({
          mime: file.type as 'image/jpeg' | 'image/webp' | 'image/png',
          base64: dataUrl,
          nome: file.name,
        });
      };
      img.onload = () => {
        let { width, height } = img;
        if (width <= maxDimension && height <= maxDimension && file.size <= 450 * 1024) {
          resolve({
            mime: file.type as 'image/jpeg' | 'image/webp' | 'image/png',
            base64: dataUrl,
            nome: file.name,
          });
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
          resolve({
            mime: file.type as 'image/jpeg' | 'image/webp' | 'image/png',
            base64: dataUrl,
            nome: file.name,
          });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve({ mime: 'image/jpeg', base64: compressed, nome: file.name });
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
