/**
 * Escapes special RegExp metacharacters to safely construct case-insensitive searches.
 */
const escapeRegex = (value) => {
  if (!value || typeof value !== 'string') return '';
  return value.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
};

/**
 * Builds consistent pagination metadata.
 */
const buildPagination = (total, page, limit) => ({
  total,
  page,
  limit,
  totalPages: Math.ceil(total / limit) || 1,
  hasNextPage: page * limit < total,
  hasPrevPage: page > 1
});

module.exports = {
  escapeRegex,
  buildPagination
};
