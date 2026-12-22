// The config for running the API suite against the test database (npm test, npm run test:api)
module.exports = {
  testEnvironment: "node",
  roots: ["<rootDir>/test"],
  // Not an allowlist, so a new test file can't quietly never run
  testMatch: ["**/*.test.{js,ts}"],
  moduleFileExtensions: ["ts", "js", "cjs", "json"],
  setupFiles: ["<rootDir>/test/setupPgEnv.ts"],
  setupFilesAfterEnv: ["<rootDir>/test/setupReplayChecks.ts"],
  globalSetup: "<rootDir>/test/pgGlobalSetup.ts",
  testTimeout: 30000,
  // TypeScript gets compiled to CommonJS (test/esmTransform.js)
  transform: {
    "\\.ts$": "<rootDir>/test/esmTransform.js",
  },
};
