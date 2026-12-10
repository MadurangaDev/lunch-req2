import { PinRole } from '../domain/types.ts';

/**
 * Fixed 4-digit PIN hashes per role (SHA-256 salted with LRM-CSC-v1:<Role>:<PIN>).
 * Plaintext PINs are never stored in UI state or browser storage.
 *
 * Configured demo PINs for branch IT:
 *   CR Officer : 1234
 *   Finance    : 2468
 *   Admin      : 9012
 */
export const ROLE_PIN_HASHES: Record<PinRole, string> = {
  'CR Officer': '677634291697220603ee7013718e59ff03c9d8cdd60b83e28ee07b25a4050eff',
  Finance: '47413c78de49f53d194ea0b8af5e0bba112cbf66c8104cfb66b17b5a96bf5626',
  Admin: '6602b7cb86e583c10217fc10551f329261b9c62f3f2bae65c546617daf77b3c6',
};
