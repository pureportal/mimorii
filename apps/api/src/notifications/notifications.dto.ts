import { ApiProperty } from "@nestjs/swagger";
import { IsObject, IsString, IsUUID, Length } from "class-validator";

export class RegisterWebPushEndpointDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  deviceKey!: string;

  @ApiProperty({ type: Object })
  @IsObject()
  subscription!: Record<string, unknown>;
}

export class RegisterAndroidEndpointDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  deviceKey!: string;

  @ApiProperty({ minLength: 10, maxLength: 300 })
  @IsString()
  @Length(10, 300)
  installationId!: string;
}
