import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from "class-validator";

export class HeartbeatSignalDto {
  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @Length(0, 500)
  message?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 2_592_000_000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2_592_000_000)
  durationMs?: number;

  @ApiPropertyOptional({ additionalProperties: true })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

export class HeartbeatReportingDto {
  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;
}
