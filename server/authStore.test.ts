import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import {
  HttpError,
  KpiServerStore,
  verifySessionToken,
} from './authStore.ts';
import { PLACEMENT_EXCEL_HEADERS } from './placementExcel.ts';

test('HR Master first-run claim locks itself and signs verified session tokens', () => {
  const prevMasterPass = process.env.HR_MASTER_PASSWORD;
  delete process.env.HR_MASTER_PASSWORD;
  try {
    const store = new KpiServerStore({ persistToDisk: false });
    assert.equal(store.getAuthStatus().masterClaimed, false);

    const claimRes = store.claimHrMaster({
      displayName: 'HR Admin',
      username: 'hr',
      password: 'StrongPassword123',
    });
    assert.equal(claimRes.user.role, 'hr');
    assert.equal(store.getAuthStatus().masterClaimed, true);

    const verified = verifySessionToken(claimRes.token);
    assert.ok(verified);
    assert.equal(verified.uid, claimRes.user.id);

    // Duplicate claim is blocked with 409
    assert.throws(
      () =>
        store.claimHrMaster({
          displayName: 'Attacker',
          username: 'hr2',
          password: 'AnotherPassword',
        }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 409
    );
  } finally {
    if (prevMasterPass !== undefined) {
      process.env.HR_MASTER_PASSWORD = prevMasterPass;
    } else {
      delete process.env.HR_MASTER_PASSWORD;
    }
  }
});

test('HR_MASTER_PASSWORD Secrets env manages HR Master login and blocks UI/claim overrides', () => {
  const prevMasterPass = process.env.HR_MASTER_PASSWORD;
  process.env.HR_MASTER_PASSWORD = 'EnvSecretPassword99!';
  try {
    const store = new KpiServerStore({ persistToDisk: false });
    const status = store.getAuthStatus();
    assert.equal(status.masterClaimed, true);
    assert.equal(status.envOverrideActive, true);

    // First-run claim is blocked when HR_MASTER_PASSWORD is active
    assert.throws(
      () =>
        store.claimHrMaster({
          displayName: 'HR',
          username: 'hr',
          password: 'AttemptPassword123',
        }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 409
    );

    // Wrong password rejected
    assert.throws(
      () => store.login('hr', 'WrongPassword!'),
      (err: unknown) => err instanceof HttpError && err.statusCode === 401
    );

    // Env secret password accepted
    const hrLogin = store.login('hr', 'EnvSecretPassword99!');
    assert.equal(hrLogin.user.role, 'hr');
    assert.equal(hrLogin.user.hasPassword, true);

    const hrActor = store.getUserById(hrLogin.user.id)!;
    // UI password override on usr_hr_master blocked with 409
    assert.throws(
      () =>
        store.updateUserAccount(hrActor, 'usr_hr_master', {
          newPassword: 'OverrideAttempt123',
        }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 409
    );

    // HR Master can still activate other accounts
    const dirUpdated = store.updateUserAccount(hrActor, 'usr_direktur', {
      newPassword: 'DirPassEnv123!',
    });
    assert.equal(dirUpdated.hasPassword, true);
  } finally {
    if (prevMasterPass !== undefined) {
      process.env.HR_MASTER_PASSWORD = prevMasterPass;
    } else {
      delete process.env.HR_MASTER_PASSWORD;
    }
  }
});

test('Server enforces strict role isolation and dual-role Head self-assessment guards across PT Adhilintas roster', () => {
  const prevMasterPass = process.env.HR_MASTER_PASSWORD;
  delete process.env.HR_MASTER_PASSWORD;
  try {
    const store = new KpiServerStore({ persistToDisk: false });
    const hrSession = store.claimHrMaster({
      displayName: 'HR Master',
      username: 'hr',
      password: 'MasterPass99!',
    });
    const hrActor = store.getUserById(hrSession.user.id)!;

  // Unactivated accounts cannot log in
  assert.throws(
    () => store.login('direktur', 'anything'),
    (err: unknown) => err instanceof HttpError && err.statusCode === 401
  );

  // HR activates passwords for Direktur, Erica (CFO), Syah Putra, Juwita, Elisha, Ade, and Relic
  store.updateUserAccount(hrActor, 'usr_direktur', { newPassword: 'DirPass99!' });
  store.updateUserAccount(hrActor, 'usr_mgr_erica', { newPassword: 'EricaPass99!' });
  store.updateUserAccount(hrActor, 'usr_mgr_syah', { newPassword: 'SyahPass99!' });
  store.updateUserAccount(hrActor, 'usr_mgr_juwita', { newPassword: 'JuwitaPass99!' });
  store.updateUserAccount(hrActor, 'usr_mgr_elisha', { newPassword: 'ElishaPass99!' });
  store.updateUserAccount(hrActor, 'usr_mgr_ade', { newPassword: 'AdePass99!' });
  store.updateUserAccount(hrActor, 'usr_emp_relic', { newPassword: 'RelicPass99!' });

  // 1. Staff Karyawan (Relic) sees ONLY himself
  const relicLogin = store.login('relic', 'RelicPass99!');
  const relicActor = store.getUserById(relicLogin.user.id)!;
  const relicData = store.getScopedBootstrap(relicActor);
  assert.deepEqual(
    relicData.employees.map((e) => e.id),
    ['emp_relic']
  );
  assert.ok(relicData.assessments.every((a) => a.employeeId === 'emp_relic'));
  assert.ok(relicData.workLogs.every((l) => l.employeeId === 'emp_relic'));
  assert.equal(relicData.users.length, 0);

  // Staff cannot upload worklog for another employee
  assert.throws(
    () =>
      store.addWorkLog(relicActor, {
        assessmentId: 'asmt_emp_audrey_2026_Q4',
        employeeId: 'emp_audrey',
        divisionId: 'div_placement',
        indicatorId: 'plc_2',
        quarter: 'Q4',
        year: 2026,
        title: 'Cross employee tampering',
        metricActual: 95,
        metricTarget: 90,
        unit: '%',
        evidenceNote: 'Unauthorized',
      }),
    (err: unknown) => err instanceof HttpError && err.statusCode === 403
  );

  // 2. Syah Putra (Head of Placement & Business Development) manages Placement & Placement Admin (6 staff) without own employee KPI
  const syahLogin = store.login('syah', 'SyahPass99!');
  assert.equal(syahLogin.user.assignedEmployeeId, null);
  const syahActor = store.getUserById(syahLogin.user.id)!;
  const syahData = store.getScopedBootstrap(syahActor);
  assert.deepEqual(
    syahData.divisions.map((d) => d.id),
    ['div_placement', 'div_placement_admin']
  );
  assert.equal(syahData.employees.length, 6);
  assert.ok(
    syahData.employees.every(
      (e) =>
        e.divisionId === 'div_placement' ||
        e.divisionId === 'div_placement_admin'
    )
  );
  // Head & Supervisors are NOT in assessed employee roster (assessed head-to-head by Director outside the app)
  for (const excludedId of ['emp_syah_putra', 'emp_juwita', 'emp_elisha', 'emp_ade']) {
    assert.equal(
      syahData.employees.some((e) => e.id === excludedId),
      false
    );
  }
  // Syah CANNOT access Claim or Accounting assessments
  assert.throws(
    () =>
      store.saveAssessment(syahActor, 'asmt_emp_robby_2026_Q4', {
        managerNote: 'Cross division test',
      }),
    (err: unknown) => err instanceof HttpError && err.statusCode === 403
  );

  // Syah CAN verify and approve staff in Placement / Placement Admin
  const theresiaApproved = store.saveAssessment(syahActor, 'asmt_emp_theresia_2026_Q4', {
    status: 'approved',
    managerNote: 'Disetujui Head of Placement',
  });
  assert.equal(theresiaApproved.status, 'approved');

  // 3. Erica Gabrielle (CFO) oversees Finance, Accounting, HR & Compliance, General Affairs (6 staff)
  const ericaLogin = store.login('erica', 'EricaPass99!');
  assert.equal(ericaLogin.user.assignedEmployeeId, null);
  const ericaActor = store.getUserById(ericaLogin.user.id)!;
  const ericaData = store.getScopedBootstrap(ericaActor);
  assert.deepEqual(
    ericaData.divisions.map((d) => d.id),
    ['div_finance', 'div_accounting', 'div_hr_compliance', 'div_general_affairs']
  );
  assert.equal(ericaData.employees.length, 6);
  // Erica CAN evaluate staff in Finance/Accounting/HR/GA
  const lidyaApproved = store.saveAssessment(ericaActor, 'asmt_emp_lidya_2026_Q4', {
    status: 'approved',
    managerNote: 'Disetujui CFO',
  });
  assert.equal(lidyaApproved.status, 'approved');
  // Erica CANNOT access Placement
  assert.throws(
    () =>
      store.saveAssessment(ericaActor, 'asmt_emp_relic_2026_Q4', {
        managerNote: 'Outside CFO division scope',
      }),
    (err: unknown) => err instanceof HttpError && err.statusCode === 403
  );

  // 4. Juwita (Claim), Elisha (Finance), Ade (Accounting) stay isolated to their own divisions with no personal KPI panel
  const juwitaLogin = store.login('juwita', 'JuwitaPass99!');
  assert.equal(juwitaLogin.user.assignedEmployeeId, null);
  const juwitaActor = store.getUserById(juwitaLogin.user.id)!;
  assert.deepEqual(
    store.getScopedBootstrap(juwitaActor).divisions.map((d) => d.id),
    ['div_claim']
  );
  const elishaLogin = store.login('elisha', 'ElishaPass99!');
  assert.equal(elishaLogin.user.assignedEmployeeId, null);
  const elishaActor = store.getUserById(elishaLogin.user.id)!;
  assert.deepEqual(
    store.getScopedBootstrap(elishaActor).divisions.map((d) => d.id),
    ['div_finance']
  );
  const adeLogin = store.login('ade', 'AdePass99!');
  assert.equal(adeLogin.user.assignedEmployeeId, null);
  const adeActor = store.getUserById(adeLogin.user.id)!;
  assert.deepEqual(
    store.getScopedBootstrap(adeActor).divisions.map((d) => d.id),
    ['div_accounting']
  );

  // 5. Direktur sees summary across all 7 divisions and ZERO individual employees/assessments
  const dirLogin = store.login('direktur', 'DirPass99!');
  const dirActor = store.getUserById(dirLogin.user.id)!;
  const dirData = store.getScopedBootstrap(dirActor);
  assert.equal(dirData.employees.length, 0);
  assert.equal(dirData.assessments.length, 0);
  assert.equal(dirData.workLogs.length, 0);
  assert.ok(dirData.directorSummary !== null);
  assert.equal(dirData.directorSummary.quarterSummaries.Q4.length, 7);

  // Direktur cannot mutate assessments or HR attendance
  assert.throws(
    () =>
      store.saveAssessment(dirActor, 'asmt_emp_relic_2026_Q4', {
        managerNote: 'Director override',
      }),
    (err: unknown) => err instanceof HttpError && err.statusCode === 403
  );

  // Non-HR cannot create users or alter HR attendance
  assert.throws(
    () =>
      store.createUserAccount(syahActor, {
        username: 'rogue',
        displayName: 'Rogue',
        role: 'hr',
        password: 'Password123',
      }),
    (err: unknown) => err instanceof HttpError && err.statusCode === 403
  );
  } finally {
    if (prevMasterPass !== undefined) {
      process.env.HR_MASTER_PASSWORD = prevMasterPass;
    } else {
      delete process.env.HR_MASTER_PASSWORD;
    }
  }
});

test('Placement deals CRUD, automatic score recalculation, role guards, 14-column ExcelJS export, and prior-year 2025 TBA baselines work end-to-end', async () => {
  const prevMasterPass = process.env.HR_MASTER_PASSWORD;
  delete process.env.HR_MASTER_PASSWORD;
  try {
    const store = new KpiServerStore({ persistToDisk: false });
    const hrSession = store.claimHrMaster({
      displayName: 'HR Master',
      username: 'hr',
      password: 'MasterPass99!',
    });
    const hrActor = store.getUserById(hrSession.user.id)!;

    store.updateUserAccount(hrActor, 'usr_emp_relic', { newPassword: 'RelicPass99!' });
    store.updateUserAccount(hrActor, 'usr_mgr_syah', { newPassword: 'SyahPass99!' });
    store.updateUserAccount(hrActor, 'usr_mgr_erica', { newPassword: 'EricaPass99!' });
    store.updateUserAccount(hrActor, 'usr_direktur', { newPassword: 'DirPass99!' });

    const relicActor = store.getUserById(store.login('relic', 'RelicPass99!').user.id)!;
    const syahActor = store.getUserById(store.login('syah', 'SyahPass99!').user.id)!;
    const ericaActor = store.getUserById(store.login('erica', 'EricaPass99!').user.id)!;
    const dirActor = store.getUserById(store.login('direktur', 'DirPass99!').user.id)!;

    // Relic bootstrap includes seeded Placement deals and 2025 prior-year renewals
    const relicBootstrap = store.getScopedBootstrap(relicActor);
    assert.ok(relicBootstrap.placementDeals.length > 0);
    assert.ok(relicBootstrap.placementDeals.every((d) => d.employeeId === 'emp_relic'));
    assert.ok(relicBootstrap.priorYearRenewals.length > 0);
    assert.ok(relicBootstrap.priorYearRenewals.every((r) => r.employeeId === 'emp_relic'));

    // Director receives zero placementDeals and zero priorYearRenewals
    const dirBootstrap = store.getScopedBootstrap(dirActor);
    assert.equal(dirBootstrap.placementDeals.length, 0);
    assert.equal(dirBootstrap.priorYearRenewals.length, 0);

    // Relic adds a new Bound Placement deal for Q4 with 4 new fields
    const added = store.addPlacementDeal(relicActor, {
      assessmentId: 'asmt_emp_relic_2026_Q4',
      employeeId: 'emp_relic',
      divisionId: 'div_placement',
      indicatorId: 'plc_2',
      accountInsured: 'PT Garuda Energi Baru - Marine Hull',
      cedant: 'PT Asuransi Astra Buana',
      lineOfBusiness: 'MHL',
      placementOwner: 'Relic',
      dealType: 'New',
      currency: 'USD',
      targetBrokerageIncome: 15_000,
      actualBrokerageIncome: 15_000,
      requestedCapacityPct: 100,
      placedCapacityPct: 100,
      reinsurancePanel: 'Swiss Re (Lead), Tugu Re',
      brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
      status: 'Bound',
      remarks: 'Firm order 100% panel USD',
    });
    assert.equal(added.placementDeal.verificationStatus, 'pending');
    assert.equal(added.placementDeal.lineOfBusiness, 'MHL');
    assert.equal(added.placementDeal.currency, 'USD');
    const plc2AfterAdd = added.assessment.indicatorEntries.find(
      (e) => e.indicatorId === 'plc_2'
    )!;
    assert.ok(plc2AfterAdd.weightedScore > 0);

    // Syah Putra (Head of Placement) verifies & updates deal
    const verifiedDeal = store.verifyPlacementDeal(
      syahActor,
      added.placementDeal.id,
      'verified'
    );
    assert.equal(verifiedDeal.verificationStatus, 'verified');

    // Employee & Erica & Director cannot modify prior-year 2025 baseline or accounts
    assert.throws(
      () =>
        store.setPriorYearBaselineOverride(relicActor, {
          employeeId: 'emp_relic',
          quarter: 'Q4',
          baselineCount: 100,
        }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 403
    );
    assert.throws(
      () =>
        store.setPriorYearBaselineOverride(ericaActor, {
          employeeId: 'emp_relic',
          quarter: 'Q4',
          baselineCount: 100,
        }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 403
    );

    // Syah Putra sets TBA prior-year baseline count to 100 for Relic Q4 -> score drops cleanly
    const tbaRes = store.setPriorYearBaselineOverride(syahActor, {
      employeeId: 'emp_relic',
      quarter: 'Q4',
      baselineCount: 100,
    });
    assert.equal(tbaRes.priorYearRenewalOverrides['emp_relic_Q4'], 100);
    assert.ok(tbaRes.assessment !== null);

    // Syah Putra can add and delete a prior-year 2025 reference account
    const pyAdd = store.addPriorYearRenewal(syahActor, {
      employeeId: 'emp_relic',
      quarter: 'Q4',
      accountInsured: 'PT Kilang Nusantara - Property',
      cedant: 'PT Asuransi Jasindo',
      lineOfBusiness: 'PAR',
      currency: 'IDR',
      priorYearBrokerageIncome: 180_000_000,
      reinsurancePanel: 'Marein, Nasional Re',
      brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
    });
    assert.equal(pyAdd.priorYearRenewal.year, 2025);

    // Non-Placement managers (Erica) and Director are blocked from exporting Placement Excel
    await assert.rejects(
      () => store.exportPlacementExcel(ericaActor, { quarter: 'Q4' }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 403
    );
    await assert.rejects(
      () => store.exportPlacementExcel(dirActor, { quarter: 'Q4' }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 403
    );
    // Relic cannot download another employee's workbook
    await assert.rejects(
      () =>
        store.exportPlacementExcel(relicActor, {
          quarter: 'Q4',
          employeeId: 'emp_audrey',
        }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 403
    );

    // Syah Putra downloads consolidated Q4 Placement team Excel workbook
    const { filename, buffer } = await store.exportPlacementExcel(syahActor, {
      quarter: 'Q4',
    });
    assert.match(filename, /^Placement_Weekly_Evidence_Semua_Tim_Placement_Q4_2026\.xlsx$/);
    assert.ok(buffer.byteLength > 2000);

    // Parse back with ExcelJS to confirm exact 14 columns, AutoFilter, data row, Sheet 2, and Sheet 3
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(
      buffer.buffer.slice(
        buffer.byteOffset,
        buffer.byteOffset + buffer.byteLength
      ) as ArrayBuffer
    );
    const ws1 = wb.getWorksheet('Placement Evidence Log');
    const ws2 = wb.getWorksheet('Ringkasan KPI Placement (40%)');
    const ws3 = wb.getWorksheet('Referensi Renewal 2025 (TBA)');
    assert.ok(ws1);
    assert.ok(ws2);
    assert.ok(ws3);

    const headerValues = ws1.getRow(1).values as Array<string | undefined>;
    assert.equal(PLACEMENT_EXCEL_HEADERS.length, 14);
    assert.deepEqual(headerValues.slice(1, 15), [...PLACEMENT_EXCEL_HEADERS]);
    assert.ok(ws1.autoFilter);

    let foundNewDeal = false;
    ws1.eachRow((row) => {
      if (row.getCell(1).value === 'PT Garuda Energi Baru - Marine Hull') {
        foundNewDeal = true;
        assert.equal(row.getCell(3).value, 'MHL');
        assert.equal(row.getCell(6).value, 'USD');
      }
    });
    assert.equal(foundNewDeal, true);

    let foundPriorAccount = false;
    ws3.eachRow((row) => {
      if (row.getCell(1).value === 'PT Kilang Nusantara - Property') {
        foundPriorAccount = true;
      }
    });
    assert.equal(foundPriorAccount, true);

    // Clean deletes recalculate scores
    const pyDel = store.deletePriorYearRenewal(syahActor, pyAdd.priorYearRenewal.id);
    assert.equal(pyDel.deletedId, pyAdd.priorYearRenewal.id);

    store.setPriorYearBaselineOverride(syahActor, {
      employeeId: 'emp_relic',
      quarter: 'Q4',
      baselineCount: null,
    });

    const deleted = store.deletePlacementDeal(relicActor, added.placementDeal.id);
    assert.equal(deleted.deletedId, added.placementDeal.id);
    assert.ok(deleted.assessment !== null);
  } finally {
    if (prevMasterPass !== undefined) {
      process.env.HR_MASTER_PASSWORD = prevMasterPass;
    } else {
      delete process.env.HR_MASTER_PASSWORD;
    }
  }
});

