import { env } from "cloudflare:workers";

function statement(sql, params = []) {
  return env.DB.prepare(sql).bind(...params);
}

export async function all(sql, params = []) {
  const result = await statement(sql, params).all();
  return result.results ?? [];
}

export async function get(sql, params = []) {
  return statement(sql, params).first();
}

export async function run(sql, params = []) {
  return statement(sql, params).run();
}

export async function runBatch(entries, chunkSize = 75) {
  for (let index = 0; index < entries.length; index += chunkSize) {
    const chunk = entries.slice(index, index + chunkSize);
    if (chunk.length) {
      await env.DB.batch(chunk.map(({ sql, params = [] }) => statement(sql, params)));
    }
  }
}
