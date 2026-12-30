-- Atualização completa e segura (349 CT Academia).
-- Pode ser executada mais de uma vez sem erros.
-- Inclui:
--   1. Colunas de passagens_servico e exclusão de contas preservando histórico.
--   2. Liberação de exclusão permanente exclusiva do Administrador (app.admin_override).
--   3. Exclusão permanente de itens do checklist (admin_excluir_item_checklist).
--   4. Limpeza total de registros operacionais com reinício do número # dos turnos para 1
--      (preservando contas de usuários, funcionários, horários de turnos, itens do checklist,
--      planos e nome da academia).

ALTER TABLE public.passagens_servico
  ADD COLUMN IF NOT EXISTS observacoes text,
  ADD COLUMN IF NOT EXISTS ressalvas text,
  ADD COLUMN IF NOT EXISTS recebida_em timestamptz,
  ADD COLUMN IF NOT EXISTS criada_em timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.usuarios
  ADD COLUMN IF NOT EXISTS primeiro_acesso boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS excluido_em timestamptz;

ALTER TABLE public.usuarios
  ALTER COLUMN auth_id DROP NOT NULL;

-- Trigger de proteção respeitando override interno exclusivo das funções administrativas
CREATE OR REPLACE FUNCTION public.bloquear() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.admin_override', true) = 'true' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Registro protegido: % em %', TG_OP, TG_TABLE_NAME;
END $$;

CREATE OR REPLACE FUNCTION public.admin_excluir_turno(p_turno_id int)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_turno jsonb;
  v_movs int := 0;
  v_ocs int := 0;
  v_checks int := 0;
BEGIN
  SELECT to_jsonb(t) INTO v_turno FROM turnos t WHERE t.id = p_turno_id;
  IF v_turno IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Turno #% não encontrado.', p_turno_id;
  END IF;

  PERFORM set_config('app.admin_override', 'true', true);

  DELETE FROM anexos WHERE ocorrencia_id IN (SELECT id FROM ocorrencias WHERE turno_id = p_turno_id);
  DELETE FROM ocorrencias WHERE turno_id = p_turno_id;
  GET DIAGNOSTICS v_ocs = ROW_COUNT;

  DELETE FROM vendas_planos WHERE movimentacao_id IN (SELECT id FROM movimentacoes_financeiras WHERE turno_id = p_turno_id);
  DELETE FROM movimentacoes_financeiras WHERE turno_id = p_turno_id;
  GET DIAGNOSTICS v_movs = ROW_COUNT;

  DELETE FROM registros_checklist WHERE turno_id = p_turno_id;
  GET DIAGNOSTICS v_checks = ROW_COUNT;

  DELETE FROM pendencias WHERE turno_id = p_turno_id;
  DELETE FROM passagens_servico WHERE turno_id = p_turno_id;
  DELETE FROM turnos WHERE id = p_turno_id;

  RETURN jsonb_build_object(
    'turno', v_turno,
    'movimentacoes_removidas', v_movs,
    'ocorrencias_removidas', v_ocs,
    'checklist_removidos', v_checks
  );
END $$;

CREATE OR REPLACE FUNCTION public.admin_excluir_movimentacao(p_mov_id int)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mov movimentacoes_financeiras%ROWTYPE;
  v_turno turnos%ROWTYPE;
  v_novo_saldo bigint;
  v_nova_dif bigint;
BEGIN
  SELECT * INTO v_mov FROM movimentacoes_financeiras WHERE id = p_mov_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Movimentação #% não encontrada.', p_mov_id;
  END IF;

  PERFORM set_config('app.admin_override', 'true', true);

  DELETE FROM vendas_planos WHERE movimentacao_id = p_mov_id;
  DELETE FROM movimentacoes_financeiras WHERE id = p_mov_id;

  SELECT * INTO v_turno FROM turnos WHERE id = v_mov.turno_id;
  IF FOUND THEN
    SELECT v_turno.valor_inicial + COALESCE(SUM(
      CASE
        WHEN tipo = 'RETIRADA' THEN -valor
        ELSE valor
      END
    ), 0)
    INTO v_novo_saldo
    FROM movimentacoes_financeiras
    WHERE turno_id = v_mov.turno_id;

    IF v_turno.valor_entregue IS NOT NULL THEN
      v_nova_dif := v_turno.valor_entregue - v_novo_saldo;
    ELSE
      v_nova_dif := NULL;
    END IF;

    UPDATE turnos
    SET saldo_esperado = v_novo_saldo,
        diferenca = v_nova_dif
    WHERE id = v_mov.turno_id;
  END IF;

  RETURN jsonb_build_object(
    'movimentacao', to_jsonb(v_mov),
    'saldo_recalculado', v_novo_saldo
  );
END $$;

CREATE OR REPLACE FUNCTION public.admin_excluir_ocorrencia(p_oc_id int)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_oc jsonb;
BEGIN
  SELECT to_jsonb(o) INTO v_oc FROM ocorrencias o WHERE o.id = p_oc_id;
  IF v_oc IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Ocorrência #% não encontrada.', p_oc_id;
  END IF;

  PERFORM set_config('app.admin_override', 'true', true);
  DELETE FROM anexos WHERE ocorrencia_id = p_oc_id;
  DELETE FROM ocorrencias WHERE id = p_oc_id;

  RETURN jsonb_build_object('ocorrencia', v_oc);
END $$;

CREATE OR REPLACE FUNCTION public.admin_excluir_passagem(p_pass_id int)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pass jsonb;
BEGIN
  SELECT to_jsonb(p) INTO v_pass FROM passagens_servico p WHERE p.id = p_pass_id;
  IF v_pass IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Passagem #% não encontrada.', p_pass_id;
  END IF;

  PERFORM set_config('app.admin_override', 'true', true);
  DELETE FROM passagens_servico WHERE id = p_pass_id;

  RETURN jsonb_build_object('passagem', v_pass);
END $$;

CREATE OR REPLACE FUNCTION public.admin_excluir_item_checklist(p_item_id int)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item jsonb;
  v_regs int := 0;
BEGIN
  SELECT to_jsonb(i) INTO v_item FROM itens_checklist i WHERE i.id = p_item_id;
  IF v_item IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Item #% não encontrado.', p_item_id;
  END IF;

  PERFORM set_config('app.admin_override', 'true', true);
  DELETE FROM registros_checklist WHERE item_id = p_item_id;
  GET DIAGNOSTICS v_regs = ROW_COUNT;
  DELETE FROM itens_checklist WHERE id = p_item_id;

  RETURN jsonb_build_object(
    'item', v_item,
    'registros_removidos', v_regs
  );
END $$;

CREATE OR REPLACE FUNCTION public.admin_limpar_todos_registros()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_turnos int := 0;
  v_passagens int := 0;
  v_movs int := 0;
  v_ocs int := 0;
  v_checks int := 0;
  v_pends int := 0;
  v_aud int := 0;
  v_seq text;
  v_tbl text;
  v_tables text[] := ARRAY[
    'turnos',
    'passagens_servico',
    'ocorrencias',
    'movimentacoes_financeiras',
    'pendencias',
    'registros_checklist',
    'anexos',
    'auditoria',
    'backups'
  ];
BEGIN
  PERFORM set_config('app.admin_override', 'true', true);

  IF to_regclass('public.anexos') IS NOT NULL THEN
    DELETE FROM public.anexos WHERE id >= 0;
  END IF;
  IF to_regclass('public.ocorrencias') IS NOT NULL THEN
    DELETE FROM public.ocorrencias WHERE id >= 0;
    GET DIAGNOSTICS v_ocs = ROW_COUNT;
  END IF;
  IF to_regclass('public.vendas_planos') IS NOT NULL THEN
    DELETE FROM public.vendas_planos WHERE movimentacao_id >= 0;
  END IF;
  IF to_regclass('public.movimentacoes_financeiras') IS NOT NULL THEN
    DELETE FROM public.movimentacoes_financeiras WHERE id >= 0;
    GET DIAGNOSTICS v_movs = ROW_COUNT;
  END IF;
  IF to_regclass('public.registros_checklist') IS NOT NULL THEN
    DELETE FROM public.registros_checklist WHERE id >= 0;
    GET DIAGNOSTICS v_checks = ROW_COUNT;
  END IF;
  IF to_regclass('public.pendencias') IS NOT NULL THEN
    DELETE FROM public.pendencias WHERE id >= 0;
    GET DIAGNOSTICS v_pends = ROW_COUNT;
  END IF;
  IF to_regclass('public.passagens_servico') IS NOT NULL THEN
    DELETE FROM public.passagens_servico WHERE id >= 0;
    GET DIAGNOSTICS v_passagens = ROW_COUNT;
  END IF;
  IF to_regclass('public.turnos') IS NOT NULL THEN
    DELETE FROM public.turnos WHERE id >= 0;
    GET DIAGNOSTICS v_turnos = ROW_COUNT;
  END IF;
  IF to_regclass('public.backups') IS NOT NULL THEN
    DELETE FROM public.backups WHERE id >= 0;
  END IF;
  IF to_regclass('public.auditoria') IS NOT NULL THEN
    DELETE FROM public.auditoria WHERE id >= 0;
    GET DIAGNOSTICS v_aud = ROW_COUNT;
  END IF;

  -- Remove apenas os metadados vinculados aos turnos antigos (preserva planos, estabelecimento etc.)
  IF to_regclass('public.configuracoes_sistema') IS NOT NULL THEN
    DELETE FROM public.configuracoes_sistema
    WHERE chave IN (
      'turnos_participantes',
      'turnos_recebido_de',
      'passagens_interacoes',
      'achados_perdidos'
    );
  END IF;

  -- Reinicia a numeração (#1, #2, ...) das tabelas operacionais
  FOREACH v_tbl IN ARRAY v_tables LOOP
    IF to_regclass('public.' || v_tbl) IS NOT NULL THEN
      v_seq := pg_get_serial_sequence('public.' || v_tbl, 'id');
      IF v_seq IS NOT NULL THEN
        PERFORM setval(v_seq, 1, false);
      END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'turnos', v_turnos,
    'passagens', v_passagens,
    'movimentacoes', v_movs,
    'ocorrencias', v_ocs,
    'checklist', v_checks,
    'pendencias', v_pends,
    'auditoria', v_aud,
    'numeracao_reiniciada', true
  );
END $$;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;

REVOKE ALL ON FUNCTION public.admin_excluir_turno(int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_excluir_movimentacao(int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_excluir_ocorrencia(int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_excluir_passagem(int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_excluir_item_checklist(int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_limpar_todos_registros() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_excluir_turno(int) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_excluir_movimentacao(int) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_excluir_ocorrencia(int) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_excluir_passagem(int) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_excluir_item_checklist(int) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_limpar_todos_registros() TO service_role;

NOTIFY pgrst, 'reload schema';
