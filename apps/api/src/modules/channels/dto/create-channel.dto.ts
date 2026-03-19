import { IsEnum, IsOptional, IsString } from 'class-validator';

export enum ChannelCodeDto {
  BOOKING_COM = 'BOOKING_COM',
  EXPEDIA = 'EXPEDIA',
  AGODA = 'AGODA',
  AIRBNB = 'AIRBNB',
  CUSTOM = 'CUSTOM',
}

export class CreateChannelDto {
  @IsEnum(ChannelCodeDto)
  channelCode!: ChannelCodeDto;

  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  credentialsEncrypted?: string;

  @IsOptional()
  @IsString()
  externalPropertyId?: string;

  @IsOptional()
  @IsString()
  webhookSecret?: string;
}
