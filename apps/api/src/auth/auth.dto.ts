import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  apiTokenAccessLevels,
  teamRoles,
  type ApiTokenAccess,
  type TeamRole,
} from "@mimorii/contracts";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  ValidateNested,
} from "class-validator";

export class ApiTokenTeamDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  teamId!: string;

  @ApiProperty({ enum: teamRoles })
  @IsIn(teamRoles)
  role!: TeamRole;
}

export class CreateApiTokenDto {
  @ApiProperty({ minLength: 1, maxLength: 100 })
  @IsString()
  @Length(1, 100)
  name!: string;

  @ApiProperty({ enum: apiTokenAccessLevels })
  @IsIn(apiTokenAccessLevels)
  access!: ApiTokenAccess;

  @ApiProperty({ type: [ApiTokenTeamDto], minItems: 1, maxItems: 100 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique((team: ApiTokenTeamDto | null | undefined) => team?.teamId)
  @ValidateNested({ each: true })
  @Type(() => ApiTokenTeamDto)
  teams!: ApiTokenTeamDto[];

  @ApiPropertyOptional({ enum: [30, 90, 365], nullable: true, default: 90 })
  @IsOptional()
  @IsIn([30, 90, 365])
  expiresInDays?: 30 | 90 | 365 | null;
}

export class AdminPasswordResetDto {
  @ApiProperty()
  @IsBoolean()
  sendEmail!: boolean;
}
