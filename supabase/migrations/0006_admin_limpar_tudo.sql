-- Limpeza completa de registros operacionais mantendo TODAS as contas de usuários,
-- funcionários, horários de turnos, itens do checklist, planos e nome da academia.
-- Também garante as funções de exclusão total permanente exclusivas para o Administrador.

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
BEGIN
  PERFORM set_config('app.admin_override', 'true', true);

  DELETE FROM anexos WHERE id >= 0;
  DELETE FROM ocorrencias WHERE id >= 0;
  GET DIAGNOSTICS v_ocs = ROW_COUNT;

  DELETE FROM vendas_planos WHERE movimentacao_id >= 0;
  DELETE FROM movimentacoes_financeiras WHERE id >= 0;
  GET DIAGNOSTICS v_movs = ROW_COUNT;

  DELETE FROM registros_checklist WHERE id >= 0;
  GET DIAGNOSTICS v_checks = ROW_COUNT;

  DELETE FROM pendencias WHERE id >= 0;
  GET DIAGNOSTICS v_pends = ROW_COUNT;

  DELETE FROM passagens_servico WHERE id >= 0;
  GET DIAGNOSTICS v_passagens = ROW_COUNT;

  DELETE FROM turnos WHERE id >= 0;
  GET DIAGNOSTICS v_turnos = ROW_COUNT;

  DELETE FROM backups WHERE id >= 0;

  DELETE FROM auditoria WHERE id >= 0;
  GET DIAGNOSTICS v_aud = ROW_COUNT;

  DELETE FROM configuracoes_sistema WHERE chave = 'turnos_participantes';

  RETURN jsonb_build_object(
    'turnos', v_turnos,
    'passagens', v_passagens,
    'movimentacoes', v_movs,
    'ocorrencias', v_ocs,
    'checklist', v_checks,
    'pendencias', v_pends,
    'auditoria', v_aud
  );
END $$;

REVOKE ALL ON FUNCTION public.admin_limpar_todos_registros() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_limpar_todos_registros() TO service_role;

NOTIFY pgrst, 'reload schema';
