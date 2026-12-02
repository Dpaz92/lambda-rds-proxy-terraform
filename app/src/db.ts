import pg from "pg";
import { Signer } from "@aws-sdk/rds-signer";

/**
 * One pool per Lambda execution environment, reused across invocations.
 * RDS Proxy multiplexes these connections, so each container keeps max=1.
 *
 * In AWS the password is a short-lived IAM auth token (no secret in the function).
 * Locally (tests, docker compose) DB_PASSWORD is used instead.
 */
let pool: pg.Pool | undefined;

function env(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export function getPool(): pg.Pool {
  if (pool) return pool;

  const host = env("DB_HOST");
  const port = Number(env("DB_PORT", "5432"));
  const user = env("DB_USER");
  const useIam = !process.env.DB_PASSWORD;

  const signer = useIam
    ? new Signer({ hostname: host, port, username: user, region: env("AWS_REGION") })
    : undefined;

  pool = new pg.Pool({
    host,
    port,
    user,
    database: env("DB_NAME"),
    // pg calls this for every new connection, so tokens (valid 15 min) are always fresh.
    password: signer ? () => signer.getAuthToken() : env("DB_PASSWORD"),
    ssl: useIam ? { rejectUnauthorized: true } : undefined,
    max: Number(env("DB_POOL_MAX", "1")),
    idleTimeoutMillis: 60_000,
    connectionTimeoutMillis: 5_000,
  });
  return pool;
}

export async function closePool(): Promise<void> {
  await pool?.end();
  pool = undefined;
}
