module.exports = {
  testEnvironment: 'node',
  transform: {
    '^.+\\.js$': 'babel-jest',
  },
  moduleFileExtensions: ['js', 'json'],
  testMatch: ['**/test/**/*.spec.js'],
  coverageDirectory: 'coverage',
  collectCoverageFrom: [
    'src/**/*.js',
    '!**/node_modules/**',
    '!**/vendor/**'
  ],
  coverageReporters: ['text', 'lcov', 'clover', 'json-summary'],
  coverageThreshold: {
    global: { statements: 95, branches: 90, functions: 95, lines: 95 },
    './src/traverse.js': { statements: 100, branches: 95, functions: 100, lines: 100 },
    './src/samplers/number.js': { statements: 100, branches: 85, functions: 100, lines: 100 },
    './src/samplers/string-regex.js': { statements: 90, branches: 85, functions: 100, lines: 90 }
  }
};
