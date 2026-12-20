// Money math for flagship plans. A plan lists its start-up costs, yearly running
// costs and yearly income at a "base" size (for example 300 homes). Lines marked
// `scales` grow or shrink with the size picked on the slider; the rest are fixed.
// Everything shown on the Budget and Financials tabs, and in the CSV sheets,
// comes from here, so the totals always add up.

export const YEARS = 5;

const factorFor = (plan, size) => {
    const base = plan?.scale?.base || 1;
    const s = Number(size) > 0 ? Number(size) : base;
    return s / base;
};

const roundMoney = (n) => Math.round(n);

/** Start-up (one-off) lines at the chosen size. */
export function capexLines(plan, size) {
    const f = factorFor(plan, size);
    return (plan.budget?.capex || []).map((l) => {
        const qty = l.scales === false ? l.qty : Math.max(1, Math.round(l.qty * f));
        return { ...l, qty, total: roundMoney(qty * l.unitCost) };
    });
}

/** Yearly running-cost lines at the chosen size (same every year unless `years` is given). */
export function opexLines(plan, size) {
    const f = factorFor(plan, size);
    return (plan.budget?.opex || []).map((l) => {
        const k = l.scales === false ? 1 : f;
        const per = Array.from({ length: YEARS }, (_, i) => roundMoney((l.years ? (l.years[i] ?? 0) : l.perYear) * k));
        return { ...l, years: per };
    });
}

/** Yearly income lines at the chosen size. `perYear` is an array of 5 values. */
export function incomeLines(plan, size) {
    const f = factorFor(plan, size);
    return (plan.income || []).map((l) => {
        const k = l.scales === false ? 1 : f;
        return { ...l, years: Array.from({ length: YEARS }, (_, i) => roundMoney((l.perYear[i] ?? 0) * k)) };
    });
}

const sum = (a) => a.reduce((s, n) => s + n, 0);
const colSum = (lines) => Array.from({ length: YEARS }, (_, i) => sum(lines.map((l) => l.years[i])));

/** Everything the Financials tab needs, at one size. */
export function planSummary(plan, size) {
    const capex = capexLines(plan, size);
    const opex = opexLines(plan, size);
    const income = incomeLines(plan, size);
    const capexTotal = sum(capex.map((l) => l.total));
    const opexByYear = colSum(opex);
    const incomeByYear = colSum(income);
    const netByYear = incomeByYear.map((v, i) => v - opexByYear[i]);
    const cumulative = [];
    netByYear.reduce((run, n, i) => { cumulative[i] = run + n; return cumulative[i]; }, 0);
    // The lowest point the running total reaches is the reserve to raise up front.
    const reserve = Math.max(0, -Math.min(0, ...cumulative));
    const raise = capexTotal + reserve;
    const startup = (plan.startup || []).map((s) => ({ ...s, amount: roundMoney(raise * s.share) }));
    const units = Number(size) > 0 ? Number(size) : plan.scale.base;
    const fiveYearCost = capexTotal + sum(opexByYear);
    const breakEvenYear = netByYear.findIndex((n) => n >= 0);
    return {
        size: units, capex, opex, income, capexTotal, opexByYear, incomeByYear, netByYear, cumulative,
        reserve, raise, startup, fiveYearCost,
        costPerUnit: roundMoney(fiveYearCost / units),
        breakEvenYear: breakEvenYear === -1 ? null : breakEvenYear + 1,
        selfFundingShare: sum(opexByYear) ? sum(incomeByYear.map((v, i) => Math.min(v, opexByYear[i]))) / sum(opexByYear) : 0,
    };
}

/** Outcomes at the chosen size (each outcome gives a value per unit). */
export function outcomesAt(plan, size) {
    const units = Number(size) > 0 ? Number(size) : plan.scale.base;
    return (plan.outcomes || []).map((o) => ({ ...o, value: o.fixed ?? Math.round(o.perUnit * units) }));
}

export const money = (n, { compact = false } = {}) => {
    const v = Number(n) || 0;
    const sign = v < 0 ? '-' : '';
    const a = Math.abs(v);
    if (compact && a >= 1e6) return `${sign}$${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.0+$/, '')}M`;
    if (compact && a >= 1e4) return `${sign}$${Math.round(a / 1e3)}k`;
    return `${sign}$${Math.round(a).toLocaleString('en-US')}`;
};

export const number = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');

// ---- sheets ------------------------------------------------------------------------
// CSV that Excel, Numbers and Google Sheets all open (File > Import in Sheets).

const cell = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    // Spreadsheet apps run cells that start with these as formulas; text never should.
    const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const rows = (r) => r.map((line) => line.map(cell).join(',')).join('\n');

export function budgetCsv(plan, size) {
    const s = planSummary(plan, size);
    const head = [[`${plan.title}: start-up budget`], [`Size: ${number(s.size)} ${plan.scale.unit}`], ['Planning estimates in US dollars. Check local quotes before use.'], []];
    const capex = [['Item', 'Quantity', 'Unit', 'Unit cost', 'Total', 'Scales with size', 'Note', 'Source'],
        ...s.capex.map((l) => [l.item, l.qty, l.unit, l.unitCost, l.total, l.scales === false ? 'no' : 'yes', l.note || '', l.source || '']),
        ['Total start-up', '', '', '', s.capexTotal]];
    const opex = [[], ['Running costs per year', 'Year 1', 'Year 2', 'Year 3', 'Year 4', 'Year 5', 'Note'],
        ...s.opex.map((l) => [l.item, ...l.years, l.note || '']),
        ['Total running costs', ...s.opexByYear]];
    return rows([...head, ...capex, ...opex]);
}

export function financialsCsv(plan, size) {
    const s = planSummary(plan, size);
    const yrs = ['', 'Year 1', 'Year 2', 'Year 3', 'Year 4', 'Year 5'];
    return rows([
        [`${plan.title}: five-year financials`], [`Size: ${number(s.size)} ${plan.scale.unit}`], ['Planning estimates in US dollars. Check local figures before use.'], [],
        ['Income', ...yrs.slice(1)],
        ...s.income.map((l) => [`${l.source} (${l.type})`, ...l.years]),
        ['Total income', ...s.incomeByYear], [],
        ['Running costs', ...yrs.slice(1)],
        ...s.opex.map((l) => [l.item, ...l.years]),
        ['Total running costs', ...s.opexByYear], [],
        ['Net (income minus running costs)', ...s.netByYear],
        ['Running total', ...s.cumulative], [],
        ['Start-up costs', s.capexTotal],
        ['Operating reserve', s.reserve],
        ['Raise up front', s.raise],
        ...s.startup.map((x) => [`  from ${x.source}`, x.amount, `${Math.round(x.share * 100)}%`]),
        [], ['Five-year cost per ' + plan.scale.one, s.costPerUnit],
    ]);
}

export function downloadText(filename, text, type = 'text/csv;charset=utf-8') {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
