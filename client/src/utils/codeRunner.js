/**
 * TalentPulse AI — Safe In-Browser JavaScript Code Execution Harness
 * Compiles user submissions with `new Function` in strict isolation and verifies test cases.
 */

const VALID_IDENTIFIER_REGEX = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

function cloneValue(value) {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => cloneValue(item));
  }
  const copy = {};
  for (const key of Object.keys(value)) {
    copy[key] = cloneValue(value[key]);
  }
  return copy;
}

/**
 * Recursive deep equality check covering primitives, NaN, Arrays, and plain objects.
 */
export function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== typeof b) return false;
  if (typeof a !== 'object') return false;

  const isArrayA = Array.isArray(a);
  const isArrayB = Array.isArray(b);
  if (isArrayA !== isArrayB) return false;

  if (isArrayA) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }

  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;

  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
    if (!deepEqual(a[key], b[key])) return false;
  }
  return true;
}

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/**
 * Compiles and runs `userCode` against `challenge.tests`.
 *
 * @param {object} challenge - `{ fnName, tests: [{ label, inputArgs, expected }] }`
 * @param {string} userCode
 * @returns {{
 *   passed: number,
 *   total: number,
 *   runtimeMs: number,
 *   compileError: string | null,
 *   results: Array<{ label: string, passed: boolean, actual: any, expected: any, error: string | null }>
 * }}
 */
export function runCodingChallenge(challenge, userCode) {
  const tests = Array.isArray(challenge?.tests) ? challenge.tests : [];
  const fnName = typeof challenge?.fnName === 'string' ? challenge.fnName.trim() : '';

  if (tests.length === 0) {
    return {
      passed: 0,
      total: 0,
      runtimeMs: 0,
      compileError: 'No test cases configured for this coding challenge.',
      results: []
    };
  }

  if (typeof userCode !== 'string' || !userCode.trim()) {
    return {
      passed: 0,
      total: tests.length,
      runtimeMs: 0,
      compileError: 'Editor code is empty. Implement the function before running tests.',
      results: tests.map((t, idx) => ({
        label: t.label || `Test Case ${idx + 1}`,
        passed: false,
        actual: undefined,
        expected: t.expected,
        error: 'Not executed (empty code)'
      }))
    };
  }

  if (!VALID_IDENTIFIER_REGEX.test(fnName)) {
    return {
      passed: 0,
      total: tests.length,
      runtimeMs: 0,
      compileError: `Invalid target function identifier: "${fnName}".`,
      results: []
    };
  }

  if (/\b(?:eval|Function|XMLHttpRequest|WebSocket|importScripts)\b/.test(userCode)) {
    return {
      passed: 0,
      total: tests.length,
      runtimeMs: 0,
      compileError: 'Security policy: restricted global or dynamic code execution blocked in coding sandbox.',
      results: tests.map((t, idx) => ({
        label: t.label || `Test Case ${idx + 1}`,
        passed: false,
        actual: undefined,
        expected: t.expected,
        error: 'Blocked by sandbox security policy'
      }))
    };
  }

  let compiledFn;
  try {
    // Shadow browser and global scopes inside strict-mode sandbox factory.
    const factory = new Function(
      'window',
      'document',
      'fetch',
      'localStorage',
      'sessionStorage',
      'globalThis',
      'self',
      'navigator',
      'indexedDB',
      `
        "use strict";
        ${userCode}
        if (typeof ${fnName} !== "function") {
          throw new ReferenceError("Expected function '${fnName}' to be defined.");
        }
        return ${fnName};
      `
    );
    compiledFn = factory(
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined
    );
  } catch (err) {
    return {
      passed: 0,
      total: tests.length,
      runtimeMs: 0,
      compileError: err?.message || 'Compilation error',
      results: tests.map((t, idx) => ({
        label: t.label || `Test Case ${idx + 1}`,
        passed: false,
        actual: undefined,
        expected: t.expected,
        error: 'Skipped due to compile error'
      }))
    };
  }

  const startTime = nowMs();
  let passedCount = 0;

  const results = tests.map((testCase, idx) => {
    const label = testCase.label || `Test Case ${idx + 1}`;
    const args = Array.isArray(testCase.inputArgs) ? cloneValue(testCase.inputArgs) : [];

    try {
      const actual = compiledFn(...args);
      const isMatch = deepEqual(actual, testCase.expected);
      if (isMatch) passedCount += 1;

      return {
        label,
        passed: isMatch,
        actual,
        expected: testCase.expected,
        error: null
      };
    } catch (err) {
      return {
        label,
        passed: false,
        actual: undefined,
        expected: testCase.expected,
        error: err?.message || 'Runtime error'
      };
    }
  });

  const runtimeMs = Math.max(0, Number((nowMs() - startTime).toFixed(2)));

  return {
    passed: passedCount,
    total: tests.length,
    runtimeMs,
    compileError: null,
    results
  };
}
