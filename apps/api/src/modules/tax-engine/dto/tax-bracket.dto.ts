import { IsNumber, IsOptional, Min } from 'class-validator';

export class CreateTaxBracketDto {
  @IsNumber()
  @Min(0)
  minAmount: number;

  @IsOptional()
  @IsNumber()
  maxAmount?: number;

  @IsNumber()
  @Min(0)
  rate: number;
}
