const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const invoiceService = require('../services/invoice.service');

const generateInvoice = asyncHandler(async (req, res) => {
  const headerKey = req.headers['idempotency-key'];
  const result = await invoiceService.generateTenantInvoice(
    req.organization,
    req.body,
    typeof headerKey === 'string' ? headerKey : undefined
  );

  if (result.deduplicated) {
    return ApiResponse.ok(res, result, 'Idempotent invoice already generated');
  }
  return ApiResponse.created(res, result, 'Invoice generated successfully');
});

const listInvoices = asyncHandler(async (req, res) => {
  const data = await invoiceService.listTenantInvoices(req.organization, req.query);
  ApiResponse.ok(res, data, 'Invoices retrieved');
});

const getInvoice = asyncHandler(async (req, res) => {
  const invoice = await invoiceService.getTenantInvoiceById(req.organization, req.params.id);
  ApiResponse.ok(res, { invoice }, 'Invoice retrieved');
});

const getRevenueAnalytics = asyncHandler(async (req, res) => {
  const analytics = await invoiceService.getTenantRevenueAnalytics(req.organization);
  ApiResponse.ok(res, analytics, 'Tenant revenue & MRR analytics retrieved');
});

module.exports = {
  generateInvoice,
  listInvoices,
  getInvoice,
  getRevenueAnalytics
};
