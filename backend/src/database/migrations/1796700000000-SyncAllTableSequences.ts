import type { MigrationInterface, QueryRunner } from 'typeorm';

export default class SyncAllTableSequences1796700000000 implements MigrationInterface {
  name = 'SyncAllTableSequences1796700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      DECLARE
        rec RECORD;
        max_id BIGINT;
      BEGIN
        FOR rec IN
          SELECT
            table_schema,
            table_name,
            column_name,
            pg_get_serial_sequence(format('%I.%I', table_schema, table_name), column_name) AS seq_name
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND column_name = 'id'
            AND pg_get_serial_sequence(format('%I.%I', table_schema, table_name), column_name) IS NOT NULL
        LOOP
          EXECUTE format('SELECT MAX(%I) FROM %I.%I', rec.column_name, rec.table_schema, rec.table_name)
            INTO max_id;

          IF max_id IS NULL THEN
            EXECUTE format('SELECT setval(%L, 1, false)', rec.seq_name);
          ELSE
            EXECUTE format('SELECT setval(%L, %s, true)', rec.seq_name, max_id);
          END IF;
        END LOOP;
      END $$;
    `);
  }

  public async down(): Promise<void> {
    // Sequence sync is idempotent and does not require reverting.
  }
}
