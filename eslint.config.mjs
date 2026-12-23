// Lint rules for Infinite Bubble. Run with `npm run lint` (`npx eslint . --fix`
// repairs indentation and the other layout rules).
//
// The game's files are plain browser scripts that share one global scope, as
// index.html loads them. Each file is told the top-level names the other
// files declare, read from the files themselves, so the list never goes stale.
import fs from 'node:fs';
import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import globals from 'globals';

const GAME_FILES = fs.readdirSync('js').filter(f => f.endsWith('.js'));

// Top-level const/let/class/function names, including `const { a, b } = ...`.
function topLevelNames(file) {
  const names = [];
  for (const m of fs.readFileSync(`js/${file}`, 'utf8').matchAll(/^(?:const|let|class|(?:async\s+)?function)\s+(?:\{([^}]*)\}|([A-Za-z_$][\w$]*))/gm)) {
    if (m[1]) names.push(...m[1].split(',').map(s => s.trim()).filter(Boolean));
    else names.push(m[2]);
  }
  return names;
}
const declared = Object.fromEntries(GAME_FILES.map(f => [f, topLevelNames(f)]));
const sharedFrom = file => Object.fromEntries(
  GAME_FILES.filter(f => f !== file).flatMap(f => declared[f]).map(name => [name, 'readonly']),
);

// Layout rules that match the code as written: 2-space indent, single quotes,
// semicolons. Compact one-line blocks are fine.
const style = {
  plugins: { '@stylistic': stylistic },
  rules: {
    '@stylistic/indent': ['error', 2, { SwitchCase: 1, flatTernaryExpressions: true }],
    '@stylistic/quotes': ['error', 'single', { avoidEscape: true, allowTemplateLiterals: 'always' }],
    '@stylistic/semi': ['error', 'always'],
    '@stylistic/no-trailing-spaces': 'error',
    '@stylistic/eol-last': 'error',
    '@stylistic/no-tabs': 'error',
    '@stylistic/no-mixed-spaces-and-tabs': 'error',
  },
};

const correctness = {
  // Top-level names in a browser script are globals other files use.
  'no-unused-vars': ['error', { vars: 'local', args: 'none', caughtErrors: 'none' }],
};

export default [
  { ignores: ['node_modules/'] },
  js.configs.recommended,
  style,
  ...GAME_FILES.map(file => ({
    files: [`js/${file}`],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'script',
      globals: { ...globals.browser, ...sharedFrom(file), module: 'readonly' },
    },
    rules: correctness,
  })),
  {
    files: ['sw.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'script', globals: globals.serviceworker },
    rules: correctness,
  },
  {
    files: ['tools/**/*.js', 'tests/**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'commonjs', globals: globals.node },
  },
  {
    // Functions given to page.evaluate run inside the game page.
    files: ['tests/layout/**/*.js', 'tools/demo.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser, ...sharedFrom(null) } },
  },
];
