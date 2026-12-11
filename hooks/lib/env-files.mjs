// Which file names hold live secrets (SEC-G02). Shared by guard-files (edit
// tools) and guard-bash (shell commands), so both guards agree.

const ENV_FILE = /^\.env(\..+)?$/i;
const ENV_TEMPLATE = /\.(example|sample|template|dist)$/i;

/** True for .env, .env.local, .env.production…; false for templates such as .env.example. */
export function isSecretEnvFile(fileName) {
  const base = String(fileName).split(/[\\/]/).pop();
  return ENV_FILE.test(base) && !ENV_TEMPLATE.test(base);
}
