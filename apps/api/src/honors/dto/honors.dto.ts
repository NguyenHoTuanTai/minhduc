// DTO vao / ra cho module Tuyen duong (CN 2.1, 2.2, 2.3)
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsBoolean, IsDate, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateIf, ValidateNested,
} from 'class-validator';
import { PaginationQuery } from '../../common/dto/pagination.dto';
import { DATE_MSG, emptyToNull, isoDate, line, text } from '../../common/dto/transforms';
import { CriterionType } from '../entities/honor-criterion.entity';
import { CriterionReviewStatus } from '../entities/honor-application-criterion.entity';
import { HonorApplicationStatus } from '../entities/honor-application.entity';

const CRITERION_TYPES: CriterionType[] = ['ACHIEVEMENT', 'DOCUMENT', 'PARTICIPATION', 'OTHER'];
const REVIEW_STATUSES: CriterionReviewStatus[] = ['PASSED', 'FAILED', 'SUPPLEMENT_REQUIRED'];
const APP_STATUSES: HonorApplicationStatus[] = ['SUBMITTED', 'UNDER_REVIEW', 'NEED_SUPPLEMENT', 'APPROVED', 'REJECTED'];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export class CreateHonorCriterionDto {
  @Transform(line) @IsString() @Length(1, 40, { message: 'Mã tiêu chí tối đa 40 ký tự' })
  code: string;

  @Transform(line) @IsString() @Length(1, 200, { message: 'Tên tiêu chí từ 1 đến 200 ký tự' })
  title: string;

  @IsOptional() @Transform(text) @Transform(emptyToNull) @IsString() @Length(1, 2000)
  description?: string | null;

  @IsOptional() @IsIn(CRITERION_TYPES, { message: 'Loại tiêu chí không hợp lệ' })
  type?: CriterionType;

  @IsOptional() @IsBoolean()
  isRequired?: boolean;

  @IsOptional() @IsBoolean()
  requiresEvidence?: boolean;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5)
  maxFiles?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(999)
  sortOrder?: number;
}

export class CreateHonorDto {
  @IsUUID(undefined, { message: 'Năm học không hợp lệ' })
  academicYearId: string;

  @Transform(line) @IsString() @Length(1, 40, { message: 'Mã danh hiệu tối đa 40 ký tự' })
  code: string;

  @Transform(line) @IsString() @Length(1, 200, { message: 'Tên danh hiệu từ 1 đến 200 ký tự' })
  title: string;

  @IsOptional() @Transform(text) @Transform(emptyToNull) @IsString() @Length(1, 2000)
  description?: string | null;

  @Transform(isoDate) @IsDate({ message: DATE_MSG })
  openAt: Date;

  @Transform(isoDate) @IsDate({ message: DATE_MSG })
  closeAt: Date;

  @IsArray() @ArrayMinSize(1, { message: 'Danh hiệu phải có ít nhất 1 tiêu chí' })
  @ValidateNested({ each: true }) @Type(() => CreateHonorCriterionDto)
  criteria: CreateHonorCriterionDto[];
}

export class UpdateHonorDto {
  @IsOptional() @Transform(line) @IsString() @Length(1, 200)
  title?: string;

  @IsOptional() @Transform(text) @Transform(emptyToNull) @IsString() @Length(1, 2000)
  description?: string | null;

  @IsOptional() @Transform(isoDate) @IsDate({ message: DATE_MSG })
  openAt?: Date;

  @IsOptional() @Transform(isoDate) @IsDate({ message: DATE_MSG })
  closeAt?: Date;
}

export class CriterionEntryInputDto {
  @IsUUID(undefined, { message: 'Mã tiêu chí không hợp lệ' })
  criterionId: string;

  @Transform(text) @IsString() @Length(1, 2000, { message: 'Mô tả đáp ứng tiêu chí từ 1 đến 2000 ký tự' })
  description: string;

  @Matches(DAY_RE, { message: 'Ngày đạt thành tích phải theo dạng YYYY-MM-DD' })
  achievedOn: string;

  @Transform(line) @IsString() @Length(1, 200, { message: 'Đơn vị xác nhận từ 1 đến 200 ký tự' })
  confirmingUnit: string;

  @IsOptional() @Transform(text) @Transform(emptyToNull) @IsString() @Length(1, 1000)
  note?: string | null;
}

export class CreateHonorApplicationDto {
  @IsUUID(undefined, { message: 'Danh hiệu không hợp lệ' })
  honorId: string;

  @Transform(line) @IsString() @Length(1, 20, { message: 'MSSV không hợp lệ' })
  mssv: string;

  @IsOptional() @Transform(line) @IsString() @Length(1, 100, { message: 'Họ tên tối đa 100 ký tự' })
  fullName?: string;

  @IsOptional() @IsUUID(undefined, { message: 'Khoa không hợp lệ' })
  facultyUnitId?: string;

  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => CriterionEntryInputDto)
  criteria?: CriterionEntryInputDto[];
}

export class UpsertCriterionEntryDto {
  @Transform(text) @IsString() @Length(1, 2000, { message: 'Mô tả đáp ứng tiêu chí từ 1 đến 2000 ký tự' })
  description: string;

  @Matches(DAY_RE, { message: 'Ngày đạt thành tích phải theo dạng YYYY-MM-DD' })
  achievedOn: string;

  @Transform(line) @IsString() @Length(1, 200, { message: 'Đơn vị xác nhận từ 1 đến 200 ký tự' })
  confirmingUnit: string;

  @IsOptional() @Transform(text) @Transform(emptyToNull) @IsString() @Length(1, 1000)
  note?: string | null;
}

export class ReviewCriterionDto {
  @IsIn(REVIEW_STATUSES, { message: 'Trạng thái xét duyệt không hợp lệ' })
  status: Exclude<CriterionReviewStatus, 'PENDING'>;

  @ValidateIf((o: ReviewCriterionDto) => o.status !== 'PASSED')
  @Transform(text) @IsString() @Length(1, 1000, { message: 'Cần nhập nhận xét khi chưa đạt hoặc yêu cầu bổ sung' })
  comment?: string;
}

export class FacultyReviewDto {
  @IsIn(['RECOMMEND_APPROVE', 'RECOMMEND_REJECT', 'NEED_SUPPLEMENT'], { message: 'Kết quả rà soát không hợp lệ' })
  result: 'RECOMMEND_APPROVE' | 'RECOMMEND_REJECT' | 'NEED_SUPPLEMENT';

  @ValidateIf((o: FacultyReviewDto) => o.result !== 'RECOMMEND_APPROVE')
  @Transform(text) @IsString() @Length(1, 1000, { message: 'Cần nhập ghi chú khi đề xuất không đạt hoặc yêu cầu bổ sung' })
  note?: string;
}

export class DecideApplicationDto {
  @IsIn(['APPROVED', 'REJECTED', 'NEED_SUPPLEMENT'], {
    message: 'Quyết định chỉ có thể là APPROVED (ĐẠT), REJECTED (CHƯA ĐẠT) hoặc NEED_SUPPLEMENT (BỔ SUNG THÔNG TIN)',
  })
  decision: 'APPROVED' | 'REJECTED' | 'NEED_SUPPLEMENT';

  @ValidateIf((o: DecideApplicationDto) => o.decision !== 'APPROVED')
  @Transform(text) @IsString() @Length(1, 1000, { message: 'Cần nhập nhận xét khi chưa đạt hoặc yêu cầu bổ sung' })
  note?: string;

  @IsOptional() @Transform(text) @Transform(emptyToNull) @IsString() @Length(1, 2000, { message: 'Nội dung vinh danh tối đa 2000 ký tự' })
  citationText?: string | null;
}

export class UpdateCitationDto {
  @IsOptional() @Transform(text) @Transform(emptyToNull) @IsString() @Length(1, 2000, { message: 'Nội dung vinh danh tối đa 2000 ký tự' })
  citationText?: string | null;
}

export class HonorApplicationQuery extends PaginationQuery {
  @IsOptional() @IsUUID()
  honorId?: string;

  @IsOptional() @IsUUID()
  facultyUnitId?: string;

  @IsOptional() @IsIn(APP_STATUSES)
  status?: HonorApplicationStatus;

  @IsOptional() @Transform(line) @IsString() @Length(1, 50)
  q?: string;
}
