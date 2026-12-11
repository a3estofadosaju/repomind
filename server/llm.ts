import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

/**
 * Camada de provedores de IA.
 * AI_PROVIDER: "claude" (padrão, assinatura via Claude Code CLI) | "codex" (assinatura via Codex CLI)
 *              | "gemini-api" (API key do Gemini)
 */
export type AiProvider = 'claude' | 'codex' | 'gemini-api';

export function getProvider(): AiProvider {
  const p = (process.env.AI_PROVIDER || 'claude').trim().toLowerCase();
  if (p === 'codex' || p === 'gemini-api') return p;
  return 'claude';
}

export function isAiConfigured(): boolean {
  if (getProvider() === 'gemini-api') return Boolean(process.env.GEMINI_API_KEY?.trim());
  return true; // CLIs usam o login da assinatura; erros aparecem na chamada
}

// Último modelo que realmente respondeu (informado pelo CLI do Claude); null até a primeira chamada.
let lastModelUsed: string | null = null;

export interface AiInfo {
  provider: AiProvider;
  provider_label: string;
  model: string | null;
  model_source: 'configurado' | 'último usado' | 'padrão do CLI (ainda sem chamadas)';
  billing: 'assinatura' | 'API key';
}

export function getAiInfo(): AiInfo {
  const provider = getProvider();
  const labels: Record<AiProvider, string> = {
    claude: 'Claude (Claude Code CLI)',
    codex: 'Codex (OpenAI Codex CLI)',
    'gemini-api': 'Gemini (API)',
  };
  const configured =
    provider === 'claude'
      ? process.env.CLAUDE_MODEL?.trim()
      : provider === 'codex'
        ? process.env.CODEX_MODEL?.trim()
        : 'gemini-4-hydrogen';
  const model = configured || lastModelUsed;
  return {
    provider,
    provider_label: labels[provider],
    model: model || null,
    model_source: configured ? 'configurado' : lastModelUsed ? 'último usado' : 'padrão do CLI (ainda sem chamadas)',
    billing: provider === 'gemini-api' ? 'API key' : 'assinatura',
  };
}

const TIMEOUT_MS =Number(process.env.AI_CLI_TIMEOUT_MS || 240_000);
const MAX_CONCURRENT = Math.max(1, Number(process.env.AI_CLI_CONCURRENCY || 2));

// Pasta neutra: sem CLAUDE.md, .claude/ ou repositório git do projeto.
// mkdtemp cria pasta nova, privada (0700) e de nome imprevisível a cada execução,
// para que outro usuário da máquina não plante configurações lidas pelo CLI.
const NEUTRAL_CWD = fs.mkdtempSync(path.join(os.tmpdir(), 'repomind-llm-'));

// ---- fila simples para limitar processos simultâneos ----
let running = 0;
const waiters: Array<() => void> = [];
async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= MAX_CONCURRENT) await new Promise<void>((r) => waiters.push(r));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiters.shift()?.();
  }
}

/** Converte o schema do SDK do Gemini (tipos em MAIÚSCULAS) para JSON Schema padrão. */
export function toJsonSchema(node: any): any {
  if (Array.isArray(node)) return node.map(toJsonSchema);
  if (!node || typeof node !== 'object') return node;
  const out: any = {};
  for (const [k, v] of Object.entries(node)) {
    out[k] = k === 'type' && typeof v === 'string' ? v.toLowerCase() : toJsonSchema(v);
  }
  if (out.type === 'object' && out.properties) {
    out.additionalProperties = false;
    out.required = Object.keys(out.properties); // modo estrito exige todos como required
  }
  return out;
}

function runCli(
  cmd: string,
  args: string[],
  stdin: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: NEUTRAL_CWD, env, windowsHide: true });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`${cmd} excedeu o tempo limite de ${Math.round(TIMEOUT_MS / 1000)}s.`));
    }, TIMEOUT_MS);

    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', (err: any) => {
      clearTimeout(timer);
      reject(
        err.code === 'ENOENT'
          ? new Error(`CLI "${cmd}" não encontrado no PATH. Instale e faça login com sua assinatura.`)
          : err
      );
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`${cmd} saiu com código ${code}: ${(stderr || stdout).trim().slice(0, 600)}`));
      } else {
        resolve({ stdout, stderr });
      }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(stdin);
  });
}

function extractJson(text: string): string {
  const t = text.trim();
  const fenced = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) return fenced[1].trim();
  const first = t.indexOf('{');
  const last = t.lastIndexOf('}');
  return first !== -1 && last > first ? t.slice(first, last + 1) : t;
}

async function viaClaude(prompt: string, schema: any): Promise<string> {
  const args = [
    '-p',
    '--output-format', 'json',
    '--json-schema', JSON.stringify(schema),
    '--tools', '',
    '--setting-sources', 'local', // ignora hooks/plugins/CLAUDE.md do usuário
    '--strict-mcp-config',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--system-prompt',
    'Você é um motor de análise que responde exclusivamente com JSON válido conforme o schema fornecido. Não use ferramentas.',
  ];
  if (process.env.CLAUDE_MODEL?.trim()) args.push('--model', process.env.CLAUDE_MODEL.trim());

  const { stdout } = await runCli('claude', args, prompt);
  const envelope = JSON.parse(stdout);
  if (envelope.is_error) throw new Error(`Claude CLI: ${envelope.result || 'erro desconhecido'}`);
  const used = Object.keys(envelope.modelUsage || {});
  if (used.length > 0) lastModelUsed = used.join(', ');
  if (envelope.structured_output) return JSON.stringify(envelope.structured_output);
  return extractJson(String(envelope.result ?? ''));
}

async function viaCodex(prompt: string, schema: any): Promise<string> {
  const id = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const schemaFile = path.join(NEUTRAL_CWD, `schema-${id}.json`);
  const outFile = path.join(NEUTRAL_CWD, `out-${id}.txt`);
  fs.writeFileSync(schemaFile, JSON.stringify(schema));
  const args = [
    'exec',
    '--sandbox', 'read-only',
    '--skip-git-repo-check',
    '--ephemeral',
    '--output-schema', schemaFile,
    '-o', outFile,
  ];
  if (process.env.CODEX_MODEL?.trim()) args.push('--model', process.env.CODEX_MODEL.trim());
  args.push('-'); // prompt via stdin

  await runCli('codex', args, prompt);
  return extractJson(fs.readFileSync(outFile, 'utf8'));
}

/**
 * Gera uma resposta JSON (string) para o prompt, usando o provedor configurado.
 * Só é usado para os provedores CLI; gemini-api continua no SDK (ver ai.ts).
 */
export function generateJsonViaCli(prompt: string, geminiSchema: any): Promise<string> {
  const schema = toJsonSchema(geminiSchema);
  const provider = getProvider();
  return withSlot(() => (provider === 'codex' ? viaCodex(prompt, schema) : viaClaude(prompt, schema)));
}
