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
    selectedItems: [],
    active: false,
    sharePath: "",
    expiresAt: "",
    busy: false,
    copied: false,
    error: ""
  });
  let selectionRevision = 0;

  const selectionKey = (index, part) => `${index}:${part}`;

  const completedIndexes = computed(() => (
    (liveConversation.value?.turns || [])
      .map((turn, index) => ({ turn, index }))
      .filter(({ turn }) => turn?.status === "done" && Boolean(turn.answer) && !turn.answerQueue)
      .map(({ index }) => index)
  ));
  const completedItems = computed(() => completedIndexes.value.flatMap((index) => [
    selectionKey(index, "question"),
    selectionKey(index, "answer")
  ]));
  const selectedCount = computed(() => state.selectedItems.length);
  const allSelected = computed(() => (
    completedItems.value.length > 0
      && completedItems.value.every((item) => state.selectedItems.includes(item))
  ));

  function resetLinkState() {
    state.active = false;
    state.sharePath = "";
    state.expiresAt = "";
    state.copied = false;
  }

  function close() {
    selectionRevision += 1;
    state.open = false;
    state.sessionId = "";
    state.selectedItems = [];
    state.busy = false;
    state.error = "";
    state.copied = false;
  }

  async function open() {
    const conversation = liveConversation.value;
    const lastCompleted = completedIndexes.value.at(-1);
    if (!conversation?.sessionId || lastCompleted === undefined) return;
    selectionRevision += 1;
    const openedRevision = selectionRevision;
    state.open = true;
    state.sessionId = conversation.sessionId;
    state.selectedItems = [
      selectionKey(lastCompleted, "question"),
      selectionKey(lastCompleted, "answer")
    ];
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
      if (state.active && selectionRevision === openedRevision) {
        const selections = Array.isArray(status.turn_selections)
          ? status.turn_selections
          : (status.turn_indexes || []).map((index) => ({
            index,
            include_question: true,
            include_answer: true
          }));
        const restored = selections.flatMap((selection) => {
          const index = Number(selection?.index);
          if (!completedIndexes.value.includes(index)) return [];
          return [
            ...(selection.include_question === true ? [selectionKey(index, "question")] : []),
            ...(selection.include_answer === true ? [selectionKey(index, "answer")] : [])
          ];
        });
        if (restored.length) state.selectedItems = [...new Set(restored)];
      }
    } catch (error) {
      if (state.open) state.error = String(error?.message || error);
    }
  }

  function isSelected(index, part) {
    return state.selectedItems.includes(selectionKey(index, part));
  }

  function toggle(index, part) {
    if (!completedIndexes.value.includes(index) || state.busy) return;
    if (part !== "question" && part !== "answer") return;
    selectionRevision += 1;
    const key = selectionKey(index, part);
    state.selectedItems = isSelected(index, part)
      ? state.selectedItems.filter((item) => item !== key)
      : [...state.selectedItems, key];
    state.copied = false;
    state.error = "";
  }

  function toggleAll() {
    if (state.busy) return;
    selectionRevision += 1;
    state.selectedItems = allSelected.value ? [] : [...completedItems.value];
    state.copied = false;
    state.error = "";
  }

  async function copyLink() {
    if (!state.sessionId || !state.selectedItems.length || state.busy) return;
    state.busy = true;
    state.error = "";
    state.copied = false;
    try {
      clearPendingTaskSave();
      await saveUserTasks();
      const turnSelections = completedIndexes.value.map((index) => ({
        index,
        include_question: isSelected(index, "question"),
        include_answer: isSelected(index, "answer")
      })).filter((selection) => selection.include_question || selection.include_answer);
      const result = await upsertConversationShare(
        currentUserId.value,
        state.sessionId,
        turnSelections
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
    completedItems,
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
