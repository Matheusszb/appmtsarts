// Isolated Vite instance used exclusively by Playwright network fixtures.
process.env.VITE_SUPABASE_URL = "https://test-project.supabase.co";
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "test-public-key";
const { createServer } = await import("vite");
const server = await createServer({
  cacheDir: "node_modules/.vite-billing-tests",
  server: { host: "127.0.0.1", port: 5174, strictPort: true },
});
await server.listen();
