import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import layers from './eslint-rules/layers'

export default [
  {
    ignores: [
      'dist',
      'vendor', // Third-party code we keep a copy of (see vendor/soundtouch/README.md)
      '.*/', // Hidden folders: tool state, and worktrees that are other checkouts of this repo
      '**/build', // Generated bundles
      'triggers/lib', // The compiled triggers
      'discord-bot/dist', // The compiled bot
      'desktop/dist', // The compiled desktop app
      'desktop/release', // Its installers
      'functions/.local-storage',
    ],
  },
  // The frontend (browser, ESM, React)
  {
    files: ['src/**/*.{js,jsx,ts,tsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        // Values Vite fills in at build time (vite.config.ts `define`)
        __DEV__: 'readonly',
        __BUILD_TIMESTAMP__: 'readonly',
      },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...js.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      'no-unused-vars': ['error', { varsIgnorePattern: '^_' }],
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
  // Node CommonJS: the API, the room triggers, the Discord bot and the desktop app
  {
    files: ['functions/**/*.{js,ts}', 'triggers/**/*.{js,ts}', 'discord-bot/**/*.{js,ts}', 'desktop/**/*.ts'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'commonjs',
      globals: { ...globals.node, ...globals.browser },
    },
    rules: {
      ...js.configs.recommended.rules,
      // An unused catch variable is normal here, like `catch (error) { res.status(500)... }`
      'no-unused-vars': ['error', { varsIgnorePattern: '^_', caughtErrors: 'none' }],
    },
  },
  // shared/ is ES modules that run both in the browser and on the server, so
  // they can't rely on either one's globals
  {
    files: ['shared/**/*.{js,ts}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals['shared-node-browser'],
    },
    rules: {
      ...js.configs.recommended.rules,
      'no-unused-vars': ['error', { varsIgnorePattern: '^_', caughtErrors: 'none' }],
    },
  },
  // The backend's jest suite
  {
    files: ['functions/test/**/*.{js,ts}'],
    languageOptions: { globals: globals.jest },
  },
  // The Node ESM build scripts
  {
    files: ['scripts/**/*.{js,mjs,ts}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.node,
    },
    rules: {
      ...js.configs.recommended.rules,
      'no-unused-vars': ['error', { varsIgnorePattern: '^_' }],
    },
  },
  // Node config files at the root of the repo (ESM)
  {
    files: ['*.{js,ts}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.node,
    },
    rules: {
      ...js.configs.recommended.rules,
    },
  },
  // Gameplay is self-contained, so it can't reach into services, saving or auth
  {
    files: [
      'src/ui/features/gameplay/**/*.{js,jsx,ts,tsx}',
      'src/hooks/gameplay/**/*.{js,jsx,ts,tsx}',
      'src/core/systems/gameplay/**/*.{js,jsx,ts,tsx}',
      'src/core/play/**/*.{js,jsx,ts,tsx}',
    ],
    rules: {
      'no-restricted-imports': ['error', {
        // Patterns match the import path exactly as written (relative paths too)
        patterns: [
          { group: ['**/services/multiplayerService*'], message: 'Gameplay is session-driven: use session.live / session.submitResult / session.onShowResults.' },
          { group: ['**/services/api', '**/services/scoreSubmissionService*'], message: 'Persistence crosses the boundary via the onGameEnd prop (host-side submitScore).' },
          { group: ['**/database/localDatabase*'], message: 'Persistence is host-side only (onGameEnd).' },
          { group: ['**/firebase', 'firebase/*'], message: 'No auth reads in gameplay: use session.selfUid / session.playerName*.' },
        ],
      }],
    },
  },
  {
    // A screen doing its own pushState would fight the back stack
    files: ['src/**/*.{js,jsx,ts,tsx}'],
    ignores: ['src/core/navigation/navigationStack.{js,ts}'],
    rules: {
      'no-restricted-syntax': ['error', {
        selector: "MemberExpression[object.object.name='window'][object.property.name='history'][property.name=/^(pushState|replaceState|go|back|forward)$/]",
        message: 'Only src/core/navigation/navigationStack.ts may move browser history. Use navigationStack.push/replace/back/undoPop.',
      }],
    },
  },
  // Which layer may import which (eslint-rules/layers.ts)
  {
    files: ['src/**/*.{js,jsx,ts,tsx}', 'shared/**/*.{js,ts}', 'functions/**/*.{js,ts}'],
    plugins: { local: layers },
    rules: { 'local/layers': 'error' },
  },
  // TypeScript: the parser for every .ts/.tsx file, plus the TypeScript-aware
  // versions of the rules that plain ESLint gets wrong with types
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parser: tseslint.parser,
      // Type information, for the rules below that need it
      // Each file uses the nearest tsconfig, and the root config files a default one
      parserOptions: {
        projectService: { allowDefaultProject: ['eslint.config.ts', 'eslint-rules/*.ts'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      // tsc already reports undefined names, and it knows about type-only globals
      'no-undef': 'off',
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { varsIgnorePattern: '^_', caughtErrors: 'none', args: 'after-used', argsIgnorePattern: '^_' }],
      'no-redeclare': 'off',
      // Suppressing a type error just hides it
      '@typescript-eslint/ban-ts-comment': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      // A promise nobody awaits or catches fails silently
      // Mark one that's meant to run on its own with `void`
      '@typescript-eslint/no-floating-promises': 'error',
    },
  },
]
