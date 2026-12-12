const ShortUrl = require('../models/shortUrl.model');
const ClickEvent = require('../models/clickEvent.model');
const ApiError = require('../utils/apiError');
const { urlCache } = require('../utils/cache');

/**
 * Computes detailed click stream analytics for a specific short code using MongoDB $facet.
 * Aggregates total clicks, unique visitors (distinct ipHash), daily click timeline,
 * top referrer domains, device breakdown, and browser breakdown.
 */
const getLinkAnalytics = async ({ shortCode, user, days = 30 }) => {
  const link = await ShortUrl.findOne({ shortCode });
  if (!link) {
    throw ApiError.notFound(`Short URL "${shortCode}" not found`);
  }

  if (user.role !== 'admin' && !link.isOwnedBy(user.id)) {
    throw ApiError.forbidden('You do not have permission to view analytics for this short URL');
  }

  const sinceDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const [facetResult] = await ClickEvent.aggregate([
    {
      $match: {
        shortUrl: link._id,
        clickedAt: { $gte: sinceDate }
      }
    },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              clicksInWindow: { $sum: 1 },
              uniqueVisitorsSet: { $addToSet: '$ipHash' }
            }
          },
          {
            $project: {
              _id: 0,
              clicksInWindow: 1,
              uniqueVisitors: { $size: '$uniqueVisitorsSet' }
            }
          }
        ],
        dailyTrend: [
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$clickedAt' } },
              clicks: { $sum: 1 }
            }
          },
          { $sort: { _id: 1 } }
        ],
        topReferrers: [
          {
            $group: {
              _id: '$referrerDomain',
              clicks: { $sum: 1 }
            }
          },
          { $sort: { clicks: -1 } },
          { $limit: 10 }
        ],
        byDevice: [
          {
            $group: {
              _id: '$deviceType',
              clicks: { $sum: 1 }
            }
          },
          { $sort: { clicks: -1 } }
        ],
        byBrowser: [
          {
            $group: {
              _id: '$browser',
              clicks: { $sum: 1 }
            }
          },
          { $sort: { clicks: -1 } }
        ]
      }
    }
  ]);

  const totals = (facetResult && facetResult.totals && facetResult.totals[0]) || {
    clicksInWindow: 0,
    uniqueVisitors: 0
  };

  return {
    shortCode: link.shortCode,
    originalUrl: link.originalUrl,
    lifetimeClicks: link.clicksCount,
    lastClickedAt: link.lastClickedAt,
    windowDays: days,
    clicksInWindow: totals.clicksInWindow || 0,
    uniqueVisitors: totals.uniqueVisitors || 0,
    dailyTrend: (facetResult && facetResult.dailyTrend) || [],
    topReferrers: (facetResult && facetResult.topReferrers) || [],
    byDevice: (facetResult && facetResult.byDevice) || [],
    byBrowser: (facetResult && facetResult.byBrowser) || []
  };
};

/**
 * Returns user-scoped overview metrics (links count, total clicks, top performing links).
 */
const getOverviewAnalytics = async (user) => {
  const matchStage = user.role === 'admin' ? {} : { owner: user._id };

  const [result] = await ShortUrl.aggregate([
    { $match: matchStage },
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              totalLinks: { $sum: 1 },
              activeLinks: { $sum: { $cond: ['$isActive', 1, 0] } },
              totalClicks: { $sum: '$clicksCount' }
            }
          }
        ],
        topLinks: [
          { $sort: { clicksCount: -1 } },
          { $limit: 5 },
          {
            $project: {
              _id: 0,
              shortCode: 1,
              originalUrl: 1,
              title: 1,
              clicksCount: 1,
              lastClickedAt: 1
            }
          }
        ]
      }
    }
  ]);

  const summary = (result && result.summary && result.summary[0]) || {
    totalLinks: 0,
    activeLinks: 0,
    totalClicks: 0
  };

  return {
    summary: {
      totalLinks: summary.totalLinks || 0,
      activeLinks: summary.activeLinks || 0,
      totalClicks: summary.totalClicks || 0
    },
    topLinks: (result && result.topLinks) || [],
    cache: urlCache.stats()
  };
};

module.exports = {
  getLinkAnalytics,
  getOverviewAnalytics
};
