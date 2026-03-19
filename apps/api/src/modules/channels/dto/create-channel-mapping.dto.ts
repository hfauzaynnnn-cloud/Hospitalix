import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class CreateChannelRoomMappingDto {
  @IsString()
  channelId!: string;

  @IsString()
  roomTypeId!: string;

  @IsString()
  externalRoomId!: string;

  @IsOptional()
  @IsString()
  externalRoomName?: string;

  @IsOptional()
  @IsBoolean()
  pushAri?: boolean;
}

export class CreateChannelRatePlanMappingDto {
  @IsString()
  channelId!: string;

  @IsString()
  ratePlanId!: string;

  @IsString()
  externalRatePlanId!: string;

  @IsOptional()
  @IsString()
  externalRatePlanName?: string;

  @IsOptional()
  @IsBoolean()
  pushAri?: boolean;
}
