import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  {
    // The staging table is the importer's output, not application data: it
    // holds unpublished records and review-only fields. Importing it would
    // ship all of that to the browser or render it as if it were published.
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/brokers-staging.json", "**/data/brokers-staging*"],
              message:
                "brokers-staging.json is importer output. Publish records into src/data/brokers.json instead of importing the staging table.",
            },
          ],
        },
      ],
    },
  },
]);

export default eslintConfig;
