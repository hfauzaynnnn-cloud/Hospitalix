import { IsEnum, IsNumber, IsOptional, IsString } from 'class-validator';

export enum FolioPostingType {
  charge = 'charge',
  payment = 'payment',
  refund = 'refund',
  adjustment = 'adjustment',
}

export class PostFolioPostingDto {
  @IsEnum(FolioPostingType)
  type!: FolioPostingType;

  @IsString()
  code!: string;

  @IsNumber()
  amount!: number;

  @IsOptional()
  @IsString()
  reference?: string;
}

