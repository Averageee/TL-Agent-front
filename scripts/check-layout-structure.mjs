import fs from "node:fs";

const files = ["src/App.vue", "src/AdminApp.vue"];
for (const file of files) {
  const source = fs.readFileSync(file, "utf8");
  if (file === "src/App.vue") {
    if (/expandedTaskFolders/.test(source)) {
      throw new Error(`${file}: folder expansion must have one persisted state source`);
    }
    const moveMatch = source.match(/function moveTaskToFolder\(task, folderId\) \{([\s\S]*?)\n\}/);
    if (!moveMatch || /taskFolders|collapsed/.test(moveMatch[1])) {
      throw new Error(`${file}: moving a task must not mutate folder expansion state`);
    }
    if (/watch\(\s*\[tasks, taskFolders\]/.test(source)) {
      throw new Error(`${file}: streaming task fields must not trigger full-list persistence`);
    }
    if (!/taskPersistenceSignature/.test(source) || !/watch\(\s*\[taskFolders, taskPersistenceSignature\]/.test(source)) {
      throw new Error(`${file}: persistence watcher must track structure-only task changes`);
    }
    if (!/base_revision/.test(fs.readFileSync("src/api/runsClient.js", "utf8")) || !/tasksRevision/.test(source)) {
      throw new Error(`${file}: conversation saves must use a server revision`);
    }
    if (!/conversation_revision_conflict/.test(source) || !/retryOnConflict/.test(source)) {
      throw new Error(`${file}: conversation revision conflicts must be retried explicitly`);
    }
    if (!/deletedTaskFolderIds\.add/.test(source)) {
      throw new Error(`${file}: folder deletion must be explicit in persistence payloads`);
    }
    if (!/pendingTaskSave/.test(source) || !/if \(pendingTaskSave\)/.test(source)) {
      throw new Error(`${file}: task saves must be deferred until initial loading is ready`);
    }
  }
  if (file === "src/AdminApp.vue" && /class=["'][^"']*admin-team[^"']*["'][^>]*role=["']button/.test(source)) {
    throw new Error(`${file}: team selection must use a dedicated button`);
  }
  for (const summary of source.matchAll(/<summary\b[^>]*>[\s\S]*?<\/summary>/g)) {
    if (/<(?:label|input)\b/.test(summary[0])) {
      throw new Error(`${file}: summary must not contain label/input controls`);
    }
  }
}

const styles = fs.readFileSync("src/styles.css", "utf8");
const theme = fs.readFileSync("src/workspace-theme.css", "utf8");
const blockHas = (source, selector, token) => {
  const start = source.indexOf(selector);
  const end = source.indexOf("\n}", start);
  return start >= 0 && end >= 0 && source.slice(start, end).includes(token);
};

for (const selector of [".app-shell {", ".workspace {", ".task-screen {"]) {
  if (blockHas(styles, selector, "overflow: hidden")) {
    throw new Error(`${selector} must not create a hidden scroll container`);
  }
}
if (!blockHas(styles, ".task-screen .workbench {", "overflow-y: auto")) {
  throw new Error("task conversation workbench must own the main scroll");
}
if (!blockHas(styles, ".history-list {", "overflow-y: auto")) {
  throw new Error("sidebar history must own the sidebar scroll");
}
if (blockHas(theme, ".inspector-generated-file-list {", "overflow-y: auto")) {
  throw new Error("generated files must use the inspector column scroll owner");
}
if (!blockHas(theme, ".workspace-inspector {", "overflow-y: auto")) {
  throw new Error("workspace inspector must own its column scroll");
}

console.log("layout structure checks passed");
