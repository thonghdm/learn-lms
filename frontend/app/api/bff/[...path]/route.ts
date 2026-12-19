import { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { getNextAuthSecret } from "@/lib/auth";
import {
  getBackendInternalUrl,
  getInternalApiKey,
  INTERNAL_API_KEY_HEADER,
  isRedirectStatus,
  isSameOriginMutation,
  validateBffPath,
  validateBffRedirectLocation,
} from "@/lib/bff";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const FORWARDED_REQUEST_HEADERS = [
  "accept",
  "accept-language",
  "content-type",
  "idempotency-key",
  "range",
  "if-none-match",
  "if-modified-since",
  "authorization",
];

const FORWARDED_RESPONSE_HEADERS = [
  "content-type",
  "content-disposition",
  "cache-control",
  "x-content-type-options",
  "retry-after",
  "etag",
  "last-modified",
  "content-length",
  "accept-ranges",
  "content-range",
  "x-accel-buffering",
];

function resolveClientIpHeader(request: NextRequest): string | null {
  if (process.env.TRUST_PROXY !== "true") {
    return null;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return null;
}

function resolveExpectedOrigin(request: NextRequest): string {
  const trustProxy = process.env.TRUST_PROXY === "true";
  const host =
    (trustProxy
      ? request.headers.get("x-forwarded-host")?.split(",")[0]?.trim()
      : null) || request.headers.get("host")?.trim();
  const proto =
    (trustProxy
      ? request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim()
      : null) ||
    request.nextUrl.protocol.replace(/:$/, "") ||
    "http";
  if (host) {
    return `${proto}://${host}`;
  }
  return request.nextUrl.origin;
}

async function proxyToBackend(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await context.params;
  const validatedPath = validateBffPath(path);
  if (!validatedPath) {
    return Response.json({ message: "Not found" }, { status: 404 });
  }

  const expectedOrigin = resolveExpectedOrigin(request);
  if (!isSameOriginMutation(request, expectedOrigin)) {
    return Response.json({ message: "Forbidden" }, { status: 403 });
  }

  const upstreamUrl = `${getBackendInternalUrl()}${validatedPath}${request.nextUrl.search}`;
  const headers = new Headers();

  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) {
      headers.set(name, value);
    }
  }

  headers.set(INTERNAL_API_KEY_HEADER, getInternalApiKey());

  const clientIp = resolveClientIpHeader(request);
  if (clientIp) {
    headers.set("x-forwarded-for", clientIp);
  }

  if (
    !headers.has("authorization") &&
    !(path[0] === "auth" && (path[1] === "login" || path[1] === "register"))
  ) {
    const token = await getToken({
      req: request,
      secret: getNextAuthSecret(),
    });
    if (token?.accessToken && !token.error) {
      headers.set("authorization", `Bearer ${token.accessToken}`);
    }
  }

  const method = request.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";

  try {
    const init: RequestInit & { duplex?: "half" } = {
      method,
      headers,
      cache: "no-store",
      redirect: "manual",
      signal: request.signal,
    };
    if (hasBody && request.body) {
      init.body = request.body;
      init.duplex = "half";
    }

    const upstream = await fetch(upstreamUrl, init);
    const responseHeaders = new Headers();
    for (const name of FORWARDED_RESPONSE_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) {
        responseHeaders.set(name, value);
      }
    }
    responseHeaders.set("vary", "Cookie, Authorization");
    if (isRedirectStatus(upstream.status)) {
      const validLocation = validateBffRedirectLocation(
        upstream.headers.get("location"),
        validatedPath,
        expectedOrigin,
      );
      if (!validLocation) {
        return Response.json(
          { message: "Invalid upstream redirect" },
          {
            status: 502,
            headers: {
              "cache-control": "private, no-store",
              vary: "Cookie, Authorization",
            },
          },
        );
      }
      responseHeaders.set("location", validLocation);
      responseHeaders.set("cache-control", "private, no-store");
      responseHeaders.delete("etag");
    } else {
      const isSse = responseHeaders
        .get("content-type")
        ?.includes("text/event-stream");
      if (isSse) {
        responseHeaders.set("cache-control", "private, no-cache, no-transform");
        responseHeaders.set("x-accel-buffering", "no");
        responseHeaders.delete("etag");
      } else if (!responseHeaders.has("cache-control")) {
        responseHeaders.set("cache-control", "private, no-store");
        responseHeaders.delete("etag");
      }
    }

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  } catch {
    if (request.signal.aborted) {
      return new Response(null, { status: 499 });
    }
    return Response.json(
      { message: "Upstream authentication or API service unavailable" },
      { status: 502 },
    );
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return proxyToBackend(request, context);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return proxyToBackend(request, context);
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return proxyToBackend(request, context);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return proxyToBackend(request, context);
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return proxyToBackend(request, context);
}

export async function HEAD(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return proxyToBackend(request, context);
}

export async function OPTIONS(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return proxyToBackend(request, context);
}
