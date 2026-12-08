import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsIn, IsOptional, IsString, Length } from "class-validator";
import type { BillingChannel } from "@mimorii/contracts";

const channels: BillingChannel[] = ["web", "google-play"];

export class BillingPlanQueryDto {
  @ApiPropertyOptional({ enum: channels, default: "web" })
  @IsOptional()
  @IsIn(channels)
  channel?: BillingChannel;
}

export class CheckoutDto {
  @ApiProperty({ minLength: 1, maxLength: 100 })
  @IsString()
  @Length(1, 100)
  offerId!: string;
}

export class PurchaseIdsDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: 100 })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  offerId?: string;
}
