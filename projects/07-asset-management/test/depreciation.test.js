const { test, describe } = require('node:test');
const assert = require('node:assert');
const { calculateDepreciationSchedule } = require('../src/utils/depreciation');

describe('Project 07 - Depreciation Computation Engine Tests', () => {
  test('straight_line method should compute equal annual depreciation and ending book value', () => {
    const purchaseDate = new Date('2024-01-01T00:00:00.000Z');
    const asOfDate = new Date('2025-07-02T00:00:00.000Z'); // ~1.5 years

    const result = calculateDepreciationSchedule({
      purchasePrice: 1200,
      salvageValue: 300,
      usefulLifeYears: 3,
      purchaseDate,
      method: 'straight_line',
      asOfDate
    });

    assert.strictEqual(result.yearlySchedule.length, 3);
    assert.strictEqual(result.yearlySchedule[0].depreciationExpense, 300);
    assert.strictEqual(result.yearlySchedule[2].endingBookValue, 300);
    assert.ok(result.accumulatedDepreciation >= 445 && result.accumulatedDepreciation <= 455);
    assert.strictEqual(result.isFullyDepreciated, false);
  });

  test('double_declining method should front-load depreciation and respect salvage floor', () => {
    const result = calculateDepreciationSchedule({
      purchasePrice: 2000,
      salvageValue: 200,
      usefulLifeYears: 4,
      purchaseDate: new Date('2020-01-01T00:00:00.000Z'),
      method: 'double_declining',
      asOfDate: new Date('2026-01-01T00:00:00.000Z')
    });

    assert.strictEqual(result.yearlySchedule[0].depreciationExpense, 1000);
    assert.strictEqual(result.yearlySchedule[3].endingBookValue, 200);
    assert.strictEqual(result.currentBookValue, 200);
    assert.strictEqual(result.isFullyDepreciated, true);
  });

  test('sum_of_years method should allocate declining fractions cleanly', () => {
    const result = calculateDepreciationSchedule({
      purchasePrice: 1300,
      salvageValue: 100,
      usefulLifeYears: 3,
      purchaseDate: new Date('2025-01-01T00:00:00.000Z'),
      method: 'sum_of_years',
      asOfDate: new Date('2025-01-01T00:00:00.000Z')
    });

    // Depreciable base = 1200; SYD = 6 -> Yr1=600, Yr2=400, Yr3=200
    assert.strictEqual(result.yearlySchedule[0].depreciationExpense, 600);
    assert.strictEqual(result.yearlySchedule[1].depreciationExpense, 400);
    assert.strictEqual(result.yearlySchedule[2].depreciationExpense, 200);
    assert.strictEqual(result.currentBookValue, 1300);
  });
});
