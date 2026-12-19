import { handleApi } from "../../../lib-api.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function dispatch(request, context) {
  const params = await context.params;
  return handleApi(request, params.path ?? []);
}

export const GET = dispatch;
export const POST = dispatch;
export const PUT = dispatch;
