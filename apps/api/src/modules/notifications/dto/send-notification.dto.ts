import { IsEnum, IsObject, IsOptional, IsString, IsUUID } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum NotificationChannelEnum {
  email = 'email',
  sms = 'sms',
}

export class SendNotificationDto {
  @ApiProperty({ enum: NotificationChannelEnum })
  @IsEnum(NotificationChannelEnum)
  channel: NotificationChannelEnum;

  @ApiProperty({ example: 'booking_confirmation' })
  @IsString()
  templateKey: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  recipientEmail?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  recipientPhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  reservationId?: string;

  @ApiProperty({ description: 'Template context variables' })
  @IsObject()
  context: Record<string, unknown>;
}
