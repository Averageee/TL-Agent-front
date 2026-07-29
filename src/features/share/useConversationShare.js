import { computed, reactive, watch } from "vue";
import {
  fetchConversationShare,
  revokeConversationShare,
  upsertConversationShare
} from "../../api/runsClient";

async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    if (!copied) throw new Error("浏览器未允许复制链接");
  }
}

export function useConversationShare({
  currentUserId,
  liveConversation,
  clearPendingTaskSave,
  saveUserTasks,
  revealAllTurns
}) {
  const state = reactive({
    open: false,
    sessionId: "",
    selectedIndexes: [],
    active: false,
    sharePath: "",
    expiresAt: "",
    busy: false,
    copied: false,
    error: ""
  });

  const completedIndexes = computed(() => (
    (liveConversation.value?.turns || [])
      .map((turn, index) => ({ turn, index }))
      .filter(({ turn }) => turn?.status === "done" && Boolean(turn.answer) && !turn.answerQueue)
      .map(({ index }) => index)
  ));
  const selectedCount = computed(() => state.selectedIndexes.length);
  const allSelected = computed(() => (
    completedIndexes.value.length > 0
      && completedIndexes.value.every((index) => state.selectedIndexes.includes(index))
  ));

  function resetLinkState() {
    state.active = false;
    state.sharePath = "";
    state.expiresAt = "";
    state.copied = false;
  }

  function close() {
    state.open = false;
    state.sessionId = "";
    state.selectedIndexes = [];
    state.busy = false;
    state.error = "";
    state.copied = false;
  }

  async function open() {
    const conversation = liveConversation.value;
    const lastCompleted = completedIndexes.value.at(-1);
    if (!conversation?.sessionId || lastCompleted === undefined) return;
    state.open = true;
    state.sessionId = conversation.sessionId;
    state.selectedIndexes = [lastCompleted];
    state.error = "";
    state.copied = false;
    resetLinkState();
    revealAllTurns();

    try {
      const status = await fetchConversationShare(currentUserId.value, state.sessionId);
      if (!state.open || state.sessionId !== conversation.sessionId) return;
      state.active = status.active === true;
      state.sharePath = String(status.share_path || "");
      state.expiresAt = String(status.expires_at || "");
    } catch (error) {
      if (state.open) state.error = String(error?.message || error);
    }
  }

  function isSelected(index) {
    return state.selectedIndexes.includes(index);
  }

  function toggle(index) {
    if (!completedIndexes.value.includes(index) || state.busy) return;
    state.selectedIndexes = isSelected(index)
      ? state.selectedIndexes.filter((item) => item !== index)
      : [...state.selectedIndexes, index].sort((a, b) => a - b);
    state.copied = false;
    state.error = "";
  }

  function toggleAll() {
    if (state.busy) return;
    state.selectedIndexes = allSelected.value ? [] : [...completedIndexes.value];
    state.copied = false;
    state.error = "";
  }

  async function copyLink() {
    if (!state.sessionId || !state.selectedIndexes.length || state.busy) return;
    state.busy = true;
    state.error = "";
    state.copied = false;
    try {
      clearPendingTaskSave();
      await saveUserTasks();
      const result = await upsertConversationShare(
        currentUserId.value,
        state.sessionId,
        state.selectedIndexes
      );
      const absoluteUrl = new URL(result.share_path, window.location.origin).href;
      await writeClipboard(absoluteUrl);
      state.active = true;
      state.sharePath = result.share_path;
      state.expiresAt = result.expires_at;
      state.copied = true;
    } catch (error) {
      state.error = String(error?.message || error);
    } finally {
      state.busy = false;
    }
  }

  async function revoke() {
    if (!state.sessionId || state.busy) return false;
    state.busy = true;
    state.error = "";
    try {
      await revokeConversationShare(currentUserId.value, state.sessionId);
      resetLinkState();
      return true;
    } catch (error) {
      state.error = String(error?.message || error);
      return false;
    } finally {
      state.busy = false;
    }
  }

  watch(
    () => liveConversation.value?.sessionId || "",
    (sessionId) => {
      if (state.open && sessionId !== state.sessionId) close();
    }
  );

  return {
    state,
    completedIndexes,
    selectedCount,
    allSelected,
    open,
    close,
    isSelected,
    toggle,
    toggleAll,
    copyLink,
    revoke
  };
}
