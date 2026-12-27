// ========================================
// Facility Status Engine
// ========================================

let facilityStatus = {};


function getCurrentLocalDateValue(date = new Date()) {

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;

}


function isFutureVisitDate(value, today = getCurrentLocalDateValue()) {

    const normalizedValue = String(value || "").slice(0, 10);

    return /^\d{4}-\d{2}-\d{2}$/.test(normalizedValue) &&
        normalizedValue > today;

}


function getDefaultFacilityStatus() {

    return {

        // حالة الزيارة الحالية
        visitStatus: "pending",

        // هل يوجد مخالفة؟
        violation: false,

        // هل المنشأة مسندة للجنة؟
        assigned: false,

        // اسم اللجنة
        committee: null,

        // اسم المفتش
        inspector: null,

        // تاريخ آخر زيارة
        visitDate: null,

        // ملاحظات الزيارة
        notes: "",

        // سجل الزيارات
        visits: []

    };

}


async function initializeFacilityStatusState() {

    facilityStatus = loadFacilityStatus();

    await seedCloudKey("facilityStatus", facilityStatus);

}


function normalizeViolationActionRecord(action) {

    const allowedTypes = ["follow_up", "referred", "corrected"];
    const actionType = allowedTypes.includes(action && action.type)
        ? action.type
        : "follow_up";

    return {
        id: action && action.id ||
            `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        type: actionType,
        effectiveDate: action && action.effectiveDate ||
            getCurrentLocalDateValue(),
        transactionNumber: action && action.transactionNumber || "",
        destination: action && action.destination || "",
        notes: action && action.notes || "",
        createdBy: action && action.createdBy || "",
        createdAt: action && action.createdAt || new Date().toISOString()
    };

}


function createVisitRecord(visit) {

    const normalizedResult = ["no_violation", "violation", "incomplete"].includes(visit.result)
        ? visit.result
        : "";
    const result = normalizedResult ||
        (visit.visitStatus === "partial"
            ? "incomplete"
            : visit.violation
                ? "violation"
                : visit.visitStatus === "visited"
                    ? "no_violation"
                    : "no_violation");
    const visitStatus = result === "incomplete"
        ? "partial"
        : ["pending", "visited", "partial"].includes(visit.visitStatus)
            ? visit.visitStatus
            : "visited";
    const teamSnapshot = visit.teamSnapshot && typeof visit.teamSnapshot === "object"
        ? visit.teamSnapshot
        : {};
    const employeeSnapshot = visit.employeeSnapshot && typeof visit.employeeSnapshot === "object"
        ? visit.employeeSnapshot
        : null;
    const snapshotLeaderId = String(employeeSnapshot && employeeSnapshot.leaderId || "");
    const snapshotMemberIds = employeeSnapshot && Array.isArray(employeeSnapshot.memberIds)
        ? employeeSnapshot.memberIds.map(String).filter(Boolean)
        : [];
    const snapshotEmployeeIds = employeeSnapshot && Array.isArray(employeeSnapshot.employeeIds)
        ? employeeSnapshot.employeeIds.map(String).filter(Boolean)
        : [];
    const normalizedEmployeeIds = [...new Set([
        snapshotLeaderId,
        ...snapshotMemberIds,
        ...snapshotEmployeeIds
    ].filter(Boolean))];

    return {

        id: visit.id || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        assignmentId: visit.assignmentId || null,
        facilityLicense: visit.facilityLicense === null ||
            typeof visit.facilityLicense === "undefined"
            ? null
            : String(visit.facilityLicense),
        date: visit.date || getCurrentLocalDateValue(),
        committeeUsername: visit.committeeUsername || "",
        committeeName: visit.committeeName || "",
        teamSnapshot: {
            leader: teamSnapshot.leader || "",
            members: Array.isArray(teamSnapshot.members)
                ? teamSnapshot.members.filter(Boolean)
                : [],
            leaderId: teamSnapshot.leaderId || "",
            memberIds: Array.isArray(teamSnapshot.memberIds)
                ? teamSnapshot.memberIds.filter(Boolean)
                : []
        },
        employeeSnapshot: employeeSnapshot ? {
            leaderId: snapshotLeaderId,
            memberIds: [...new Set(snapshotMemberIds.filter(id => id !== snapshotLeaderId))],
            employeeIds: normalizedEmployeeIds
        } : null,
        visitType: visit.visitType || "periodic",
        visitReason: visit.visitReason || "الخطة الدورية",
        visitCycleId: visit.visitCycleId || null,
        visitCycleNumber: Number(visit.visitCycleNumber) || null,
        result,
        incompleteReason: visit.incompleteReason || "",
        ...violationTypeFields(visit),
        ...(Array.isArray(visit.resultRevisions) ? { resultRevisions: visit.resultRevisions } : {}),
        ...(visit.violationDetails ? { violationDetails: visit.violationDetails } : {}),
        transactionNumber: String(visit.transactionNumber || "").trim(),
        visitStatus,
        violation: result === "violation" || Boolean(visit.violation),
        notes: visit.notes || "",
        violationActions: Array.isArray(visit.violationActions)
            ? visit.violationActions.map(normalizeViolationActionRecord)
            : [],
        createdBy: visit.createdBy || "",
        createdAt: visit.createdAt || new Date().toISOString()

    };

}


function getLatestVisit(status) {

    if (!status || !Array.isArray(status.visits) || status.visits.length === 0) {

        return null;

    }

    return [...status.visits].sort((a, b) => {

        const dateCompare = new Date(b.date || 0) - new Date(a.date || 0);

        if (dateCompare !== 0) return dateCompare;

        return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);

    })[0];

}


function syncLatestVisitState(status) {

    const latestVisit = getLatestVisit(status);

    if (!latestVisit) {

        status.visitStatus = "pending";
        status.violation = false;
        status.visitDate = null;
        status.notes = "";

        return;

    }

    status.visitStatus = latestVisit.visitStatus;
    status.violation = latestVisit.visitStatus === "pending"
        ? false
        : Boolean(latestVisit.violation);
    status.visitDate = latestVisit.date;
    status.notes = latestVisit.notes || "";

}


function normalizeFacilityStatus(status) {

    const originalStatus = JSON.stringify({
        visitStatus: status.visitStatus,
        violation: status.violation,
        visitDate: status.visitDate,
        notes: status.notes,
        visits: status.visits
    });

    if (!Array.isArray(status.visits)) {

        const shouldMigrateCurrentVisit =
            (status.visitStatus && status.visitStatus !== "pending") ||
            status.violation === true ||
            Boolean(status.notes) ||
            Boolean(status.visitDate);

        status.visits = shouldMigrateCurrentVisit
            ? [createVisitRecord({
                date: status.visitDate,
                visitStatus: status.visitStatus === "violation"
                    ? "visited"
                    : status.visitStatus,
                violation: status.visitStatus === "violation"
                    ? true
                    : status.violation,
                notes: status.notes
            })]
            : [];

    }

    status.visits = status.visits.map(visit => createVisitRecord(visit));

    if (status.visitStatus === "violation") {

        status.visitStatus = "visited";
        status.violation = true;

    }

    syncLatestVisitState(status);

    return originalStatus !== JSON.stringify({
        visitStatus: status.visitStatus,
        violation: status.violation,
        visitDate: status.visitDate,
        notes: status.notes,
        visits: status.visits
    });

}


// إنشاء حالة افتراضية لكل منشأة
function createFacilityStatus(license) {

    const existingStatus = facilityStatus[String(license)];

    if (existingStatus) {

        normalizeFacilityStatus(existingStatus);

        return;

    }

    facilityStatus[String(license)] = getDefaultFacilityStatus();

}


// إرجاع حالة منشأة
function getFacilityStatus(license) {

    return facilityStatus[String(license)];

}


function restoreDurableViolationActions() {

    if (typeof mergeViolationActionLedgerIntoFacilityStatus === "function") {

        mergeViolationActionLedgerIntoFacilityStatus();

    }

}


async function addVisit(license, visit) {

    if (typeof isCommitteeUser === "function" && !isCommitteeUser()) return;

    const requestedVisitDate = visit && visit.date
        ? String(visit.date).slice(0, 10)
        : getCurrentLocalDateValue();

    if (isFutureVisitDate(requestedVisitDate)) {

        throw new RangeError("Future visit dates are not allowed.");

    }

    const normalizedLicense = String(license);
    const visitRecord = createVisitRecord({
        ...visit,
        date: requestedVisitDate
    });
    const currentFacility = getFacilityStatus(normalizedLicense);
    const statusBefore = currentFacility ? currentFacility.visitStatus : "pending";

    console.info("[VisitSync] saving facility status", {
        facilityId: normalizedLicense,
        assignmentId: visitRecord.assignmentId,
        committeeId: visitRecord.committeeUsername,
        visitId: visitRecord.id,
        statusBefore,
        statusAfter: visitRecord.visitStatus
    });

    if (typeof invalidateEmployeePerformanceCache === "function") {

        invalidateEmployeePerformanceCache();

    }

    try {

        facilityStatus = await mutateCloudObject("facilityStatus", nextStatus => {

            const facility = nextStatus[normalizedLicense] || getDefaultFacilityStatus();

            normalizeFacilityStatus(facility);

            if (!facility.visits.some(existingVisit => {

                return String(existingVisit.id) === String(visitRecord.id);

            })) {

                facility.visits.push(visitRecord);

            }

            syncLatestVisitState(facility);
            nextStatus[normalizedLicense] = facility;

            return nextStatus;

        });
        restoreDurableViolationActions();

    } catch (error) {

        if (typeof invalidateEmployeePerformanceCache === "function") {

            invalidateEmployeePerformanceCache();

        }

        console.error("[VisitSync] facility status upsert failed", {
            facilityId: normalizedLicense,
            assignmentId: visitRecord.assignmentId,
            committeeId: visitRecord.committeeUsername,
            visitId: visitRecord.id,
            statusBefore,
            statusAfter: statusBefore,
            error
        });

        throw error;

    }

    console.info("[VisitSync] facility status saved", {
        facilityId: normalizedLicense,
        assignmentId: visitRecord.assignmentId,
        committeeId: visitRecord.committeeUsername,
        visitId: visitRecord.id,
        statusBefore,
        statusAfter: getFacilityStatus(normalizedLicense).visitStatus
    });

    if (typeof isAdminUser === "function" &&
        isAdminUser() &&
        typeof refreshEmployeePerformanceDashboard === "function") {

        refreshEmployeePerformanceDashboard();

    }

    return visitRecord;

}


async function rollbackVisitAfterAssignmentFailure(license, visitId) {

    const normalizedLicense = String(license);
    let removed = false;

    facilityStatus = await mutateCloudObject("facilityStatus", nextStatus => {

        const facility = nextStatus[normalizedLicense];

        if (!facility || !Array.isArray(facility.visits)) return nextStatus;

        const visits = facility.visits.filter(visit => {

            return String(visit.id) !== String(visitId);

        });

        removed = visits.length !== facility.visits.length;
        facility.visits = visits;
        syncLatestVisitState(facility);

        return nextStatus;

    });
    restoreDurableViolationActions();

    if (typeof invalidateEmployeePerformanceCache === "function") {

        invalidateEmployeePerformanceCache();

    }

    console.warn("[VisitSync] rolled back visit after assignment failure", {
        facilityId: normalizedLicense,
        visitId,
        removed,
        statusAfter: getFacilityStatus(normalizedLicense).visitStatus
    });

}


function getFacilityVisits(license) {

    const facility = getFacilityStatus(license);

    if (!facility || !Array.isArray(facility.visits)) return [];

    return [...facility.visits].sort((a, b) => {

        const dateCompare = new Date(b.date || 0) - new Date(a.date || 0);

        if (dateCompare !== 0) return dateCompare;

        return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);

    });

}


function getAnnualVisitCount(license, year = new Date().getFullYear()) {

    return getFacilityVisits(license).filter(visit => {

        if (!visit.date) return false;

        return new Date(visit.date).getFullYear() === year;

    }).length;

}


async function mutateFacilityRecord(license, mutation) {

    const normalizedLicense = String(license);

    facilityStatus = await mutateCloudObject("facilityStatus", nextStatus => {

        const facility = nextStatus[normalizedLicense];

        if (!facility) return nextStatus;

        normalizeFacilityStatus(facility);
        mutation(facility);

        return nextStatus;

    });
    restoreDurableViolationActions();

    if (typeof invalidateEmployeePerformanceCache === "function") {

        invalidateEmployeePerformanceCache();

    }

    return facilityStatus[normalizedLicense] || null;

}


async function clearFacilityVisits(license) {

    if (typeof isAdminUser === "function" && !isAdminUser()) return;

    return mutateFacilityRecord(license, facility => {

        facility.visits = [];
        syncLatestVisitState(facility);

    });

}


async function resetAllVisits() {

    if (typeof isAdminUser === "function" && !isAdminUser()) return;

    facilityStatus = await mutateCloudObject("facilityStatus", nextStatus => {

        Object.values(nextStatus).forEach(status => {

            normalizeFacilityStatus(status);
            status.visits = [];
            syncLatestVisitState(status);

        });

        return nextStatus;

    });

    if (typeof invalidateEmployeePerformanceCache === "function") {

        invalidateEmployeePerformanceCache();

    }

    return facilityStatus;

}


// تحديث حالة الزيارة
async function setVisitStatus(license, status) {

    if (typeof isViewerUser === "function" && isViewerUser()) return;

    if (!["pending", "visited", "partial"].includes(status)) return;

    return mutateFacilityRecord(license, facility => {

        const latestVisit = getLatestVisit(facility);

        if (latestVisit) {

            latestVisit.visitStatus = status;
            syncLatestVisitState(facility);

        } else {

            facility.visitStatus = status;

        }

    });

}


// تحديث المخالفة
async function setViolation(license, value) {

    if (typeof isViewerUser === "function" && isViewerUser()) return;

    return mutateFacilityRecord(license, facility => {

        const latestVisit = getLatestVisit(facility);

        if (latestVisit) {

            latestVisit.violation = value;
            syncLatestVisitState(facility);

        } else {

            facility.violation = value;

        }

    });

}


// إسناد لجنة
async function assignCommittee(license, committeeName) {

    if (typeof isViewerUser === "function" && isViewerUser()) return;

    return mutateFacilityRecord(license, facility => {

        facility.assigned = true;
        facility.committee = committeeName;

    });

}


// إضافة ملاحظات
async function setNotes(license, notes) {

    if (typeof isViewerUser === "function" && isViewerUser()) return;

    return mutateFacilityRecord(license, facility => {

        const latestVisit = getLatestVisit(facility);

        if (latestVisit) {

            latestVisit.notes = notes;
            syncLatestVisitState(facility);

        } else {

            facility.notes = notes;

        }

    });

}

const violationTypeOptions = ["مؤسسات", "مزاولين", "نيابة", "بلدية", "أخرى"];

function violationTypeFields(visit) {
    if (visit.result !== "violation" || !Array.isArray(visit.violationTypes)) return {};
    const violationTypes = violationTypeOptions.filter(type => visit.violationTypes.includes(type));
    if (!violationTypes.length) return {};
    const other = String(visit.violationTypeOther || "").trim();
    return violationTypes.includes("أخرى") && other
        ? { violationTypes, violationTypeOther: other }
        : { violationTypes };
}

// Called only for visits already identified as violations.
function countedViolationTypes(visit) {
    return violationTypeFields(visit).violationTypes || ["غير مصنفة"];
}

function summarizeViolationTypes(types) {
    const counts = Object.fromEntries([...violationTypeOptions, "غير مصنفة"].map(type => [type, 0]));
    for (const type of types) counts[type]++;
    return counts;
}

function violationTypeLabel(visit) {
    const fields = violationTypeFields(visit);
    return fields.violationTypes?.map(type => type === "أخرى" && fields.violationTypeOther
        ? "أخرى: " + fields.violationTypeOther : type).join("، ") || "";
}

function validateViolationTypes(visit) {
    if (visit.result !== "violation") return "";
    const fields = violationTypeFields(visit);
    if (!fields.violationTypes) return "حدّد نوع المخالفة قبل الحفظ.";
    if (fields.violationTypes.includes("أخرى") && !fields.violationTypeOther) {
        return "اكتب نوع المخالفة في خانة أخرى.";
    }
    return "";
}

function setupViolationTypes(result, group, visit = {}) {
    if (!result || !group) return;
    group.innerHTML = `
        <fieldset class="border rounded p-3 mb-2">
            <legend class="float-none w-auto fs-6 px-1">نوع المخالفة</legend>
            <p class="small text-muted mb-2">كل نوع تحدده يُحسب مخالفة مستقلة في الزيارة نفسها.</p>
            <div class="d-flex flex-wrap gap-2">
                ${violationTypeOptions.map(type => `
                    <label class="border rounded px-2 py-2 d-flex gap-2 align-items-center">
                        <input class="form-check-input m-0" type="checkbox" value="${type}">${type}
                    </label>`).join("")}
            </div>
            <input type="text" class="form-control mt-2" maxlength="150"
                   aria-label="نوع المخالفة الأخرى" placeholder="اكتب نوع المخالفة الأخرى">
        </fieldset>`;
    const other = group.querySelector('input[type="text"]');
    const boxes = [...group.querySelectorAll('input[type="checkbox"]')];
    const fields = violationTypeFields(visit);
    boxes.forEach(box => { box.checked = Boolean(fields.violationTypes?.includes(box.value)); });
    other.value = fields.violationTypeOther || "";
    const update = () => {
        group.hidden = result.value !== "violation";
        if (group.hidden) boxes.forEach(box => { box.checked = false; });
        other.hidden = !boxes.some(box => box.value === "أخرى" && box.checked);
        if (other.hidden) other.value = "";
    };
    result.onchange = update;
    group.onchange = update;
    update();
}

function readViolationTypes(group, result) {
    if (result !== "violation" || !group) return {};
    return violationTypeFields({
        result,
        violationTypes: [...group.querySelectorAll("input:checked")].map(box => box.value),
        violationTypeOther: group.querySelector('input[type="text"]').value
    });
}

function visitResultSnapshot(visit) {
    return {
        result: visit.violation || visit.result === "violation" ? "violation" : "no_violation",
        ...violationTypeFields(visit),
        notes: String(visit.notes || ""),
        transactionNumber: String(visit.transactionNumber || "").trim()
    };
}

function visitEditVersion(visit) {
    return JSON.stringify([visit.id, visit.date, visit.assignmentId || null,
        visit.visitCycleId || null, visit.committeeUsername || "", visitResultSnapshot(visit),
        visit.resultRevisions?.length || 0]);
}

async function reviseInspectionResult(license, id, expectedVersion, input) {
    if (!isAdminUser()) throw new Error("هذا الإجراء لمدير النظام فقط.");
    const reason = String(input.reason || "").trim();
    if (!reason) throw new Error("اكتب سبب التعديل.");
    if (!["violation", "no_violation"].includes(input.result)) throw new Error("نتيجة غير صالحة.");
    const actor = currentUser.username;
    const at = new Date().toISOString();
    const after = visitResultSnapshot({
        result: input.result, ...violationTypeFields(input),
        notes: input.notes, transactionNumber: input.transactionNumber
    });
    facilityStatus = await mutateCloudObject("facilityStatus", async next => {
        const remoteUser = (await peekCloudObjectStrict("users"))[actor];
        if (remoteUser?.role !== "admin" || !remoteUser.active) throw new Error("لا تتوفر صلاحية المدير.");
        if (!isAdminUser() || currentUser.username !== actor) throw new Error("تغيّرت جلسة المستخدم.");
        const facility = next[String(license)];
        const matches = facility?.visits?.filter(v => v.id && String(v.id) === String(id)) || [];
        const visit = matches[0];
        if (matches.length !== 1 || visit.visitStatus !== "visited" || visit.result === "incomplete" ||
            visitEditVersion(visit) !== expectedVersion) {
            throw new Error("تغيّر سجل الزيارة أو تعذّر تحديده. حدّث الصفحة ثم راجعه.");
        }
        const before = visitResultSnapshot(visit);
        const unclassified = before.result === "violation" && !before.violationTypes && !after.violationTypes;
        const error = validateViolationTypes(after);
        if (error && !unclassified) throw new Error(error);
        if (JSON.stringify(before) === JSON.stringify(after)) throw new Error("لم تتغير بيانات الزيارة.");
        visit.resultRevisions = [...(visit.resultRevisions || []), { before, after, actor, at, reason }];
        delete visit.violationTypes;
        delete visit.violationTypeOther;
        Object.assign(visit, after, { violation: after.result === "violation" });
        if (getLatestVisit(facility) === visit) syncLatestVisitState(facility);
        return next;
    });
    restoreDurableViolationActions();
    if (typeof invalidateEmployeePerformanceCache === "function") invalidateEmployeePerformanceCache();
}
