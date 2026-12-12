const crypto = require('crypto');

const BASE62_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const BASE = BASE62_ALPHABET.length; // 62
const ALIAS_REGEX = /^[0-9a-zA-Z_-]{3,32}$/;

const RESERVED_CODES = Object.freeze([
  'api',
  'health',
  'auth',
  'urls',
  'analytics',
  'admin',
  'login',
  'register'
]);

/**
 * Encodes a non-negative integer into a Base62 string.
 *
 * @param {number} num - Non-negative safe integer
 * @returns {string} Base62 representation
 */
const encodeBase62 = (num) => {
  if (!Number.isInteger(num) || num < 0) {
    throw new Error('encodeBase62 requires a non-negative integer');
  }
  if (num === 0) return BASE62_ALPHABET[0];

  let current = num;
  let encoded = '';
  while (current > 0) {
    encoded = BASE62_ALPHABET[current % BASE] + encoded;
    current = Math.floor(current / BASE);
  }
  return encoded;
};

/**
 * Decodes a Base62 string back into its non-negative integer value.
 *
 * @param {string} str - Valid Base62 string
 * @returns {number} Decoded integer
 */
const decodeBase62 = (str) => {
  if (!str || typeof str !== 'string') {
    throw new Error('decodeBase62 requires a non-empty string');
  }

  let value = 0;
  for (let i = 0; i < str.length; i += 1) {
    const idx = BASE62_ALPHABET.indexOf(str[i]);
    if (idx === -1) {
      throw new Error(`Invalid Base62 character "${str[i]}"`);
    }
    value = value * BASE + idx;
  }
  return value;
};

/**
 * Generates a cryptographically random Base62 short code of given length.
 *
 * @param {number} [length=7] - Desired code length (62^7 ≈ 3.52 trillion combinations)
 * @returns {string} Random Base62 code
 */
const generateShortCode = (length = 7) => {
  if (!Number.isInteger(length) || length < 3 || length > 32) {
    throw new Error('Short code length must be between 3 and 32');
  }

  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += BASE62_ALPHABET[bytes[i] % BASE];
  }
  return code;
};

/**
 * Checks whether a custom alias is syntactically valid and not reserved.
 *
 * @param {string} alias
 * @returns {boolean}
 */
const isValidAlias = (alias) => {
  if (!alias || typeof alias !== 'string') return false;
  if (RESERVED_CODES.includes(alias.toLowerCase())) return false;
  return ALIAS_REGEX.test(alias);
};

module.exports = {
  BASE62_ALPHABET,
  ALIAS_REGEX,
  RESERVED_CODES,
  encodeBase62,
  decodeBase62,
  generateShortCode,
  isValidAlias
};
