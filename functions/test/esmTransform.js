// Jest loads CommonJS, so we compile the TypeScript the way scripts/build-api.ts does
const { transformSync } = require("esbuild");

module.exports = {
  process(source, filename) {
    const { code, map } = transformSync(source, {
      format: "cjs", loader: "ts", target: "node22",
      sourcefile: filename, sourcemap: "inline",
    });
    return { code, map };
  },
};
