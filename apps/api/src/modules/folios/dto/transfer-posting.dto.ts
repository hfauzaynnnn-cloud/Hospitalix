import { IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class TransferPostingDto {
  @ApiProperty({ description: 'Target folio ID to transfer the posting to' })
  @IsUUID()
  targetFolioId: string;
}
