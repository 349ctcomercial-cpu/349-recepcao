-- Sincroniza colunas da tabela passagens_servico e recarrega o cache do PostgREST (Supabase).
-- Seguro para rodar mais de uma vez (usa IF NOT EXISTS).

ALTER TABLE public.passagens_servico
  ADD COLUMN IF NOT EXISTS observacoes text,
  ADD COLUMN IF NOT EXISTS ressalvas text,
  ADD COLUMN IF NOT EXISTS recebida_em timestamptz,
  ADD COLUMN IF NOT EXISTS criada_em timestamptz NOT NULL DEFAULT now();

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
NOTIFY pgrst, 'reload schema';
