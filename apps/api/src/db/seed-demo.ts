// `pnpm seed:demo`: make sure the demo company and showcase data exist in DATABASE_URL, adding what is missing.
import { DEMO_COMPANY, DEMO_STAFF_PASSWORD, seedDemo, seedDemoShowcase } from './demo-data';
import { connectDatabase } from './index';

const url = process.env['DATABASE_URL'];
if (!url) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}
if (process.env['NODE_ENV'] === 'production') {
  console.error('Refusing to seed demo data when NODE_ENV is production');
  process.exit(1);
}

const database = connectDatabase(url);
try {
  const result = await seedDemo(database.db);
  const showcase = await seedDemoShowcase(database.db);
  const verb = (created: number) => (created > 0 ? `${created} created` : 'already there');
  console.log(
    `Company ${DEMO_COMPANY.slug}: ${result.companyCreated ? 'created' : 'already there'}`,
  );
  console.log(`Sectors: ${verb(result.sectorsCreated)}`);
  console.log(`Categories: ${verb(result.categoriesCreated)}`);
  console.log(`Staff: ${verb(result.staffCreated)}`);
  console.log(`Branding: ${showcase.brandingCreated ? 'created' : 'already there'}`);
  console.log(`Consumers: ${verb(showcase.consumersCreated)}`);
  console.log(`Showcase tickets: ${verb(showcase.ticketsCreated)}`);
  console.log('');
  const rows = result.staff.map((row) => ({
    name: row.name,
    role: row.roleName,
    cpf: row.cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4'),
    note: row.existing ? 'existing, unchanged' : '',
  }));
  const width = (key: 'name' | 'role' | 'cpf') =>
    Math.max(key.length, ...rows.map((row) => row[key].length));
  const line = (name: string, role: string, cpf: string, note: string) =>
    `${name.padEnd(width('name'))}  ${role.padEnd(width('role'))}  ${cpf.padEnd(width('cpf'))}  ${note}`.trimEnd();
  console.log(line('name', 'role', 'cpf', ''));
  for (const row of rows) {
    console.log(line(row.name, row.role, row.cpf, row.note));
  }
  console.log('');
  console.log('Demo consumer (identified):');
  console.log(`  email:    ${showcase.consumer.email}`);
  console.log(`  password: ${showcase.consumer.password}`);
  console.log('');
  console.log(`Staff password: ${DEMO_STAFF_PASSWORD}`);
  console.log(
    `Staff sign in at /e/${DEMO_COMPANY.slug}/funcionarios with a CPF above and that password.`,
  );
} finally {
  await database.close();
}
