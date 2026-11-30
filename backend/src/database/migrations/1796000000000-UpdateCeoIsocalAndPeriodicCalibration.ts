import type { MigrationInterface, QueryRunner } from 'typeorm';

export default class UpdateCeoIsocalAndPeriodicCalibration1796000000000
  implements MigrationInterface
{
  name = 'UpdateCeoIsocalAndPeriodicCalibration1796000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Cập nhật thông tin pháp nhân Bên B (ISOCAL) chính thức
    await queryRunner.query(`
      UPDATE "company_profiles"
      SET "name" = 'CÔNG TY CỔ PHẦN HIỆU CHUẨN ISOCAL',
          "representative" = 'Lê Đắc Luật',
          "position" = 'Tổng Giám đốc (CEO)',
          "address" = 'Thôn Đoài, Xã Đại Đồng, Thành phố Bắc Ninh, Việt Nam',
          "phone" = '0935556139',
          "fax" = NULL,
          "tax_code" = '2301146239',
          "bank_account" = '2301146239',
          "bank_name" = 'Ngân hàng TMCP Ngoại thương Việt Nam (Vietcombank) - Chi nhánh Bắc Ninh',
          "is_default" = TRUE,
          "updated_at" = NOW()
      WHERE "id" = 1;
    `);

    // Nếu chưa có id 1 thì chèn mới
    await queryRunner.query(`
      INSERT INTO "company_profiles" (
        "id", "name", "representative", "position", "address", "phone", "fax", "tax_code", "bank_account", "bank_name", "is_default", "updated_at"
      )
      SELECT
        1,
        'CÔNG TY CỔ PHẦN HIỆU CHUẨN ISOCAL',
        'Lê Đắc Luật',
        'Tổng Giám đốc (CEO)',
        'Thôn Đoài, Xã Đại Đồng, Thành phố Bắc Ninh, Việt Nam',
        '0935556139',
        NULL,
        '2301146239',
        '2301146239',
        'Ngân hàng TMCP Ngoại thương Việt Nam (Vietcombank) - Chi nhánh Bắc Ninh',
        TRUE,
        NOW()
      WHERE NOT EXISTS (SELECT 1 FROM "company_profiles" WHERE "id" = 1);
    `);

    // 2. Chuyển quyền CEO cho Lê Đắc Luật (role_id = 6)
    await queryRunner.query(`
      UPDATE "accounts"
      SET "full_name" = 'Lê Đắc Luật',
          "role_id" = (SELECT "id" FROM "roles" WHERE "name" = 'CEO'),
          "phone" = '0935556139'
      WHERE "email" = 'ceo@isocal.com' OR "id" = 6;
    `);

    // 3. Tạo bảng lưu trữ Kế hoạch hiệu chuẩn định kỳ (CRM Periodic Calibration Schedules)
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "periodic_calibration_schedules" (
        "id" SERIAL PRIMARY KEY,
        "contract_id" INTEGER REFERENCES "contracts" ("id") ON DELETE SET NULL,
        "customer_id" INTEGER NOT NULL REFERENCES "customers" ("id") ON DELETE CASCADE,
        "device_id" INTEGER NOT NULL REFERENCES "devices" ("id") ON DELETE CASCADE,
        "cycle_year" INTEGER NOT NULL DEFAULT 1,
        "scheduled_date" DATE NOT NULL,
        "work_order_id" INTEGER REFERENCES "work_orders" ("id") ON DELETE SET NULL,
        "reminder_30d_sent_at" TIMESTAMPTZ,
        "reminder_7d_sent_at" TIMESTAMPTZ,
        "status" VARCHAR(50) NOT NULL DEFAULT 'Scheduled',
        "notes" TEXT,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS "IDX_periodic_schedules_due_date" ON "periodic_calibration_schedules" ("scheduled_date");
      CREATE INDEX IF NOT EXISTS "IDX_periodic_schedules_customer" ON "periodic_calibration_schedules" ("customer_id");
      CREATE INDEX IF NOT EXISTS "IDX_periodic_schedules_contract" ON "periodic_calibration_schedules" ("contract_id");
    `);

    // 4. Sinh dữ liệu mẫu lịch định kỳ cho các thiết bị và hợp đồng có cam kết nhiều năm
    await queryRunner.query(`
      INSERT INTO "periodic_calibration_schedules" (
        "contract_id", "customer_id", "device_id", "cycle_year", "scheduled_date", "status", "notes"
      )
      SELECT 
        c.id as contract_id,
        c.customer_id,
        d.id as device_id,
        2 as cycle_year,
        CURRENT_DATE + INTERVAL '28 days' as scheduled_date,
        'Scheduled' as status,
        'Lịch định kỳ Năm thứ 2 theo Hợp đồng 3 năm ' || c.contract_code as notes
      FROM contracts c
      JOIN devices d ON d.customer_id = c.customer_id
      WHERE c.committed_years >= 2
      LIMIT 2
      ON CONFLICT DO NOTHING;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "periodic_calibration_schedules";`);
  }
}
