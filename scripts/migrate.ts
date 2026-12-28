import postgres from 'postgres';
import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
// `--vercel` is the build step (`npm run build`): it migrates on Production
// and Preview deployments, each against its own database (the DATABASE_URL
// of that environment), before the new code goes live. A failed migration
// fails the build, so Vercel keeps serving the previous deployment.
// Local builds skip it; `npm run db:migrate` still works by hand.
const vercel = process.argv.includes('--vercel');
if (
  vercel &&
  !['production', 'preview'].includes(process.env.VERCEL_ENV || '')
) {
  console.log('Migraciones: solo en despliegues de Vercel. Omitidas.');
  process.exit(0);
}
// Earlier versions of a migration that `molla_dev` applied before the file was
// corrected (022 only touches two real orders of production, so there it did
// nothing). Never accepted in production: applied migrations are not edited.
const earlier: Record<string, string> = {
  '022_move_estel_aleix_to_24.sql':
    'e6317070ab208c8376c708fa9673665cbb764e0def263ee64373b4011301139b',
};
const production = process.env.VERCEL_ENV === 'production';
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url)
  throw new Error('Configura DATABASE_URL_UNPOOLED (o DATABASE_URL) para este proyecto.');
console.log(`Base de datos: ${new URL(url).host}${new URL(url).pathname}`);
const sql = postgres(url, {
  max: 1,
  prepare: false,
  connect_timeout: 20,
  onnotice: () => {},
});
try {
  await sql`CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`;
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(734210)`;
    let applied = 0;
    for (const file of (await readdir('migrations'))
      .filter((f) => f.endsWith('.sql'))
      .sort()) {
      const content = await readFile(`migrations/${file}`, 'utf8');
      const hash = createHash('sha256').update(content).digest('hex');
      const [old] =
        await tx`SELECT checksum FROM migrations WHERE name=${file}`;
      if (old) {
        if (
          old.checksum !== hash &&
          (production || old.checksum !== earlier[file])
        )
          throw new Error(`No edites migraciones aplicadas: ${file}`);
        continue;
      }
      await tx.unsafe(content);
      await tx`INSERT INTO migrations(name,checksum) VALUES(${file},${hash})`;
      console.log(`Aplicada: ${file}`);
      applied++;
    }
    if (!applied) console.log('Migraciones: todo al día.');
  });
} finally {
  await sql.end();
}
