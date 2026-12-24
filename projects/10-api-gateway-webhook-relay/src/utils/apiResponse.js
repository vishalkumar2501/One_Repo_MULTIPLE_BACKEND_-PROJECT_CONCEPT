class ApiResponse {
  constructor(statusCode, data = null, message = 'Success') {
    this.success = statusCode >= 200 && statusCode < 300;
    this.statusCode = statusCode;
    this.message = message;
    this.data = data;
  }

  static success(res, data = null, message = 'Success', statusCode = 200) {
    return res.status(statusCode).json(new ApiResponse(statusCode, data, message));
  }

  static ok(res, data = null, message = 'Success') {
    return this.success(res, data, message, 200);
  }

  static created(res, data = null, message = 'Resource created successfully') {
    return res.status(201).json(new ApiResponse(201, data, message));
  }

  static accepted(res, data = null, message = 'Request accepted for async processing') {
    return this.success(res, data, message, 202);
  }
}

module.exports = ApiResponse;
