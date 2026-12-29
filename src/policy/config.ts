/**
 * aion.config.json: the user's file in the data directory, then the project's own file. A project file comes
 * with a repository, so it may only tighten. A file that cannot be understood turns shortening off.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { MODELS, type Rules } from './routing.ts';

export interface Config {
  enabled: boolean;
  retentionDays: number;
  maxStoreMb: number;
  /** commands starting with one of these are never shortened or wrapped */
  skipCommands: string[];
  /** rewrite test, build and package commands so that failing output is shortened too */
  wrapFailedCommands: boolean;
  /** model per subagent type; only the user's own file can set it */
  subagentModels: Rules;
}

export const FILE = 'aion.config.json';
export const DEFAULTS: Config = { enabled: true, retentionDays: 7, maxStoreMb: 200, skipCommands: [], wrapFailedCommands: false, subagentModels: {} };

const positive = (value: unknown): boolean => typeof value === 'number' && value > 0 && Number.isFinite(value);
const VALID: Record<keyof Config, (value: unknown) => boolean> = {
  enabled: (v) => typeof v === 'boolean',
  retentionDays: positive,
  maxStoreMb: positive,
  skipCommands: (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' && x.length > 0),
  wrapFailedCommands: (v) => typeof v === 'boolean',
  subagentModels: (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every((m) => (MODELS as readonly unknown[]).includes(m)),
};

/** null: there is a file and it is not usable. */
function read(directory: string): Partial<Config> | null {
  let text: string;
  try {
    text = readFileSync(path.join(directory, FILE), 'utf8');
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? {} : null;
  }
  try {
    const value = JSON.parse(text.replace(/^\uFEFF/, ''));
    const known = value && typeof value === 'object' && !Array.isArray(value)
      && Object.entries(value).every(([key, v]) => Object.hasOwn(VALID, key) && VALID[key as keyof Config](v));
    return known ? value : null;
  } catch {
    return null;
  }
}

export function loadConfig(userDirectory: string, projectDirectory: string): Config & { problems: string[] } {
  const problems: string[] = [];
  const load = (directory: string): Partial<Config> => {
    const value = read(directory);
    if (value) return value;
    problems.push(path.join(directory, FILE));
    return { enabled: false };
  };
  const user = { ...DEFAULTS, ...load(userDirectory) };
  const project = load(projectDirectory);
  return {
    enabled: user.enabled && project.enabled !== false,
    retentionDays: Math.min(user.retentionDays, project.retentionDays ?? Infinity),
    maxStoreMb: Math.min(user.maxStoreMb, project.maxStoreMb ?? Infinity),
    skipCommands: [...user.skipCommands, ...(project.skipCommands ?? [])],
    wrapFailedCommands: user.wrapFailedCommands && project.wrapFailedCommands !== false,
    // a repository must not pick the model; an empty object in its file turns routing off there
    subagentModels: project.subagentModels && !Object.keys(project.subagentModels).length ? {} : user.subagentModels,
    problems,
  };
}

export const skipped = (command: string, config: Config): boolean => {
  const bare = command.replace(/^\s*cd\s+("[^"]*"|'[^']*'|[^\s;&|]+)\s*&&\s*/, '').trimStart();
  return config.skipCommands.some((start) => bare.startsWith(start));
};
