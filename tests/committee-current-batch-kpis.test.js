const test = require("node:test");
const assert = require("node:assert/strict");

const {
    createCloudRuntime,
    createInitialRows
} = require("./helpers/runtime");


function createAdmin() {

    return {
        username: "admin",
        password: "admin",
        displayName: "مدير النظام",
        committeeName: "إدارة الامتثال",
        role: "admin",
        active: true,
        team: { leader: "", members: [] }
    };

}


function createCommittee() {

    return {
        username: "committee4",
        password: "test",
        displayName: "لجنة 4",
        committeeName: "لجنة 4",
        role: "committee",
        active: true,
        team: { leader: "", members: [] }
    };

}


function createAssignment(license, overrides = {}) {

    return {
        id: `assignment-${license}`,
        facilityLicense: String(license),
        committeeUsername: "committee4",
        assignedAt: "2026-07-20T08:00:00.000Z",
        status: "assigned",
        visitType: "periodic",
        visitReason: "الخطة الدورية",
        ...overrides
    };

}


async function createKpiRuntime(assignments, facilityStatuses = {}, history = {}) {

    const rows = createInitialRows({
        users: {
            value: {
                admin: createAdmin(),
                committee4: createCommittee()
            }
        },
        facilityAssignments: { value: assignments },
        facilityAssignmentHistory: { value: history }
    });
    const runtime = await createCloudRuntime(rows, {
        localStorage: { currentUser: "admin" }
    });

    runtime.loadScript("status");
    runtime.context.getFacilityStatus = license => (
        facilityStatuses[String(license)] || {
            visitStatus: "pending",
            visits: []
        }
    );
    runtime.context.allFacilities = Object.keys(facilityStatuses).map(license => ({
        license
    }));
    runtime.loadScript("users");
    await runtime.context.initializeUserState();

    return runtime;

}


test("current workload KPIs exclude completed historical assignments", async () => {

    const { context } = await createKpiRuntime({
        "100": createAssignment("100", {
            assignmentBatchId: "old-batch",
            assignedAt: "2026-07-19T08:00:00.000Z",
            status: "completed"
        }),
        "101": createAssignment("101", {
            assignmentBatchId: "old-batch",
            assignedAt: "2026-07-19T08:00:00.000Z",
            status: "completed"
        }),
        "200": createAssignment("200", {
            assignmentBatchId: "current-batch"
        }),
        "201": createAssignment("201", {
            assignmentBatchId: "current-batch",
            status: "completed"
        }),
        "202": createAssignment("202", {
            assignmentBatchId: "current-batch"
        })
    });

    const kpis = context.getCommitteeKpis("committee4");

    assert.equal(kpis.assignedCount, 3);
    assert.equal(kpis.completedCount, 1);
    assert.equal(kpis.remainingCount, 2);
    assert.equal(kpis.completionRate, 33);

});


test("assignments added while work remains open stay in the same current cycle", async () => {

    const assignments = {};

    for (let index = 0; index < 18; index += 1) {

        assignments[`completed-${index}`] = createAssignment(
            `completed-${index}`,
            {
                assignmentBatchId: "completed-history",
                assignedAt: "2026-07-19T08:00:00.000Z",
                status: "completed"
            }
        );

    }

    for (let index = 0; index < 8; index += 1) {

        assignments[`legacy-pending-${index}`] = createAssignment(
            `legacy-pending-${index}`,
            {
                assignmentBatchId: "older-unfinished-batch",
                assignedAt: "2026-07-20T08:00:00.000Z"
            }
        );

    }

    assignments.current = createAssignment("current", {
        assignmentBatchId: "current-batch",
        assignedAt: "2026-07-21T08:00:00.000Z"
    });

    const { context } = await createKpiRuntime(assignments);
    const kpis = context.getCommitteeKpis("committee4");

    assert.equal(kpis.assignedCount, 9);
    assert.equal(kpis.completedCount, 0);
    assert.equal(kpis.remainingCount, 9);
    assert.equal(kpis.completionRate, 0);

});


test("current cycle matches the nine facilities shown to the committee", async () => {

    const assignments = {};
    const facilityStatuses = {};

    for (let index = 0; index < 11; index += 1) {

        const license = `history-${index}`;
        const assignment = createAssignment(license, {
            assignedAt: "2026-07-01T08:00:00.000Z",
            status: "completed"
        });

        assignments[license] = assignment;
        facilityStatuses[license] = {
            visitStatus: "visited",
            visits: [{
                assignmentId: assignment.id,
                committeeUsername: "committee4",
                result: "no_violation",
                visitStatus: "visited",
                createdAt: "2026-07-02T08:00:00.000Z"
            }]
        };

    }

    for (let index = 0; index < 8; index += 1) {

        const license = `current-completed-${index}`;
        const assignment = createAssignment(license, {
            assignedAt: "2026-07-20T08:00:00.000Z",
            status: "completed"
        });

        assignments[license] = assignment;
        facilityStatuses[license] = {
            visitStatus: "visited",
            visits: [{
                assignmentId: assignment.id,
                committeeUsername: "committee4",
                result: "no_violation",
                visitStatus: "visited",
                createdAt: "2026-07-20T09:00:00.000Z"
            }]
        };

    }

    assignments["current-pending"] = createAssignment("current-pending", {
        assignedAt: "2026-07-20T08:30:00.000Z"
    });

    const { context } = await createKpiRuntime(assignments, facilityStatuses);
    const kpis = context.getCommitteeKpis("committee4");
    const currentFacilities = context.getFacilitiesForCurrentAssignmentCycle(
        "committee4",
        Object.keys(assignments).map(license => ({ license }))
    );

    assert.equal(kpis.assignedCount, 9);
    assert.equal(kpis.completedCount, 8);
    assert.equal(kpis.remainingCount, 1);
    assert.equal(kpis.completionRate, 89);
    assert.equal(currentFacilities.length, 9);
    assert.ok(currentFacilities.some(facility => facility.license === "current-pending"));
    assert.ok(!currentFacilities.some(facility => facility.license === "history-0"));

});


test("committee details summary reuses the current-assignment completion rate", async () => {

    const { context } = await createKpiRuntime({
        "100": createAssignment("100", {
            assignmentBatchId: "old-batch",
            assignedAt: "2026-07-19T08:00:00.000Z",
            status: "completed"
        }),
        "200": createAssignment("200", {
            assignmentBatchId: "current-batch",
            assignedAt: "2026-07-20T08:00:00.000Z"
        })
    });

    context.getFacilityDisplayLicense = facility => facility.license;
    context.getVisitStatusDisplay = () => ({
        badge: "secondary",
        text: "قيد الانتظار"
    });

    const sidebarSource = require("node:fs").readFileSync(
        require("node:path").join(__dirname, "..", "js", "sidebar.js"),
        "utf8"
    );

    require("node:vm").runInContext(sidebarSource, context);

    const summary = context.getCommitteeFacilityListSummary(
        "committee4",
        [{ license: "200" }]
    );

    assert.equal(summary.assignedCount, 1);
    assert.equal(summary.remainingCount, 1);
    assert.equal(summary.completedCount, 0);
    assert.equal(summary.completionRate, 0);
    assert.equal(summary.currentBatchCounts.pending, 1);
    assert.equal(summary.currentBatchCounts.completed, 0);

});


test("committee detail KPI cards filter current and cumulative facilities", () => {

    const sidebarSource = require("node:fs").readFileSync(
        require("node:path").join(__dirname, "..", "js", "sidebar.js"),
        "utf8"
    );
    const summaryMarkup = sidebarSource.match(
        /<div class="admin-assigned-summary"[\s\S]*?<\/div>\n        \$\{canManageAssignments/
    );

    assert.ok(summaryMarkup);
    assert.match(summaryMarkup[0], /data-admin-assigned-list-filter="all"/);
    assert.match(summaryMarkup[0], /data-admin-assigned-list-filter="remaining"/);
    assert.match(summaryMarkup[0], /data-admin-assigned-list-filter="completed"/);
    assert.match(summaryMarkup[0], /<strong>\$\{summary\.completedCount\}<\/strong>/);
    assert.doesNotMatch(summaryMarkup[0], /نسبة الإنجاز/);
    assert.match(
        sidebarSource,
        /adminAssignedListFilter === "completed"\s*\?\s*completedFacilities/
    );

});


test("assigned count resets to zero after the latest batch is complete", async () => {

    const { context } = await createKpiRuntime({
        "200": createAssignment("200", {
            assignmentBatchId: "current-batch",
            status: "completed"
        }),
        "201": createAssignment("201", {
            assignmentBatchId: "current-batch",
            status: "completed"
        })
    });

    const kpis = context.getCommitteeKpis("committee4");

    assert.equal(kpis.assignedCount, 0);
    assert.equal(kpis.completedCount, 0);
    assert.equal(kpis.remainingCount, 0);
    assert.equal(kpis.completionRate, 0);

});


test("legacy assignments with the same timestamp remain one batch", async () => {

    const { context } = await createKpiRuntime({
        "100": createAssignment("100", {
            assignedAt: "2026-07-19T08:00:00.000Z",
            status: "completed"
        }),
        "200": createAssignment("200"),
        "201": createAssignment("201", { status: "completed" })
    });

    const kpis = context.getCommitteeKpis("committee4");

    assert.equal(kpis.assignedCount, 2);
    assert.equal(kpis.completedCount, 1);
    assert.equal(kpis.remainingCount, 1);
    assert.equal(kpis.completionRate, 50);

});


test("legacy assignments keep one batch after unique ids were backfilled", async () => {

    const { context } = await createKpiRuntime({
        "200": createAssignment("200", {
            assignmentBatchId: "batch-committee4-backfilled-200",
            assignedAt: "2026-07-20T08:00:00.000Z"
        }),
        "201": createAssignment("201", {
            assignmentBatchId: "batch-committee4-backfilled-201",
            assignedAt: "2026-07-20T08:00:03.000Z",
            status: "completed"
        }),
        "202": createAssignment("202", {
            assignmentBatchId: "batch-committee4-backfilled-202",
            assignedAt: "2026-07-20T08:00:06.000Z"
        })
    });

    const kpis = context.getCommitteeKpis("committee4");
    const displayedFacilities = context.getFacilitiesForCurrentAssignmentCycle(
        "committee4",
        [
            { license: "200" },
            { license: "201" },
            { license: "202" }
        ]
    );

    assert.equal(kpis.assignedCount, 3);
    assert.equal(kpis.completedCount, 1);
    assert.equal(kpis.remainingCount, 2);
    assert.deepEqual(
        Array.from(displayedFacilities, facility => facility.license),
        ["200", "201", "202"]
    );

});


test("updating a legacy assignment does not create a one-item batch", async () => {

    const { context, supabase } = await createKpiRuntime({
        "200": createAssignment("200"),
        "201": createAssignment("201")
    });

    await context.assignFacilityToCommittee(
        "201",
        "committee4",
        "in_progress"
    );

    const savedAssignments = supabase.rows.get("facilityAssignments").value;
    const kpis = context.getCommitteeKpis("committee4");

    assert.equal(savedAssignments["201"].assignmentBatchId, null);
    assert.equal(kpis.assignedCount, 2);
    assert.equal(kpis.remainingCount, 2);

});


test("time gaps do not split a workload that was never completed", async () => {

    const { context } = await createKpiRuntime({
        "100": createAssignment("100", {
            assignedAt: "2026-07-20T07:50:00.000Z"
        }),
        "101": createAssignment("101", {
            assignedAt: "2026-07-20T07:50:03.000Z"
        }),
        "200": createAssignment("200", {
            assignedAt: "2026-07-20T08:00:00.000Z"
        })
    });

    const kpis = context.getCommitteeKpis("committee4");

    assert.equal(kpis.assignedCount, 3);
    assert.equal(kpis.remainingCount, 3);

});


test("violations remain cumulative across old and current batches", async () => {

    const { context } = await createKpiRuntime({
        "100": createAssignment("100", {
            assignmentBatchId: "old-batch",
            assignedAt: "2026-07-19T08:00:00.000Z",
            status: "completed"
        }),
        "200": createAssignment("200", {
            assignmentBatchId: "current-batch"
        })
    }, {
        "100": {
            visitStatus: "violation",
            violations: [{ type: "test" }],
            visits: []
        }
    });

    const kpis = context.getCommitteeKpis("committee4");

    assert.equal(kpis.assignedCount, 1);
    assert.equal(kpis.remainingCount, 1);
    assert.equal(kpis.completedCount, 0);
    assert.equal(kpis.violatingFacilityCount, 1);
    assert.equal(kpis.completionRate, 0);

});


test("historical committee visits count without assignment records", async () => {

    const facilityStatuses = {};

    for (let index = 0; index < 115; index += 1) {

        const license = `historical-${index}`;

        facilityStatuses[license] = {
            visitStatus: "visited",
            visits: [{
                committeeUsername: "committee4",
                result: index === 0 ? "violation" : "no_violation",
                visitStatus: "visited",
                violation: index === 0
            }]
        };

    }

    const { context } = await createKpiRuntime({}, facilityStatuses);
    const kpis = context.getCommitteeKpis("committee4");
    const sidebarSource = require("node:fs").readFileSync(
        require("node:path").join(__dirname, "..", "js", "sidebar.js"),
        "utf8"
    );

    require("node:vm").runInContext(sidebarSource, context);
    const completedFacilities = context.getCompletedFacilitiesForCommittee(
        "committee4",
        context.allFacilities
    );

    assert.equal(kpis.assignedCount, 0);
    assert.equal(kpis.completedCount, 115);
    assert.equal(kpis.remainingCount, 0);
    assert.equal(kpis.violatingFacilityCount, 1);
    assert.equal(kpis.completionRate, 100);
    assert.equal(completedFacilities.length, 115);

});


test("new bulk assignments share a persisted batch id", async () => {

    const { context, supabase } = await createKpiRuntime({});

    await context.assignFacilitiesToCommittee(
        ["300", "301"],
        "committee4"
    );

    const savedAssignments = supabase.rows.get("facilityAssignments").value;

    assert.ok(savedAssignments["300"].assignmentBatchId);
    assert.equal(
        savedAssignments["300"].assignmentBatchId,
        savedAssignments["301"].assignmentBatchId
    );

});

// Card-only workload reporting must never reset stored visits or overall KPIs.
test("committee card merges 10 + 5, retains 15 completed, then resets on 8 with history intact", async () => {
    const assignments = {};
    const statuses = {};
    for (let i = 1; i <= 10; i++) {
        assignments[i] = createAssignment(i, { assignmentBatchId: "batch-current" });
        statuses[i] = { visits: [{
            id: `old-${i}`, assignmentId: `old-assignment-${i}`,
            committeeUsername: "committee4", date: "2026-07-01",
            result: "violation", violation: true, visitStatus: "visited"
        }] };
    }
    const { context, supabase, debug } = await createKpiRuntime(assignments, statuses);
    assert.deepEqual({ ...context.getCommitteeCardKpis("committee4") }, {
        assignedCount: 10, completedCount: 0, remainingCount: 10,
        violatingFacilityCount: 0, completionRate: 0
    });
    for (let i = 1; i <= 4; i++) statuses[i].visits.push({
        id: `new-${i}`, assignmentId: `assignment-${i}`, committeeUsername: "committee4",
        date: "2026-07-21", result: i === 1 ? "violation" : "no_violation",
        violation: i === 1, visitStatus: "visited"
    });
    const before = JSON.stringify(statuses);
    const generalBefore = { ...context.getCommitteeKpis("committee4") };
    assert.deepEqual({ ...context.getCommitteeCardKpis("committee4") }, {
        assignedCount: 10, completedCount: 4, remainingCount: 6,
        violatingFacilityCount: 1, completionRate: 40
    });
    assert.deepEqual({ ...context.getCommitteeKpis("committee4") }, generalBefore);
    const row = supabase.rows.get("facilityAssignments");
    async function addBatch(first, last, day) {
        for (let i = first; i <= last; i++) {
            row.value[i] = createAssignment(i, {
                assignmentBatchId: `batch-${day}`, assignedAt: `2026-07-${day}T08:00:00Z`
            });
        }
        row.updated_at = `2026-07-${day}T09:00:00Z`;
        await debug.refresh();
        await context.initializeUserState();
    }
    await addBatch(11, 15, 22);
    assert.deepEqual({ ...context.getCommitteeCardKpis("committee4") }, {
        assignedCount: 15, completedCount: 4, remainingCount: 11,
        violatingFacilityCount: 1, completionRate: 27
    });
    assert.equal(JSON.stringify(statuses), before);
    for (let i = 5; i <= 15; i++) {
        statuses[i] ??= { visits: [] };
        statuses[i].visits.push({
            assignmentId: `assignment-${i}`, committeeUsername: "committee4",
            createdAt: "2026-07-23T12:00:00Z", result: "no_violation"
        });
    }
    const history = JSON.stringify(statuses);
    await context.initializeUserState();
    assert.deepEqual({ ...context.getCommitteeCardKpis("committee4") }, {
        assignedCount: 15, completedCount: 15, remainingCount: 0,
        violatingFacilityCount: 1, completionRate: 100
    });
    await addBatch(16, 23, 24);
    assert.deepEqual({ ...context.getCommitteeCardKpis("committee4") }, {
        assignedCount: 8, completedCount: 0, remainingCount: 8,
        violatingFacilityCount: 0, completionRate: 0
    });
    assert.equal(JSON.stringify(statuses), history);
    assert.equal(context.getCommitteeKpis("committee4").violatingFacilityCount, 10);
});

test("completed batch stays visible on card until next assignment and historical-only cards are zero", async () => {
    const { context } = await createKpiRuntime({
        "100": createAssignment("100", { status: "completed", assignmentBatchId: "done" })
    }, { "100": { visits: [{ id: "v", assignmentId: "assignment-100", committeeUsername: "committee4",
        date: "2026-07-21", visitStatus: "visited", result: "violation", violation: true }] } });
    assert.deepEqual({ ...context.getCommitteeCardKpis("committee4") }, {
        assignedCount: 1, completedCount: 1, remainingCount: 0, violatingFacilityCount: 1, completionRate: 100
    });
    assert.deepEqual({ ...context.getCommitteeCardKpis("unused") }, {
        assignedCount: 0, completedCount: 0, remainingCount: 0, violatingFacilityCount: 0, completionRate: 0
    });
});

test("card rejects wrong assignment, another committee, partial visits and unmatched legacy visits", async () => {
    const assignment = createAssignment("100");
    const visits = [
        { assignmentId: "older", committeeUsername: "committee4", date: "2026-07-21", visitStatus: "visited", violation: true },
        { assignmentId: assignment.id, committeeUsername: "other", date: "2026-07-21", visitStatus: "visited", violation: true },
        { committeeUsername: "committee4", date: "2026-07-19", visitStatus: "visited", violation: true },
        { committeeUsername: "committee4", visitStatus: "visited", violation: true },
        { assignmentId: assignment.id, committeeUsername: "committee4", date: "2026-07-21", visitStatus: "partial", result: "incomplete" }
    ];
    const { context } = await createKpiRuntime({ "100": assignment }, { "100": { visits } });
    assert.equal(context.getCommitteeCardKpis("committee4").violatingFacilityCount, 0);
    assert.equal(context.getCommitteeCardKpis("committee4").completedCount, 0);
    visits.push({ committeeUsername: "committee4", date: "2026-07-21", visitStatus: "visited", violation: true });
    assert.equal(context.getCommitteeCardKpis("committee4").violatingFacilityCount, 0);
    visits.push({ ...visits[visits.length - 1], assignmentId: assignment.id });
    visits.push({ ...visits[visits.length - 1] });
    assert.equal(context.getCommitteeCardKpis("committee4").violatingFacilityCount, 1);
});

test("legacy open assignments stay together across different dates", async () => {
    const assignments = {
        "100": createAssignment("100"), "101": createAssignment("101"),
        "102": createAssignment("102", { assignedAt: "2026-07-19T08:00:00Z" })
    };
    const { context } = await createKpiRuntime(assignments);
    assert.equal(context.getCommitteeCardKpis("committee4").assignedCount, 3);
});

test("card keeps all 17 assignments reachable after a separate single assignment", async () => {
    const assignments = {};
    const statuses = {};
    for (let i = 1; i <= 17; i++) {
        assignments[i] = createAssignment(i, {
            assignmentBatchId: i === 17 ? "latest" : "previous",
            assignedAt: i === 17 ? "2026-07-22T08:00:00Z" : "2026-07-20T08:00:00Z"
        });
        statuses[i] = { visits: [] };
    }
    const { context, supabase } = await createKpiRuntime(assignments, statuses);
    const snapshot = JSON.stringify([...supabase.rows]);
    const before = JSON.stringify(context.getCommitteeKpis("committee4"));
    let click, opened;
    const card = {
        dataset: { committeeUsername: "committee4" },
        addEventListener(type, fn) { if (type === "click") click = fn; }
    };
    const container = { querySelectorAll: () => [card] };
    const activeCards = {};
    const inactiveCards = {};
    const elements = { committeeCards: container, activeCommitteeCards: activeCards,
        inactiveCommitteeCards: inactiveCards, activeCommitteeCount: {}, inactiveCommitteeCount: {} };
    context.document.getElementById = id => elements[id];
    const current = context.getCommitteeUsers()[0];
    const inactive = { ...current, username: "archived", active: false };
    context.getCommitteeUsers = () => [inactive, current];
    context.showCommitteeFacilityList = (_, rows) => { opened = rows; };
    context.renderCommitteeAssignmentCards();
    assert.match(activeCards.innerHTML, /المسندة<\/small><strong>17<\/strong>/);
    assert.match(activeCards.innerHTML, /المتبقي<\/small><strong>17<\/strong>/);
    assert.doesNotMatch(activeCards.innerHTML, /دفعات سابقة|إجمالي المتبقي|آخر دفعة/);
    assert.equal(elements.activeCommitteeCount.textContent, 1);
    assert.equal(elements.inactiveCommitteeCount.textContent, 1);
    assert.match(inactiveCards.innerHTML, /data-committee-username="archived"/);
    assert.doesNotMatch(activeCards.innerHTML, /data-committee-username="archived"/);
    assert.doesNotMatch(inactiveCards.innerHTML, /data-committee-username="committee4"/);
    click();
    assert.deepEqual(Array.from(opened, row => row.license).sort(), Object.keys(assignments).sort());
    assert.equal(JSON.stringify(context.getCommitteeKpis("committee4")), before);
    assert.equal(JSON.stringify([...supabase.rows]), snapshot);
});

test("completed smart additions still belong to the open workload; cancelled rows excluded", async () => {
    const { context } = await createKpiRuntime({
        1: createAssignment(1, { smartBatchId: "A", status: "completed" }),
        2: createAssignment(2, { smartBatchId: "A", status: "completed", assignedAt: "2026-07-20T08:00:01Z" }),
        3: createAssignment(3, { status: "cancelled", assignedAt: "2026-07-22T08:00:00Z" }),
        4: createAssignment(4, { assignedAt: "2026-07-19T08:00:00Z", updatedAt: "2026-07-23T08:00:00Z" })
    });
    assert.deepEqual({ ...context.getCommitteeCardKpis("committee4") }, {
        assignedCount: 3, completedCount: 2, remainingCount: 1, completionRate: 67,
        violatingFacilityCount: 0
    });
});

test("same-day reassignment cannot inherit an archived violation while other work is open", async () => {
    const { context, supabase } = await createKpiRuntime({
        1: createAssignment(1, { id: "replacement", assignedAt: "2026-07-20T12:00:00Z" }),
        2: createAssignment(2, { status: "in_progress" })
    }, {
        1: { visits: [{ assignmentId: "original", committeeUsername: "committee4",
            result: "violation", createdAt: "2026-07-20T10:00:00Z" }] }
    }, {
        original: createAssignment(1, { id: "original", status: "completed",
            archivedAt: "2026-07-20T12:00:00Z" })
    });
    const snapshot = JSON.stringify([...supabase.rows]);
    assert.deepEqual({ ...context.getCommitteeCardKpis("committee4") }, {
        assignedCount: 2, completedCount: 0, remainingCount: 2,
        violatingFacilityCount: 0, completionRate: 0
    });
    assert.equal(JSON.stringify([...supabase.rows]), snapshot);
});

test("overlapping additions remain together after completion even if the first group finished earlier", async () => {
    const { context } = await createKpiRuntime({
        1: createAssignment(1),
        2: createAssignment(2, { assignedAt: "2026-07-20T09:00:00Z" }),
        3: createAssignment(3, { assignedAt: "2026-07-20T11:00:00Z" })
    }, {
        1: { visits: [{ assignmentId: "assignment-1", result: "violation", createdAt: "2026-07-20T10:00:00Z" }] },
        2: { visits: [{ assignmentId: "assignment-2", result: "no_violation", createdAt: "2026-07-20T12:00:00Z" }] },
        3: { visits: [{ assignmentId: "assignment-3", result: "no_violation", createdAt: "2026-07-20T13:00:00Z" }] }
    });
    assert.deepEqual({ ...context.getCommitteeCardKpis("committee4") }, {
        assignedCount: 3, completedCount: 3, remainingCount: 0,
        violatingFacilityCount: 1, completionRate: 100
    });
});

test("one assigned visit with three violation types counts once for completion", async () => {
    const { context } = await createKpiRuntime({
        "100": createAssignment("100", { status: "completed", assignmentBatchId: "done" })
    }, { "100": { visits: [{ id: "v", assignmentId: "assignment-100", committeeUsername: "committee4",
        date: "2026-07-21", visitStatus: "visited", result: "violation", violation: true,
        violationTypes: ["مؤسسات", "مزاولين", "بلدية"] }] } });
    assert.deepEqual({ ...context.getCommitteeCardKpis("committee4") }, {
        assignedCount: 1, completedCount: 1, remainingCount: 0, violatingFacilityCount: 3, completionRate: 100
    });
});
