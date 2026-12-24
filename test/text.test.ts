import test from 'node:test';
import assert from 'node:assert/strict';
import { isMisread, mayMatch, replaceText, searchRegex } from '../src/utils/text';

test('a plain replacement is used as it is, a regex one has groups', () => {
  assert.equal(replaceText('cost: X', searchRegex('X', false, true), "$& $' $1 $$5", false), "cost: $& $' $1 $$5");
  assert.equal(replaceText('ab', searchRegex('(a)(b)', true, true), '$2$1', true), 'ba');
  assert.equal(replaceText('a.b axb', searchRegex('A.B', false, false), '-', false), '- axb');
});

test('text read with the wrong encoding is found', () => {
  const sjis = Buffer.from('93fa967b8cea', 'hex');
  assert.equal(isMisread(sjis.toString('utf8'), sjis), true);
  const utf8 = Buffer.from('日本語 \uFFFD', 'utf8');
  assert.equal(isMisread(utf8.toString('utf8'), utf8), false);
  assert.equal(isMisread('abc', Buffer.from('abc')), false);
});

test('files without a match are skipped, and unsure ones are not', () => {
  assert.equal(mayMatch(Buffer.from('one\r\ntwo'), searchRegex('^two$', true, true)), true);
  assert.equal(mayMatch(Buffer.from('one\r\ntwo'), searchRegex('three', false, true)), false);
  assert.equal(mayMatch(Buffer.from([0x50, 0x4b, 0, 1]), searchRegex('PK', false, true)), false);
  assert.equal(mayMatch(Buffer.from('93fa967b8cea', 'hex'), searchRegex('日本', false, true)), true);
  assert.equal(mayMatch(Buffer.from('\uFEFFx', 'utf16le'), searchRegex('x', false, true)), true);
});
