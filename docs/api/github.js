import { jsonResponse, verifySessionRequest } from "./_session.js";

const REPO_OWNER = "alqabid";
const REPO_NAME = "QAB";
const WORKFLOW_FILE = "qab-autopilot.yml";
const ALLOWED_QUERY_PARAMS = new Set(["ref", "per_page", "t"]);

function isPathAllowed(method, pathname) {
  if (method === "GET") {
    return (
      pathname === "/contents/_queue/proposals.json" ||
      pathname === "/contents/_queue/storyboards.json" ||
      pathname === "/contents/_queue/characters.json" ||
      pathname === "/contents/_queue/news.json" ||
      pathname === "/contents/_queue/documentaries.json" ||
      pathname === "/contents/_queue/wisdom.json" ||
      pathname === "/contents/_ops/content-calendar.csv" ||
      pathname === "/contents/_ops/streamer-permissions.csv" ||
      pathname === "/contents/_ops/processed-clips.json" ||
      pathname === "/contents/_ops/engine-status.json" ||
      pathname === "/contents/_ops/performance-insights.json" ||
      pathname === "/contents/_ops/checkpoints.json" ||
      /^\/contents\/_queue\/doc-thumbs\/[a-z0-9_-]+\.(?:jpg|jpeg|png)$/i.test(pathname) ||
      pathname === `/actions/workflows/${WORKFLOW_FILE}/runs` ||
      /^\/actions\/runs\/\d+\/jobs$/.test(pathname)
    );
  }
  if (method === "PUT") {
    return (
      pathname === "/contents/_queue/proposals.json" ||
      pathname === "/contents/_queue/storyboards.json" ||
      pathname === "/contents/_queue/characters.json" ||
      pathname === "/contents/_queue/news.json" ||
      pathname === "/contents/_queue/documentaries.json" ||
      pathname === "/contents/_queue/wisdom.json" ||
      /^\/contents\/_queue\/doc-thumbs\/[a-z0-9_-]+\.(?:jpg|jpeg|png)$/i.test(pathname) ||
      pathname === "/contents/_ops/processed-clips.json"
    );
  }
  if (method === "POST") {
    return pathname === `/actions/workflows/${WORKFLOW_FILE}/dispatches`;
  }
  return false;
}

async function handleProxy(request, method) {
  try {
    if (!verifySessionRequest(request)) {
      return jsonResponse({ error: "Session locked. Unlock with your access key." }, 401);
    }

    const token = process.env.GITHUB_TOKEN?.trim();
    if (!token) {
      return jsonResponse({ error: "GITHUB_TOKEN is not configured on Vercel." }, 503);
    }

    const reqUrl = new URL(request.url);
    const rawPath = reqUrl.searchParams.get("path") || "";
    if (!rawPath.startsWith("/")) {
      return jsonResponse({ error: "Missing or invalid GitHub API path." }, 400);
    }

    let parsedPath;
    try {
      parsedPath = new URL(rawPath, "https://internal.local");
    } catch {
      return jsonResponse({ error: "Malformed GitHub API path." }, 400);
    }

    const pathname = parsedPath.pathname;
    if (!isPathAllowed(method, pathname)) {
      return jsonResponse({ error: "Endpoint not allowed." }, 403);
    }

    const upstreamUrl = new URL(
      `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}${pathname}`
    );
    for (const [k, v] of parsedPath.searchParams.entries()) {
      if (ALLOWED_QUERY_PARAMS.has(k)) {
        upstreamUrl.searchParams.set(k, v);
      }
    }

    const headers = {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "User-Agent": "qab-studio-vercel",
      "X-GitHub-Api-Version": "2022-11-28",
    };

    const fetchOpts = {
      method,
      headers,
      cache: "no-store",
    };

    if (method === "POST" || method === "PUT") {
      const bodyText = await request.text();
      headers["Content-Type"] = "application/json";
      fetchOpts.body = bodyText || "{}";
    }

    const upstream = await fetch(upstreamUrl.toString(), fetchOpts);
    if (upstream.status === 204) {
      return new Response(null, {
        status: 204,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const payload = await upstream.text();
    return new Response(payload, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error(`[api/github ${method}] proxy error:`, err);
    return jsonResponse({ error: "GitHub proxy request failed." }, 500);
  }
}

export async function GET(request) {
  return handleProxy(request, "GET");
}

export async function POST(request) {
  return handleProxy(request, "POST");
}

export async function PUT(request) {
  return handleProxy(request, "PUT");
}
