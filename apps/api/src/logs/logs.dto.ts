import {
  logQueryDirections,
  logQueryLimits,
  logQueryMaxEntries,
  logSavedSearchLimits,
  type LogQueryDirection,
} from "@mimorii/contracts";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from "class-validator";

export class LogRangeQueryDto {
  @ApiPropertyOptional({ maxLength: logQueryLimits.queryLength })
  @IsOptional()
  @IsString()
  @MaxLength(logQueryLimits.queryLength)
  query?: string;

  @ApiPropertyOptional({ format: "date-time" })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ format: "date-time" })
  @IsOptional()
  @IsISO8601()
  to?: string;
}

export class LogEntriesQueryDto extends LogRangeQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: logQueryMaxEntries, default: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(logQueryMaxEntries)
  limit?: number;

  @ApiPropertyOptional({ enum: logQueryDirections, default: "backward" })
  @IsOptional()
  @IsIn(logQueryDirections)
  direction?: LogQueryDirection;

  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  cursor?: string;
}

export class LogPatternsQueryDto extends LogRangeQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 200, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

export class LogContextQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class CreateLogSavedSearchDto {
  @ApiProperty({ minLength: 1, maxLength: logSavedSearchLimits.name })
  @IsString()
  @Length(1, logSavedSearchLimits.name)
  name!: string;

  @ApiProperty({ maxLength: logQueryLimits.queryLength })
  @IsString()
  @MaxLength(logQueryLimits.queryLength)
  query!: string;
}
