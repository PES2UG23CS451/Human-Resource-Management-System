import { AdjustmentKind } from '@prisma/client';

export interface PayrollCalculationRules {
  pfEnabled: boolean;
  employeePfRate: number;
  employerPfRate: number;
  pfWageCeiling: number | null;
  esiEnabled: boolean;
  employeeEsiRate: number;
  employerEsiRate: number;
  esiWageCeiling: number | null;
  professionalTaxEnabled: boolean;
  professionalTaxFlat: number;
}

export interface PayrollCalculationInput {
  basic: number;
  hra: number;
  conveyance: number;
  specialAllowance: number;
  pfEligible: boolean;
  esiEligible: boolean;
  professionalTaxEligible: boolean;
  rules: PayrollCalculationRules | null;
  adjustments: { kind: AdjustmentKind; amount: number }[];
}

export function calculatePayroll(input: PayrollCalculationInput) {
  const salaryGross = round2(input.basic + input.hra + input.conveyance + input.specialAllowance);
  const rules = input.rules;
  const pfBase = rules?.pfWageCeiling === null || rules?.pfWageCeiling === undefined
    ? input.basic
    : Math.min(input.basic, rules.pfWageCeiling);
  const employeePf = rules?.pfEnabled && input.pfEligible ? round2(pfBase * rules.employeePfRate) : 0;
  const employerPf = rules?.pfEnabled && input.pfEligible ? round2(pfBase * rules.employerPfRate) : 0;
  const esiApplies = Boolean(
    rules?.esiEnabled
    && input.esiEligible
    && rules.esiWageCeiling !== null
    && salaryGross <= rules.esiWageCeiling,
  );
  const employeeEsi = esiApplies ? round2(salaryGross * rules!.employeeEsiRate) : 0;
  const employerEsi = esiApplies ? round2(salaryGross * rules!.employerEsiRate) : 0;
  const professionalTax = rules?.professionalTaxEnabled && input.professionalTaxEligible
    ? rules.professionalTaxFlat
    : 0;
  const otherEarnings = sum(input.adjustments, AdjustmentKind.EARNING);
  const otherDeductions = sum(input.adjustments, AdjustmentKind.DEDUCTION);
  const gross = round2(salaryGross + otherEarnings);
  const net = round2(gross - employeePf - employeeEsi - professionalTax - otherDeductions);

  return {
    basic: input.basic,
    hra: input.hra,
    conveyance: input.conveyance,
    specialAllowance: input.specialAllowance,
    gross,
    employeePf,
    employerPf,
    employeeEsi,
    employerEsi,
    professionalTax,
    otherEarnings,
    otherDeductions,
    net,
  };
}

function sum(adjustments: PayrollCalculationInput['adjustments'], kind: AdjustmentKind): number {
  return round2(adjustments.filter((item) => item.kind === kind).reduce((total, item) => total + item.amount, 0));
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
