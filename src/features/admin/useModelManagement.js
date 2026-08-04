import { computed, ref, watch } from "vue";

import {
  createModel,
  deleteModel,
  fetchModel,
  fetchModels,
  setDefaultModel as setDefaultModelRequest,
  updateModel,
} from "../../api/runsClient";


function createEmptyModel() {
  return {
    id: "",
    name: "",
    model: "",
    provider: "",
    baseUrl: "",
    apiKey: "",
    apiMode: "chat_completions",
    contextLength: 0,
    credentialConfigured: false,
    icon: "square",
    tone: "slate",
    type: "chat",
    dim: 1024,
    enabled: true,
  };
}


export function useModelManagement({
  adminId,
  pageSize = 10,
  onDeleteConfirm,
  onEditorClose,
  onEditorOpen,
  onLog,
}) {
  const availableModels = ref([]);
  const modelSearch = ref("");
  const modelCategory = ref("chat");
  const modelSubnavOpen = ref(false);
  const modelVendorFilter = ref("all");
  const modelStatusFilter = ref("all");
  const modelFormOpen = ref(false);
  const modelEditingId = ref("");
  const modelSaving = ref(false);
  const modelDefaultSavingId = ref("");
  const modelError = ref("");
  const modelForm = ref(createEmptyModel());
  const modelPage = ref(1);

  const filteredModels = computed(() => {
    const keyword = modelSearch.value.trim().toLowerCase();
    const items = availableModels.value.filter((model) => {
      if ((model.type || "chat") !== modelCategory.value) return false;
      if (
        modelVendorFilter.value !== "all"
        && String(model.provider || "unknown").toLowerCase() !== modelVendorFilter.value
      ) return false;
      if (modelStatusFilter.value === "enabled" && model.enabled === false) return false;
      if (modelStatusFilter.value === "disabled" && model.enabled !== false) return false;
      return true;
    });
    if (!keyword) return items;
    return items.filter((model) => (
      `${model.id} ${model.name || ""} ${model.model || ""} ${model.provider || ""}`
        .toLowerCase()
        .includes(keyword)
    ));
  });
  const modelPageCount = computed(() => Math.max(1, Math.ceil(filteredModels.value.length / pageSize)));
  const currentModelPage = computed(() => Math.min(modelPage.value, modelPageCount.value));
  const paginatedModels = computed(() => {
    const start = (currentModelPage.value - 1) * pageSize;
    return filteredModels.value.slice(start, start + pageSize);
  });
  const modelVisibleStart = computed(() => (
    filteredModels.value.length ? (currentModelPage.value - 1) * pageSize + 1 : 0
  ));
  const modelVisibleEnd = computed(() => Math.min(
    currentModelPage.value * pageSize,
    filteredModels.value.length
  ));
  const modelVendorOptions = computed(() => Array.from(new Set(
    availableModels.value
      .map((model) => String(model.provider || "Unknown").trim())
      .filter(Boolean)
  )).sort());
  const modelCategoryTabs = computed(() => [
    {
      key: "chat",
      label: "对话模型",
      count: availableModels.value.filter((model) => (model.type || "chat") === "chat").length,
    },
    {
      key: "embedding",
      label: "Embedding 模型",
      count: availableModels.value.filter((model) => model.type === "embedding").length,
    },
    {
      key: "rerank",
      label: "Rerank 模型",
      count: availableModels.value.filter((model) => model.type === "rerank").length,
    },
  ]);
  const currentModelCategoryCount = computed(() => (
    modelCategoryTabs.value.find((tab) => tab.key === modelCategory.value)?.count || 0
  ));

  watch([modelSearch, modelCategory, modelVendorFilter, modelStatusFilter], () => {
    modelPage.value = 1;
  });

  async function refreshModelList() {
    availableModels.value = await fetchModels(adminId.value);
  }

  function openModelCreator() {
    modelForm.value = createEmptyModel();
    modelForm.value.type = modelCategory.value;
    modelEditingId.value = "";
    modelError.value = "";
    modelFormOpen.value = true;
    onEditorOpen?.();
  }

  async function openModelEditor(model) {
    modelError.value = "";
    let detail = model;
    try {
      detail = await fetchModel(adminId.value, model.id);
    } catch (error) {
      modelError.value = String(error?.message || error);
      return;
    }
    modelForm.value = {
      id: detail.id || "",
      name: detail.name || "",
      model: detail.model || "",
      provider: detail.provider || "",
      baseUrl: detail.base_url || "",
      apiKey: "",
      apiMode: detail.api_mode || "chat_completions",
      contextLength: Number(detail.context_length) || 0,
      credentialConfigured: detail.credential_configured === true,
      icon: detail.icon || "square",
      tone: detail.tone || "slate",
      type: detail.type || "chat",
      dim: Number(detail.dim) || 1024,
      enabled: detail.enabled !== false,
      source: detail.source || "custom",
    };
    modelEditingId.value = detail.id || "";
    modelFormOpen.value = true;
    onEditorOpen?.();
  }

  function closeModelForm() {
    modelFormOpen.value = false;
    modelEditingId.value = "";
    modelError.value = "";
    onEditorClose?.();
  }

  async function submitModelForm() {
    modelError.value = "";
    const form = modelForm.value;
    const payload = {
      id: form.id.trim(),
      name: form.name.trim(),
      model: form.model.trim(),
      provider: form.provider.trim(),
      base_url: form.baseUrl.trim(),
      api_key: form.apiKey.trim(),
      api_mode: form.type === "chat" ? form.apiMode : "chat_completions",
      context_length: Number(form.contextLength) || 0,
      icon: form.icon,
      tone: form.tone,
      type: form.type,
      dim: form.type === "embedding" ? Number(form.dim) : 0,
      enabled: form.enabled,
    };
    if (!/^[A-Za-z0-9_.:@+-]{1,96}$/.test(payload.id)) {
      modelError.value = "模型 ID 仅限字母/数字/._:@+-，≤96";
      return;
    }
    if (!payload.name) payload.name = payload.id;
    if (!payload.model && payload.id !== "auto") payload.model = payload.id;
    if (payload.id !== "auto" && !/^https?:\/\//i.test(payload.base_url)) {
      modelError.value = "请填写以 http:// 或 https:// 开头的 API Base URL";
      return;
    }
    modelSaving.value = true;
    try {
      const response = modelEditingId.value
        ? await updateModel(adminId.value, modelEditingId.value, payload)
        : await createModel(adminId.value, payload);
      availableModels.value = Array.isArray(response.data)
        ? response.data
        : await fetchModels(adminId.value);
      onLog?.(
        modelEditingId.value ? "模型配置已更新" : "模型配置已新增",
        `${payload.name} · ${payload.model || "Auto"}`
      );
      closeModelForm();
    } catch (error) {
      modelError.value = String(error?.message || error);
    } finally {
      modelSaving.value = false;
    }
  }

  async function toggleModelEnabled(model) {
    try {
      const response = await updateModel(adminId.value, model.id, {
        enabled: model.enabled === false,
      });
      availableModels.value = Array.isArray(response.data)
        ? response.data
        : await fetchModels(adminId.value);
    } catch (error) {
      modelError.value = String(error?.message || error);
    }
  }

  async function setDefaultModel(model) {
    if (
      !model
      || model.id === "auto"
      || model.type !== "chat"
      || model.enabled === false
      || model.is_default
      || modelDefaultSavingId.value
    ) return;
    modelError.value = "";
    modelDefaultSavingId.value = model.id;
    try {
      const response = await setDefaultModelRequest(adminId.value, model.id);
      availableModels.value = Array.isArray(response.data)
        ? response.data
        : await fetchModels(adminId.value);
      onLog?.("默认模型已更新", model.name || model.id);
    } catch (error) {
      modelError.value = String(error?.message || error);
    } finally {
      modelDefaultSavingId.value = "";
    }
  }

  function removeModel(model) {
    onDeleteConfirm?.({
      title: "删除模型配置",
      name: model.name || model.id,
      detail: "删除后，该模型不会再出现在后台和前台可选模型列表中。",
      action: async () => {
        const response = await deleteModel(adminId.value, model.id);
        availableModels.value = Array.isArray(response.data)
          ? response.data
          : await fetchModels(adminId.value);
        onLog?.("模型配置已删除", model.name || model.id);
      },
    });
  }

  function setModelPage(page) {
    modelPage.value = Math.min(Math.max(1, page), modelPageCount.value);
  }

  function modelTypeLabel(type) {
    if (type === "embedding") return "Embedding";
    if (type === "rerank") return "Rerank";
    return "LLM";
  }

  function modelEndpoint(model) {
    if (model.id === "auto") return "Gateway default";
    return model.base_url || "Not configured";
  }

  return {
    availableModels,
    closeModelForm,
    currentModelCategoryCount,
    currentModelPage,
    filteredModels,
    modelCategory,
    modelCategoryTabs,
    modelEditingId,
    modelEndpoint,
    modelError,
    modelDefaultSavingId,
    modelForm,
    modelFormOpen,
    modelPage,
    modelPageCount,
    modelSaving,
    modelSearch,
    modelStatusFilter,
    modelSubnavOpen,
    modelTypeLabel,
    modelVendorFilter,
    modelVendorOptions,
    modelVisibleEnd,
    modelVisibleStart,
    openModelCreator,
    openModelEditor,
    paginatedModels,
    refreshModelList,
    removeModel,
    setDefaultModel,
    setModelPage,
    submitModelForm,
    toggleModelEnabled,
  };
}
