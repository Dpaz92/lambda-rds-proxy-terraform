import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { getPool } from "./db.js";
import { ensureSchema } from "./migrations.js";
import { createItem, getItem, listItems } from "./repository.js";
import { ValidationError, parseId, parseLimit, parseNewItem } from "./validation.js";

type Result = APIGatewayProxyStructuredResultV2;

const json = (statusCode: number, body: unknown): Result => ({
  statusCode,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export async function handler(event: APIGatewayProxyEventV2): Promise<Result> {
  const route = event.routeKey; // e.g. "GET /items/{id}"
  try {
    if (route === "GET /health") {
      const pool = getPool();
      await pool.query("SELECT 1");
      return json(200, { status: "ok" });
    }

    const pool = getPool();
    await ensureSchema(pool);

    switch (route) {
      case "GET /items": {
        const qs = event.queryStringParameters ?? {};
        const limit = parseLimit(qs.limit);
        const cursor = qs.cursor === undefined ? undefined : parseId(qs.cursor);
        return json(200, await listItems(pool, limit, cursor));
      }
      case "POST /items": {
        const body = event.isBase64Encoded && event.body
          ? Buffer.from(event.body, "base64").toString("utf8")
          : event.body;
        return json(201, await createItem(pool, parseNewItem(body)));
      }
      case "GET /items/{id}": {
        const item = await getItem(pool, parseId(event.pathParameters?.id));
        return item ? json(200, item) : json(404, { error: "not_found" });
      }
      default:
        return json(404, { error: "route_not_found" });
    }
  } catch (err) {
    if (err instanceof ValidationError) {
      return json(400, { error: "validation_error", issues: err.issues });
    }
    console.error(JSON.stringify({ level: "error", route, message: (err as Error).message }));
    return json(500, { error: "internal_error" });
  }
}
