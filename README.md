# RepoMind — Biblioteca Inteligente de Repositórios GitHub

Organize os repositórios do GitHub que você acompanha: importe suas estrelas, gere resumos em português com IA, faça busca inteligente, compare projetos e monte arquiteturas combinando repos.

Roda **local** no seu computador (Express + React + SQLite). Seus dados ficam em `data/repomind.db`, que nunca vai para o Git.

---

## 1. Pré-requisitos

- **Node.js 22+** (testado no 26) — https://nodejs.org
- **Git**
- **Uma IA** (escolha uma, ver seção 3):
  - Claude Code CLI com assinatura Claude Pro/Max (**recomendado, padrão**), ou
  - Codex CLI com conta ChatGPT (experimental), ou
  - Chave de API do Gemini.

## 2. Instalação

```bash
git clone https://github.com/a3estofadosaju/repomind.git
cd repomind
npm install --legacy-peer-deps
cp .env.example .env        # no Windows PowerShell: copy .env.example .env
```

> `--legacy-peer-deps` é necessário por um conflito de versões entre vite e esbuild.

Edite o `.env` (seções 3 e 4) e suba:

```bash
npm run dev
```

Abra **http://localhost:3000**. Use `npm run dev` — o `npm start` ainda não funciona (não há build de produção).

## 3. Conectar sua LLM

A IA é configurada pela variável `AI_PROVIDER` no `.env`. O app **não usa sua conta pelo navegador**: ele chama o CLI instalado na sua máquina, que já está logado na sua assinatura. Nenhuma chave sua fica no código.

### Opção A — Claude (padrão, assinatura)

1. Instale o Claude Code pelo instalador nativo: https://docs.claude.com/en/docs/claude-code/setup
   - **Windows:** use o instalador nativo (gera `claude.exe`). A instalação via `npm` cria um `claude.cmd`, que o app não encontra.
2. No terminal, rode `claude` uma vez e faça login com sua conta Claude Pro/Max.
3. Confira: `claude --version` precisa funcionar em um terminal novo (o comando tem que estar no PATH).
4. No `.env`:
   ```env
   AI_PROVIDER="claude"
   CLAUDE_MODEL=""        # opcional: sonnet, opus, haiku...
   ```

Cada análise consome uso da **sua** assinatura. O app roda o CLI numa pasta temporária neutra, sem ferramentas, sem plugins e sem salvar sessão.

### Opção B — Codex (ChatGPT, experimental)

> Ainda não testado. Se funcionar (ou quebrar), avise no grupo.

1. Instale o Codex CLI e faça login: `codex login`.
2. No `.env`: `AI_PROVIDER="codex"` (e opcionalmente `CODEX_MODEL`).
3. No Windows, o `codex` instalado via npm vira `codex.cmd` e pode dar erro "CLI não encontrado". Nesse caso, use WSL ou a opção C.

### Opção C — Gemini (API key)

1. Gere uma chave em https://aistudio.google.com/apikey
2. No `.env`:
   ```env
   AI_PROVIDER="gemini-api"
   GEMINI_API_KEY="sua-chave"
   ```

A tela de Busca Inteligente mostra qual IA e qual modelo responderam.

## 4. Conectar seu GitHub

Sem token, o app funciona com o limite público da API do GitHub (**60 requisições/hora**), que acaba rápido ao importar muitos repos. Com token, sobe para **5.000/hora**.

### Criar o token (recomendado: fine-grained, só leitura)

1. GitHub → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**
   (link direto: https://github.com/settings/personal-access-tokens/new)
2. **Expiration:** 90 dias (ou o que preferir).
3. **Repository access:** *Public repositories (read-only)*.
4. **Account permissions → Starring:** *Read-only* (para importar suas estrelas).
5. Gere, copie o token e cole no `.env`:
   ```env
   GITHUB_TOKEN="github_pat_..."
   ```
6. Reinicie o `npm run dev`. Em **Configurações** deve aparecer "Modo autenticado via variável de ambiente GITHUB_TOKEN".

### Importar suas estrelas

Em **Importar/Exportar**:
- **Com token:** deixe o usuário em branco e importe — usa as estrelas da conta do token.
- **Sem token:** digite seu usuário do GitHub (funciona para estrelas públicas, com o limite de 60/h).

## 5. Segurança — leia antes de usar

- **O app não tem login.** Por padrão ele só escuta em `127.0.0.1` (só o seu computador). Não mude `HOST` para `0.0.0.0` a menos que saiba o que está fazendo: qualquer pessoa da sua rede poderia usar sua assinatura de IA, ler seus dados e **apagar o banco** (`/api/database/reset`).
- **Nunca faça commit do `.env`** — ele já está no `.gitignore`. Se vazar um token, revogue em https://github.com/settings/tokens.
- O banco `data/` também está no `.gitignore`: cada pessoa tem a sua biblioteca.

## 6. Problemas comuns

| Erro | Solução |
|---|---|
| `CLI "claude" não encontrado no PATH` | Instale pelo instalador nativo e abra um terminal novo. Teste `claude --version`. |
| `claude saiu com código 1 ... login` | Rode `claude` no terminal e faça login de novo. |
| `excedeu o tempo limite` | Análises grandes demoram. Aumente `AI_CLI_TIMEOUT_MS` no `.env` (padrão 240000). |
| Limite do GitHub estourado (403/429) | Configure o `GITHUB_TOKEN` (seção 4). |
| Erro de peer dependency no `npm install` | Use `npm install --legacy-peer-deps`. |
| Erro ao compilar `better-sqlite3` | Instale as build tools: Windows → "Desktop development with C++" do Visual Studio Build Tools; Linux → `build-essential python3`. |

## Variáveis do `.env`

| Variável | Padrão | Para quê |
|---|---|---|
| `AI_PROVIDER` | `claude` | `claude`, `codex` ou `gemini-api` |
| `CLAUDE_MODEL` / `CODEX_MODEL` | vazio | Fixa o modelo |
| `GEMINI_API_KEY` | vazio | Só para `gemini-api` |
| `GITHUB_TOKEN` | vazio | Limite 5.000/h e importação de estrelas |
| `AI_CLI_TIMEOUT_MS` | `240000` | Tempo máximo por chamada de IA |
| `AI_CLI_CONCURRENCY` | `2` | Chamadas de IA simultâneas |
| `PORT` | `3000` | Porta |
| `HOST` | `127.0.0.1` | Interface de rede (ver seção 5) |
