import { logQueryLimits, logSavedSearchLimits } from "@mimorii/contracts";
import { ApiProperty } from "@nestjs/swagger";
import { IsString, Length, MaxLength } from "class-validator";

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
