import { IsString } from 'class-validator';

export class IssueInvoiceDto {
  @IsString()
  folioId!: string;
}

