const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  { ignores: ["dist/*", ".expo/*", "node_modules/*"] },
  // jest.mock factories are hoisted above imports, so they must use require().
  { files: ["src/__tests__/**"], rules: { "@typescript-eslint/no-require-imports": "off" } },
]);
