// The server imports this first, so its clearer message shows before the database pool
// complains about a missing DATABASE_URL
import { missingConfig } from "./config";

const missing = missingConfig();
if (missing.length) {
  console.error(`Missing environment: ${missing.join(", ")} (see functions/.env.template)`);
  process.exit(1);
}
