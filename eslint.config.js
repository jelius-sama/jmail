/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

const js = require("@eslint/js");
const tseslint = require("typescript-eslint");
const reactPlugin = require("eslint-plugin-react");
const reactHooksPlugin = require("eslint-plugin-react-hooks");
const prettierConfig = require("eslint-config-prettier");
const globals = require("globals");

const NO_NULLABLE_SHORTHAND_RULES = [
    {
        selector: "TSPropertySignature[optional=true]",
        message: "Do not use '?' shorthand for optional properties. Use 'T | null' instead.",
    },
    {
        selector: "TSMethodSignature[optional=true]",
        message: "Do not use '?' shorthand for optional methods. Use an explicit type instead.",
    },
    {
        selector: "PropertyDefinition[optional=true]",
        message: "Do not use '?' shorthand for optional class fields. Use 'T | null' instead.",
    },
    {
        selector: "Identifier[optional=true]",
        message: "Do not use '?' shorthand for optional parameters. Use 'T | null' instead.",
    },
    {
        selector: "ObjectPattern[optional=true]",
        message: "Do not use '?' shorthand for optional parameters. Use 'T | null' instead.",
    },
    {
        selector: "ArrayPattern[optional=true]",
        message: "Do not use '?' shorthand for optional parameters. Use 'T | null' instead.",
    },
    {
        selector: "TSOptionalType",
        message: "Do not use '?' shorthand for optional tuple elements. Use 'T | null' instead.",
    },
    {
        selector: "ChainExpression",
        message: "Do not use optional chaining ('?.'). Check explicitly for null instead.",
    },
    {
        selector: "LogicalExpression[operator='??']",
        message: "Do not use nullish coalescing ('??'). Check explicitly for null instead.",
    },
    {
        selector: "AssignmentExpression[operator='??=']",
        message: "Do not use nullish assignment ('??='). Check explicitly for null instead.",
    },
];

const EXTRA_RESTRICTED_SYNTAX = [
    {
        selector: "TSEnumDeclaration",
        message: "Do not use TypeScript enums. Use string literal unions or 'as const' objects.",
    },
    {
        selector: "ExportDefaultDeclaration",
        message: "Default exports are only allowed in src/views, src/screen, and src/main.tsx.",
    },
];

module.exports = [
    {
        ignores: [
            "node_modules/",
            ".expo/",
            "dist/",
            "web-build/",
            "ios/",
            "android/",
            "uniwind-types.d.ts",
            "css.d.ts",
        ],
    },
    js.configs.recommended,
    ...tseslint.configs.strictTypeChecked.map(function scopeToTs(config) {
        return {
            ...config,
            files: ["**/*.ts", "**/*.tsx"],
        };
    }),
    {
        files: ["**/*.js", "**/*.cjs"],
        languageOptions: {
            sourceType: "commonjs",
            globals: {
                ...globals.node,
            },
        },
        rules: {
            "func-style": ["error", "declaration", { allowArrowFunctions: false }],
            "no-console": "error",
            "no-restricted-syntax": ["error", ...NO_NULLABLE_SHORTHAND_RULES],
        },
    },
    {
        files: ["**/*.ts", "**/*.tsx"],
        languageOptions: {
            parserOptions: {
                projectService: true,
                tsconfigRootDir: __dirname,
            },
            globals: {
                ...globals.es2024,
            },
        },
        plugins: {
            react: reactPlugin,
            "react-hooks": reactHooksPlugin,
        },
        settings: {
            react: {
                version: "detect",
            },
        },
        rules: {
            ...reactPlugin.configs.flat.recommended.rules,
            ...reactPlugin.configs.flat["jsx-runtime"].rules,
            ...reactHooksPlugin.configs.flat["recommended-latest"].rules,

            // Explicit types, generics, and imports
            "@typescript-eslint/array-type": ["error", { default: "generic", readonly: "generic" }],
            "@typescript-eslint/consistent-type-imports": [
                "error",
                { prefer: "type-imports", fixStyle: "separate-type-imports" },
            ],
            "@typescript-eslint/explicit-function-return-type": [
                "error",
                {
                    allowExpressions: false,
                    allowTypedFunctionExpressions: true,
                    allowHigherOrderFunctions: false,
                    allowDirectConstAssertionInArrowFunctions: false,
                },
            ],
            "@typescript-eslint/no-explicit-any": "error",
            "@typescript-eslint/no-non-null-assertion": "error",

            // Naming conventions: camelCase, UPPER_CASE constants, PascalCase types/components
            "@typescript-eslint/naming-convention": [
                "error",
                {
                    selector: "default",
                    format: ["camelCase"],
                    leadingUnderscore: "allow",
                    trailingUnderscore: "forbid",
                },
                {
                    selector: "variable",
                    modifiers: ["const", "global"],
                    format: ["UPPER_CASE", "PascalCase", "camelCase"],
                },
                {
                    selector: "variable",
                    format: ["camelCase", "UPPER_CASE", "PascalCase"],
                },
                {
                    selector: "function",
                    format: ["camelCase", "PascalCase"],
                },
                {
                    selector: "typeLike",
                    format: ["PascalCase"],
                },
                {
                    selector: "objectLiteralProperty",
                    format: null,
                },
                {
                    selector: "import",
                    format: ["camelCase", "PascalCase"],
                },
            ],

            // Code structure & banned APIs
            "func-style": ["error", "declaration", { allowArrowFunctions: false }],
            "no-console": "error",
            "no-restricted-imports": [
                "error",
                {
                    paths: [
                        {
                            name: "react-native",
                            importNames: ["StyleSheet"],
                            message: "Use Tailwind/Uniwind classes instead of StyleSheet.",
                        },
                    ],
                },
            ],
            "no-restricted-syntax": [
                "error",
                ...NO_NULLABLE_SHORTHAND_RULES,
                ...EXTRA_RESTRICTED_SYNTAX,
            ],

            // React Native uses TypeScript types instead of PropTypes
            "react/prop-types": "off",
        },
    },
    {
        files: [
            "src/views/**/*.ts",
            "src/views/**/*.tsx",
            "src/screen/**/*.ts",
            "src/screen/**/*.tsx",
            "src/main.tsx",
        ],
        rules: {
            "no-restricted-syntax": [
                "error",
                ...NO_NULLABLE_SHORTHAND_RULES,
                EXTRA_RESTRICTED_SYNTAX[0],
            ],
        },
    },
    prettierConfig,
];
