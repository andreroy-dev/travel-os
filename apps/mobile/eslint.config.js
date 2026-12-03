// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', '.expo/*'],
  },
  {
    rules: {
      // Apostrophes in React Native <Text> render fine.
      'react/no-unescaped-entities': 'off',
      // Reanimated shared values are written through `.value` by design.
      'react-hooks/immutability': 'off',
      // Resetting form state when a prop changes; revisit when these screens are reworked.
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
]);
