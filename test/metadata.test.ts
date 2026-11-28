import {
  PresignedPutIssuerMetadataKeyError,
  PresignedPutIssuerMetadataValueError,
} from '../src';
import { normalizeMetadata } from '../src/core/metadata';

describe('normalizeMetadata', () => {
  test.each([
    [{}, {}],
    [{ a: ' ' }, { a: ' ' }],
    [{ a: '~' }, { a: '~' }],
    [{ a: 'A z' }, { a: 'A z' }],
    [{ a: '   ' }, { a: '   ' }],
    [{ A: 'ok' }, { a: 'ok' }],
    [{ 1: 'ok' }, { 1: 'ok' }],
    [{ 'a-': 'ok' }, { 'a-': 'ok' }],
    [{ 'a.': 'ok' }, { 'a.': 'ok' }],
    [{ 'a.b-c_d': 'ok' }, { 'a.b-c_d': 'ok' }],
    [{ File: 'a', name: 'b' }, { file: 'a', name: 'b' }],
  ])('accepts %j', (metadata, expected) => {
    expect(normalizeMetadata(metadata)).toEqual(expected);
  });

  test.each([
    '',
    '.a',
    '-a',
    '_a',
    'a b',
    'a/b',
    'あ',
    'aあ',
  ])('rejects metadata key %j', (key) => {
    const run = () => normalizeMetadata({ [key]: 'ok' });

    expect(run).toThrow(PresignedPutIssuerMetadataKeyError);
    expect(run).toThrow(`metadata key must match /^[A-Za-z0-9][A-Za-z0-9_.-]*$/, got ${key}`);
  });

  test.each([
    '',
    '\t',
    '\n',
    '\r',
    '\u001F',
    '\u007F',
    'é',
    'あ',
  ])('rejects metadata value %j', (value) => {
    const run = () => normalizeMetadata({ name: value });

    expect(run).toThrow(PresignedPutIssuerMetadataValueError);
    expect(run).toThrow('metadata value for name must be printable ASCII');
  });

  test.each([
    ['Foo', 'foo'],
    ['A', 'a'],
  ])('rejects metadata keys %s and %s', (left, right) => {
    const run = () => normalizeMetadata({ [left]: '1', b: '2', [right]: '3' });

    expect(run).toThrow(PresignedPutIssuerMetadataKeyError);
    expect(run).toThrow(`metadata keys ${left} and ${right} are the same S3 user-metadata name`);
  });
});
