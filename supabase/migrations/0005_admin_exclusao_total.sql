-- Controle total de exclusão EXCLUSIVO para a conta ADMINISTRADOR (executado apenas via service_role no backend).
-- Usuários comuns e operações normais continuam totalmente bloqueados pelos triggers de integridade.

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
  v_movs int;
  v_ocs int;
  v_checks int;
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

REVOKE ALL ON FUNCTION public.admin_excluir_turno(int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_excluir_movimentacao(int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_excluir_ocorrencia(int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_excluir_passagem(int) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_excluir_turno(int) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_excluir_movimentacao(int) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_excluir_ocorrencia(int) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_excluir_passagem(int) TO service_role;

NOTIFY pgrst, 'reload schema';
