import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(HERE, '../../..');

/**
 * The MCP server reads the same `.env.local` the web app does, so there is one
 * place to configure a checkout rather than two that can drift apart.
 */
export function loadEnv(): void {
  const envFile = join(REPO_ROOT, '.env.local');
  if (!existsSync(envFile)) return;
  try {
    process.loadEnvFile(envFile);
  } catch (error) {
    // A malformed .env.local should not take the server down; the checks below
    // will report whatever ends up missing.
    console.error('[physical-movies] could not read .env.local:', error);
  }
}

export interface Config {
  projectId: string;
  tmdbToken: string;
  /** Path to a service-account JSON, or null to fall back to ADC. */
  serviceAccountPath: string | null;
}

export function readConfig(): Config {
  loadEnv();

  const projectId =
    process.env.PHYSICAL_MOVIES_PROJECT_ID ??
    process.env.FIREBASE_PROJECT_ID ??
    process.env.VITE_FIREBASE_PROJECT_ID ??
    '';

  const tmdbToken =
    process.env.PHYSICAL_MOVIES_TMDB_TOKEN ??
    process.env.TMDB_READ_TOKEN ??
    process.env.VITE_TMDB_READ_TOKEN ??
    '';

  const explicit =
    process.env.PHYSICAL_MOVIES_SERVICE_ACCOUNT ?? process.env.GOOGLE_APPLICATION_CREDENTIALS;

  const conventional = join(REPO_ROOT, 'apps', 'mcp', 'service-account.json');
  const serviceAccountPath = explicit
    ? resolve(explicit)
    : existsSync(conventional)
      ? conventional
      : null;

  if (!projectId) {
    throw new Error(
      'No Firebase project id. Set VITE_FIREBASE_PROJECT_ID in .env.local, or PHYSICAL_MOVIES_PROJECT_ID.',
    );
  }

  return { projectId, tmdbToken, serviceAccountPath };
}
