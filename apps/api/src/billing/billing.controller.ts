import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { GlobalAdminGuard } from "../admin/global-admin.guard.js";
import { AuthGuard } from "../auth/auth.guard.js";
import { BillingService } from "./billing.service.js";
import { BillingPlanQueryDto, CheckoutDto, PurchaseIdsDto } from "./billing.dto.js";

@ApiTags("Billing")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller("billing")
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get("plan")
  plan(@Query() query: BillingPlanQueryDto) {
    return this.billing.plan(query.channel ?? "web");
  }

  @Post("checkout")
  @UseGuards(GlobalAdminGuard)
  checkout(@Body() input: CheckoutDto) {
    return this.billing.checkout(input.offerId);
  }

  @Get("checkout/:intentId")
  @UseGuards(GlobalAdminGuard)
  checkoutStatus(@Param("intentId") intentId: string) {
    return this.billing.checkoutStatus(intentId);
  }

  @Post("restore")
  @HttpCode(200)
  @UseGuards(GlobalAdminGuard)
  restore() {
    return this.billing.restore();
  }

  @Post("google-play/purchase-ids")
  @HttpCode(200)
  @UseGuards(GlobalAdminGuard)
  purchaseIds(@Body() input: PurchaseIdsDto) {
    return this.billing.googlePlayPurchaseIds(input.offerId ?? null);
  }
}
