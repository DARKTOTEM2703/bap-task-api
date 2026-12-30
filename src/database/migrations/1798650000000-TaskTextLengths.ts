import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Iguala las columnas con los límites del DTO (2000 y 1000 caracteres).
 * Se usa MODIFY para conservar los datos: el diff de TypeORM borraría y
 * volvería a crear las columnas.
 */
export class TaskTextLengths1798650000000 implements MigrationInterface {
  name = 'TaskTextLengths1798650000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`tasks\` MODIFY \`description\` varchar(2000) NOT NULL, MODIFY \`comments\` varchar(1000) NULL`,
    );
  }

  // Con sql_mode estricto falla, sin truncar, si ya hay textos más largos
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`tasks\` MODIFY \`description\` varchar(255) NOT NULL, MODIFY \`comments\` varchar(255) NULL`,
    );
  }
}
