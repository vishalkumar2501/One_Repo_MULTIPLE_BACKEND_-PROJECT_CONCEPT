const DEPRECIATION_METHODS = Object.freeze([
  'straight_line',
  'double_declining',
  'sum_of_years'
]);

const roundCurrency = (val) => Math.round((val + Number.EPSILON) * 100) / 100;

/**
 * Generates an annual depreciation schedule and current book value as of `asOfDate`.
 * Supports Straight-Line, Double Declining Balance, and Sum-of-Years-Digits methods.
 */
const calculateDepreciationSchedule = ({
  purchasePrice,
  salvageValue = 0,
  usefulLifeYears = 3,
  purchaseDate,
  method = 'straight_line',
  asOfDate = new Date()
}) => {
  if (!DEPRECIATION_METHODS.includes(method)) {
    throw new Error(`Unsupported depreciation method: "${method}"`);
  }
  if (typeof purchasePrice !== 'number' || purchasePrice < 0) {
    throw new Error('purchasePrice must be a non-negative number');
  }
  if (typeof salvageValue !== 'number' || salvageValue < 0 || salvageValue > purchasePrice) {
    throw new Error('salvageValue must be between 0 and purchasePrice');
  }
  if (!Number.isInteger(usefulLifeYears) || usefulLifeYears < 1) {
    throw new Error('usefulLifeYears must be a positive integer');
  }

  const start = new Date(purchaseDate || Date.now());
  const target = new Date(asOfDate);
  const depreciableBase = purchasePrice - salvageValue;

  // Build year-by-year schedule
  const yearlySchedule = [];
  let bookValue = purchasePrice;
  let totalAccumulated = 0;
  const sumOfYears = (usefulLifeYears * (usefulLifeYears + 1)) / 2;

  for (let year = 1; year <= usefulLifeYears; year += 1) {
    let annualExpense = 0;

    if (method === 'straight_line') {
      annualExpense = depreciableBase / usefulLifeYears;
    } else if (method === 'double_declining') {
      const rate = 2 / usefulLifeYears;
      annualExpense = Math.min(bookValue * rate, Math.max(0, bookValue - salvageValue));
      // Ensure remaining depreciable amount finishes cleanly in the final year
      if (year === usefulLifeYears && bookValue - annualExpense > salvageValue) {
        annualExpense = bookValue - salvageValue;
      }
    } else if (method === 'sum_of_years') {
      const remainingLife = usefulLifeYears - year + 1;
      annualExpense = (remainingLife / sumOfYears) * depreciableBase;
    }

    annualExpense = roundCurrency(Math.min(annualExpense, Math.max(0, bookValue - salvageValue)));
    totalAccumulated = roundCurrency(totalAccumulated + annualExpense);
    bookValue = roundCurrency(Math.max(salvageValue, purchasePrice - totalAccumulated));

    yearlySchedule.push({
      year,
      depreciationExpense: annualExpense,
      accumulatedDepreciation: totalAccumulated,
      endingBookValue: bookValue
    });
  }

  // Prorate elapsed years up to `asOfDate`
  const msPerYear = 365.25 * 24 * 60 * 60 * 1000;
  const elapsedYears = Math.max(0, (target.getTime() - start.getTime()) / msPerYear);
  const clampedElapsed = Math.min(elapsedYears, usefulLifeYears);

  let accumulatedAsOf = 0;
  const fullYears = Math.floor(clampedElapsed);
  const partialYearFraction = clampedElapsed - fullYears;

  for (let i = 0; i < fullYears; i += 1) {
    accumulatedAsOf += yearlySchedule[i].depreciationExpense;
  }
  if (partialYearFraction > 0 && fullYears < usefulLifeYears) {
    accumulatedAsOf += yearlySchedule[fullYears].depreciationExpense * partialYearFraction;
  }

  accumulatedAsOf = roundCurrency(Math.min(depreciableBase, accumulatedAsOf));
  const currentBookValue = roundCurrency(Math.max(salvageValue, purchasePrice - accumulatedAsOf));
  const remainingMonths = Math.max(0, Math.round((usefulLifeYears - clampedElapsed) * 12));

  return {
    method,
    purchasePrice: roundCurrency(purchasePrice),
    salvageValue: roundCurrency(salvageValue),
    usefulLifeYears,
    elapsedYears: roundCurrency(clampedElapsed),
    accumulatedDepreciation: accumulatedAsOf,
    currentBookValue,
    remainingUsefulMonths: remainingMonths,
    isFullyDepreciated: currentBookValue <= salvageValue,
    yearlySchedule
  };
};

module.exports = {
  DEPRECIATION_METHODS,
  calculateDepreciationSchedule,
  roundCurrency
};
