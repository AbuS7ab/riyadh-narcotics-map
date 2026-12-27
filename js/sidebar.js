// ========================================
// Facility Details
// ========================================

let committeeAssignedListFilter = "all";
let adminAssignedListFilter = "all";


function getCommitteeAssignedDisplayStatus(facility) {

    const assignment = getFacilityAssignment(facility.license);

    if (assignment && assignment.status === "completed") return "completed";
    if (assignment && assignment.status === "in_progress") return "in_progress";

    return "pending";

}


function getCurrentAssignmentVisitStatusDisplay(facility) {

    const displayStatus = getCommitteeAssignedDisplayStatus(facility);

    if (displayStatus === "completed") {

        return {
            text: "🟢 تمت زيارة الإسناد",
            badge: "success"
        };

    }

    if (displayStatus === "in_progress") {

        return {
            text: "🟠 لم تستكمل زيارة الإسناد",
            badge: "warning"
        };

    }

    return {
        text: "🟡 قيد الانتظار",
        badge: "secondary"
    };

}


function sortCommitteeAssignedFacilities(facilities) {

    const orderedAssignments = getActiveAssignmentsForCommittee(currentUser.username)
        .map((assignment, sourceIndex) => ({ assignment, sourceIndex }))
        .sort((first, second) => {

            const dateDifference =
                new Date(first.assignment.assignedAt || 0) -
                new Date(second.assignment.assignedAt || 0);

            if (dateDifference !== 0) return dateDifference;

            if (first.assignment.smartBatchId &&
                first.assignment.smartBatchId === second.assignment.smartBatchId) {

                const sequenceDifference =
                    Number(first.assignment.smartSequence || 0) -
                    Number(second.assignment.smartSequence || 0);

                if (sequenceDifference !== 0) return sequenceDifference;

            }

            return first.sourceIndex - second.sourceIndex;

        });
    const assignmentOrder = new Map(
        orderedAssignments.map(({ assignment }, index) => {

            return [String(assignment.facilityLicense), index];

        })
    );
    const sourceOrder = new Map(facilities.map((facility, index) => [String(facility.license), index]));
    const statusOrder = { pending: 0, in_progress: 1, completed: 2 };

    return [...facilities].sort((first, second) => {

        const statusDifference =
            statusOrder[getCommitteeAssignedDisplayStatus(first)] -
            statusOrder[getCommitteeAssignedDisplayStatus(second)];

        if (statusDifference !== 0) return statusDifference;

        const firstOrder = assignmentOrder.has(String(first.license))
            ? assignmentOrder.get(String(first.license))
            : sourceOrder.get(String(first.license));
        const secondOrder = assignmentOrder.has(String(second.license))
            ? assignmentOrder.get(String(second.license))
            : sourceOrder.get(String(second.license));

        return firstOrder - secondOrder;

    });

}


function sortAdminAssignedFacilities(committeeUsername, facilities) {

    const assignmentOrder = new Map(
        getActiveAssignmentsForCommittee(committeeUsername)
            .map((assignment, sourceIndex) => ({ assignment, sourceIndex }))
            .sort((first, second) => {

                const dateDifference =
                    new Date(first.assignment.assignedAt || 0) -
                    new Date(second.assignment.assignedAt || 0);

                if (dateDifference !== 0) return dateDifference;

                if (first.assignment.smartBatchId &&
                    first.assignment.smartBatchId === second.assignment.smartBatchId) {

                    const sequenceDifference =
                        Number(first.assignment.smartSequence || 0) -
                        Number(second.assignment.smartSequence || 0);

                    if (sequenceDifference !== 0) return sequenceDifference;

                }

                return first.sourceIndex - second.sourceIndex;

            })
            .map(({ assignment }, index) => [String(assignment.facilityLicense), index])
    );
    const sourceOrder = new Map(
        facilities.map((facility, index) => [String(facility.license), index])
    );
    const statusOrder = { pending: 0, in_progress: 1, completed: 2 };

    return [...facilities].sort((first, second) => {

        const statusDifference =
            statusOrder[getCommitteeAssignedDisplayStatus(first)] -
            statusOrder[getCommitteeAssignedDisplayStatus(second)];

        if (statusDifference !== 0) return statusDifference;

        const firstLicense = String(first.license);
        const secondLicense = String(second.license);
        const firstOrder = assignmentOrder.has(firstLicense)
            ? assignmentOrder.get(firstLicense)
            : sourceOrder.get(firstLicense);
        const secondOrder = assignmentOrder.has(secondLicense)
            ? assignmentOrder.get(secondLicense)
            : sourceOrder.get(secondLicense);

        return firstOrder - secondOrder;

    });

}


function getCommitteeFacilityListSummary(committeeUsername, facilities) {

    const currentBatchCounts = facilities.reduce((result, facility) => {

        result[getCommitteeAssignedDisplayStatus(facility)] += 1;

        return result;

    }, { pending: 0, in_progress: 0, completed: 0 });
    const kpis = getCommitteeKpis(committeeUsername);

    return {
        assignedCount: kpis.assignedCount,
        remainingCount: kpis.remainingCount,
        completedCount: kpis.completedCount,
        completionRate: kpis.completionRate,
        currentBatchCounts
    };

}


function getCompletedFacilitiesForCommittee(committeeUsername, facilities) {

    const activeAssignments = getActiveAssignmentsForCommittee(committeeUsername);
    const completedLicenses = activeAssignments.length === 0
        ? getCommitteeHistoricalFacilitySummary(
            committeeUsername,
            activeAssignments,
            facilities
        ).completedLicenses
        : new Set(
            activeAssignments
                .filter(assignment => {

                    return Boolean(getAssignmentCompletionTime(assignment));

                })
                .map(assignment => String(assignment.facilityLicense))
        );

    return facilities.filter(facility => {

        return completedLicenses.has(String(facility.license));

    });

}

function showDashboardNeutralState() {

    const details = document.querySelector(".card-body");

    details.innerHTML = `
        <div class="text-muted">
            اختر منشأة من الخريطة أو استخدم الفلاتر لعرض النتائج.
        </div>
    `;

}


function showFacilityList(facilities, options = {}) {

    const details = document.querySelector(".card-body");
    const isCommitteeAssignedView = Boolean(
        options.committeeAssignedView && isCommitteeUser()
    );
    const sortedFacilities = isCommitteeAssignedView
        ? sortCommitteeAssignedFacilities(facilities)
        : [...facilities];
    const counts = isCommitteeAssignedView
        ? sortedFacilities.reduce((result, facility) => {

            result[getCommitteeAssignedDisplayStatus(facility)] += 1;

            return result;

        }, { pending: 0, in_progress: 0, completed: 0 })
        : null;
    const visibleFacilities = isCommitteeAssignedView && committeeAssignedListFilter !== "all"
        ? sortedFacilities.filter(facility => {

            return getCommitteeAssignedDisplayStatus(facility) === committeeAssignedListFilter;

        })
        : sortedFacilities;

    if (options.fitBounds !== false && typeof fitFacilityBounds === "function") {

        fitFacilityBounds(visibleFacilities);

    }

    details.innerHTML = `
        ${isCommitteeAssignedView ? `
            <div class="assigned-list-filters" role="group" aria-label="تصفية المنشآت المسندة">
                <button type="button" data-assigned-list-filter="all"
                        class="btn btn-sm ${committeeAssignedListFilter === "all" ? "btn-primary" : "btn-outline-primary"}">
                    الكل (${sortedFacilities.length})
                </button>
                <button type="button" data-assigned-list-filter="pending"
                        class="btn btn-sm ${committeeAssignedListFilter === "pending" ? "btn-primary" : "btn-outline-primary"}">
                    قيد الانتظار (${counts.pending})
                </button>
                <button type="button" data-assigned-list-filter="completed"
                        class="btn btn-sm ${committeeAssignedListFilter === "completed" ? "btn-primary" : "btn-outline-primary"}">
                    تمت الزيارة (${counts.completed})
                </button>
            </div>
        ` : ""}
        <div id="facilityDrilldownList" class="list-group">
            <div class="list-group-item active">
                تم العثور على ${visibleFacilities.length} نتيجة
            </div>
        </div>
    `;

    if (isCommitteeAssignedView) {

        details.querySelectorAll("[data-assigned-list-filter]").forEach(button => {

            button.addEventListener("click", () => {

                committeeAssignedListFilter = button.dataset.assignedListFilter;
                showFacilityList(facilities, {
                    ...options,
                    fitBounds: false
                });

            });

        });

    }

    const list = document.getElementById("facilityDrilldownList");

    if (visibleFacilities.length === 0) {

        list.innerHTML += `
            <div class="list-group-item text-muted">
                لا توجد نتائج
            </div>
        `;

        return;

    }

    visibleFacilities.forEach(facility => {

        const state = getFacilityStatus(facility.license);
        const displayLicense = getFacilityDisplayLicense(facility);
        const item = document.createElement("button");

        let statusText = "قيد الانتظار";
        let statusBadge = "secondary";

        if (isCommitteeAssignedView) {

            const assignmentDisplay = getCurrentAssignmentVisitStatusDisplay(facility);

            statusText = assignmentDisplay.text;
            statusBadge = assignmentDisplay.badge;

        } else if (state.visitStatus === "visited") {

            statusText = "تمت الزيارة";
            statusBadge = "success";

        } else if (state.visitStatus === "partial") {

            statusText = "لم تستكمل الزيارة";
            statusBadge = "warning";

        }

        item.className = "list-group-item list-group-item-action";
        item.innerHTML = `
            <div class="fw-bold">${facility.name}</div>
            <div class="text-muted small">📄 رقم الترخيص: ${displayLicense}</div>
            <div class="text-muted small">📍 الحي: ${facility.district}</div>
            <div class="text-muted small">🏥 النوع: ${facility.type}</div>
            <div class="mt-2">
                <span class="badge bg-${statusBadge}">${statusText}</span>
                ${state.violation
                    ? '<span class="badge bg-danger">يوجد مخالفة</span>'
                    : ''}
            </div>
        `;

        item.addEventListener("click", () => {

            goToFacility(facility);

        });

        list.appendChild(item);

    });

}


function showCommitteeFacilityList(committee, facilities) {

    if (!isAdminUser() && !isViewerUser()) return;

    const canManageAssignments = isAdminUser();

    const assignedFacilities = facilities.filter(facility => {

        const assignment = getFacilityAssignment(facility.license);

        return isActiveAssignment(assignment) &&
            assignment.committeeUsername === committee.username;

    });

    const sortedFacilities = sortAdminAssignedFacilities(
        committee.username,
        assignedFacilities
    );
    const completedFacilities = sortAdminAssignedFacilities(
        committee.username,
        getCompletedFacilitiesForCommittee(committee.username, allFacilities)
    );
    const summary = getCommitteeFacilityListSummary(
        committee.username,
        sortedFacilities
    );
    const remainingCount = summary.remainingCount;
    const visibleFacilities = adminAssignedListFilter === "completed"
        ? completedFacilities
        : sortedFacilities.filter(facility => {

            if (adminAssignedListFilter === "all") return true;

            return getCommitteeAssignedDisplayStatus(facility) !== "completed";

        });

    if (typeof fitFacilityBounds === "function") {

        fitFacilityBounds(visibleFacilities);

    }

    const details = document.querySelector(".card-body");

    details.innerHTML = `
        <div class="admin-assigned-summary" role="group" aria-label="تصفية منشآت اللجنة">
            <button type="button" data-admin-assigned-list-filter="all"
                    class="admin-assigned-summary-card ${adminAssignedListFilter === "all" ? "active" : ""}"
                    aria-pressed="${adminAssignedListFilter === "all"}">
                <span>إجمالي المنشآت المسندة</span>
                <strong>${summary.assignedCount}</strong>
            </button>
            <button type="button" data-admin-assigned-list-filter="remaining"
                    class="admin-assigned-summary-card ${adminAssignedListFilter === "remaining" ? "active" : ""}"
                    aria-pressed="${adminAssignedListFilter === "remaining"}">
                <span>عدد المتبقي</span>
                <strong>${remainingCount}</strong>
            </button>
            <button type="button" data-admin-assigned-list-filter="completed"
                    class="admin-assigned-summary-card ${adminAssignedListFilter === "completed" ? "active" : ""}"
                    aria-pressed="${adminAssignedListFilter === "completed"}">
                <span>عدد المكتمل</span>
                <strong>${summary.completedCount}</strong>
            </button>
        </div>
        ${canManageAssignments ? `
            <div class="d-flex align-items-center justify-content-between gap-2 mb-2">
                <label class="form-check mb-0">
                    <input id="selectAllCommitteeFacilities"
                           class="form-check-input"
                           type="checkbox">
                    <span class="form-check-label">تحديد الكل</span>
                </label>
                <button id="cancelSelectedAssignments"
                        class="btn btn-outline-danger btn-sm"
                        type="button"
                        disabled>
                    إلغاء إسناد المحدد (0)
                </button>
            </div>
        ` : ""}
        <div id="committeeFacilityList"
             class="list-group"
             data-committee-username="${escapeHtml(committee.username)}">
            <div class="list-group-item active">
                ${escapeHtml(committee.committeeName)} — ${visibleFacilities.length} منشأة معروضة
            </div>
        </div>
    `;

    details.querySelectorAll("[data-admin-assigned-list-filter]").forEach(button => {

        button.addEventListener("click", () => {

            adminAssignedListFilter = button.dataset.adminAssignedListFilter;
            showCommitteeFacilityList(committee, facilities);

        });

    });

    const list = document.getElementById("committeeFacilityList");
    const selectAll = document.getElementById("selectAllCommitteeFacilities");
    const cancelSelected = document.getElementById("cancelSelectedAssignments");

    if (visibleFacilities.length === 0) {

        list.innerHTML += `
            <div class="list-group-item text-muted">
                لا توجد منشآت مسندة لهذه اللجنة.
            </div>
        `;

        return;

    }

    const updateBulkCancelState = () => {

        const checkboxes = [...list.querySelectorAll(".committee-facility-checkbox")];
        const selectedCount = checkboxes.filter(checkbox => checkbox.checked).length;

        cancelSelected.disabled = selectedCount === 0;
        cancelSelected.textContent = `إلغاء إسناد المحدد (${selectedCount})`;
        selectAll.checked = checkboxes.length > 0 &&
            selectedCount === checkboxes.length;
        selectAll.indeterminate = selectedCount > 0 &&
            selectedCount < checkboxes.length;

    };

    visibleFacilities.forEach(facility => {

        const state = getFacilityStatus(facility.license);
        const displayLicense = getFacilityDisplayLicense(facility);
        const visitDisplay = adminAssignedListFilter === "completed"
            ? getVisitStatusDisplay(state)
            : getCurrentAssignmentVisitStatusDisplay(facility);
        const displayStatus = getCommitteeAssignedDisplayStatus(facility);
        const item = document.createElement("div");

        item.className = `list-group-item assigned-facility-card status-${displayStatus}`;
        item.innerHTML = `
            <div class="d-flex align-items-start gap-2">
                ${canManageAssignments ? `
                    <input class="form-check-input committee-facility-checkbox mt-1"
                           type="checkbox"
                           value="${escapeHtml(facility.license)}"
                           aria-label="تحديد ${escapeHtml(facility.name)}">
                ` : ""}
                <button class="btn btn-link text-start p-0 flex-grow-1 facility-drilldown-button"
                        type="button">
                    <div class="fw-bold">${escapeHtml(facility.name)}</div>
                    <div class="text-muted small">📄 رقم الترخيص: ${escapeHtml(displayLicense)}</div>
                    <div class="text-muted small">📍 الحي: ${escapeHtml(facility.district)}</div>
                    <div class="text-muted small">🏥 النوع: ${escapeHtml(facility.type)}</div>
                    <div class="mt-2">
                        <span class="badge bg-${visitDisplay.badge}">${visitDisplay.text}</span>
                        ${state.violation
                            ? '<span class="badge bg-danger">يوجد مخالفة</span>'
                            : ''}
                    </div>
                </button>
            </div>
        `;

        item.querySelector(".facility-drilldown-button").addEventListener("click", () => {

            goToFacility(facility);

        });

        if (canManageAssignments) {

            item.querySelector(".committee-facility-checkbox")
                .addEventListener("change", updateBulkCancelState);

        }

        list.appendChild(item);

    });

    if (!canManageAssignments) return;

    selectAll.addEventListener("change", () => {

        list.querySelectorAll(".committee-facility-checkbox").forEach(checkbox => {

            checkbox.checked = selectAll.checked;

        });

        updateBulkCancelState();

    });

    cancelSelected.addEventListener("click", async () => {

        const selectedLicenses = [...list.querySelectorAll(
            ".committee-facility-checkbox:checked"
        )].map(checkbox => checkbox.value);

        if (selectedLicenses.length === 0) return;

        const confirmed = window.confirm(
            `سيتم إلغاء إسناد ${selectedLicenses.length} منشآت وإعادتها إلى قائمة غير المسندة. هل تريد المتابعة؟`
        );

        if (!confirmed) return;

        cancelSelected.disabled = true;

        try {

            await cancelAssignmentsForCommittee(
                committee.username,
                selectedLicenses
            );

        } catch (error) {

            window.alert("تعذر إلغاء الإسناد بسبب مشكلة مزامنة. لم تُعرض العملية كناجحة.");
            cancelSelected.disabled = false;

        }

    });

    updateBulkCancelState();

}


function getVisitStatusDisplay(state) {

    if (state.visitStatus === "visited") {

        return {
            text: state.violation
                ? "🔴 تمت الزيارة - يوجد مخالفة"
                : "🟢 تمت الزيارة - لا توجد ملاحظات",
            badge: state.violation ? "danger" : "success"
        };

    }

    if (state.visitStatus === "partial") {

        return {
            text: "🟠 لم تستكمل الزيارة",
            badge: "warning"
        };

    }

    return {
        text: "🟡 قيد الانتظار",
        badge: "secondary"
    };

}


function getVisitTypeLabel(visitType) {

    return visitType === "reactive" ? "تفاعلي" : "دوري";

}


function getVisitResultLabel(visit) {

    if (visit.result === "violation" || visit.violation) return "توجد مخالفة";

    if (visit.result === "incomplete" || visit.visitStatus === "partial") {

        return "لم تكتمل";

    }

    return "لا توجد مخالفة";

}


function getAssignmentSnapshot(assignment) {

    if (!assignment) {

        return {
            committeeName: "",
            leader: "",
            members: [],
            leaderId: "",
            memberIds: []
        };

    }

    if (assignment.teamSnapshot) {

        return {
            committeeName: assignment.teamSnapshot.committeeName || "",
            leader: assignment.teamSnapshot.leader || "",
            members: Array.isArray(assignment.teamSnapshot.members)
                ? assignment.teamSnapshot.members
                : [],
            leaderId: assignment.teamSnapshot.leaderId || "",
            memberIds: Array.isArray(assignment.teamSnapshot.memberIds)
                ? assignment.teamSnapshot.memberIds
                : []
        };

    }

    const committee = typeof users !== "undefined"
        ? users[assignment.committeeUsername]
        : null;
    const team = committee && typeof normalizeTeam === "function"
        ? normalizeTeam(committee.team)
        : { leader: "", members: [] };

    return {
        committeeName: committee
            ? committee.committeeName || committee.displayName || committee.username
            : assignment.committeeUsername || "",
        leader: team.leader,
        members: team.members,
        leaderId: committee && committee.leaderId || "",
        memberIds: committee && Array.isArray(committee.memberIds)
            ? committee.memberIds
            : []
    };

}


function renderAssignmentVisitContext(assignment) {

    if (!assignment) return "";

    const snapshot = getAssignmentSnapshot(assignment);
    const committeeName = snapshot.committeeName || assignment.committeeUsername || "";

    return `
        <div class="visit-context border rounded p-2 mb-3">
            ${committeeName
                ? `<div><strong>اللجنة:</strong> ${escapeHtml(committeeName)}</div>`
                : ""}
            <div><strong>نوع الزيارة:</strong> ${getVisitTypeLabel(assignment.visitType)}</div>
            <div><strong>سبب الزيارة:</strong> ${escapeHtml(assignment.visitReason || "الخطة الدورية")}</div>
            ${assignment.visitCycleNumber
                ? `<div><strong>الدورة:</strong> ${escapeHtml(assignment.visitCycleNumber)}</div>`
                : ""}
        </div>
    `;

}


function renderVisitHistory(visits, facilityLicense = "") {

    if (visits.length === 0) {

        return `
            <div class="text-muted small">
                لا يوجد سجل زيارات حتى الآن.
            </div>
        `;

    }

    return visits.map((visit, index) => {

        const display = getVisitStatusDisplay(visit);
        const committeeName = visit.committeeName || "";

        return `
            <div class="border rounded p-2 mb-2">
                <div class="d-flex justify-content-between gap-2">
                    <span class="badge bg-${display.badge}">
                        ${getVisitResultLabel(visit)}
                    </span>
                    <span class="text-muted small">${visit.date || ""}</span>
                </div>
                ${committeeName
                    ? `<div class="small mt-2"><strong>اللجنة:</strong> ${escapeHtml(committeeName)}</div>`
                    : ""}
                <div class="small"><strong>نوع الزيارة:</strong> ${getVisitTypeLabel(visit.visitType)}</div>
                <div class="small"><strong>سبب الزيارة:</strong> ${escapeHtml(visit.visitReason || "الخطة الدورية")}</div>
                ${visit.visitCycleNumber
                    ? `<div class="small"><strong>الدورة:</strong> ${escapeHtml(visit.visitCycleNumber)}</div>`
                    : ""}
                ${violationTypeLabel(visit)
                    ? `<div class="small mt-2"><strong>نوع المخالفة:</strong> ${escapeHtml(violationTypeLabel(visit))}</div>`
                    : ""}
                ${visit.incompleteReason
                    ? `<div class="small"><strong>سبب عدم الاكتمال:</strong> ${escapeHtml(visit.incompleteReason)}</div>`
                    : ""}
                ${visit.transactionNumber
                    ? `<div class="small"><strong>رقم المعاملة:</strong> ${escapeHtml(visit.transactionNumber)}</div>`
                    : ""}
                ${visit.notes
                    ? `<div class="small mt-2"><strong>الملاحظات:</strong> ${escapeHtml(visit.notes)}</div>`
                    : ''}
                ${renderInspectionEditor(visit, index)}
                ${typeof renderViolationActionTimeline === "function"
                    ? renderViolationActionTimeline(visit, facilityLicense)
                    : ""}
            </div>
        `;

    }).join("");

}


function renderAssignmentControl(facility) {

    if (!isAdminUser()) return "";

    const storedAssignment = getFacilityAssignment(facility.license);
    const assignment = isRetainedAssignment(storedAssignment)
        ? storedAssignment
        : null;
    const committeeOptions = getCommitteeUsers().map(user => `
        <option value="${user.username}"
                ${assignment && assignment.committeeUsername === user.username ? "selected" : ""}>
            ${user.displayName} (${user.username})
        </option>
    `).join("");

    return `
        <hr>

        <h6 class="mb-3">إسناد المنشأة</h6>

        <label for="facilityCommittee" class="form-label">اللجنة</label>
        <select id="facilityCommittee" class="form-select mb-3">
            <option value="">اختر اللجنة</option>
            ${committeeOptions}
        </select>

        <label for="assignmentStatus" class="form-label">حالة الإسناد</label>
        <select id="assignmentStatus" class="form-select mb-3">
            <option value="assigned"
                    ${!assignment || assignment.status === "assigned" ? "selected" : ""}>
                مسندة
            </option>
            <option value="completed"
                    ${assignment && assignment.status === "completed" ? "selected" : ""}>
                مكتملة
            </option>
            <option value="in_progress"
                    ${assignment && assignment.status === "in_progress" ? "selected" : ""}>
                قيد التنفيذ
            </option>
            <option value="cancelled"
                    ${assignment && assignment.status === "cancelled" ? "selected" : ""}>
                ملغاة
            </option>
        </select>

        <button id="saveAssignment" class="btn btn-outline-success w-100">
            حفظ الإسناد
        </button>

        ${assignment
            ? `<div class="text-muted small mt-2">
                مسندة حالياً إلى ${assignment.committeeUsername}
            </div>`
            : ""}
    `;

}


function renderCustomFacilityActions(facility) {

    if (!isAdminUser()) return "";

    return `
        <div class="d-flex gap-2 mt-3">
            <button id="editCustomFacility"
                    class="btn btn-outline-primary ${facility.isCustom ? "w-50" : "w-100"}"
                    type="button">
                تعديل المنشأة
            </button>
            ${facility.isCustom ? `
            <button id="deleteCustomFacility"
                    class="btn btn-outline-danger w-50"
                    type="button">
                حذف المنشأة
            </button>
            ` : ""}
        </div>
    `;

}


function showFacilityDetails(facility) {

    const details = document.querySelector(".card-body");

    const state = getFacilityStatus(facility.license);
    const visits = getFacilityVisits(facility.license);
    const annualVisitCount = getAnnualVisitCount(facility.license);
    const storedAssignment = getFacilityAssignment(facility.license);
    const assignment = isRetainedAssignment(storedAssignment)
        ? storedAssignment
        : null;
    const canRecordVisit = Boolean(
        isCommitteeUser() &&
        isActiveAssignment(storedAssignment) &&
        storedAssignment.committeeUsername === currentUser.username
    );
    const canStartReactiveVisit = Boolean(
        isCommitteeUser() &&
        !isActiveAssignment(storedAssignment) &&
        isFacilityEligibleForAssignment(facility)
    );
    const canOpenVisitForm = canRecordVisit || canStartReactiveVisit;
    const adminCommitteeUsername = isAdminUser() &&
        selectedCommitteeUsername &&
        users[selectedCommitteeUsername]
        ? selectedCommitteeUsername
        : null;
    const canReturnToAssignedFacilities = Boolean(
        isCommitteeUser() || adminCommitteeUsername
    );

    const statusDisplay = getVisitStatusDisplay(state);
    const displayLicense = getFacilityDisplayLicense(facility);

    details.innerHTML = `

        <h5 class="mb-3">${facility.name}</h5>

        <p><strong>🏢 النوع:</strong> ${facility.type}</p>

        <p><strong>📍 الحي:</strong> ${facility.district}</p>

        <p><strong>🛣️ الشارع:</strong> ${facility.street}</p>

        <p><strong>📄 الترخيص:</strong> ${displayLicense}</p>

        <hr>

        <p>
            <strong>📌 الحالة:</strong>
            <span class="badge bg-${statusDisplay.badge}">
                ${statusDisplay.text}
            </span>
        </p>

        <p><strong>📅 زيارات السنة:</strong> ${annualVisitCount} / 4</p>

        <a
            href="${facility.google_maps}"
            target="_blank"
            class="btn btn-success w-100 mt-3">

            فتح في Google Maps

        </a>

        ${renderCustomFacilityActions(facility)}

        ${renderAssignmentControl(facility)}

        ${canReturnToAssignedFacilities ? `
            <button id="backToAssignedFacilities"
                    class="btn btn-outline-secondary w-100 mt-3">
                العودة إلى المنشآت المسندة
            </button>
        ` : ""}

        ${isCommitteeUser() ? renderAssignmentVisitContext(assignment) : ""}

        <hr>

        ${canOpenVisitForm ? `
        <button id="newVisit" class="btn btn-outline-success w-100 mb-3 committee-only">
            ${canRecordVisit ? "+ زيارة جديدة" : "+ تسجيل زيارة تفاعلية"}
        </button>

        <div id="visitForm" class="d-none committee-only">
            <h6 class="mb-3">نتيجة الزيارة</h6>

            ${canStartReactiveVisit ? `
            <div class="alert alert-info border mb-3">
                <div><strong>نوع الزيارة:</strong> تفاعلية</div>
                <label for="committeeReactiveReason" class="form-label mt-2 mb-1">
                    سبب الزيارة
                </label>
                <select id="committeeReactiveReason" class="form-select">
                    <option value="شكوى" selected>شكوى</option>
                    <option value="بلاغ">بلاغ</option>
                    <option value="تحقق">تحقق</option>
                </select>
                <div class="form-text">
                    لا يمكن للجنة إنشاء زيارة دورية من هذا المسار.
                </div>
            </div>
            ` : ""}

            <label for="visitDate" class="form-label">تاريخ الزيارة</label>
            <input id="visitDate" class="form-control mb-3" type="date">

            <label for="visitResult" class="form-label">نتيجة الزيارة</label>
            <select id="visitResult" class="form-select mb-3">
                <option value="no_violation">لا توجد مخالفة</option>
                <option value="violation">توجد مخالفة</option>
                <option value="incomplete">لم تكتمل</option>
            </select>

            <div id="visitViolationTypes" hidden></div>
            <div id="incompleteReasonGroup" class="mb-3 d-none">
                <label for="incompleteReason" class="form-label">سبب عدم اكتمال الزيارة</label>
                <select id="incompleteReason" class="form-select">
                    <option value="">اختر السبب</option>
                    <option value="المنشأة مغلقة">المنشأة مغلقة</option>
                    <option value="المسؤول غير موجود">المسؤول غير موجود</option>
                    <option value="تعذر الوصول">تعذر الوصول</option>
                    <option value="أخرى">أخرى</option>
                </select>
            </div>

            <label for="visitTransactionNumber" class="form-label">رقم المعاملة</label>
            <input id="visitTransactionNumber" class="form-control mb-3"
                   type="text" autocomplete="off">

            <label for="visitNotes" class="form-label">ملاحظات</label>
            <textarea id="visitNotes" class="form-control mb-3" rows="3"></textarea>

            <div id="visitSaveMessage" class="small d-none mb-2"></div>

            <button id="saveVisit" class="btn btn-primary w-100">
                حفظ
            </button>
        </div>
        ` : isCommitteeUser() ? `
            <div class="alert alert-light border small">
                هذه المنشأة مسندة إلى لجنة أخرى، ولا يمكن إضافة زيارة جديدة من هذا الحساب.
            </div>
        ` : ""}

        <hr>

        <h6 class="mb-3">السجل الرقابي</h6>

        ${renderVisitHistory(visits, facility.license)}

    `;

    bindInspectionEditors(details, facility, visits);
    const newVisit = document.getElementById("newVisit");
    const visitForm = document.getElementById("visitForm");
    const visitDate = document.getElementById("visitDate");
    const visitResult = document.getElementById("visitResult");
    const incompleteReasonGroup = document.getElementById("incompleteReasonGroup");
    const incompleteReason = document.getElementById("incompleteReason");
    const visitTransactionNumber = document.getElementById("visitTransactionNumber");
    const visitNotes = document.getElementById("visitNotes");
    const visitSaveMessage = document.getElementById("visitSaveMessage");
    const saveVisit = document.getElementById("saveVisit");
    const saveAssignment = document.getElementById("saveAssignment");
    const editCustomFacilityButton = document.getElementById("editCustomFacility");
    const deleteCustomFacilityButton = document.getElementById("deleteCustomFacility");
    const backToAssignedFacilities =
        document.getElementById("backToAssignedFacilities");

    if (visitDate) {

        const today = getCurrentLocalDateValue();

        visitDate.value = today;
        visitDate.max = today;

    }

    const typeGroup = document.getElementById("visitViolationTypes");
    setupViolationTypes(visitResult, typeGroup);

    const toggleIncompleteReason = () => {

        if (!incompleteReasonGroup || !visitResult) return;

        incompleteReasonGroup.classList.toggle(
            "d-none",
            visitResult.value !== "incomplete"
        );

    };

    if (visitResult) {

        visitResult.addEventListener("change", toggleIncompleteReason);
        toggleIncompleteReason();

    }

    if (newVisit && visitForm) newVisit.addEventListener("click", function () {

        visitForm.classList.toggle("d-none");

    });

    if (backToAssignedFacilities) {

        backToAssignedFacilities.addEventListener("click", function () {

            if (adminCommitteeUsername) {

                showCommitteeFacilityList(
                    users[adminCommitteeUsername],
                    getFacilitiesForCurrentAssignmentCycle(
                        adminCommitteeUsername,
                        allFacilities
                    )
                );

                return;

            }

            showFacilityList(
                getAssignedFacilitiesForCurrentUser(allFacilities),
                { committeeAssignedView: true }
            );

        });

    }

    if (saveAssignment) {

        saveAssignment.addEventListener("click", async function () {

            const committeeSelect = document.getElementById("facilityCommittee");
            const assignmentStatus = document.getElementById("assignmentStatus");

            if (!committeeSelect.value) return;

            saveAssignment.disabled = true;

            try {

                await assignFacilityToCommittee(
                    facility.license,
                    committeeSelect.value,
                    assignmentStatus.value
                );

                showFacilityDetails(facility);

            } catch (error) {

                window.alert("تعذر حفظ الإسناد بسبب مشكلة مزامنة.");
                saveAssignment.disabled = false;

            }

        });
    }

    if (editCustomFacilityButton) {

        editCustomFacilityButton.addEventListener("click", () => {

            editFacility(facility.license);

        });

    }

    if (deleteCustomFacilityButton) {

        deleteCustomFacilityButton.addEventListener("click", async () => {

            if (deleteCustomFacilityButton.disabled) return;

            deleteCustomFacilityButton.disabled = true;

            try {

                await deleteCustomFacility(facility.license);

            } catch (error) {

                window.alert("تعذر حذف المنشأة بسبب مشكلة مزامنة.");

            } finally {

                deleteCustomFacilityButton.disabled = false;

            }

        });

    }

    if (saveVisit) saveVisit.addEventListener("click", async function () {

        if (!isCommitteeUser()) return;

        if (saveVisit.disabled) return;

        const result = visitResult.value;
        const types = readViolationTypes(typeGroup, result);
        const typeError = validateViolationTypes({ result, ...types });
        if (typeError) {
            visitSaveMessage.textContent = typeError;
            visitSaveMessage.className = "small text-danger mb-2";
            return;
        }

        if (isFutureVisitDate(visitDate.value)) {

            visitSaveMessage.textContent =
                "لا يمكن حفظ زيارة بتاريخ مستقبلي. اختر تاريخ اليوم أو تاريخًا سابقًا.";
            visitSaveMessage.className = "small text-danger mb-2";

            return;

        }

        if (result === "incomplete" && !incompleteReason.value) {

            visitSaveMessage.textContent = "اختر سبب عدم اكتمال الزيارة.";
            visitSaveMessage.className = "small text-danger mb-2";

            return;

        }

        let storedCurrentAssignment = getFacilityAssignment(facility.license);
        let currentAssignment = isActiveAssignment(storedCurrentAssignment) &&
            storedCurrentAssignment.committeeUsername === currentUser.username
            ? storedCurrentAssignment
            : null;

        if (!currentAssignment && canStartReactiveVisit) {

            const reactiveReason =
                document.getElementById("committeeReactiveReason");

            const selectedReactiveReason = reactiveReason
                ? reactiveReason.value
                : "";

            if (!["شكوى", "بلاغ", "تحقق"].includes(selectedReactiveReason)) {

                visitSaveMessage.textContent =
                    "اختر سبب الزيارة التفاعلية.";
                visitSaveMessage.className = "small text-danger mb-2";

                return;

            }

            saveVisit.disabled = true;
            visitSaveMessage.textContent =
                "جاري فتح الزيارة التفاعلية...";
            visitSaveMessage.className = "small text-muted mb-2";

            try {

                await createCommitteeReactiveAssignment(
                    facility.license,
                    selectedReactiveReason
                );
                storedCurrentAssignment =
                    getFacilityAssignment(facility.license);
                currentAssignment =
                    isActiveAssignment(storedCurrentAssignment) &&
                    storedCurrentAssignment.committeeUsername ===
                        currentUser.username &&
                    storedCurrentAssignment.visitType === "reactive" &&
                    storedCurrentAssignment.visitReason === selectedReactiveReason
                        ? storedCurrentAssignment
                        : null;

            } catch (error) {

                visitSaveMessage.textContent =
                    "تعذر فتح الزيارة التفاعلية؛ قد تكون المنشأة أُسندت إلى لجنة أخرى.";
                visitSaveMessage.className = "small text-danger mb-2";
                saveVisit.disabled = false;

                return;

            }

        }

        if (!currentAssignment) {

            visitSaveMessage.textContent =
                "لا يوجد إسناد مفتوح لهذه المنشأة أو تغير الإسناد أثناء عرض الصفحة.";
            visitSaveMessage.className = "small text-danger mb-2";

            return;

        }
        const assignmentSnapshot = getAssignmentSnapshot(currentAssignment);
        const visitStatus = result === "incomplete" ? "partial" : "visited";
        const visitCommitteeUsername = currentAssignment
            ? currentAssignment.committeeUsername
            : currentUser.username;
        const employeeSnapshot = result === "incomplete" ||
            typeof getActiveCommitteeEmployeeSnapshot !== "function"
            ? null
            : getActiveCommitteeEmployeeSnapshot(visitCommitteeUsername);
        const visitCycleMetadata = currentAssignment &&
            typeof resolvePeriodicVisitCycleMetadata === "function"
            ? resolvePeriodicVisitCycleMetadata(
                currentAssignment,
                visitDate.value
            )
            : {
                visitCycleId: currentAssignment
                    ? currentAssignment.visitCycleId || null
                    : null,
                visitCycleNumber: currentAssignment
                    ? currentAssignment.visitCycleNumber || null
                    : null
            };

        if (currentAssignment?.visitType !== "reactive" && visitCycleMetadata.visitCycleId) {
            const cycle = getPeriodicVisitPlan().cycles.find(item => item.id === visitCycleMetadata.visitCycleId);
            const start = getPeriodicVisitCycleStartDate(cycle);
            if (!start || visitDate.value < start || start.slice(0, 4) !== visitDate.value.slice(0, 4)) {
                visitSaveMessage.textContent = "تاريخ الزيارة خارج سنة الدورة أو سابق لبدايتها. راجع التاريخ والدورة مع المدير.";
                visitSaveMessage.className = "small text-danger mb-2";
                return;
            }
        }
        saveVisit.disabled = true;
        visitSaveMessage.textContent = "جاري حفظ الزيارة ومزامنتها...";
        visitSaveMessage.className = "small text-muted mb-2";

        let savedVisit;

        try {

            savedVisit = await addVisit(facility.license, {
                assignmentId: currentAssignment ? currentAssignment.id || null : null,
                facilityLicense: facility.license,
                date: visitDate.value,
                committeeUsername: visitCommitteeUsername,
                committeeName: assignmentSnapshot.committeeName,
                teamSnapshot: {
                    leader: assignmentSnapshot.leader,
                    members: assignmentSnapshot.members,
                    leaderId: assignmentSnapshot.leaderId,
                    memberIds: assignmentSnapshot.memberIds
                },
                employeeSnapshot,
                visitType: currentAssignment
                    ? currentAssignment.visitType || "periodic"
                    : "periodic",
                visitReason: currentAssignment
                    ? currentAssignment.visitReason || "الخطة الدورية"
                    : "الخطة الدورية",
                visitCycleId: visitCycleMetadata.visitCycleId,
                visitCycleNumber: visitCycleMetadata.visitCycleNumber,
                result,
                incompleteReason: result === "incomplete" ? incompleteReason.value : "",
                transactionNumber: visitTransactionNumber.value.trim(),
                visitStatus,
                ...types,
                violation: result === "violation",
                notes: visitNotes.value,
                createdBy: currentUser.username
            });

            try {

                await updateAssignmentFromVisit(
                    facility.license,
                    result,
                    savedVisit ? savedVisit.id : "",
                    currentAssignment ? currentAssignment.id || "" : "",
                    savedVisit
                );

            } catch (assignmentError) {

                if (savedVisit &&
                    typeof rollbackVisitAfterAssignmentFailure === "function") {

                    await rollbackVisitAfterAssignmentFailure(
                        facility.license,
                        savedVisit.id
                    );

                }

                throw assignmentError;

            }

        } catch (error) {

            visitSaveMessage.textContent =
                "تعذر مزامنة الزيارة مع الخادم. لم يُعرض الحفظ كعملية ناجحة؛ أعد المحاولة بعد التحقق من الاتصال.";
            visitSaveMessage.className = "small text-danger mb-2";
            saveVisit.disabled = false;

            return;

        }

        visitSaveMessage.textContent = "تم حفظ الزيارة ومزامنة الإسناد.";
        visitSaveMessage.className = "small text-success mb-2";

        applyFilters();

        if (result === "incomplete") {

            showFacilityDetails(facility);

        } else {

            showFacilityList(
                getAssignedFacilitiesForCurrentUser(allFacilities),
                { fitBounds: false, committeeAssignedView: true }
            );

        }

    });

}

function renderInspectionEditor(visit, index) {
    if (!isAdminUser() || !visit.id || visit.visitStatus !== "visited" || visit.result === "incomplete") return "";
    const describe = snapshot => [getVisitResultLabel(snapshot), violationTypeLabel(snapshot),
        snapshot.transactionNumber, snapshot.notes].filter(Boolean).map(value => escapeHtml(String(value))).join(" · ");
    const history = (visit.resultRevisions || []).map(entry => `
        <div class="border-top py-2">
            <strong>${escapeHtml(entry.actor)}</strong> · ${escapeHtml(new Date(entry.at).toLocaleString("ar-SA-u-ca-gregory", { timeZone: "Asia/Riyadh" }))}
            <div>قبل: ${describe(entry.before)}</div><div>بعد: ${describe(entry.after)}</div>
            <div>السبب: ${escapeHtml(entry.reason)}</div>
        </div>`).join("");
    return `
        ${history ? `<details class="small mt-2"><summary>سجل التعديلات (${visit.resultRevisions.length})</summary>${history}</details>` : ""}
        <details class="mt-2 border-top pt-2" data-edit-visit="${index}">
            <summary class="text-success fw-bold">تعديل نتيجة الزيارة</summary>
            <label class="d-block my-2">النتيجة
                <select class="form-select" data-result>
                    <option value="no_violation">لا توجد مخالفة</option>
                    <option value="violation">توجد مخالفة</option>
                </select>
            </label>
            <div data-types hidden></div>
            <label class="d-block my-2">رقم المعاملة<input data-number class="form-control"></label>
            <label class="d-block my-2">الملاحظات<textarea data-notes class="form-control"></textarea></label>
            <label class="d-block my-2">سبب التعديل (إلزامي)<textarea data-reason class="form-control" required></textarea></label>
            <small>سيُحفظ التعديل باسمك مع النتيجة السابقة. لا تستخدم هذا الخيار لتسجيل التلافي.</small>
            <div role="status" class="text-danger small"></div>
            <button type="button" class="btn btn-success w-100 mt-2" data-save-revision>حفظ التعديل</button>
        </details>`;
}

function bindInspectionEditors(details, facility, visits) {
    if (!isAdminUser()) return;
    details.querySelectorAll("[data-edit-visit]").forEach(editor => {
        const visit = visits[Number(editor.dataset.editVisit)];
        const version = visitEditVersion(visit);
        const result = editor.querySelector("[data-result]");
        const group = editor.querySelector("[data-types]");
        const number = editor.querySelector("[data-number]");
        const notes = editor.querySelector("[data-notes]");
        const message = editor.querySelector("[role=status]");
        const save = editor.querySelector("[data-save-revision]");
        result.value = visitResultSnapshot(visit).result;
        notes.value = visit.notes || "";
        number.value = visit.transactionNumber || "";
        setupViolationTypes(result, group, visit);
        save.addEventListener("click", async () => {
            const input = { result: result.value, ...readViolationTypes(group, result.value),
                notes: notes.value, transactionNumber: number.value,
                reason: editor.querySelector("[data-reason]").value.trim() };
            if (!input.reason) {
                message.textContent = "اكتب سبب التعديل.";
                return;
            }
            if (!window.confirm("تأكيد تعديل زيارة " + facility.name + " بتاريخ " + visit.date +
                " إلى «" + getVisitResultLabel(input) + "»؟ سيبقى سجل التعديلات والإجراءات السابقة محفوظًا.")) return;
            save.disabled = true;
            message.textContent = "جارٍ الحفظ…";
            try {
                await reviseInspectionResult(facility.license, visit.id, version, input);
            } catch (error) {
                message.textContent = /[ء-ي]/.test(error.message) ? error.message : "تعذّر تأكيد الحفظ. حدّث الصفحة وراجع السجل.";
                save.disabled = false;
                return;
            }
            message.textContent = "تم حفظ التعديل.";
            applyFilters();
            refreshEmployeePerformanceDashboard();
            showFacilityDetails(facility);
        });
    });
}
