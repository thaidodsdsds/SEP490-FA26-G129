import type { MigrationInterface, QueryRunner } from 'typeorm';

export default class AddReferenceDocumentsToProceduresAndStandards1796800000000
  implements MigrationInterface
{
  name = 'AddReferenceDocumentsToProceduresAndStandards1796800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "calibration_procedures"
      ADD COLUMN IF NOT EXISTS "reference_documents" JSONB NOT NULL DEFAULT '[]'::jsonb
    `);

    await queryRunner.query(`
      ALTER TABLE "master_standards"
      ADD COLUMN IF NOT EXISTS "reference_documents" JSONB NOT NULL DEFAULT '[]'::jsonb
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "master_standards"
      DROP COLUMN IF EXISTS "reference_documents"
    `);

    await queryRunner.query(`
      ALTER TABLE "calibration_procedures"
      DROP COLUMN IF EXISTS "reference_documents"
    `);
  }
}
