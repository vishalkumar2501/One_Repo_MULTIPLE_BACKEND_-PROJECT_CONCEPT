const PLACEHOLDER_REGEX = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

const escapeHtml = (val) => {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

/**
 * Extracts unique placeholder variable names from one or more template strings.
 */
const extractVariables = (...templates) => {
  const vars = new Set();
  for (const tpl of templates) {
    if (!tpl || typeof tpl !== 'string') continue;
    let match;
    const regex = new RegExp(PLACEHOLDER_REGEX.source, 'g');
    while ((match = regex.exec(tpl)) !== null) {
      vars.add(match[1]);
    }
  }
  return Array.from(vars);
};

/**
 * Renders a Mustache-style template string (`{{varName}}`) with variable substitution.
 * Optionally HTML-escapes interpolated values and reports missing required variables.
 */
const renderTemplate = (template, variables = {}, { escapeValues = false, strict = false } = {}) => {
  if (!template || typeof template !== 'string') return '';

  const missing = [];
  const rendered = template.replace(PLACEHOLDER_REGEX, (_full, key) => {
    const hasKey = Object.prototype.hasOwnProperty.call(variables, key) &&
      variables[key] !== undefined &&
      variables[key] !== null;

    if (!hasKey) {
      missing.push(key);
      return '';
    }

    const raw = String(variables[key]);
    return escapeValues ? escapeHtml(raw) : raw;
  });

  if (strict && missing.length > 0) {
    throw new Error(`Missing template variables: ${Array.from(new Set(missing)).join(', ')}`);
  }

  return rendered;
};

module.exports = {
  extractVariables,
  renderTemplate,
  escapeHtml
};
