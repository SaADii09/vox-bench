// Next.js 16 removed the `next lint` command, so this project lints with a
// direct ESLint invocation (`npm run lint` -> `eslint .`). The pinned
// eslint-config-next@16.5.0 already exports a flat-config array, which we
// spread together with its core-web-vitals variant.
import nextConfig from "eslint-config-next";
import coreWebVitalsConfig from "eslint-config-next/core-web-vitals";

const eslintConfig = [
  ...nextConfig,
  ...coreWebVitalsConfig,
  {
    ignores: ["node_modules/**", ".next/**", "out/**", "coverage/**"],
  },
];

export default eslintConfig;