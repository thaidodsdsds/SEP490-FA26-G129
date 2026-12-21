import type { MigrationInterface, QueryRunner } from 'typeorm';

export default class AddContactInfoToCustomers1796600000000 implements MigrationInterface {
  name = 'AddContactInfoToCustomers1796600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "customers"
      ADD COLUMN IF NOT EXISTS "contact_name" VARCHAR(255) NULL,
      ADD COLUMN IF NOT EXISTS "contact_email" VARCHAR(320) NULL,
      ADD COLUMN IF NOT EXISTS "contact_phone" VARCHAR(30) NULL
    `);

    // Backfill từ tài khoản liên hệ đầu tiên (nếu có) cho các khách hàng hiện có
    await queryRunner.query(`
      UPDATE "customers" c
      SET
        "contact_name" = COALESCE(c."contact_name", a."full_name"),
        "contact_email" = COALESCE(c."contact_email", a."email"),
        "contact_phone" = COALESCE(c."contact_phone", a."phone")
      FROM (
        SELECT DISTINCT ON ("customer_id")
          "customer_id",
          "full_name",
          "email",
          "phone"
        FROM "accounts"
        WHERE "customer_id" IS NOT NULL
        ORDER BY "customer_id", "id" ASC
      ) a
      WHERE a."customer_id" = c."id"
        AND (c."contact_email" IS NULL OR c."contact_name" IS NULL)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "customers"
      DROP COLUMN IF EXISTS "contact_phone",
      DROP COLUMN IF EXISTS "contact_email",
      DROP COLUMN IF EXISTS "contact_name"
    `);
  }
}
