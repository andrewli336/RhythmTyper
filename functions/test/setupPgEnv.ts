// Points DATABASE_URL at the test database before any module is loaded
// It refuses any database without "test" in its name
// This is one of three such guards, so keep them all
process.env.DATABASE_URL_TEST ||= "postgresql://localhost:5432/rhythm_typer_test";
const dbName = new URL(process.env.DATABASE_URL_TEST).pathname;
if (!dbName.includes("test")) {
  throw new Error(`DATABASE_URL_TEST must point at a test database, got ${dbName}`);
}
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;

// Fake deployment URLs and names, which src/config.ts requires
process.env.SITE_URL ||= "https://site.test";
process.env.CDN_BASE_URL ||= "https://cdn.test";
process.env.PAGES_ORIGIN ||= "https://pages.test";
process.env.R2_BUCKET ||= "test-bucket";
process.env.GOOGLE_CLOUD_PROJECT ||= "demo-test";

