import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['output/**', 'dist', 'coverage', 'playwright-report', 'test-results', 'public/engine/yaneuraou.js', 'public/engine/mini/yaneuraou.js'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ['public/analysis-isolation-sw.js', 'public/engine/analysis-worker.js'], languageOptions: { globals: globals.worker } },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { ecmaVersion: 2022, globals: { ...globals.browser, ...globals.node, ...globals.worker } },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
);
