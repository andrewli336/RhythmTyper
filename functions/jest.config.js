// Stops a bare `npx jest` from running the Postgres tests without jest.pg.config.js's safety checks
// Without it, only pgSeed's own check would stand between the seeding and whatever
// database DATABASE_URL points at
module.exports = require("./jest.pg.config.js");
