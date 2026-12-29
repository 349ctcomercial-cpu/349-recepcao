-- Execute no SQL Editor do Supabase DEPOIS de criar seu usuário em:
-- Authentication -> Users -> Add user (email + senha).
-- Substitua SEU_EMAIL@DOMINIO.COM pelo e-mail exato criado no Auth.

WITH auth_user AS (
  SELECT id, email
  FROM auth.users
  WHERE lower(email) = lower('SEU_EMAIL@DOMINIO.COM')
  LIMIT 1
),
novo_func AS (
  INSERT INTO funcionarios (nome, ativo)
  SELECT 'Administrador Principal', true
  FROM auth_user
  WHERE NOT EXISTS (
    SELECT 1 FROM usuarios u JOIN auth_user a ON u.auth_id = a.id
  )
  RETURNING id
)
INSERT INTO usuarios (funcionario_id, auth_id, login, perfil, ativo)
SELECT
  nf.id,
  au.id,
  split_part(au.email, '@', 1),
  'ADMINISTRADOR',
  true
FROM novo_func nf
CROSS JOIN auth_user au
ON CONFLICT (auth_id) DO NOTHING;

-- Conferência: deve retornar 1 linha com perfil = ADMINISTRADOR e ativo = true
SELECT u.id, u.login, u.perfil, u.ativo, f.nome, a.email
FROM usuarios u
JOIN funcionarios f ON f.id = u.funcionario_id
JOIN auth.users a ON a.id = u.auth_id
ORDER BY u.id;
