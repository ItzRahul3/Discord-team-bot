/* Simple structured console logger. Swap for pino/winston later if needed. */

type Level = "INFO" | "WARN" | "ERROR" | "DEBUG";

function ts() {
  return new Date().toISOString();
}

function log(level: Level, message: string, meta?: Record<string, unknown>) {
  const line = `[${ts()}] [${level}] ${message}`;
  const payload = meta ? { ...meta } : undefined;
  if (level === "ERROR") {
    console.error(line, payload ?? "");
  } else {
    console.log(line, payload ?? "");
  }
}

export const logger = {
  info: (msg: string, meta?: Record<string, unknown>) => log("INFO", msg, meta),
  warn: (msg: string, meta?: Record<string, unknown>) => log("WARN", msg, meta),
  error: (msg: string, meta?: Record<string, unknown>) => log("ERROR", msg, meta),
  debug: (msg: string, meta?: Record<string, unknown>) => log("DEBUG", msg, meta),
};
