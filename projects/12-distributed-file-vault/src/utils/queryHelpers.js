const escapeRegex = (value) => {
  if (!value || typeof value !== 'string') return '';
  return value.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
};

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
