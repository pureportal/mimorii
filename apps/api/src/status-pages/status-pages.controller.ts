import { Controller, Get, Param, Req, Res } from "@nestjs/common";
import { ApiProduces, ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { createHash } from "node:crypto";
import { StatusPagesService } from "./status-pages.service.js";
import { statusBadgeSvg } from "./status-badge.js";

@ApiTags("Public status")
@Controller("public/status-pages")
export class PublicStatusPagesController {
  constructor(private readonly statusPages: StatusPagesService) {}

  @Get(":id/:slug/badge.svg")
  @ApiProduces("image/svg+xml")
  async badge(
    @Param("id") id: string,
    @Param("slug") _slug: string,
    @Res() response: Response
  ): Promise<void> {
    const page = await this.statusPages.publicPage(id);
    response.set({
      "Cache-Control": "public, max-age=60",
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cross-Origin-Resource-Policy": "cross-origin",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    });
    response.send(statusBadgeSvg(page.state));
  }

  @Get(":id/:slug/logo")
  @ApiProduces("image/png")
  async logo(
    @Param("id") id: string,
    @Param("slug") _slug: string,
    @Req() request: Request,
    @Res() response: Response
  ): Promise<void> {
    const logo = await this.statusPages.publicLogo(id);
    const etag = `"${createHash("sha256").update(logo.image_data).digest("base64url")}"`;
    response.set({
      "Cache-Control": "public, max-age=300",
      "Content-Type": "image/png",
      ETag: etag,
      "Last-Modified": new Date(logo.updated_at).toUTCString(),
    });
    if (request.headers["if-none-match"]?.split(/\s*,\s*/).includes(etag)) {
      response.status(304).end();
      return;
    }
    response.send(logo.image_data);
  }
}
