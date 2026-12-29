BEGIN;
CREATE TYPE perfil AS ENUM ('ADMINISTRADOR','GERENCIA','FUNCIONARIO');
CREATE TYPE status_turno AS ENUM ('ABERTO','EM_ANDAMENTO','ENCERRADO');
CREATE TYPE status_item AS ENUM ('OK','COM_NOVIDADE','NAO_VERIFICADO','NAO_SE_APLICA');
CREATE TYPE tipo_mov AS ENUM ('ENTRADA','RETIRADA','VENDA_PLANO','AJUSTE');
CREATE TYPE status_passagem AS ENUM ('AGUARDANDO','RECEBIDA','RECEBIDA_COM_RESSALVAS');

CREATE TABLE funcionarios(id serial PRIMARY KEY, nome text NOT NULL, ativo boolean NOT NULL DEFAULT true);
CREATE TABLE usuarios(id serial PRIMARY KEY, funcionario_id int NOT NULL REFERENCES funcionarios,
  auth_id uuid NOT NULL UNIQUE REFERENCES auth.users, login text NOT NULL UNIQUE, perfil perfil NOT NULL,
  ativo boolean NOT NULL DEFAULT true, primeiro_acesso boolean NOT NULL DEFAULT false);
CREATE TABLE configuracoes_turnos(id serial PRIMARY KEY, nome text NOT NULL, entrada time NOT NULL, saida time NOT NULL);
INSERT INTO configuracoes_turnos(nome,entrada,saida) VALUES
  ('1º turno','04:50','12:00'),
  ('2º turno','12:00','19:00'),
  ('3º turno','19:00','23:30');

CREATE TABLE turnos(id serial PRIMARY KEY, data_operacao date NOT NULL,
  configuracao_id int NOT NULL REFERENCES configuracoes_turnos, usuario_id int NOT NULL REFERENCES usuarios,
  status status_turno NOT NULL DEFAULT 'ABERTO', aberto_em timestamptz NOT NULL DEFAULT now(), encerrado_em timestamptz,
  valor_inicial bigint NOT NULL CHECK (valor_inicial >= 0), entregue_por int REFERENCES funcionarios,
  saldo_esperado bigint, valor_entregue bigint CHECK (valor_entregue >= 0), diferenca bigint, justificativa text,
  observacoes text, terminal text NOT NULL,
  UNIQUE (data_operacao, configuracao_id),
  CHECK (diferenca IS NULL OR diferenca = 0 OR length(trim(coalesce(justificativa,''))) > 0));

CREATE TABLE itens_checklist(id serial PRIMARY KEY, nome text NOT NULL, ordem int NOT NULL DEFAULT 0, ativo boolean NOT NULL DEFAULT true);
INSERT INTO itens_checklist(nome,ordem) VALUES ('Computadores',1),('Tablet',2),('Impressora',3),('Máquinas de cartão',4),('Celular',5),('Gavetas',6),('Recepção',7);
CREATE TABLE registros_checklist(id serial PRIMARY KEY, turno_id int NOT NULL REFERENCES turnos,
  item_id int NOT NULL REFERENCES itens_checklist, momento text NOT NULL CHECK (momento IN ('ABERTURA','ENCERRAMENTO')),
  status status_item NOT NULL, descricao text, usuario_id int NOT NULL REFERENCES usuarios, criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (turno_id,item_id,momento),
  CHECK (status <> 'COM_NOVIDADE' OR length(trim(coalesce(descricao,''))) > 0));

CREATE TABLE movimentacoes_financeiras(id serial PRIMARY KEY, operacao_id uuid NOT NULL UNIQUE,
  turno_id int NOT NULL REFERENCES turnos, tipo tipo_mov NOT NULL,
  valor bigint NOT NULL CHECK (valor <> 0 AND (tipo = 'AJUSTE' OR valor > 0)),
  descricao text NOT NULL, justificativa text, usuario_id int NOT NULL REFERENCES usuarios,
  terminal text NOT NULL, criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (tipo <> 'AJUSTE' OR length(trim(coalesce(justificativa,''))) > 0));
CREATE TABLE vendas_planos(movimentacao_id int PRIMARY KEY REFERENCES movimentacoes_financeiras,
  cliente text NOT NULL, matricula text NOT NULL, plano text NOT NULL);

CREATE TABLE ocorrencias(id serial PRIMARY KEY, turno_id int NOT NULL REFERENCES turnos, titulo text NOT NULL,
  descricao text NOT NULL, categoria text NOT NULL, gravidade text NOT NULL, envolvidos text, consequencias text,
  providencias text, situacao text NOT NULL DEFAULT 'PENDENTE' CHECK (situacao IN ('PENDENTE','EM_ANDAMENTO','RESOLVIDA')),
  responsavel_id int REFERENCES funcionarios, usuario_id int NOT NULL REFERENCES usuarios,
  versao int NOT NULL DEFAULT 1, criado_em timestamptz NOT NULL DEFAULT now());
CREATE TABLE anexos(id serial PRIMARY KEY, ocorrencia_id int NOT NULL REFERENCES ocorrencias,
  nome text NOT NULL, caminho text NOT NULL, mime text NOT NULL DEFAULT 'application/octet-stream',
  tamanho bigint NOT NULL DEFAULT 0, criado_em timestamptz NOT NULL DEFAULT now());
CREATE TABLE passagens_servico(id serial PRIMARY KEY, turno_id int NOT NULL UNIQUE REFERENCES turnos,
  entregue_por int NOT NULL REFERENCES usuarios, recebido_por int REFERENCES usuarios,
  status status_passagem NOT NULL DEFAULT 'AGUARDANDO', observacoes text, ressalvas text,
  recebida_em timestamptz, criada_em timestamptz NOT NULL DEFAULT now(),
  CHECK (recebido_por IS NULL OR recebido_por <> entregue_por));
CREATE TABLE pendencias(id serial PRIMARY KEY, turno_id int NOT NULL REFERENCES turnos, descricao text NOT NULL,
  resolvida_em timestamptz, resolvida_por int REFERENCES usuarios, criado_em timestamptz NOT NULL DEFAULT now());
CREATE TABLE auditoria(id bigserial PRIMARY KEY, tabela text NOT NULL, operacao text NOT NULL,
  anterior jsonb, novo jsonb, usuario_id int, usuario_login text, terminal text, criado_em timestamptz NOT NULL DEFAULT now());
CREATE TABLE backups(id serial PRIMARY KEY, arquivo text NOT NULL, tamanho_bytes bigint NOT NULL DEFAULT 0,
  sha256 text NOT NULL DEFAULT '', verificado boolean NOT NULL DEFAULT false,
  origem text NOT NULL DEFAULT 'MANUAL', criado_em timestamptz NOT NULL DEFAULT now());
CREATE TABLE configuracoes_sistema(chave text PRIMARY KEY, valor text NOT NULL);
INSERT INTO configuracoes_sistema(chave,valor) VALUES
  ('estabelecimento','Livro Digital de Passagem de Serviço'),
  ('backup_retencao_dias','30'),
  ('backup_automatico','true');

CREATE INDEX ON turnos(data_operacao);
CREATE INDEX ON movimentacoes_financeiras(turno_id);
CREATE INDEX ON ocorrencias(turno_id);
CREATE INDEX ON ocorrencias(situacao);

CREATE FUNCTION bloquear() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN RAISE EXCEPTION 'Registro protegido: % em %', TG_OP, TG_TABLE_NAME; END $$;
CREATE TRIGGER t1 BEFORE UPDATE OR DELETE ON movimentacoes_financeiras FOR EACH ROW EXECUTE FUNCTION bloquear();
CREATE TRIGGER t2 BEFORE UPDATE OR DELETE ON vendas_planos FOR EACH ROW EXECUTE FUNCTION bloquear();
CREATE TRIGGER t3 BEFORE UPDATE OR DELETE ON auditoria FOR EACH ROW EXECUTE FUNCTION bloquear();
CREATE TRIGGER t4 BEFORE UPDATE OR DELETE ON passagens_servico FOR EACH ROW WHEN (OLD.status <> 'AGUARDANDO') EXECUTE FUNCTION bloquear();
CREATE TRIGGER t5 BEFORE UPDATE OR DELETE ON turnos FOR EACH ROW WHEN (OLD.status = 'ENCERRADO') EXECUTE FUNCTION bloquear();

CREATE FUNCTION auditar() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  INSERT INTO auditoria(tabela,operacao,anterior,novo,usuario_id) VALUES (TG_TABLE_NAME,TG_OP,
    CASE WHEN TG_OP<>'INSERT' THEN to_jsonb(OLD) END, CASE WHEN TG_OP<>'DELETE' THEN to_jsonb(NEW) END,
    nullif(current_setting('app.usuario_id',true),'')::int);
  RETURN NULL; END $$;
CREATE TRIGGER a1 AFTER INSERT OR UPDATE ON turnos FOR EACH ROW EXECUTE FUNCTION auditar();
CREATE TRIGGER a2 AFTER INSERT ON movimentacoes_financeiras FOR EACH ROW EXECUTE FUNCTION auditar();
CREATE TRIGGER a3 AFTER INSERT OR UPDATE ON ocorrencias FOR EACH ROW EXECUTE FUNCTION auditar();
CREATE TRIGGER a4 AFTER INSERT OR UPDATE ON passagens_servico FOR EACH ROW EXECUTE FUNCTION auditar();

-- RLS ligado e sem políticas: só o backend acessa os dados com service_role.
ALTER TABLE funcionarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE configuracoes_turnos ENABLE ROW LEVEL SECURITY;
ALTER TABLE turnos ENABLE ROW LEVEL SECURITY;
ALTER TABLE itens_checklist ENABLE ROW LEVEL SECURITY;
ALTER TABLE registros_checklist ENABLE ROW LEVEL SECURITY;
ALTER TABLE movimentacoes_financeiras ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendas_planos ENABLE ROW LEVEL SECURITY;
ALTER TABLE ocorrencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE anexos ENABLE ROW LEVEL SECURITY;
ALTER TABLE passagens_servico ENABLE ROW LEVEL SECURITY;
ALTER TABLE pendencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE auditoria ENABLE ROW LEVEL SECURITY;
ALTER TABLE backups ENABLE ROW LEVEL SECURITY;
ALTER TABLE configuracoes_sistema ENABLE ROW LEVEL SECURITY;

-- Permissões explícitas para o backend (service_role / sb_secret_...)
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;

-- Bucket privado no Supabase Storage para anexos de ocorrências (opcional via painel)
INSERT INTO storage.buckets (id, name, public)
VALUES ('anexos-ocorrencias', 'anexos-ocorrencias', false)
ON CONFLICT (id) DO NOTHING;

COMMIT;
