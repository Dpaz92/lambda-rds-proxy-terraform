/**
 * Integration tests against a real PostgreSQL (docker compose locally, a service container in CI).
 * Skipped when DB_HOST is not set.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { handler } from "../src/handler.js";
import { closePool, getPool } from "../src/db.js";
import { resetMigrationFlag } from "../src/migrations.js";

const enabled = Boolean(process.env.DB_HOST);

function event(routeKey: string, init: Partial<APIGatewayProxyEventV2> = {}): APIGatewayProxyEventV2 {
  return { routeKey, rawPath: "", rawQueryString: "", headers: {}, isBase64Encoded: false, ...init } as APIGatewayProxyEventV2;
}

describe.skipIf(!enabled)("handler (integration)", () => {
  beforeAll(async () => {
    resetMigrationFlag();
    await getPool().query("DROP TABLE IF EXISTS items");
  });
  afterAll(closePool);

  it("reports health", async () => {
    const res = await handler(event("GET /health"));
    expect(res.statusCode).toBe(200);
  });

  it("creates, reads and paginates items", async () => {
    for (let i = 1; i <= 3; i++) {
      const res = await handler(
        event("POST /items", { body: JSON.stringify({ name: `Item ${i}`, priceCents: i * 100 }) }),
      );
      expect(res.statusCode).toBe(201);
    }

    const page1 = JSON.parse((await handler(event("GET /items", { queryStringParameters: { limit: "2" } }))).body!);
    expect(page1.items.map((x: { name: string }) => x.name)).toEqual(["Item 3", "Item 2"]);
    expect(page1.nextCursor).not.toBeNull();

    const page2 = JSON.parse(
      (await handler(event("GET /items", { queryStringParameters: { limit: "2", cursor: String(page1.nextCursor) } }))).body!,
    );
    expect(page2.items.map((x: { name: string }) => x.name)).toEqual(["Item 1"]);
    expect(page2.nextCursor).toBeNull();

    const one = await handler(event("GET /items/{id}", { pathParameters: { id: String(page2.items[0].id) } }));
    expect(JSON.parse(one.body!).priceCents).toBe(100);
  });

  it("returns 400 on invalid input and 404 on unknown ids", async () => {
    expect((await handler(event("POST /items", { body: "{}" }))).statusCode).toBe(400);
    expect((await handler(event("GET /items/{id}", { pathParameters: { id: "999999" } }))).statusCode).toBe(404);
  });
});
