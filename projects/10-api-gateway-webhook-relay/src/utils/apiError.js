class ApiError extends Error {
  constructor(statusCode, message, details = null, isOperational = true) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(message = 'Bad Request', details = null) {
    return new ApiError(400, message, details);
  }

  static unauthorized(message = 'Unauthorized access', details = null) {
    return new ApiError(401, message, details);
  }

  static forbidden(message = 'Forbidden access', details = null) {
    return new ApiError(403, message, details);
  }

  static notFound(message = 'Resource not found', details = null) {
    return new ApiError(404, message, details);
  }

  static conflict(message = 'Resource conflict occurred', details = null) {
    return new ApiError(409, message, details);
  }

  static tooManyRequests(message = 'Rate limit exceeded', details = null) {
    return new ApiError(429, message, details);
  }

  static serviceUnavailable(message = 'Service temporarily unavailable', details = null) {
    return new ApiError(503, message, details);
  }

  static internal(message = 'Internal server error', details = null) {
    return new ApiError(500, message, details, false);
  }
}

module.exports = ApiError;
