// Keys live only in .env on this machine (chmod 600). Nothing ever sends them back to a browser.
import {chmodSync, existsSync, readFileSync, writeFileSync} from 'node:fs';

export const loadEnv = () => {
  if (!existsSync('.env')) return;
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*([^#]*?)\s*(#.*)?$/.exec(line);
    if (m && m[2]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
};

export const setEnvKey = (name: string, value: string) => {
  if (!/^[A-Z0-9_]+$/.test(name)) throw new Error('bad key name');
  const clean = value.replace(/[\r\n]/g, '').trim();
  const lines = existsSync('.env') ? readFileSync('.env', 'utf8').split('\n') : [];
  const i = lines.findIndex((l) => l.startsWith(`${name}=`));
  if (i >= 0) lines[i] = `${name}=${clean}`;
  else lines.push(`${name}=${clean}`);
  writeFileSync('.env', lines.filter((l, k) => l || k < lines.length - 1).join('\n') + '\n');
  chmodSync('.env', 0o600);
  process.env[name] = clean;
};

export const hasKey = (name: string) => !!process.env[name];
