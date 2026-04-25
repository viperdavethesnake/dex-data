type Level = 'info' | 'warn' | 'error';

function write(level: Level, event: string, data?: unknown): void {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...(data !== undefined ? { data } : {}),
  });
  if (level === 'error') {
    process.stderr.write(line + '\n');
  } else {
    process.stdout.write(line + '\n');
  }
}

export const log = {
  info: (event: string, data?: unknown): void => write('info', event, data),
  warn: (event: string, data?: unknown): void => write('warn', event, data),
  error: (event: string, data?: unknown): void => write('error', event, data),
};
