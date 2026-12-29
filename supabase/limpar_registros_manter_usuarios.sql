-- ATENÇÃO: Este script apaga TODOS os registros operacionais do sistema
-- (turnos, passagens, lançamentos de caixa, vendas, checklist, ocorrências, anexos, pendências, backups e atividades)
-- e MANTÉM INTACTAS todas as contas de usuários, funcionários, horários de turnos, itens do checklist, planos e nome da academia.

BEGIN;

SELECT set_config('app.admin_override', 'true', true);

DELETE FROM anexos;
DELETE FROM ocorrencias;
DELETE FROM vendas_planos;
DELETE FROM movimentacoes_financeiras;
DELETE FROM registros_checklist;
DELETE FROM pendencias;
DELETE FROM passagens_servico;
DELETE FROM turnos;
DELETE FROM backups;
DELETE FROM auditoria;
DELETE FROM configuracoes_sistema WHERE chave = 'turnos_participantes';

COMMIT;
