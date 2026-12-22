// The few parts of the Workers runtime that worker.ts uses
// Written out here instead of adding @cloudflare/workers-types for two fields

// The bindings wrangler.toml sets up under [vars]
interface Env {
  API_ORIGIN: string;
}

// Cloudflare's cache settings for a single outgoing fetch
interface RequestInit {
  cf?: { cacheTtl?: number };
}
