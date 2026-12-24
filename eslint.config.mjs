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
    // What the importer writes into data/ is its output, not application data:
    // unpublished records, review-only fields, and snapshots nobody has
    // reviewed yet. Importing any of it would ship all of that to the browser
    // or render it as if it were published. Each file has a published
    // counterpart in src/data/ that a person puts there.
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
            {
              // Only the copy outside src/. "@/data/broker-history.json" is
              // the published trail and is meant to be imported; a relative
              // path climbing out of src/ reaches the full one, which runs
              // ahead of the published list.
              regex: "^\\.\\./(\\.\\./)*data/broker-history(\\.json)?$",
              message:
                "data/broker-history.json is the full trail and runs ahead of the published SEBI list. Publish it with scripts/publish-broker-history.mjs and import @/data/broker-history.json instead.",
            },
          ],
        },
      ],
    },
  },
]);

export default eslintConfig;
