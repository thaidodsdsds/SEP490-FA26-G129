import type { MigrationInterface, QueryRunner } from 'typeorm';

export default class Disable2FAForAllAccounts1796100000000 implements MigrationInterface {
  name = 'Disable2FAForAllAccounts1796100000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "accounts" SET "is_2fa_enabled" = FALSE WHERE "is_2fa_enabled" = TRUE`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "accounts" SET "is_2fa_enabled" = TRUE WHERE "email" IN ('admin@isocal.com', 'head.technician@isocal.com', 'ceo@isocal.com')`,
    );
  }
}
