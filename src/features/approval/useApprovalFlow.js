import { computed, nextTick, ref } from "vue";

import { acknowledgeApproval, resolveApproval } from "../../api/runsClient";


const PRODUCT_APPROVAL_CHOICES = Object.freeze(["deny", "session", "once"]);
const SETTLED_APPROVAL_LIMIT = 256;


export function useApprovalFlow({ currentUserId }) {
  const approvalQueue = ref([]);
  const approvalBusy = ref(false);
  const approvalError = ref("");
  const acknowledgedApprovalIds = new Set();
  const approvalAcksInFlight = new Set();
  const settledApprovalIds = new Set();
  const settledApprovalOrder = [];

  const pendingApproval = computed(() => approvalQueue.value[0] || null);
  const approvalSummary = computed(() => {
    const event = pendingApproval.value?.event || {};
    return String(
      event.description || event.preview || event.command || event.tool_input || event.tool || "执行受保护操作"
    ).trim();
  });
  const allowedApprovalChoices = computed(() => {
    const backendChoices = pendingApproval.value?.event?.choices;
    const allowed = new Set(Array.isArray(backendChoices) ? backendChoices : PRODUCT_APPROVAL_CHOICES);
    return PRODUCT_APPROVAL_CHOICES.filter((choice) => allowed.has(choice));
  });

  function rememberSettled(approvalId) {
    if (!approvalId || settledApprovalIds.has(approvalId)) return;
    settledApprovalIds.add(approvalId);
    settledApprovalOrder.push(approvalId);
    while (settledApprovalOrder.length > SETTLED_APPROVAL_LIMIT) {
      settledApprovalIds.delete(settledApprovalOrder.shift());
    }
  }

  function removeApproval(approvalId) {
    if (!approvalId) return null;
    const index = approvalQueue.value.findIndex(
      (item) => String(item?.event?.approval_id || "") === approvalId
    );
    const removed = index >= 0 ? approvalQueue.value.splice(index, 1)[0] : null;
    acknowledgedApprovalIds.delete(approvalId);
    approvalAcksInFlight.delete(approvalId);
    rememberSettled(approvalId);
    if (index === 0) approvalError.value = "";
    return removed;
  }

  function acknowledgeQueuedApproval(pending) {
    const approvalId = String(pending?.event?.approval_id || "");
    if (
      !approvalId
      || !currentUserId.value
      || acknowledgedApprovalIds.has(approvalId)
      || approvalAcksInFlight.has(approvalId)
    ) return;
    approvalAcksInFlight.add(approvalId);
    // The ACK confirms that the UI has safely queued the request for display.
    // This lets concurrent requests wait for a decision without timing out.
    nextTick()
      .then(() => acknowledgeApproval(pending.runId, approvalId, currentUserId.value))
      .then(() => acknowledgedApprovalIds.add(approvalId))
      .catch((error) => {
        if (["approval_not_active", "approval_not_pending"].includes(error?.code)) {
          removeApproval(approvalId);
        } else if (pendingApproval.value === pending) {
          approvalError.value = "审批请求连接异常，正在重试";
        }
      })
      .finally(() => approvalAcksInFlight.delete(approvalId));
  }

  function showPendingApproval(turn, event) {
    if (!turn || !event || typeof event !== "object") return;
    const runId = String(event.run_id || turn.runId || "").trim();
    const approvalId = String(event.approval_id || "").trim();
    if (!runId || !approvalId || settledApprovalIds.has(approvalId)) return;

    const existing = approvalQueue.value.find(
      (item) => String(item?.event?.approval_id || "") === approvalId
    );
    if (existing) {
      existing.event = { ...existing.event, ...event };
      acknowledgeQueuedApproval(existing);
      return;
    }

    const pending = { runId, turn, event: { ...event, approval_id: approvalId } };
    turn.process.push({ kind: "msg", text: "需要确认一个受保护操作" });
    approvalQueue.value.push(pending);
    approvalError.value = "";
    acknowledgeQueuedApproval(pending);
  }

  function markApprovalDenied(pending, message = "已拒绝执行受保护操作") {
    if (!pending?.turn) return;
    pending.turn.process.push({ kind: "msg", text: message });
    pending.turn.error = "操作未获批准";
  }

  function dismissApprovalAsDenied() {
    const pending = pendingApproval.value;
    if (!pending) return;
    const approvalId = String(pending.event?.approval_id || "");
    removeApproval(approvalId);
    markApprovalDenied(pending);
    if (!currentUserId.value) return;
    resolveApproval(pending.runId, approvalId, "deny", currentUserId.value).catch(() => {
      // The dialog closes first; an expired request cannot execute afterward.
    });
  }

  async function respondToApproval(choice) {
    const pending = pendingApproval.value;
    if (!pending || approvalBusy.value || !currentUserId.value) return;
    if (!allowedApprovalChoices.value.includes(choice)) return;
    if (choice === "deny") {
      dismissApprovalAsDenied();
      return;
    }
    const approvalId = String(pending.event?.approval_id || "");
    approvalBusy.value = true;
    approvalError.value = "";
    try {
      await resolveApproval(pending.runId, approvalId, choice, currentUserId.value);
      pending.turn.process.push({
        kind: "msg",
        text: choice === "session" ? "已允许本次任务中的受保护操作" : "已允许本次操作"
      });
      if (pending.turn.backendStatus) pending.turn.backendStatus.status = "running";
      removeApproval(approvalId);
    } catch (error) {
      const stillQueued = approvalQueue.value.some(
        (item) => String(item?.event?.approval_id || "") === approvalId
      );
      if (!stillQueued || pendingApproval.value !== pending) return;
      if (["approval_not_active", "approval_not_pending"].includes(error?.code)) {
        markApprovalDenied(pending, "审批请求已失效，本次受保护操作未执行");
        removeApproval(approvalId);
      } else {
        approvalError.value = String(error?.message || error);
      }
    } finally {
      approvalBusy.value = false;
    }
  }

  function handleApprovalResponded(event) {
    const approvalId = String(event?.approval_id || "").trim();
    if (approvalId) removeApproval(approvalId);
  }

  function clearApprovalsForRun(runId) {
    const targetRunId = String(runId || "");
    const removedIds = approvalQueue.value
      .filter((item) => item.runId === targetRunId)
      .map((item) => String(item?.event?.approval_id || ""));
    approvalQueue.value = approvalQueue.value.filter((item) => item.runId !== targetRunId);
    for (const approvalId of removedIds) {
      acknowledgedApprovalIds.delete(approvalId);
      approvalAcksInFlight.delete(approvalId);
      rememberSettled(approvalId);
    }
    if (removedIds.length) approvalError.value = "";
  }

  function syncRunApprovals(turn, status) {
    const events = Array.isArray(status?.pending_approvals)
      ? status.pending_approvals
      : status?.pending_approval
        ? [status.pending_approval]
        : [];
    for (const event of events) showPendingApproval(turn, event);
    if (
      Object.prototype.hasOwnProperty.call(status || {}, "pending_approval")
      && status.pending_approval === null
      && events.length === 0
    ) {
      clearApprovalsForRun(status.run_id || turn?.runId);
    }
  }

  return {
    allowedApprovalChoices,
    approvalBusy,
    approvalError,
    approvalSummary,
    clearApprovalsForRun,
    dismissApprovalAsDenied,
    handleApprovalResponded,
    pendingApproval,
    respondToApproval,
    showPendingApproval,
    syncRunApprovals,
  };
}
