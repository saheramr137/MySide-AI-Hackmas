import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

const restrictImports = (...patterns) => ({ "no-restricted-imports": ["error", { patterns }] });

const noApi = { group: ["@myside/api", "**/apps/api/**"], message: "Use HTTP and contracts." };

// Design system rules that a reviewer would otherwise have to catch: docs/web/design-system.md
const classNameRule = (pattern, message) =>
  ["Literal[value=", "TemplateElement[value.raw="].map((node) => ({
    selector: `${node}/(^|[\\s:])-?(${pattern})/]`,
    message,
  }));

export default tseslint.config(
  { ignores: ["**/dist/", "**/coverage/", "**/playwright-report/", "**/test-results/"] },
  js.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    files: ["apps/web/src/**/*.{ts,tsx}"],
    extends: [reactHooks.configs.flat.recommended],
    languageOptions: { globals: globals.browser },
    rules: restrictImports(noApi),
  },
  {
    // The renderer is generic. Adapters depend on it, never the other way round.
    files: ["apps/web/src/features/renderer/**"],
    rules: restrictImports(noApi, {
      group: ["@/adapters/*", "@/app/*", "@/features/*", "!@/features/renderer"],
      message: "The renderer must not know a domain or another feature.",
    }),
  },
  {
    files: ["apps/web/src/features/**", "apps/web/src/adapters/**", "apps/web/src/components/**"],
    ignores: ["apps/web/src/features/renderer/**"],
    rules: restrictImports(noApi, {
      group: ["@/app/*"],
      message: "app/ composes features; nothing imports it back.",
    }),
  },
  {
    files: ["apps/web/src/**/*.tsx"],
    ignores: ["apps/web/src/components/ui/sheet.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...classNameRule(
          "(bg|text|border|ring|fill|stroke|outline|from|to|via)-(\\[#|(white|black|gray|slate|zinc|neutral|stone|red|orange|amber|yellow|green|blue|indigo|violet|purple|pink)\\b)",
          "Use a semantic color token.",
        ),
        ...classNameRule(
          "(ml|mr|pl|pr|left|right|border-l|border-r|rounded-l|rounded-r)-|(-?)text-(left|right)\\b",
          "Use a logical class (ms-, pe-, start-, text-start) so that Arabic mirrors.",
        ),
      ],
    },
  },
  {
    files: ["apps/api/src/**/*.ts"],
    rules: restrictImports({
      group: ["@myside/web", "**/apps/web/**", "react", "react-dom", "@myside/contracts/dist/*"],
      message: "The API must not depend on the web app.",
    }),
  },
  {
    // Contracts are shared by both apps, so they may depend on Zod only.
    files: ["packages/contracts/src/**/*.ts"],
    rules: restrictImports({
      regex: "^(?!\\.{1,2}/|zod$)",
      message: "Contracts may import only Zod and local files.",
    }),
  },
);
