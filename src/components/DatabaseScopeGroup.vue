<script setup>
const props = defineProps({
  group: { type: Object, required: true },
  selected: { type: Boolean, default: false },
  tableClass: { type: String, required: true },
  tableKey: { type: Function, required: true },
  isTableSelected: { type: Function, required: true },
  tableLabel: { type: Function, default: (table) => table.table_name || table.name || table.table }
});
const emit = defineEmits(["toggle-group", "toggle-table"]);
const groupLabel = () => [props.group.database, props.group.schema].filter(Boolean).join(" / ") || "默认库";
</script>

<template>
  <div class="database-scope-group">
    <label class="database-scope-toggle" @click.stop>
      <input type="checkbox" :checked="selected" :aria-label="`选择 ${groupLabel()} 下的全部表`" @change="emit('toggle-group')" />
      <span class="sr-only">选择 {{ groupLabel() }} 下的全部表</span>
    </label>
    <details open>
      <summary><strong>{{ groupLabel() }}</strong><span>{{ group.tables.length }} 张表</span></summary>
      <div :class="tableClass">
        <label v-for="table in group.tables" :key="tableKey(table)" :class="{ active: isTableSelected(table) }">
          <input type="checkbox" :checked="isTableSelected(table)" :aria-label="`选择表 ${tableLabel(table)}`" @change="emit('toggle-table', table)" />
          <span>{{ tableLabel(table) }}</span>
          <em v-if="table.columns">{{ table.columns.length }} 列</em>
        </label>
      </div>
    </details>
  </div>
</template>
