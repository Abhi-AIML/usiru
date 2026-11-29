import js from '@eslint/js';
import globals from 'globals';

const rules = {
  'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
  eqeqeq: ['error', 'always'],
  'prefer-const': 'error',
  'no-var': 'error',
};

export default [
  { ignores: ['node_modules/', 'coverage/'] },
  js.configs.recommended,
  {
    // Server, tooling and server-side tests
    files: ['src/**/*.js', 'tests/**/*.js', '*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.node } },
    rules,
  },
  {
    // Browser code and the jsdom tests that exercise it
    files: ['public/**/*.js', 'tests/web/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser, L: 'readonly' },
    },
    rules,
  },
  {
    // The engine is isomorphic: it must not touch Node or browser APIs.
    files: ['src/engine/**/*.js'],
    rules: {
      'no-restricted-globals': ['error', 'process', 'require', 'window', 'document', 'localStorage', 'fetch'],
    },
  },
];
