<script setup>
defineProps({
  team: { type: Object, required: true },
  active: { type: Boolean, default: false },
  deleteIcon: { type: String, required: true }
});
const emit = defineEmits(["select", "edit", "remove"]);
</script>

<template>
  <article class="admin-team-list-item" :class="{ active }">
    <button class="admin-team-select" type="button" :aria-pressed="active" :aria-label="`选择角色团 ${team.name}`" @click="emit('select')">
      <strong>{{ team.name }}</strong>
      <span>{{ team.members.length }} 位角色 · {{ team.category }}</span>
      <p>{{ team.description }}</p>
    </button>
    <footer>
      <span class="admin-status-badge" :class="team.enabled === false ? 'is-muted' : 'is-success'">{{ team.enabled === false ? "已停用" : "已启用" }}</span>
      <div class="admin-action-group">
        <button type="button" title="编辑角色团" @click="emit('edit')">✎</button>
        <button type="button" title="删除角色团" @click="emit('remove')"><img class="admin-raster-icon admin-raster-icon--delete" :src="deleteIcon" alt="" aria-hidden="true" /></button>
      </div>
    </footer>
  </article>
</template>
