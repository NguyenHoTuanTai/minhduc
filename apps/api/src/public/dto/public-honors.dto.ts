// DTO cong khai cho Cong sinh vien Tuyen duong (/api/public/honors/*)
import { Transform, Type } from 'class-transformer';
import {
  IsArray, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateNested,
} from 'class-validator';
import { emptyToNull, line, text } from '../../common/dto/transforms';
import { CriterionEntryInputDto } from '../../honors/dto/honors.dto';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export class PublicHonorApplyDto {
  @IsUUID(undefined, { message: 'Danh hiệu không hợp lệ' })
  honorId: string;

  @Transform(line) @IsString() @Length(1, 20, { message: 'MSSV không hợp lệ' })
  mssv: string;

  @Transform(line) @IsString() @Length(2, 100, { message: 'Họ tên từ 2 đến 100 ký tự' })
  fullName: string;

  @IsUUID(undefined, { message: 'Khoa không hợp lệ' })
  facultyUnitId: string;

  // Bat buoc neu MSSV nay da tung co AccessCode o ho so truoc
  @IsOptional() @Transform(line) @IsString() @MaxLength(20)
  accessCode?: string;

  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => CriterionEntryInputDto)
  criteria?: CriterionEntryInputDto[];
}

export class PublicHonorLookupDto {
  @Transform(line) @IsString() @Length(1, 20, { message: 'MSSV không hợp lệ' })
  mssv: string;

  @Transform(line) @IsString() @Length(1, 20, { message: 'Mã truy cập không hợp lệ' })
  accessCode: string;
}

export class PublicSupplementCriterionDto {
  @Transform(line) @IsString() @Length(1, 20, { message: 'MSSV không hợp lệ' })
  mssv: string;

  @Transform(line) @IsString() @Length(1, 20, { message: 'Mã truy cập không hợp lệ' })
  accessCode: string;

  @Transform(text) @IsString() @Length(1, 2000, { message: 'Mô tả đáp ứng tiêu chí từ 1 đến 2000 ký tự' })
  description: string;

  @Matches(DAY_RE, { message: 'Ngày đạt thành tích phải theo dạng YYYY-MM-DD' })
  achievedOn: string;

  @Transform(line) @IsString() @Length(1, 200, { message: 'Đơn vị xác nhận từ 1 đến 200 ký tự' })
  confirmingUnit: string;

  @IsOptional() @Transform(text) @Transform(emptyToNull) @IsString() @Length(1, 1000)
  note?: string | null;
}

export class PublicEvidenceAuthBodyDto {
  @IsOptional() @Transform(line) @IsString() @Length(1, 20)
  mssv?: string;

  @IsOptional() @Transform(line) @IsString() @Length(1, 20)
  accessCode?: string;

  @IsOptional() @Transform(text) @IsString() @Length(1, 2000)
  description?: string;

  @IsOptional() @Matches(DAY_RE, { message: 'Ngày đạt thành tích phải theo dạng YYYY-MM-DD' })
  achievedOn?: string;

  @IsOptional() @Transform(line) @IsString() @Length(1, 200)
  confirmingUnit?: string;

  @IsOptional() @Transform(text) @Transform(emptyToNull) @IsString() @Length(1, 1000)
  note?: string | null;
}
