import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import ExcelJS from 'exceljs';
import {
  HttpError,
  KpiServerStore,
  type PersistenceBackend,
  type ServerStateSnapshot,
  verifySessionToken,
} from './authStore.ts';
import { PLACEMENT_EXCEL_HEADERS } from './placementExcel.ts';
import { snapshotToTableRows, tableDataToSnapshot } from './supabaseBackend.ts';

/** In-memory PersistenceBackend that behaves like a shared durable store. */
function createMemoryPersistence(): PersistenceBackend & {
  snapshot: ServerStateSnapshot | null;
} {
  const store: { snapshot: ServerStateSnapshot | null } = { snapshot: null };
  return {
    get snapshot() {
      return store.snapshot;
    },
    set snapshot(value: ServerStateSnapshot | null) {
      store.snapshot = value;
    },
    isConfigured: () => true,
    load: async () =>
      store.snapshot ? (JSON.parse(JSON.stringify(store.snapshot)) as ServerStateSnapshot) : null,
    save: async (snapshot: ServerStateSnapshot) => {
      store.snapshot = JSON.parse(JSON.stringify(snapshot)) as ServerStateSnapshot;
    },
  };
}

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

  // HR activates passwords for the Director, the CFO, the four division heads, and a Placement staff member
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
        assessmentId: 'asmt_emp_audrey_2027_Q4',
        employeeId: 'emp_audrey',
        divisionId: 'div_placement',
        indicatorId: 'plc_2',
        quarter: 'Q4',
        year: 2027,
        title: 'Cross employee tampering',
        metricActual: 95,
        metricTarget: 90,
        unit: '%',
        evidenceNote: 'Unauthorized',
      }),
    (err: unknown) => err instanceof HttpError && err.statusCode === 403
  );

  // 2. The Head of Placement manages Placement & Placement Admin (6 staff) without own employee KPI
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
      store.saveAssessment(syahActor, 'asmt_emp_robby_2027_Q4', {
        managerNote: 'Cross division test',
      }),
    (err: unknown) => err instanceof HttpError && err.statusCode === 403
  );

  // Syah CAN verify and approve staff in Placement / Placement Admin
  const theresiaApproved = store.saveAssessment(syahActor, 'asmt_emp_theresia_2027_Q4', {
    status: 'approved',
    managerNote: 'Disetujui Head of Placement',
  });
  assert.equal(theresiaApproved.status, 'approved');

  // 3. The CFO oversees Finance, Accounting, HR & Compliance, General Affairs (6 staff)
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
  const lidyaApproved = store.saveAssessment(ericaActor, 'asmt_emp_lidya_2027_Q4', {
    status: 'approved',
    managerNote: 'Disetujui CFO',
  });
  assert.equal(lidyaApproved.status, 'approved');
  // Erica CANNOT access Placement
  assert.throws(
    () =>
      store.saveAssessment(ericaActor, 'asmt_emp_relic_2027_Q4', {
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
  // Ringkasan direktur kini PER-TAHUN (breakdown YTD): map byYear per tahun tersedia.
  assert.ok(Array.isArray(dirData.availableYears));
  assert.ok(dirData.availableYears.includes(2027));
  assert.ok(dirData.directorSummary.byYear[2027] !== undefined);
  assert.equal(dirData.directorSummary.byYear[2027].quarterSummaries.Q4.length, 7);

  // Direktur cannot mutate assessments or HR attendance
  assert.throws(
    () =>
      store.saveAssessment(dirActor, 'asmt_emp_relic_2027_Q4', {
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

test('Placement shared 2026 renewal pool, siapa cepat dia dapat 409 lock, release on delete, RBAC, 14-column ExcelJS export, and TBA baseline work end-to-end', async () => {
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
    store.updateUserAccount(hrActor, 'usr_emp_azmi_rizky', { newPassword: 'AzmiPass99!' });
    store.updateUserAccount(hrActor, 'usr_mgr_syah', { newPassword: 'SyahPass99!' });
    store.updateUserAccount(hrActor, 'usr_mgr_erica', { newPassword: 'EricaPass99!' });
    store.updateUserAccount(hrActor, 'usr_direktur', { newPassword: 'DirPass99!' });

    const relicActor = store.getUserById(store.login('relic', 'RelicPass99!').user.id)!;
    const azmiActor = store.getUserById(store.login('azmi.rizky', 'AzmiPass99!').user.id)!;
    const syahActor = store.getUserById(store.login('syah', 'SyahPass99!').user.id)!;
    const ericaActor = store.getUserById(store.login('erica', 'EricaPass99!').user.id)!;
    const dirActor = store.getUserById(store.login('direktur', 'DirPass99!').user.id)!;

    // Both Relic and Azmi see the exact same shared 2026 pool, while placementDeals stay strictly personal
    const relicBootstrap = store.getScopedBootstrap(relicActor);
    const azmiBootstrap = store.getScopedBootstrap(azmiActor);
    assert.ok(relicBootstrap.placementDeals.length > 0);
    assert.ok(relicBootstrap.placementDeals.every((d) => d.employeeId === 'emp_relic'));
    assert.ok(azmiBootstrap.placementDeals.every((d) => d.employeeId === 'emp_azmi_rizky'));
    assert.equal(relicBootstrap.priorYearRenewals.length, 6);
    assert.deepEqual(
      relicBootstrap.priorYearRenewals.map((r) => r.id),
      azmiBootstrap.priorYearRenewals.map((r) => r.id)
    );
    assert.equal(relicBootstrap.placementRenewalPoolStatsByQuarter?.Q4?.availablePoolCount, 2);

    // Director receives zero placementDeals and zero priorYearRenewals
    const dirBootstrap = store.getScopedBootstrap(dirActor);
    assert.equal(dirBootstrap.placementDeals.length, 0);
    assert.equal(dirBootstrap.priorYearRenewals.length, 0);

    // Race test: pyren_pool_5 is unclaimed; Relic claims it first
    const unclaimedQ4 = relicBootstrap.priorYearRenewals.find(
      (r) => r.id === 'pyren_pool_5'
    )!;
    assert.equal(unclaimedQ4.claimedByEmployeeId, null);

    const relicClaimed = store.addPlacementDeal(relicActor, {
      assessmentId: 'asmt_emp_relic_2027_Q4',
      employeeId: 'emp_relic',
      divisionId: 'div_placement',
      indicatorId: 'plc_2',
      accountInsured: unclaimedQ4.accountInsured,
      cedant: unclaimedQ4.cedant,
      lineOfBusiness: unclaimedQ4.lineOfBusiness,
      placementOwner: 'Placement Staff 1',
      dealType: 'Renewal',
      currency: unclaimedQ4.currency,
      targetBrokerageIncome: unclaimedQ4.priorYearBrokerageIncome,
      actualBrokerageIncome: unclaimedQ4.priorYearBrokerageIncome,
      requestedCapacityPct: 100,
      placedCapacityPct: 100,
      reinsurancePanel: unclaimedQ4.reinsurancePanel,
      brokerReinsurance: unclaimedQ4.brokerReinsurance,
      status: 'Bound',
      remarks: 'Diambil lebih dulu oleh staf Placement',
      priorYearRefId: unclaimedQ4.id,
    });
    assert.equal(relicClaimed.placementDeal.priorYearRefId, 'pyren_pool_5');

    // emp_azmi_rizky's bootstrap now sees pyren_pool_5 locked by emp_relic
    const azmiAfterRelicClaim = store.getScopedBootstrap(azmiActor);
    const lockedItemForAzmi = azmiAfterRelicClaim.priorYearRenewals.find(
      (r) => r.id === 'pyren_pool_5'
    )!;
    assert.equal(lockedItemForAzmi.claimedByEmployeeId, 'emp_relic');
    assert.equal(lockedItemForAzmi.claimedByName, 'Placement Staff 1');
    assert.equal(azmiAfterRelicClaim.placementRenewalPoolStatsByQuarter?.Q4?.availablePoolCount, 1);

    // Azmi CANNOT claim pyren_pool_5 via priorYearRefId -> 409 Conflict
    assert.throws(
      () =>
        store.addPlacementDeal(azmiActor, {
          assessmentId: 'asmt_emp_azmi_rizky_2027_Q4',
          employeeId: 'emp_azmi_rizky',
          divisionId: 'div_placement',
          indicatorId: 'plc_2',
          accountInsured: unclaimedQ4.accountInsured,
          cedant: unclaimedQ4.cedant,
          lineOfBusiness: unclaimedQ4.lineOfBusiness,
          placementOwner: 'Azmi',
          dealType: 'Renewal',
          currency: unclaimedQ4.currency,
          targetBrokerageIncome: 100_000_000,
          actualBrokerageIncome: 0,
          requestedCapacityPct: 100,
          placedCapacityPct: 0,
          reinsurancePanel: 'Marein',
          brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
          status: 'In Progress',
          remarks: 'Mencoba rebutan terlambat',
          priorYearRefId: 'pyren_pool_5',
        }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 409
    );

    // Azmi ALSO CANNOT bypass lock by manually typing exact accountInsured with dealType: 'Renewal' -> 409 Conflict
    assert.throws(
      () =>
        store.addPlacementDeal(azmiActor, {
          assessmentId: 'asmt_emp_azmi_rizky_2027_Q4',
          employeeId: 'emp_azmi_rizky',
          divisionId: 'div_placement',
          indicatorId: 'plc_2',
          accountInsured: unclaimedQ4.accountInsured.toUpperCase(),
          cedant: unclaimedQ4.cedant,
          lineOfBusiness: 'PAR',
          placementOwner: 'Azmi',
          dealType: 'Renewal',
          currency: 'IDR',
          targetBrokerageIncome: 100_000_000,
          actualBrokerageIncome: 0,
          requestedCapacityPct: 100,
          placedCapacityPct: 0,
          reinsurancePanel: 'Marein',
          brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
          status: 'In Progress',
          remarks: 'Bypass attempt by name',
        }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 409
    );

    // Cannot delete a pool item while it is currently claimed -> 409 Conflict
    assert.throws(
      () => store.deletePriorYearRenewal(syahActor, 'pyren_pool_5'),
      (err: unknown) => err instanceof HttpError && err.statusCode === 409
    );

    // Deleting Relic's deal releases lock cleanly, allowing Azmi to claim it afterwards
    store.deletePlacementDeal(relicActor, relicClaimed.placementDeal.id);
    const azmiClaimAfterRelease = store.addPlacementDeal(azmiActor, {
      assessmentId: 'asmt_emp_azmi_rizky_2027_Q4',
      employeeId: 'emp_azmi_rizky',
      divisionId: 'div_placement',
      indicatorId: 'plc_2',
      accountInsured: unclaimedQ4.accountInsured,
      cedant: unclaimedQ4.cedant,
      lineOfBusiness: unclaimedQ4.lineOfBusiness,
      placementOwner: 'Azmi',
      dealType: 'Renewal',
      currency: unclaimedQ4.currency,
      targetBrokerageIncome: unclaimedQ4.priorYearBrokerageIncome,
      actualBrokerageIncome: unclaimedQ4.priorYearBrokerageIncome,
      requestedCapacityPct: 100,
      placedCapacityPct: 100,
      reinsurancePanel: unclaimedQ4.reinsurancePanel,
      brokerReinsurance: unclaimedQ4.brokerReinsurance,
      status: 'Bound',
      remarks: 'Claimed after release',
      priorYearRefId: 'pyren_pool_5',
    });
    assert.equal(azmiClaimAfterRelease.placementDeal.employeeId, 'emp_azmi_rizky');

    // Relic adds a new Bound New Business deal for Q4 with multi-currency USD
    const added = store.addPlacementDeal(relicActor, {
      assessmentId: 'asmt_emp_relic_2027_Q4',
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

    // The Head of Placement verifies & updates deal
    const verifiedDeal = store.verifyPlacementDeal(
      syahActor,
      added.placementDeal.id,
      'verified'
    );
    assert.equal(verifiedDeal.verificationStatus, 'verified');

    // Employee & Erica & Director cannot modify prior-year 2026 baseline or pool accounts
    assert.throws(
      () =>
        store.setPriorYearBaselineOverride(relicActor, {
          quarter: 'Q4',
          baselineCount: 100,
        }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 403
    );
    assert.throws(
      () =>
        store.setPriorYearBaselineOverride(ericaActor, {
          quarter: 'Q4',
          baselineCount: 100,
        }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 403
    );

    // The Head of Placement sets division-wide ANNUAL TBA baseline to 100 -> recalculates all 4 Placement
    // staff across all 4 quarters (baseline Renewal kini tahunan): 4 staf × 4 kuartal = 16.
    const tbaRes = store.setPriorYearBaselineOverride(syahActor, {
      baselineCount: 100,
    });
    assert.equal(tbaRes.priorYearRenewalOverrides['div_placement'], 100);
    assert.equal(tbaRes.updatedDivisionAssessments.length, 16);

    // The Head of Placement adds an unclaimed 2026 pool account
    const pyAdd = store.addPriorYearRenewal(syahActor, {
      quarter: 'Q4',
      accountInsured: 'PT Kilang Nusantara - Property',
      cedant: 'PT Asuransi Jasindo',
      lineOfBusiness: 'PAR',
      currency: 'IDR',
      priorYearBrokerageIncome: 180_000_000,
      reinsurancePanel: 'Marein, Nasional Re',
      brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
    });
    assert.equal(pyAdd.priorYearRenewal.year, 2026);
    assert.equal(pyAdd.priorYearRenewal.claimedByEmployeeId, null);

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

    // The Head of Placement downloads consolidated Q4 Placement team Excel workbook
    const { filename, buffer } = await store.exportPlacementExcel(syahActor, {
      quarter: 'Q4',
    });
    assert.match(filename, /^Placement_Weekly_Evidence_All_Placement_Team_Q4_2027\.xlsx$/);
    assert.ok(buffer.byteLength > 2000);

    // Parse back with ExcelJS to confirm 14 columns on Sheet 1, Sheet 2, and 11 columns on Sheet 3
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(
      buffer.buffer.slice(
        buffer.byteOffset,
        buffer.byteOffset + buffer.byteLength
      ) as ArrayBuffer
    );
    const ws1 = wb.getWorksheet('Placement Evidence Log');
    const ws2 = wb.getWorksheet('Placement KPI Summary (40%)');
    const ws3 = wb.getWorksheet('Renewal Reference 2026 (TBA)');
    assert.ok(ws1);
    assert.ok(ws2);
    assert.ok(ws3);

    const headerValues = ws1.getRow(1).values as Array<string | undefined>;
    assert.equal(PLACEMENT_EXCEL_HEADERS.length, 14);
    assert.deepEqual(headerValues.slice(1, 15), [...PLACEMENT_EXCEL_HEADERS]);
    assert.ok(ws1.autoFilter);

    const ws3Headers = ws3.getRow(1).values as Array<string | undefined>;
    assert.equal(ws3Headers[9], 'Claimed By (2027)');
    assert.equal(ws3Headers.slice(1, 12).length, 11);

    let foundNewDeal = false;
    ws1.eachRow((row) => {
      if (row.getCell(1).value === 'PT Garuda Energi Baru - Marine Hull') {
        foundNewDeal = true;
        assert.equal(row.getCell(3).value, 'MHL');
        assert.equal(row.getCell(6).value, 'USD');
      }
    });
    assert.equal(foundNewDeal, true);

    let foundUnclaimedPrior = false;
    let foundAzmiClaimedPrior = false;
    ws3.eachRow((row) => {
      if (row.getCell(1).value === 'PT Kilang Nusantara - Property') {
        foundUnclaimedPrior = true;
        assert.equal(row.getCell(9).value, 'Available (Not Yet Claimed)');
      }
      if (row.getCell(1).value === unclaimedQ4.accountInsured) {
        foundAzmiClaimedPrior = true;
        assert.equal(row.getCell(9).value, 'Azmi');
      }
    });
    assert.equal(foundUnclaimedPrior, true);
    assert.equal(foundAzmiClaimedPrior, true);

    // Clean deletes recalculate scores
    const pyDel = store.deletePriorYearRenewal(syahActor, pyAdd.priorYearRenewal.id);
    assert.equal(pyDel.deletedId, pyAdd.priorYearRenewal.id);

    store.setPriorYearBaselineOverride(syahActor, {
      quarter: 'Q4',
      baselineCount: null,
    });

    store.deletePlacementDeal(azmiActor, azmiClaimAfterRelease.placementDeal.id);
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

test('Annual renewal pool: claim locks across ALL quarters, POI persists, and verified Bound deals lock the employee out', () => {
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
    const relicActor = store.getUserById(store.login('relic', 'RelicPass99!').user.id)!;
    const syahActor = store.getUserById(store.login('syah', 'SyahPass99!').user.id)!;

    // Pastikan penilaian Q1 & Q2 Relic berstatus draft agar bisa diinput karyawan.
    store.saveAssessment(hrActor, 'asmt_emp_relic_2027_Q1', { status: 'draft' });
    store.saveAssessment(hrActor, 'asmt_emp_relic_2027_Q2', { status: 'draft' });

    const bootstrap = store.getScopedBootstrap(relicActor);
    const pool = bootstrap.priorYearRenewals.find((r) => !r.claimedByEmployeeId)!;
    assert.ok(pool, 'ada akun pool yang belum diambil');
    assert.equal(pool.quarter, undefined); // pool tahunan tidak lagi menyimpan kuartal

    // Relic mengambil akun renewal di Q1 — lengkap dengan POI/Start & POI/End.
    const q1Claim = store.addPlacementDeal(relicActor, {
      assessmentId: 'asmt_emp_relic_2027_Q1',
      employeeId: 'emp_relic',
      divisionId: 'div_placement',
      indicatorId: 'plc_2',
      accountInsured: pool.accountInsured,
      cedant: pool.cedant,
      lineOfBusiness: pool.lineOfBusiness,
      placementOwner: 'Relic',
      dealType: 'Renewal',
      currency: pool.currency,
      targetBrokerageIncome: pool.priorYearBrokerageIncome,
      actualBrokerageIncome: 0,
      requestedCapacityPct: 100,
      placedCapacityPct: 0,
      reinsurancePanel: pool.reinsurancePanel,
      brokerReinsurance: pool.brokerReinsurance,
      status: 'In Progress',
      remarks: 'Ambil di Q1',
      priorYearRefId: pool.id,
      poiStart: '2026-03-01',
      poiEnd: '2027-03-01',
    });
    assert.equal(q1Claim.placementDeal.poiStart, '2026-03-01');
    assert.equal(q1Claim.placementDeal.poiEnd, '2027-03-01');

    // BUG FIX: akun yang sama TIDAK bisa diambil lagi di Q2 (kunci klaim lintas-kuartal).
    assert.throws(
      () =>
        store.addPlacementDeal(relicActor, {
          assessmentId: 'asmt_emp_relic_2027_Q2',
          employeeId: 'emp_relic',
          divisionId: 'div_placement',
          indicatorId: 'plc_2',
          accountInsured: pool.accountInsured,
          cedant: pool.cedant,
          lineOfBusiness: pool.lineOfBusiness,
          placementOwner: 'Relic',
          dealType: 'Renewal',
          currency: pool.currency,
          targetBrokerageIncome: pool.priorYearBrokerageIncome,
          actualBrokerageIncome: 0,
          requestedCapacityPct: 100,
          placedCapacityPct: 0,
          reinsurancePanel: pool.reinsurancePanel,
          brokerReinsurance: pool.brokerReinsurance,
          status: 'In Progress',
          remarks: 'Coba ambil lagi di Q2',
          priorYearRefId: pool.id,
        }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 409
    );

    // HR menambah akun pool tahunan baru dengan POI — tersimpan.
    const poolAdd = store.addPriorYearRenewal(hrActor, {
      accountInsured: 'PT Contoh POI - Property',
      cedant: 'PT Asuransi Jasindo',
      lineOfBusiness: 'PAR',
      currency: 'IDR',
      priorYearBrokerageIncome: 120_000_000,
      poiStart: '2025-06-01',
      poiEnd: '2026-06-01',
    });
    assert.equal(poolAdd.priorYearRenewal.poiStart, '2025-06-01');
    assert.equal(poolAdd.priorYearRenewal.poiEnd, '2026-06-01');
    assert.equal(poolAdd.priorYearRenewal.quarter, undefined);

    // Alur verifikasi: Relic mencatat akun New berstatus Bound → verifikasi 'pending'.
    const boundDeal = store.addPlacementDeal(relicActor, {
      assessmentId: 'asmt_emp_relic_2027_Q2',
      employeeId: 'emp_relic',
      divisionId: 'div_placement',
      indicatorId: 'plc_2',
      accountInsured: 'PT Verifikasi Bound - Marine',
      cedant: 'PT Asuransi Astra Buana',
      lineOfBusiness: 'MHL',
      placementOwner: 'Relic',
      dealType: 'New',
      currency: 'IDR',
      targetBrokerageIncome: 100_000_000,
      actualBrokerageIncome: 100_000_000,
      requestedCapacityPct: 100,
      placedCapacityPct: 100,
      reinsurancePanel: 'Marein (Lead)',
      brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
      status: 'Bound',
      remarks: 'Closing',
    });
    assert.equal(boundDeal.placementDeal.verificationStatus, 'pending');

    // Selama masih 'pending', karyawan masih boleh mengedit.
    const editedWhilePending = store.updatePlacementDeal(relicActor, boundDeal.placementDeal.id, {
      remarks: 'Revisi sebelum verifikasi',
    });
    assert.equal(editedWhilePending.placementDeal.verificationStatus, 'pending');

    // Atasan (Syah) memverifikasi akun Bound tersebut.
    const verified = store.verifyPlacementDeal(syahActor, boundDeal.placementDeal.id, 'verified');
    assert.equal(verified.verificationStatus, 'verified');

    // Setelah diverifikasi, karyawan TIDAK bisa mengedit lagi (terkunci) -> 403.
    assert.throws(
      () =>
        store.updatePlacementDeal(relicActor, boundDeal.placementDeal.id, {
          remarks: 'Coba edit setelah verifikasi',
        }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 403
    );

    // Atasan tetap bisa mengedit akun yang sudah terverifikasi.
    const managerEdit = store.updatePlacementDeal(syahActor, boundDeal.placementDeal.id, {
      remarks: 'Koreksi oleh atasan',
    });
    assert.equal(managerEdit.placementDeal.remarks, 'Koreksi oleh atasan');
  } finally {
    if (prevMasterPass !== undefined) {
      process.env.HR_MASTER_PASSWORD = prevMasterPass;
    } else {
      delete process.env.HR_MASTER_PASSWORD;
    }
  }
});

test('Durable persistence seeds an empty store and hydrates a cold-start instance across instances', async () => {
  const persistence = createMemoryPersistence();

  // Instance A: empty store -> syncFromRemote seeds the clean initial state and
  // pushes it to the durable backend.
  const storeA = new KpiServerStore({ persistToDisk: true, persistence });
  await storeA.syncFromRemote(true);
  await storeA.flushPersistence();
  assert.ok(persistence.snapshot, 'empty store should be seeded into the backend');
  // Clean seed: framework + employees + accounts + kerangka penilaian kosong
  // (draft, satu per karyawan tiap kuartal) agar panel terisi, tapi tanpa data
  // transaksi demo (worklog/placement/renewal).
  assert.ok(persistence.snapshot!.divisions.length > 0);
  assert.ok(persistence.snapshot!.employees.length > 0);
  assert.ok(persistence.snapshot!.users.length > 0);
  assert.ok(
    persistence.snapshot!.assessments.length > 0,
    'clean seed should include blank draft assessments so panels are populated'
  );
  assert.ok(
    persistence.snapshot!.assessments.every(
      (a) => a.status === 'draft' && a.totalScore === 0
    ),
    'seeded assessments should be blank drafts with zero score'
  );
  assert.equal(persistence.snapshot!.workLogs.length, 0);
  assert.equal(persistence.snapshot!.placementDeals.length, 0);
  assert.equal(persistence.snapshot!.priorYearRenewals.length, 0);

  // Claiming HR Master must persist to the durable backend.
  storeA.claimHrMaster({
    displayName: 'HR Vercel',
    username: 'hr_vercel',
    password: 'VercelPassword99!',
  });
  await storeA.flushPersistence();
  assert.ok(
    persistence.snapshot!.users.some((u) => u.username === 'hr_vercel'),
    'claimed HR account should be saved to the backend'
  );

  // Instance B: cold start, same backend -> hydrates the claimed account.
  const storeB = new KpiServerStore({ persistToDisk: true, persistence });
  await storeB.syncFromRemote(true);
  const loginRes = storeB.login('hr_vercel', 'VercelPassword99!');
  assert.equal(loginRes.user.username, 'hr_vercel');
  assert.equal(loginRes.user.role, 'hr');
});

test('A transient backend load failure never overwrites real remote data with a seed', async () => {
  const persistence = createMemoryPersistence();
  // Pre-populate the backend with real data.
  const seedStore = new KpiServerStore({ persistToDisk: true, persistence });
  await seedStore.syncFromRemote(true);
  await seedStore.flushPersistence();
  const realUserCount = persistence.snapshot!.users.length;

  // Make load throw (simulate a transient connection error) on a fresh instance.
  const failing: PersistenceBackend = {
    isConfigured: () => true,
    load: async () => {
      throw new Error('connection reset');
    },
    save: persistence.save.bind(persistence),
  };
  const store = new KpiServerStore({ persistToDisk: true, persistence: failing });
  await store.syncFromRemote(true);
  await store.flushPersistence();

  // Backend must still hold the real data, not a re-seed.
  assert.equal(persistence.snapshot!.users.length, realUserCount);
});

test('Migration backfills blank draft assessments when a seeded store has none', async () => {
  const persistence = createMemoryPersistence();

  // Seed a store, then simulate an older deployed store that was seeded with the
  // framework + employees + accounts but NO assessments (the empty-panels bug).
  const seedStore = new KpiServerStore({ persistToDisk: true, persistence });
  await seedStore.syncFromRemote(true);
  await seedStore.flushPersistence();
  persistence.snapshot = { ...persistence.snapshot!, assessments: [] };
  assert.equal(persistence.snapshot!.assessments.length, 0);

  // A cold-start instance loads that store; migration must backfill the blank
  // draft assessments so the manager & employee panels have rows again.
  const store = new KpiServerStore({ persistToDisk: true, persistence });
  await store.syncFromRemote(true);
  await store.flushPersistence();

  assert.ok(
    persistence.snapshot!.assessments.length > 0,
    'backfill should populate blank assessments for a seeded-but-assessment-less store'
  );
  assert.ok(
    persistence.snapshot!.assessments.every(
      (a) => a.status === 'draft' && a.totalScore === 0
    ),
    'backfilled assessments should be blank drafts with zero score'
  );
});

test('HR Master can reset all draft data to blank; non-HR is forbidden', () => {
  const prevMasterPass = process.env.HR_MASTER_PASSWORD;
  delete process.env.HR_MASTER_PASSWORD;
  try {
    // Fresh store seeds demo data (non-zero assessments, work logs, deals).
    const store = new KpiServerStore({ persistToDisk: false });
    const hrSession = store.claimHrMaster({
      displayName: 'HR Master',
      username: 'hr',
      password: 'MasterPass99!',
    });
    const hrActor = store.getUserById(hrSession.user.id)!;

    const before = store.getScopedBootstrap(hrActor);
    assert.ok(before.assessments.length > 0, 'seed should include assessments');
    assert.ok(
      before.assessments.some((a) => a.totalScore > 0),
      'seed assessments should start with non-zero demo scores'
    );

    // A non-HR account cannot reset.
    store.updateUserAccount(hrActor, 'usr_emp_relic', { newPassword: 'RelicPass99!' });
    const relicLogin = store.login('relic', 'RelicPass99!');
    const relicActor = store.getUserById(relicLogin.user.id)!;
    assert.throws(
      () => store.resetDraftData(relicActor),
      (err: unknown) => err instanceof HttpError && err.statusCode === 403
    );

    // HR resets: assessments become blank drafts (score 0), transactions cleared,
    // while framework + employees + accounts are preserved.
    store.resetDraftData(hrActor);
    const after = store.getScopedBootstrap(hrActor);
    assert.ok(after.assessments.length > 0, 'blank assessment skeleton should remain');
    assert.ok(
      after.assessments.every((a) => a.status === 'draft' && a.totalScore === 0),
      'all assessments should be blank drafts with zero score'
    );
    assert.equal(after.workLogs.length, 0);
    assert.equal(after.placementDeals.length, 0);
    assert.equal(after.priorYearRenewals.length, 0);
    assert.equal(after.divisions.length, before.divisions.length);
    assert.equal(after.employees.length, before.employees.length);
    assert.equal(after.users.length, before.users.length);
  } finally {
    if (prevMasterPass === undefined) delete process.env.HR_MASTER_PASSWORD;
    else process.env.HR_MASTER_PASSWORD = prevMasterPass;
  }
});

test('HR Master can edit an account username; normalized, unique, and usable for login', () => {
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

    // Give an employee account a password so it can log in.
    store.updateUserAccount(hrActor, 'usr_emp_relic', { newPassword: 'RelicPass99!' });

    // HR renames the employee's login username (mixed case is normalized to lowercase).
    const renamed = store.updateUserAccount(hrActor, 'usr_emp_relic', {
      username: 'Relic.New',
    });
    assert.equal(renamed.username, 'relic.new');

    // The new username works for login and the old one no longer does.
    const loginNew = store.login('relic.new', 'RelicPass99!');
    assert.equal(loginNew.user.id, 'usr_emp_relic');
    assert.throws(
      () => store.login('relic', 'RelicPass99!'),
      (err: unknown) => err instanceof HttpError && err.statusCode === 401
    );

    // A username already used by another account is rejected with 409.
    assert.throws(
      () => store.updateUserAccount(hrActor, 'usr_emp_relic', { username: 'direktur' }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 409
    );

    // A username shorter than 2 usable characters is rejected with 400.
    assert.throws(
      () => store.updateUserAccount(hrActor, 'usr_emp_relic', { username: 'a' }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 400
    );

    // Re-saving the same username (no change) is a no-op and does not trip the uniqueness guard.
    const unchanged = store.updateUserAccount(hrActor, 'usr_emp_relic', {
      username: 'relic.new',
    });
    assert.equal(unchanged.username, 'relic.new');

    // Non-HR actors cannot change a username.
    const relicActor = store.getUserById('usr_emp_relic')!;
    assert.throws(
      () => store.updateUserAccount(relicActor, 'usr_emp_relic', { username: 'hacker' }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 403
    );

    // Email-style usernames are allowed: "@" and "+" survive normalization and work for login.
    const emailUser = store.updateUserAccount(hrActor, 'usr_emp_relic', {
      username: 'Relic.Hadiyan+KPI@example.com',
    });
    assert.equal(emailUser.username, 'relic.hadiyan+kpi@example.com');
    const emailLogin = store.login('relic.hadiyan+kpi@example.com', 'RelicPass99!');
    assert.equal(emailLogin.user.id, 'usr_emp_relic');
  } finally {
    if (prevMasterPass === undefined) delete process.env.HR_MASTER_PASSWORD;
    else process.env.HR_MASTER_PASSWORD = prevMasterPass;
  }
});

test('Supabase row mapping round-trips the snapshot without losing fields', () => {
  // Build a minimal but representative snapshot and round-trip it through the
  // row builders and reconstruction to prove no field is dropped.
  const snapshot: ServerStateSnapshot = {
    divisions: [
      { id: 'div_x', name: 'X', code: 'X', description: 'd', indicators: [] },
    ],
    employees: [
      { id: 'emp_x', name: 'Emp X', roleTitle: 'Staff', divisionId: 'div_x', divisionName: 'X', status: 'active' },
    ],
    assessments: [],
    workLogs: [],
    placementDeals: [],
    priorYearRenewals: [],
    priorYearRenewalOverrides: { 'baseline:div_x:Q4': 7 },
    users: [
      {
        id: 'usr_x',
        username: 'x',
        displayName: 'X',
        role: 'employee',
        assignedDivisionIds: ['div_x'],
        assignedEmployeeId: 'emp_x',
        isActive: true,
        passwordHash: 'salt:hash',
        createdAtIso: '2026-01-01T00:00:00.000Z',
      },
    ],
  };

  const rows = snapshotToTableRows(snapshot);
  const rebuilt = tableDataToSnapshot({
    users: rows.users.map((r) => r.data as never),
    divisions: rows.divisions.map((r) => r.data as never),
    employees: rows.employees.map((r) => r.data as never),
    assessments: rows.assessments.map((r) => r.data as never),
    workLogs: rows.work_logs.map((r) => r.data as never),
    placementDeals: rows.placement_deals.map((r) => r.data as never),
    priorYearRenewals: rows.prior_year_renewals.map((r) => r.data as never),
    overrides: rows.prior_year_renewal_overrides,
  });

  assert.deepEqual(rebuilt, snapshot);
});

test('Vercel API index handler normalizes rewritten __route and query parameters accurately', async () => {
  const prevVercel = process.env.VERCEL;
  process.env.VERCEL = '1';
  try {
    const { normalizeVercelApiRequestUrl } = await import('../api/index.ts');
    assert.equal(
      normalizeVercelApiRequestUrl('/api/index?__route=auth/status'),
      '/api/auth/status'
    );
    assert.equal(
      normalizeVercelApiRequestUrl(
        '/api/index?__route=kpi/placement-deals/export-xlsx&quarter=Q4&employeeId=emp_relic'
      ),
      '/api/kpi/placement-deals/export-xlsx?quarter=Q4&employeeId=emp_relic'
    );
    assert.equal(
      normalizeVercelApiRequestUrl('/api/auth/status?__route=auth/status'),
      '/api/auth/status'
    );
    assert.equal(normalizeVercelApiRequestUrl('/api/index'), '/api');
    assert.equal(normalizeVercelApiRequestUrl('/api/health'), '/api/health');
  } finally {
    if (prevVercel !== undefined) {
      process.env.VERCEL = prevVercel;
    } else {
      delete process.env.VERCEL;
    }
  }
});




test('Per-year KPI: openAssessmentYear creates draft skeletons, grows availableYears, and keeps years isolated', () => {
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

    // Tahun dasar (DEFAULT_YEAR) kini 2027; seed berada di 2027, belum ada 2028.
    const before = store.getScopedBootstrap(hrActor);
    assert.ok(before.availableYears.includes(2027));
    assert.equal(before.assessments.some((a) => a.year === 2028), false);
    const seedCount = before.assessments.filter((a) => a.year === 2027).length;
    assert.ok(seedCount > 0);

    // HR membuka tahun 2028 → kerangka draft dibuat untuk tiap karyawan/kuartal.
    const opened = store.openAssessmentYear(hrActor, 2028);
    assert.equal(opened.year, 2028);
    assert.ok(opened.availableYears.includes(2028));
    assert.equal(opened.assessments.length, seedCount);
    assert.ok(opened.assessments.every((a) => a.year === 2028 && a.status === 'draft'));

    // Idempoten: memanggil ulang tidak menduplikasi.
    const again = store.openAssessmentYear(hrActor, 2028);
    const after = store.getScopedBootstrap(hrActor);
    assert.equal(
      after.assessments.filter((a) => a.year === 2028).length,
      opened.assessments.length
    );
    assert.equal(again.assessments.length, opened.assessments.length);
    assert.ok(after.availableYears.includes(2027) && after.availableYears.includes(2028));

    // Non-HR tidak boleh membuka tahun.
    store.updateUserAccount(hrActor, 'usr_emp_relic', { newPassword: 'RelicPass99!' });
    const relicActor = store.getUserById(store.login('relic', 'RelicPass99!').user.id)!;
    assert.throws(
      () => store.openAssessmentYear(relicActor, 2029),
      (err: unknown) => err instanceof HttpError && err.statusCode === 403
    );

    // Hapus tahun: hanya HR, tahun dasar (2027) dilindungi, dan membuang data tahun itu.
    assert.throws(
      () => store.deleteAssessmentYear(relicActor, 2028),
      (err: unknown) => err instanceof HttpError && err.statusCode === 403
    );
    assert.throws(
      () => store.deleteAssessmentYear(hrActor, 2027),
      (err: unknown) => err instanceof HttpError && err.statusCode === 400
    );
    const removed = store.deleteAssessmentYear(hrActor, 2028);
    assert.equal(removed.year, 2028);
    assert.ok(removed.removedAssessments > 0);
    assert.equal(removed.availableYears.includes(2028), false);
    const afterDelete = store.getScopedBootstrap(hrActor);
    assert.equal(afterDelete.assessments.some((a) => a.year === 2028), false);
    assert.ok(afterDelete.assessments.some((a) => a.year === 2027));
    // Menghapus tahun tanpa data → 404.
    assert.throws(
      () => store.deleteAssessmentYear(hrActor, 2099),
      (err: unknown) => err instanceof HttpError && err.statusCode === 404
    );
  } finally {
    if (prevMasterPass !== undefined) {
      process.env.HR_MASTER_PASSWORD = prevMasterPass;
    } else {
      delete process.env.HR_MASTER_PASSWORD;
    }
  }
});

test('Target Brokerage Income tahunan: hanya Atasan/HR yang bisa set, disimpan per divisi+tahun, dan Karyawan 403', () => {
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

    const relicActor = store.getUserById(store.login('relic', 'RelicPass99!').user.id)!;
    const syahActor = store.getUserById(store.login('syah', 'SyahPass99!').user.id)!;
    const ericaActor = store.getUserById(store.login('erica', 'EricaPass99!').user.id)!;

    // Karyawan tidak boleh mengatur target tahunan
    assert.throws(
      () => store.setBrokerageAnnualTarget(relicActor, { year: 2027, target: 38_000_000_000 }),
      /Placement Manager or HR/
    );
    // Atasan divisi LAIN (Erica, bukan Placement) juga ditolak
    assert.throws(
      () => store.setBrokerageAnnualTarget(ericaActor, { year: 2027, target: 38_000_000_000 }),
      /Placement division target/
    );

    // Atasan Placement (Syah) berhasil menetapkan target tahunan
    const res = store.setBrokerageAnnualTarget(syahActor, {
      year: 2027,
      target: 38_000_000_000,
    });
    assert.equal(res.brokerageAnnualTargets['2027'], 38_000_000_000);
    assert.equal(res.year, 2027);

    // Target tersimpan di objek divisi & ikut terkirim ke bootstrap
    const syahBootstrap = store.getScopedBootstrap(syahActor);
    const plcDiv = syahBootstrap.divisions.find((d) => d.id === 'div_placement')!;
    assert.equal(plcDiv.brokerageAnnualTargets?.['2027'], 38_000_000_000);

    // Menghapus target (null) mengembalikan ke perilaku per-deal
    const cleared = store.setBrokerageAnnualTarget(syahActor, { year: 2027, target: null });
    assert.equal(cleared.brokerageAnnualTargets['2027'], undefined);

    // Nilai negatif ditolak
    assert.throws(
      () => store.setBrokerageAnnualTarget(hrActor, { year: 2027, target: -5 }),
      /number >= 0/
    );
  } finally {
    if (prevMasterPass === undefined) {
      delete process.env.HR_MASTER_PASSWORD;
    } else {
      process.env.HR_MASTER_PASSWORD = prevMasterPass;
    }
  }
});

test('Only the HR Master can add an employee; Director, Manager, and Staff are forbidden', () => {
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

    // Activate the Director and the Head of Placement so they can log in
    store.updateUserAccount(hrActor, 'usr_direktur', { newPassword: 'DirPass99!' });
    store.updateUserAccount(hrActor, 'usr_mgr_syah', { newPassword: 'SyahPass99!' });
    store.updateUserAccount(hrActor, 'usr_emp_relic', { newPassword: 'RelicPass99!' });

    // HR Master can add an employee to any division
    const created = store.createEmployee(hrActor, {
      name: 'New Placement Hire',
      roleTitle: 'Placement Officer',
      divisionId: 'div_placement',
    });
    assert.equal(created.employee.name, 'New Placement Hire');
    assert.equal(created.employee.divisionId, 'div_placement');

    // A Manager (Head of Placement) can no longer add an employee, even to their own division
    const syahActor = store.getUserById(store.login('syah', 'SyahPass99!').user.id)!;
    assert.throws(
      () =>
        store.createEmployee(syahActor, {
          name: 'Blocked Manager Hire',
          roleTitle: 'Placement Officer',
          divisionId: 'div_placement',
        }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 403
    );

    // The Director is also forbidden
    const dirActor = store.getUserById(store.login('direktur', 'DirPass99!').user.id)!;
    assert.throws(
      () =>
        store.createEmployee(dirActor, {
          name: 'Blocked Director Hire',
          roleTitle: 'Analyst',
          divisionId: 'div_placement',
        }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 403
    );

    // Staff is forbidden
    const relicActor = store.getUserById(store.login('relic', 'RelicPass99!').user.id)!;
    assert.throws(
      () =>
        store.createEmployee(relicActor, {
          name: 'Blocked Staff Hire',
          roleTitle: 'Analyst',
          divisionId: 'div_placement',
        }),
      (err: unknown) => err instanceof HttpError && err.statusCode === 403
    );
  } finally {
    if (prevMasterPass === undefined) {
      delete process.env.HR_MASTER_PASSWORD;
    } else {
      process.env.HR_MASTER_PASSWORD = prevMasterPass;
    }
  }
});
