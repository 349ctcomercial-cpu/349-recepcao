-- Opcional (recomendado): adiciona a coluna primeiro_acesso diretamente na tabela usuarios.
-- O sistema também controla essa flag automaticamente via user_metadata no Supabase Auth.

ALTER TABLE public.usuarios
  ADD COLUMN IF NOT EXISTS primeiro_acesso boolean NOT NULL DEFAULT false;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
NOTIFY pgrst, 'reload schema';
