import { serveOpenEntityLinks } from "./pureportal/open-entity.js";
import "./env.js";
import type { INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { readAnalyticsConfig } from "@pureportal/analytics/config";
import { authPageHeaders } from "@pureportal/auth";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import compression from "compression";
import helmet from "helmet";
import {
  json,
  raw,
  static as serveStatic,
  text,
  urlencoded,
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { AppModule } from "./app.module.js";
import { publicBaseUrl } from "./common/public-url.js";
import { allowedCorsMethods, configuredCorsOrigins } from "./cors.js";
import { mountPurePortal } from "./pureportal/mount.js";

const clientContentSecurityPolicy = [
  "script-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const PRIVATE_NETWORKS = ["loopback", "linklocal", "uniquelocal"];
const AUTH_PAGES = new Set(["/sign-in", "/sign-in/action", "/setup"]);
const APP_ICONS = new Set(["icon.svg", "icon-512.png"]);
const NONCE_PLACEHOLDER = "MIMORII_CSP_NONCE";

const consentContentSecurityPolicy = clientContentSecurityPolicy.replace(
  "frame-ancestors 'self'",
  "frame-ancestors 'none'"
);

export async function createApplication(): Promise<INestApplication> {
  publicBaseUrl();
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  configureTrustedProxies(app);
  app.setGlobalPrefix("api");
  app.use(helmet({ contentSecurityPolicy: false }));
  configureTrafficCors(app);
  app.enableCors({
    origin: configuredCorsOrigins(),
    methods: allowedCorsMethods,
    allowedHeaders: [
      "Authorization",
      "Content-Type",
      "Idempotency-Key",
      "If-Match",
      "MCP-Protocol-Version",
      "Mcp-Method",
      "Mcp-Name",
      "X-Dashboard-Key",
      "X-Request-Id",
    ],
    exposedHeaders: [
      "ETag",
      "Location",
      "RateLimit",
      "RateLimit-Policy",
      "Retry-After",
      "WWW-Authenticate",
      "X-Request-Id",
    ],
    maxAge: 86_400,
  });
  mountPurePortal(app);
  app.use("/api/teams/:teamId/logs", compression({ threshold: 2_048 }));
  app.use("/api/agent/heartbeat", json({ limit: "32mb" }));
  configureLogIngestionParsers(app);
  app.use(
    ["/api/traffic/collect", "/api/traffic/forget"],
    text({ type: () => true, limit: "64kb" })
  );
  app.use(json({ limit: "256kb" }));
  app.use(urlencoded({ extended: false, limit: "32kb" }));
  serveOpenEntityLinks(app.getHttpAdapter().getInstance());
  configureClientApplication(app);
  return app;
}

function configureTrustedProxies(app: INestApplication): void {
  const configured = process.env.MIMORII_TRUST_PROXY?.trim() || PRIVATE_NETWORKS;
  const expressApplication: Express = app.getHttpAdapter().getInstance();
  expressApplication.set(
    "trust proxy",
    typeof configured === "string" && /^\d+$/.test(configured) ? Number(configured) : configured
  );
}

function configureLogIngestionParsers(app: INestApplication): void {
  const limit = "8mb";
  app.use(["/api/logs/push", "/api/loki/api/v1/push", "/api/otlp/v1/logs"], json({ limit }));
  app.use(
    "/api/logs/push",
    text({
      type: ["text/plain", "application/x-ndjson", "application/jsonl", "application/x-jsonlines"],
      limit,
    })
  );
  app.use(
    ["/api/loki/api/v1/push", "/api/otlp/v1/logs"],
    raw({ type: ["application/x-protobuf", "application/protobuf"], limit })
  );
}

function configureTrafficCors(app: INestApplication): void {
  app.use("/api/traffic", (request: Request, response: Response, next: NextFunction) => {
    if (!["/script.js", "/collect", "/forget", "/heatmap"].includes(request.path)) {
      next();
      return;
    }
    response.set({
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      "Cross-Origin-Resource-Policy": "cross-origin",
    });
    if (request.method === "OPTIONS") {
      response.status(204).end();
      return;
    }
    next();
  });
}

function configureClientApplication(app: INestApplication): void {
  const configuredPath = process.env.MIMORII_CLIENT_DIST;
  if (!configuredPath) return;

  const clientRoot = resolve(configuredPath);
  const indexPath = join(clientRoot, "index.html");
  if (!existsSync(indexPath)) throw new Error(`Client application not found at ${clientRoot}`);
  const indexHtml = withAnalytics(readFileSync(indexPath, "utf8"));

  app.use(
    "/.well-known",
    serveStatic(join(clientRoot, ".well-known"), { dotfiles: "allow", index: false })
  );
  app.use(
    serveStatic(clientRoot, {
      index: false,
      setHeaders: (response, filePath) => {
        if (filePath.endsWith(".html")) {
          response.setHeader("Content-Security-Policy", clientContentSecurityPolicy);
        }
        if (filePath.endsWith(".md")) {
          response.setHeader("Content-Type", "text/plain; charset=utf-8");
        }
        if (APP_ICONS.has(relative(clientRoot, filePath))) {
          response.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
        }
      },
    })
  );
  const expressApplication: Express = app.getHttpAdapter().getInstance();
  expressApplication.get("/{*path}", (request: Request, response: Response, next: NextFunction) => {
    if (request.path.startsWith("/api")) {
      next();
      return;
    }
    const nonce = randomBytes(18).toString("base64");
    response.set(
      AUTH_PAGES.has(request.path)
        ? authPageHeaders(nonce)
        : {
            "Content-Security-Policy":
              request.path === "/oauth/consent"
                ? consentContentSecurityPolicy
                : clientContentSecurityPolicy,
          }
    );
    response.type("html").send(indexHtml.replaceAll(NONCE_PLACEHOLDER, nonce));
  });
}

function withAnalytics(html: string): string {
  const config = readAnalyticsConfig(process.env);
  if (!config) return html;
  const content = JSON.stringify(config)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;");
  return html.replace("</head>", () => `<meta name="analytics" content="${content}" /></head>`);
}
