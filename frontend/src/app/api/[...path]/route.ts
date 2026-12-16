import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BACKEND_BASE = (process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8080").replace(
  /\/$/,
  ""
);

async function proxyToBackend(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  const { path } = await context.params;
  const search = req.nextUrl.search || "";
  const targetUrl = `${BACKEND_BASE}/api/${path.join("/")}${search}`;

  // Encaminha cabeçalhos essenciais SEM o Origin externo (evita 403 CORS do Spring quando acessado via Cloudflare Tunnel)
  const forwardHeaders = new Headers();
  const contentType = req.headers.get("content-type");
  if (contentType) forwardHeaders.set("content-type", contentType);
  const accept = req.headers.get("accept");
  if (accept) forwardHeaders.set("accept", accept);
  const authorization = req.headers.get("authorization");
  if (authorization) forwardHeaders.set("authorization", authorization);

  const method = req.method.toUpperCase();
  let body: ArrayBuffer | undefined;
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    const buf = await req.arrayBuffer();
    if (buf.byteLength > 0) {
      body = buf;
    }
  }

  let upstream: Response;
  try {
    upstream = await fetch(targetUrl, {
      method,
      headers: forwardHeaders,
      body,
      cache: "no-store",
      redirect: "manual",
    });
  } catch {
    return NextResponse.json(
      { error: "Servidor Java indisponível no momento. Aguarde alguns segundos e tente novamente." },
      { status: 502 }
    );
  }

  const responseHeaders = new Headers();
  const passthroughHeaders = [
    "content-type",
    "content-disposition",
    "cache-control",
    "x-content-type-options",
  ];
  for (const h of passthroughHeaders) {
    const val = upstream.headers.get(h);
    if (val) responseHeaders.set(h, val);
  }

  if (upstream.status === 204 || upstream.status === 304) {
    return new NextResponse(null, { status: upstream.status, headers: responseHeaders });
  }

  const responseBuffer = await upstream.arrayBuffer();
  return new NextResponse(responseBuffer, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyToBackend(req, ctx);
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyToBackend(req, ctx);
}

export async function PUT(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyToBackend(req, ctx);
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyToBackend(req, ctx);
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyToBackend(req, ctx);
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}
