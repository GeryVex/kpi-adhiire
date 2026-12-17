import {
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  DivisionTemplate,
  EmployeeRecord,
  QuarterlyAssessment,
  WorkLogItem,
  WorkLogVerificationStatus,
} from '../types/kpi';

export function getWorkspaceIdForUser(uid: string): string {
  return `ws_${uid.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutFromApp(): Promise<void> {
  await signOut(auth);
}

export async function ensureUserAndWorkspace(
  user: User,
  divisions: DivisionTemplate[],
  employees: EmployeeRecord[],
  assessments: QuarterlyAssessment[],
  workLogs: WorkLogItem[]
): Promise<{ workspaceId: string; seeded: boolean }> {
  const workspaceId = getWorkspaceIdForUser(user.uid);
  const userPath = `users/${user.uid}`;

  try {
    const userRef = doc(db, 'users', user.uid);
    const existingUser = await getDoc(userRef);
    if (!existingUser.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        displayName: (user.displayName || user.email || 'Atasan').slice(0, 120),
        email: (user.email || 'user@company.com').slice(0, 160),
        role: 'manager',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  const wsPath = `workspaces/${workspaceId}`;
  try {
    const wsRef = doc(db, 'workspaces', workspaceId);
    const existingWs = await getDoc(wsRef);
    if (existingWs.exists()) {
      return { workspaceId, seeded: false };
    }

    // Batch 1: Workspace + Owner Membership
    const batch1 = writeBatch(db);
    batch1.set(wsRef, {
      name: 'KPI Corporate Workspace',
      ownerId: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch1.set(doc(db, 'workspaces', workspaceId, 'members', user.uid), {
      uid: user.uid,
      workspaceId,
      role: 'owner',
      createdAt: serverTimestamp(),
    });
    await batch1.commit();

    // Batch 2: Divisions
    const batch2 = writeBatch(db);
    for (const div of divisions) {
      batch2.set(doc(db, 'workspaces', workspaceId, 'divisions', div.id), {
        workspaceId,
        name: div.name.slice(0, 100),
        code: div.code.slice(0, 24),
        description: div.description.slice(0, 400),
        indicatorsCount: div.indicators.length,
        indicators: div.indicators.slice(0, 15).map((ind) => ({
          id: ind.id,
          no: ind.no,
          name: ind.name,
          weight: ind.weight,
          targetDescription: ind.targetDescription,
          inputMode: ind.inputMode,
          direction: ind.direction,
          defaultTargetValue: ind.defaultTargetValue,
          unit: ind.unit,
          checklistCriteria: ind.checklistCriteria ?? [],
          ownerRole: ind.ownerRole ?? (ind.no === 1 ? 'hr' : ind.no === 2 ? 'employee' : 'manager'),
          lockReason: ind.lockReason ?? '',
          subIndicators: ind.subIndicators ?? [],
          objectiveGuidance: ind.objectiveGuidance ?? '',
        })),
        updatedAt: serverTimestamp(),
      });
    }
    await batch2.commit();

    // Batch 3: Employees + Assessments + WorkLogs (chunked safely under 450 ops)
    const batch3 = writeBatch(db);
    for (const emp of employees) {
      batch3.set(doc(db, 'workspaces', workspaceId, 'employees', emp.id), {
        workspaceId,
        name: emp.name.slice(0, 120),
        roleTitle: emp.roleTitle.slice(0, 120),
        divisionId: emp.divisionId,
        divisionName: emp.divisionName.slice(0, 100),
        status: emp.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch3.commit();

    const batch4 = writeBatch(db);
    for (const asmt of assessments) {
      batch4.set(doc(db, 'workspaces', workspaceId, 'assessments', asmt.id), {
        workspaceId,
        employeeId: asmt.employeeId,
        divisionId: asmt.divisionId,
        quarter: asmt.quarter,
        year: asmt.year,
        indicatorEntries: asmt.indicatorEntries.slice(0, 15),
        totalScore: asmt.totalScore,
        ratingCategory: asmt.ratingCategory,
        managerNote: asmt.managerNote.slice(0, 800),
        status: asmt.status,
        updatedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const log of workLogs) {
      batch4.set(doc(db, 'workspaces', workspaceId, 'worklogs', log.id), {
        workspaceId,
        assessmentId: log.assessmentId,
        employeeId: log.employeeId,
        divisionId: log.divisionId,
        indicatorId: log.indicatorId,
        subIndicatorName: (log.subIndicatorName ?? '').slice(0, 160),
        quarter: log.quarter,
        year: log.year,
        title: log.title.slice(0, 200),
        metricActual: log.metricActual,
        metricTarget: log.metricTarget,
        unit: log.unit.slice(0, 40),
        evidenceNote: log.evidenceNote.slice(0, 500),
        attachmentName: (log.attachmentName ?? '').slice(0, 160),
        attachmentType: (log.attachmentType ?? '').slice(0, 100),
        attachmentSize: Math.max(0, Math.min(25000000, Math.round(log.attachmentSize ?? 0))),
        attachmentUrl: (log.attachmentUrl ?? '').slice(0, 500),
        verificationStatus: log.verificationStatus ?? 'pending',
        loggedBy: user.uid,
        createdAt: serverTimestamp(),
      });
    }
    await batch4.commit();

    return { workspaceId, seeded: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, wsPath);
  }
}

export function subscribeWorkspaceData(
  workspaceId: string,
  callbacks: {
    onDivisions: (divisions: DivisionTemplate[]) => void;
    onEmployees: (employees: EmployeeRecord[]) => void;
    onAssessments: (assessments: QuarterlyAssessment[]) => void;
    onWorkLogs: (logs: WorkLogItem[]) => void;
  }
): () => void {
  const unsubscribers: Unsubscribe[] = [];

  const divPath = `workspaces/${workspaceId}/divisions`;
  unsubscribers.push(
    onSnapshot(
      query(collection(db, divPath), where('workspaceId', '==', workspaceId), limit(30)),
      (snap) => {
        const items: DivisionTemplate[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name || ''),
            code: String(data.code || ''),
            description: String(data.description || ''),
            indicators: Array.isArray(data.indicators) ? data.indicators : [],
          };
        });
        if (items.length > 0) callbacks.onDivisions(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, divPath)
    )
  );

  const empPath = `workspaces/${workspaceId}/employees`;
  unsubscribers.push(
    onSnapshot(
      query(collection(db, empPath), where('workspaceId', '==', workspaceId), limit(100)),
      (snap) => {
        const items: EmployeeRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name || ''),
            roleTitle: String(data.roleTitle || ''),
            divisionId: String(data.divisionId || ''),
            divisionName: String(data.divisionName || ''),
            status: data.status === 'inactive' ? 'inactive' : 'active',
          };
        });
        callbacks.onEmployees(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, empPath)
    )
  );

  const asmtPath = `workspaces/${workspaceId}/assessments`;
  unsubscribers.push(
    onSnapshot(
      query(collection(db, asmtPath), where('workspaceId', '==', workspaceId), limit(200)),
      (snap) => {
        const items: QuarterlyAssessment[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            employeeId: String(data.employeeId || ''),
            divisionId: String(data.divisionId || ''),
            quarter: data.quarter,
            year: Number(data.year || 2026),
            indicatorEntries: Array.isArray(data.indicatorEntries) ? data.indicatorEntries : [],
            totalScore: Number(data.totalScore || 0),
            ratingCategory: data.ratingCategory,
            managerNote: String(data.managerNote || ''),
            status: data.status || 'draft',
            updatedAtIso: new Date().toISOString(),
          };
        });
        callbacks.onAssessments(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, asmtPath)
    )
  );

  const logPath = `workspaces/${workspaceId}/worklogs`;
  unsubscribers.push(
    onSnapshot(
      query(collection(db, logPath), where('workspaceId', '==', workspaceId), limit(250)),
      (snap) => {
        const items: WorkLogItem[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            assessmentId: String(data.assessmentId || ''),
            employeeId: String(data.employeeId || ''),
            divisionId: String(data.divisionId || ''),
            indicatorId: String(data.indicatorId || ''),
            subIndicatorName: String(data.subIndicatorName || ''),
            quarter: data.quarter,
            year: Number(data.year || 2026),
            title: String(data.title || ''),
            metricActual: Number(data.metricActual || 0),
            metricTarget: Number(data.metricTarget || 1),
            unit: String(data.unit || ''),
            evidenceNote: String(data.evidenceNote || ''),
            attachmentName: String(data.attachmentName || ''),
            attachmentType: String(data.attachmentType || ''),
            attachmentSize: Number(data.attachmentSize || 0),
            attachmentUrl: String(data.attachmentUrl || ''),
            verificationStatus:
              data.verificationStatus === 'verified' || data.verificationStatus === 'revision'
                ? data.verificationStatus
                : 'pending',
            createdAtIso: new Date().toISOString(),
          };
        });
        callbacks.onWorkLogs(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, logPath)
    )
  );

  return () => {
    unsubscribers.forEach((unsub) => unsub());
  };
}

export async function saveAssessmentToCloud(
  workspaceId: string,
  uid: string,
  assessment: QuarterlyAssessment
): Promise<void> {
  const path = `workspaces/${workspaceId}/assessments/${assessment.id}`;
  try {
    const ref = doc(db, 'workspaces', workspaceId, 'assessments', assessment.id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        indicatorEntries: assessment.indicatorEntries.slice(0, 15),
        totalScore: assessment.totalScore,
        ratingCategory: assessment.ratingCategory,
        managerNote: assessment.managerNote.slice(0, 800),
        status: assessment.status,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        workspaceId,
        employeeId: assessment.employeeId,
        divisionId: assessment.divisionId,
        quarter: assessment.quarter,
        year: assessment.year,
        indicatorEntries: assessment.indicatorEntries.slice(0, 15),
        totalScore: assessment.totalScore,
        ratingCategory: assessment.ratingCategory,
        managerNote: assessment.managerNote.slice(0, 800),
        status: assessment.status,
        updatedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function addWorkLogToCloud(
  workspaceId: string,
  uid: string,
  log: WorkLogItem
): Promise<void> {
  const path = `workspaces/${workspaceId}/worklogs/${log.id}`;
  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'worklogs', log.id), {
      workspaceId,
      assessmentId: log.assessmentId,
      employeeId: log.employeeId,
      divisionId: log.divisionId,
      indicatorId: log.indicatorId,
      subIndicatorName: (log.subIndicatorName ?? '').slice(0, 160),
      quarter: log.quarter,
      year: log.year,
      title: log.title.slice(0, 200),
      metricActual: log.metricActual,
      metricTarget: log.metricTarget,
      unit: log.unit.slice(0, 40),
      evidenceNote: log.evidenceNote.slice(0, 500),
      attachmentName: (log.attachmentName ?? '').slice(0, 160),
      attachmentType: (log.attachmentType ?? '').slice(0, 100),
      attachmentSize: Math.max(0, Math.min(25000000, Math.round(log.attachmentSize ?? 0))),
      attachmentUrl: (log.attachmentUrl ?? '').slice(0, 500),
      verificationStatus: log.verificationStatus ?? 'pending',
      loggedBy: uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateWorkLogVerificationInCloud(
  workspaceId: string,
  logId: string,
  verificationStatus: WorkLogVerificationStatus
): Promise<void> {
  const path = `workspaces/${workspaceId}/worklogs/${logId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'worklogs', logId), {
      verificationStatus,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWorkLogFromCloud(
  workspaceId: string,
  logId: string
): Promise<void> {
  const path = `workspaces/${workspaceId}/worklogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'worklogs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function batchSaveAssessmentsToCloud(
  workspaceId: string,
  uid: string,
  assessmentsToSave: QuarterlyAssessment[]
): Promise<void> {
  const path = `workspaces/${workspaceId}/assessments`;
  try {
    const batch = writeBatch(db);
    for (const assessment of assessmentsToSave) {
      const ref = doc(db, 'workspaces', workspaceId, 'assessments', assessment.id);
      batch.update(ref, {
        indicatorEntries: assessment.indicatorEntries.slice(0, 15),
        totalScore: assessment.totalScore,
        ratingCategory: assessment.ratingCategory,
        managerNote: assessment.managerNote.slice(0, 800),
        status: assessment.status,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createEmployeeInCloud(
  workspaceId: string,
  uid: string,
  employee: EmployeeRecord,
  initialAssessments: QuarterlyAssessment[]
): Promise<void> {
  const path = `workspaces/${workspaceId}/employees/${employee.id}`;
  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'employees', employee.id), {
      workspaceId,
      name: employee.name.slice(0, 120),
      roleTitle: employee.roleTitle.slice(0, 120),
      divisionId: employee.divisionId,
      divisionName: employee.divisionName.slice(0, 100),
      status: employee.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const batch = writeBatch(db);
    for (const asmt of initialAssessments) {
      batch.set(doc(db, 'workspaces', workspaceId, 'assessments', asmt.id), {
        workspaceId,
        employeeId: asmt.employeeId,
        divisionId: asmt.divisionId,
        quarter: asmt.quarter,
        year: asmt.year,
        indicatorEntries: asmt.indicatorEntries.slice(0, 15),
        totalScore: asmt.totalScore,
        ratingCategory: asmt.ratingCategory,
        managerNote: asmt.managerNote.slice(0, 800),
        status: asmt.status,
        updatedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveDivisionTemplateToCloud(
  workspaceId: string,
  division: DivisionTemplate
): Promise<void> {
  const path = `workspaces/${workspaceId}/divisions/${division.id}`;
  try {
    const ref = doc(db, 'workspaces', workspaceId, 'divisions', division.id);
    const snap = await getDoc(ref);
    const payload = {
      workspaceId,
      name: division.name.slice(0, 100),
      code: division.code.slice(0, 24),
      description: division.description.slice(0, 400),
      indicatorsCount: division.indicators.length,
      indicators: division.indicators.slice(0, 15).map((ind) => ({
        id: ind.id,
        no: ind.no,
        name: ind.name,
        weight: ind.weight,
        targetDescription: ind.targetDescription,
        inputMode: ind.inputMode,
        direction: ind.direction,
        defaultTargetValue: ind.defaultTargetValue,
        unit: ind.unit,
        checklistCriteria: ind.checklistCriteria ?? [],
        ownerRole: ind.ownerRole ?? (ind.no === 1 ? 'hr' : ind.no === 2 ? 'employee' : 'manager'),
        lockReason: ind.lockReason ?? '',
        subIndicators: ind.subIndicators ?? [],
        objectiveGuidance: ind.objectiveGuidance ?? '',
      })),
      updatedAt: serverTimestamp(),
    };

    if (snap.exists()) {
      await updateDoc(ref, {
        name: payload.name,
        code: payload.code,
        description: payload.description,
        indicatorsCount: payload.indicatorsCount,
        indicators: payload.indicators,
        updatedAt: payload.updatedAt,
      });
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
