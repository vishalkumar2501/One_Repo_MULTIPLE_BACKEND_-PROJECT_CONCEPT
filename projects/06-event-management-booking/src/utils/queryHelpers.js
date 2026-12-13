const escapeRegex = (value) => {
  if (!value || typeof value !== 'string') return '';
  return value.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
};

const slugify = (text) => {
  if (!text || typeof text !== 'string') return '';
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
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
  slugify,
  buildPagination
};
