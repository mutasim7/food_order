import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class UpdateMealDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  note?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#?[0-9A-Fa-f]{6}$/)
  accentColorHex?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#?[0-9A-Fa-f]{6}$/)
  iconColorHex?: string;

  @IsOptional()
  @IsString()
  imageBase64?: string;
}