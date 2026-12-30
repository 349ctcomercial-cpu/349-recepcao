export type Perfil = 'ADMINISTRADOR' | 'GERENCIA' | 'FUNCIONARIO';
export type StatusTurno = 'ABERTO' | 'EM_ANDAMENTO' | 'ENCERRADO';
export type StatusItem = 'OK' | 'COM_NOVIDADE' | 'NAO_VERIFICADO' | 'NAO_SE_APLICA';
export type MomentoChecklist = 'ABERTURA' | 'ENCERRAMENTO';
export type TipoMovimentacao = 'ENTRADA' | 'RETIRADA' | 'VENDA_PLANO' | 'AJUSTE';
export type StatusPassagem = 'AGUARDANDO' | 'RECEBIDA' | 'RECEBIDA_COM_RESSALVAS';
export type SituacaoOcorrencia = 'PENDENTE' | 'EM_ANDAMENTO' | 'RESOLVIDA';
export type GravidadeOcorrencia = 'BAIXA' | 'MEDIA' | 'ALTA' | 'CRITICA';

export const CATEGORIAS_OCORRENCIA = [
  'Estrutura física',
  'Equipamentos',
  'Atendimento',
  'Alunos',
  'Professores',
  'Sistema operacional',
  'Financeiro',
  'Segurança',
  'Outros',
] as const;

export interface Funcionario {
  id: number;
  nome: string;
  ativo: boolean;
}

export interface UsuarioPublico {
  id: number;
  funcionario_id: number;
  funcionario_nome: string;
  login: string;
  email?: string;
  perfil: Perfil;
  ativo: boolean;
  primeiro_acesso?: boolean;
  excluido?: boolean;
}

export interface ConfiguracaoTurno {
  id: number;
  nome: string;
  entrada: string;
  saida: string;
}

export interface Turno {
  id: number;
  data_operacao: string; // YYYY-MM-DD
  configuracao_id: number;
  usuario_id: number;
  status: StatusTurno;
  aberto_em: string;
  encerrado_em: string | null;
  valor_inicial: number; // centavos (bigint)
  entregue_por: number | null;
  saldo_esperado: number | null; // centavos
  valor_entregue: number | null; // centavos
  diferenca: number | null; // centavos
  justificativa: string | null;
  observacoes: string | null;
  terminal: string;
}

export interface ItemChecklist {
  id: number;
  nome: string;
  ordem: number;
  ativo: boolean;
}

export interface PlanoAcademia {
  id: string;
  nome: string;
  valor_padrao: number | null; // centavos
  ativo: boolean;
}

export interface ParticipanteTurno {
  usuario_id: number;
  confirmado_em: string | null;
  objecao: string | null;
  objecao_resolvida_em?: string | null;
  objecao_resolvida_por?: number | null;
  objecao_resolucao_nota?: string | null;
  adicionado_por: number;
  adicionado_em: string;
}

export interface NotificacaoUrgente {
  id: string;
  severidade: 'CRITICA' | 'ALTA' | 'ATENCAO';
  titulo: string;
  resumo: string;
  route: ViewRoute;
  targetTipo: 'turno' | 'passagem' | 'ocorrencia' | 'checklist';
  targetId: number;
}

export interface FocusTarget {
  route: ViewRoute;
  tipo: 'turno' | 'passagem' | 'ocorrencia' | 'checklist';
  id: number;
  nonce: number;
}

export interface RegistroChecklist {
  id: number;
  turno_id: number;
  item_id: number;
  momento: MomentoChecklist;
  status: StatusItem;
  descricao: string | null;
  usuario_id: number;
  criado_em: string;
}

export interface MovimentacaoFinanceira {
  id: number;
  operacao_id: string;
  turno_id: number;
  tipo: TipoMovimentacao;
  valor: number; // centavos (positivo, exceto AJUSTE que pode ser negativo)
  descricao: string;
  justificativa: string | null;
  usuario_id: number;
  terminal: string;
  criado_em: string;
  venda_plano?: {
    cliente: string;
    matricula: string;
    plano: string;
  } | null;
}

export interface AnexoOcorrencia {
  id: number;
  ocorrencia_id: number;
  nome: string;
  caminho: string;
  mime: string;
  tamanho: number;
  criado_em: string;
}

export interface Ocorrencia {
  id: number;
  turno_id: number;
  titulo: string;
  descricao: string;
  categoria: string;
  gravidade: GravidadeOcorrencia;
  envolvidos: string | null;
  consequencias: string | null;
  providencias: string | null;
  situacao: SituacaoOcorrencia;
  responsavel_id: number | null;
  usuario_id: number;
  versao: number;
  criado_em: string;
  anexos?: AnexoOcorrencia[];
}

export interface PassagemServico {
  id: number;
  turno_id: number;
  entregue_por: number;
  recebido_por: number | null;
  status: StatusPassagem;
  observacoes: string | null;
  ressalvas: string | null;
  recebida_em: string | null;
  criada_em: string;
}

export interface Pendencia {
  id: number;
  turno_id: number;
  descricao: string;
  resolvida_em: string | null;
  resolvida_por: number | null;
  criado_em: string;
}

export interface RegistroAuditoria {
  id: number;
  tabela: string;
  operacao: string;
  anterior: Record<string, unknown> | null;
  novo: Record<string, unknown> | null;
  usuario_id: number | null;
  usuario_login?: string | null;
  terminal?: string | null;
  criado_em: string;
}

export interface BackupRegistro {
  id: number;
  arquivo: string;
  tamanho_bytes: number;
  sha256: string;
  verificado: boolean;
  origem: 'MANUAL' | 'AUTOMATICO';
  criado_em: string;
}

export interface TerminalConectado {
  terminal: string;
  usuario_login: string;
  usuario_nome: string;
  perfil: Perfil;
  conectado_em: string;
}

export interface ResumoFinanceiroTurno {
  valor_inicial: number;
  entradas: number;
  vendas_planos: number;
  retiradas: number;
  ajustes: number;
  saldo_esperado: number;
}

export interface InteracaoPassagem {
  id: string;
  tipo: 'COMENTARIO' | 'CONTESTACAO';
  usuario_id: number;
  texto: string;
  criado_em: string;
  resolvida_em?: string | null;
  resolvida_por?: number | null;
  resolucao_nota?: string | null;
}

export interface RessalvaResolvida {
  resolvida_em: string;
  resolvida_por: number;
  nota: string | null;
}

export interface ItemAchadoPerdido {
  id: number;
  titulo: string;
  descricao: string;
  local_encontrado: string;
  provavel_dono: string;
  data_perdido: string; // YYYY-MM-DD
  turno_id: number | null;
  foto_caminho: string | null;
  status: 'PERDIDO' | 'DEVOLVIDO';
  registrado_por: number;
  registrado_em: string;
  encontrado_em: string | null;
  encontrado_por: number | null;
  entregue_para: string | null;
}

export type PermissaoKey =
  | 'abrir_turno'
  | 'fechar_turno'
  | 'lancar_caixa'
  | 'lancar_retirada'
  | 'lancar_ajuste'
  | 'preencher_checklist'
  | 'registrar_ocorrencia'
  | 'resolver_ocorrencia'
  | 'confirmar_passagem'
  | 'comentar_passagem'
  | 'registrar_achados'
  | 'editar_achados'
  | 'devolver_achados'
  | 'ver_historico'
  | 'ver_relatorios'
  | 'ver_auditoria'
  | 'exportar_csv';

export type ModuloOpcionalKey =
  | 'checklist'
  | 'financeiro'
  | 'ocorrencias'
  | 'passagem'
  | 'achados'
  | 'historico'
  | 'relatorios';

export type TemaDestaque = 'roxo349' | 'indigo' | 'grafite' | 'petroleo';

export interface ItemPaginaCustomizada {
  id: string;
  texto: string;
  feito: boolean;
  atualizado_por?: number | null;
  atualizado_em?: string | null;
}

export interface PaginaCustomizada {
  id: string;
  titulo: string;
  descricao: string;
  tipo: 'ANOTACOES' | 'LISTA_TAREFAS' | 'LINK';
  visivel_para: Perfil[];
  conteudo: string;
  url_externa: string;
  itens: ItemPaginaCustomizada[];
  criado_em: string;
}

export interface PersonalizacoesAdmin {
  valor_inicial_padrao: number; // centavos
  mensagem_boas_vindas: string;
  lembrete_fechamento: string;
  habilitar_achados_perdidos: boolean;
  permitir_comentarios_passagem: boolean;
  aviso_checklist_antes_fechar: boolean;
  alertar_abertura_diferenca: boolean;
  alertar_checklist_recorrente: boolean;
  valor_minimo_alerta_caixa: number; // centavos
  tema_destaque: TemaDestaque;
  compactar_layout: boolean;
  exigir_observacao_diferenca_caixa: boolean;
  exigir_checklist_para_fechar: boolean;
  permitir_multiplos_participantes: boolean;
  permitir_funcionario_data_passada: boolean;
  categorias_ocorrencia_custom: string[];
  modulos_ativos: Record<ModuloOpcionalKey, boolean>;
  nomes_abas: Partial<Record<ModuloOpcionalKey | 'dashboard' | 'turno', string>>;
  permissoes: {
    FUNCIONARIO: Record<PermissaoKey, boolean>;
    GERENCIA: Record<PermissaoKey, boolean>;
  };
  paginas_customizadas: PaginaCustomizada[];
}

export interface AppStatePayload {
  estabelecimento: string;
  funcionarios: Funcionario[];
  usuarios: UsuarioPublico[];
  configuracoes_turnos: ConfiguracaoTurno[];
  turnos: Turno[];
  itens_checklist: ItemChecklist[];
  registros_checklist: RegistroChecklist[];
  movimentacoes_financeiras: MovimentacaoFinanceira[];
  ocorrencias: Ocorrencia[];
  passagens_servico: PassagemServico[];
  pendencias: Pendencia[];
  auditoria: RegistroAuditoria[];
  backups: BackupRegistro[];
  configuracoes_sistema: Record<string, string>;
  planos: PlanoAcademia[];
  turnos_participantes: Record<string, ParticipanteTurno[]>;
  turnos_recebido_de: Record<string, number[]>;
  passagens_interacoes: Record<string, InteracaoPassagem[]>;
  ressalvas_resolvidas?: Record<string, RessalvaResolvida>;
  achados_perdidos: ItemAchadoPerdido[];
  personalizacoes: PersonalizacoesAdmin;
  terminais_conectados: TerminalConectado[];
}

export type ViewRoute =
  | 'dashboard'
  | 'turno'
  | 'checklist'
  | 'financeiro'
  | 'ocorrencias'
  | 'passagem'
  | 'achados'
  | 'historico'
  | 'relatorios'
  | 'admin'
  | 'auditoria'
  | 'perfil'
  | `custom:${string}`;
