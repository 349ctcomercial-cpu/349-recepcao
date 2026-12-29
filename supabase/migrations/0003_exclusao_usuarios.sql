-- Permite excluir permanentemente contas de acesso (auth.users) sem apagar
-- nenhum turno, movimentação financeira, checklist, ocorrência, passagem ou auditoria.

ALTER TABLE public.usuarios
  ALTER COLUMN auth_id DROP NOT NULL;

ALTER TABLE public.usuarios
  ADD COLUMN IF NOT EXISTS excluido_em timestamptz;

ALTER TABLE public.usuarios
  DROP CONSTRAINT IF EXISTS usuarios_auth_id_fkey;

ALTER TABLE public.usuarios
  ADD CONSTRAINT usuarios_auth_id_fkey
  FOREIGN KEY (auth_id) REFERENCES auth.users(id)
  ON DELETE SET NULL;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
NOTIFY pgrst, 'reload schema';
