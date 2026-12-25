import { FlatCompat } from '@eslint/eslintrc';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const baseDirectory = dirname(fileURLToPath(import.meta.url));
const compat = new FlatCompat({ baseDirectory });

// Keep Next.js Core Web Vitals and TypeScript recommendations as the project baseline.
const eslintConfig = [
  {
    ignores: [
      '**/node_modules/**',
      '.next/**',
      '.open-next/**',
      '.wrangler/**',
      '.cloudflare/**',
      'out/**',
      'build/**',
      'coverage/**',
      'src/generated/prisma/**',
      'next-env.d.ts',
      'playwright-report/**',
      'test-results/**',
      '.npm-cache/**',
    ],
  },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    files: ['**/*.{js,jsx,ts,tsx}'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
        },
      ],
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
];

export default eslintConfig;
