# Fisio App

Aplicação web privada (PT-BR) para gestão de agenda, prontuário clínico e financeiro de um fisioterapeuta autônomo.

## Desenvolvimento local

1. Copie as variáveis de ambiente:
   ```bash
   cp .env.example .env.local
   ```
2. Suba o PostgreSQL local (`fisio_dev` e `fisio_test`):
   ```bash
   docker compose up -d --wait
   ```
3. Instale as dependências e aplique as migrações:
   ```bash
   pnpm install
   pnpm db:migrate
   ```
4. Provisione a conta única inicial via CLI administrativo:
   ```bash
   pnpm account provision --email voce@exemplo.com --password "SuaSenhaForte123!" --name "Dra. Helena"
   ```
5. Inicie o servidor de desenvolvimento:
   ```bash
   pnpm dev
   ```

## CLI administrativo de conta

Cadastro público é permanentemente desabilitado. Operações administrativas são executadas via CLI contra o banco configurado em `DATABASE_URL`:

```bash
# Provisionar conta única inicial
pnpm account provision --email voce@exemplo.com --password "SuaSenhaForte123!" --name "Nome"

# Redefinir senha esquecida (revoga todas as sessões ativas)
pnpm account reset-password --password "NovaSenhaForte456!"

# Alterar e-mail de login (revoga todas as sessões ativas)
pnpm account change-email --email novo@exemplo.com
```

## Verificações

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```
