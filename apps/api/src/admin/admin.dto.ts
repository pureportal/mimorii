import { ApiProperty } from "@nestjs/swagger";
import { IsBoolean, IsInt, Min } from "class-validator";

export class UpdateGlobalUserAccessDto {
  @ApiProperty()
  @IsBoolean()
  isGlobalAdmin!: boolean;

  @ApiProperty()
  @IsBoolean()
  disabled!: boolean;

  @ApiProperty()
  @IsBoolean()
  expectedIsGlobalAdmin!: boolean;

  @ApiProperty()
  @IsBoolean()
  expectedDisabled!: boolean;
}

export class UpdateTeamLogsDto {
  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;
}

export class UpdatePlatformSettingsDto {
  @ApiProperty()
  @IsBoolean()
  registrationEnabled!: boolean;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  expectedRevision!: number;
}
