-- =============================================================================
-- Script de inicialização única do banco temporário desacoplado no PostgreSQL 18
-- Executado automaticamente por scripts/setup-postgres.ps1 (lendo usuário e senha
-- diretamente do seu arquivo local backend/.env, sem gravar senhas no Git!).
--
-- Dica: para trocar a senha depois no PostgreSQL:
--   ALTER ROLE seu_usuario WITH PASSWORD 'nova_senha_forte';
-- =============================================================================

SELECT format('CREATE ROLE %I WITH LOGIN PASSWORD %L', :'db_user', :'db_pass')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'db_user')\gexec

SELECT format('CREATE DATABASE %I OWNER %I ENCODING ''UTF8''', :'db_name', :'db_user')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'db_name')\gexec

SELECT format('GRANT ALL PRIVILEGES ON DATABASE %I TO %I', :'db_name', :'db_user')\gexec
