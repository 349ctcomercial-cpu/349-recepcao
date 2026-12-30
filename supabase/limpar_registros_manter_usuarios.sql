-- ATENÇÃO: Este script apaga TODOS os registros operacionais do sistema
-- (turnos, passagens, lançamentos de caixa, vendas, checklist, ocorrências, anexos, pendências, backups e atividades)
-- e MANTÉM INTACTAS todas as contas de usuários, funcionários, horários de turnos, itens do checklist, planos e nome da academia.

BEGIN;

SELECT set_config('app.admin_override', 'true', true);

DELETE FROM anexos WHERE id >= 0;
DELETE FROM ocorrencias WHERE id >= 0;
DELETE FROM vendas_planos WHERE movimentacao_id >= 0;
DELETE FROM movimentacoes_financeiras WHERE id >= 0;
DELETE FROM registros_checklist WHERE id >= 0;
DELETE FROM pendencias WHERE id >= 0;
DELETE FROM passagens_servico WHERE id >= 0;
DELETE FROM turnos WHERE id >= 0;
DELETE FROM backups WHERE id >= 0;
DELETE FROM auditoria WHERE id >= 0;
DELETE FROM configuracoes_sistema
WHERE chave IN ('turnos_participantes', 'turnos_recebido_de', 'passagens_interacoes');

SELECT setval(pg_get_serial_sequence('public.turnos', 'id'), 1, false);
SELECT setval(pg_get_serial_sequence('public.passagens_servico', 'id'), 1, false);
SELECT setval(pg_get_serial_sequence('public.ocorrencias', 'id'), 1, false);
SELECT setval(pg_get_serial_sequence('public.movimentacoes_financeiras', 'id'), 1, false);
SELECT setval(pg_get_serial_sequence('public.pendencias', 'id'), 1, false);
SELECT setval(pg_get_serial_sequence('public.registros_checklist', 'id'), 1, false);
SELECT setval(pg_get_serial_sequence('public.anexos', 'id'), 1, false);
SELECT setval(pg_get_serial_sequence('public.auditoria', 'id'), 1, false);
SELECT setval(pg_get_serial_sequence('public.backups', 'id'), 1, false);

COMMIT;
