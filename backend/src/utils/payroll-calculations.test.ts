import assert from 'node:assert/strict';
import { AdjustmentKind } from '@prisma/client';
import { describe, it } from 'node:test';
import { calculatePayroll } from './payroll-calculations';

describe('calculatePayroll', () => {
  it('applies configured deductions only to eligible employees and handles adjustments', () => {
    const common = {
      basic: 10_000,
      hra: 2_000,
      conveyance: 500,
      specialAllowance: 500,
      rules: {
        pfEnabled: true,
        employeePfRate: 0.12,
        employerPfRate: 0.12,
        pfWageCeiling: 15_000,
        esiEnabled: true,
        employeeEsiRate: 0.0075,
        employerEsiRate: 0.0325,
        esiWageCeiling: 15_000,
        professionalTaxEnabled: true,
        professionalTaxFlat: 200,
      },
      adjustments: [
        { kind: AdjustmentKind.EARNING, amount: 1_000 },
        { kind: AdjustmentKind.DEDUCTION, amount: 50 },
      ],
    };

    const eligible = calculatePayroll({
      ...common,
      pfEligible: true,
      esiEligible: true,
      professionalTaxEligible: true,
    });
    assert.deepEqual(
      [eligible.gross, eligible.employeePf, eligible.employerPf, eligible.employeeEsi, eligible.employerEsi, eligible.professionalTax, eligible.otherDeductions, eligible.net],
      [14_000, 1_200, 1_200, 97.5, 422.5, 200, 50, 12_452.5],
    );

    const ineligible = calculatePayroll({
      ...common,
      pfEligible: false,
      esiEligible: false,
      professionalTaxEligible: false,
    });
    assert.deepEqual(
      [ineligible.employeePf, ineligible.employerPf, ineligible.employeeEsi, ineligible.employerEsi, ineligible.professionalTax],
      [0, 0, 0, 0, 0],
    );
  });

  it('does not apply ESI above the configured wage ceiling', () => {
    const result = calculatePayroll({
      basic: 20_000,
      hra: 0,
      conveyance: 0,
      specialAllowance: 0,
      pfEligible: false,
      esiEligible: true,
      professionalTaxEligible: false,
      rules: {
        pfEnabled: false,
        employeePfRate: 0,
        employerPfRate: 0,
        pfWageCeiling: null,
        esiEnabled: true,
        employeeEsiRate: 0.01,
        employerEsiRate: 0.03,
        esiWageCeiling: 15_000,
        professionalTaxEnabled: false,
        professionalTaxFlat: 0,
      },
      adjustments: [],
    });

    assert.equal(result.employeeEsi, 0);
    assert.equal(result.employerEsi, 0);
  });
});
