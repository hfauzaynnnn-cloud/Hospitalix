import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum LostFoundStatusEnum {
  found = 'found',
  stored = 'stored',
  claimed = 'claimed',
  disposed = 'disposed',
}

export class CreateLostFoundItemDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  roomId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  reservationId?: string;

  @ApiProperty()
  @IsString()
  description: string;

  @ApiProperty({ example: '2026-03-19' })
  @IsDateString()
  dateFound: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  storageLocation?: string;
}

export class UpdateLostFoundItemDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  storageLocation?: string;

  @ApiPropertyOptional({ enum: LostFoundStatusEnum })
  @IsOptional()
  @IsEnum(LostFoundStatusEnum)
  status?: LostFoundStatusEnum;
}

export class ClaimLostFoundItemDto {
  @ApiProperty()
  @IsString()
  claimedByName: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  claimNotes?: string;
}
