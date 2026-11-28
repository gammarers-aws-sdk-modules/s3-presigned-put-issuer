import {
  PresignedPutIssuerMetadataKeyError,
  PresignedPutIssuerMetadataValueError,
} from './errors';

// S3 user-metadata names: an alphanumeric first character, then letters, digits, `.`, `_`, or `-`.
const METADATA_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

// Printable ASCII. S3 rejects other characters in user-metadata values.
const METADATA_VALUE_PATTERN = /^[\u0020-\u007E]+$/;

/**
 * Lowercases metadata keys and rejects names or values S3 will not store.
 *
 * S3 stores user-metadata names in lowercase, so keys that differ only by case are the same name.
 *
 * @param metadata User metadata keyed without the `x-amz-meta-` prefix.
 * @returns The same values with lowercase keys.
 * @throws PresignedPutIssuerMetadataKeyError The key is not a usable name, or two keys differ only by case.
 * @throws PresignedPutIssuerMetadataValueError A value is not printable ASCII.
 */
export const normalizeMetadata = (
  metadata: Readonly<Record<string, string>>,
): Record<string, string> => {
  // A Map keeps a legal key such as `constructor` off Object.prototype.
  const seen = new Map<string, string>();
  const normalized: Record<string, string> = {};

  for (const [key, value] of Object.entries(metadata)) {
    if (!METADATA_KEY_PATTERN.test(key)) {
      throw new PresignedPutIssuerMetadataKeyError(
        `metadata key must match ${METADATA_KEY_PATTERN}, got ${key}`,
      );
    }

    if (!METADATA_VALUE_PATTERN.test(value)) {
      throw new PresignedPutIssuerMetadataValueError(
        `metadata value for ${key} must be printable ASCII`,
      );
    }

    const normalizedKey = key.toLowerCase();
    const previousKey = seen.get(normalizedKey);

    if (previousKey !== undefined) {
      throw new PresignedPutIssuerMetadataKeyError(
        `metadata keys ${previousKey} and ${key} are the same S3 user-metadata name`,
      );
    }

    seen.set(normalizedKey, key);
    normalized[normalizedKey] = value;
  }

  return normalized;
};
