import { IsArray, IsOptional, IsString, IsUUID } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SplitFolioDto {
  @ApiProperty({ description: 'Posting IDs to move to the new folio', type: [String] })
  @IsArray()
  @IsUUID('4', { each: true })
  postingIds: string[];

  @ApiPropertyOptional({ description: 'Label for the new folio (e.g. "Company")', example: 'Company' })
  @IsOptional()
  @IsString()
  label?: string;
}
