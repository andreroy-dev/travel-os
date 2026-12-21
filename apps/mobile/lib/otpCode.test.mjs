import assert from 'node:assert/strict';
import { test } from 'node:test';

import { otpDigits } from './otpCode.ts';

test('typing keeps the digits', () => {
  assert.equal(otpDigits('', '1'), '1');
  assert.equal(otpDigits('12', '123'), '123');
  assert.equal(otpDigits('123', '12'), '12');
});

test('a pasted code fills all six', () => {
  assert.equal(otpDigits('', '123456'), '123456');
  assert.equal(otpDigits('', '123 456'), '123456');
  assert.equal(otpDigits('', 'Your code is 654321.'), '654321');
  assert.equal(otpDigits('', '1234567890'), '123456');
});

test('a paste on top of typed digits replaces them', () => {
  assert.equal(otpDigits('12', '12123456'), '123456');
  assert.equal(otpDigits('123', '123123456'), '123456');
});

test('a short paste is kept as is', () => {
  assert.equal(otpDigits('', '12-3'), '123');
  assert.equal(otpDigits('1', '145'), '145');
});
