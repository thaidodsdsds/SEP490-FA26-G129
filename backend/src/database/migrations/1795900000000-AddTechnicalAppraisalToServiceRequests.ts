import type { MigrationInterface, QueryRunner } from 'typeorm';

export default class AddTechnicalAppraisalToServiceRequests1795900000000
  implements MigrationInterface
{
  name = 'AddTechnicalAppraisalToServiceRequests1795900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Cập nhật check constraint trạng thái service_requests
    await queryRunner.query(`
      ALTER TABLE "service_requests"
      ALTER COLUMN "status" TYPE VARCHAR(50)
    `);

    await queryRunner.query(`
      ALTER TABLE "service_requests"
      DROP CONSTRAINT IF EXISTS "service_requests_status_check"
    `);

    await queryRunner.query(`
      ALTER TABLE "service_requests"
      ADD CONSTRAINT "service_requests_status_check"
      CHECK ("status" IN (
        'New',
        'PendingTechnicalReview',
        'TechnicallyApproved',
        'TechnicalRejected',
        'Quoted',
        'Confirmed',
        'InProgress',
        'Completed',
        'Cancelled'
      ))
    `);

    // 2. Thêm cột thẩm định kỹ thuật vào service_requests
    await queryRunner.query(`
      ALTER TABLE "service_requests"
      ADD COLUMN IF NOT EXISTS "technical_reviewed_by" INTEGER NULL REFERENCES "accounts"("id") ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS "technical_reviewed_at" TIMESTAMPTZ NULL,
      ADD COLUMN IF NOT EXISTS "technical_review_note" TEXT NULL
    `);

    // 3. Cập nhật check constraint trạng thái service_request_items
    await queryRunner.query(`
      ALTER TABLE "service_request_items"
      ALTER COLUMN "status" TYPE VARCHAR(50)
    `);

    await queryRunner.query(`
      ALTER TABLE "service_request_items"
      DROP CONSTRAINT IF EXISTS "service_request_items_status_check"
    `);

    await queryRunner.query(`
      ALTER TABLE "service_request_items"
      ADD CONSTRAINT "service_request_items_status_check"
      CHECK ("status" IN (
        'Pending',
        'TechnicallyApproved',
        'TechnicalRejected',
        'Inspected',
        'Done',
        'Rejected'
      ))
    `);

    // 4. Thêm cột gán Quy trình (Procedure) và Chuẩn đối chứng (Master Standard) vào service_request_items
    await queryRunner.query(`
      ALTER TABLE "service_request_items"
      ADD COLUMN IF NOT EXISTS "procedure_id" INTEGER NULL REFERENCES "calibration_procedures"("id") ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS "master_standard_id" INTEGER NULL REFERENCES "master_standards"("id") ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS "technical_note" TEXT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "service_request_items"
      DROP COLUMN IF EXISTS "technical_note",
      DROP COLUMN IF EXISTS "master_standard_id",
      DROP COLUMN IF EXISTS "procedure_id"
    `);

    await queryRunner.query(`
      ALTER TABLE "service_requests"
      DROP COLUMN IF EXISTS "technical_review_note",
      DROP COLUMN IF EXISTS "technical_reviewed_at",
      DROP COLUMN IF EXISTS "technical_reviewed_by"
    `);

    await queryRunner.query(`
      ALTER TABLE "service_request_items"
      DROP CONSTRAINT IF EXISTS "service_request_items_status_check"
    `);

    await queryRunner.query(`
      ALTER TABLE "service_request_items"
      ADD CONSTRAINT "service_request_items_status_check"
      CHECK ("status" IN ('Pending', 'Inspected', 'Done', 'Rejected'))
    `);

    await queryRunner.query(`
      ALTER TABLE "service_requests"
      DROP CONSTRAINT IF EXISTS "service_requests_status_check"
    `);

    await queryRunner.query(`
      ALTER TABLE "service_requests"
      ADD CONSTRAINT "service_requests_status_check"
      CHECK ("status" IN ('New', 'Quoted', 'Confirmed', 'InProgress', 'Completed', 'Cancelled'))
    `);
  }
}
