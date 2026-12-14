// A worker thread for the explorer's column profiles (see explorer.js): one read-only database connection, one job at a time.
const { parentPort, workerData } = require('node:worker_threads');
const { DatabaseSync } = require('node:sqlite');

const { columnsFor } = require('./explorer-schema.js');
const { profileColumn } = require('./explorer-query.js');

const db = new DatabaseSync(workerData.file, { readOnly: true });
parentPort.on('message', ({ id, ds, table, column, filterModel }) => {
  try {
    const c = columnsFor(table, ds).find((x) => x.name === column);
    parentPort.postMessage({ id, result: profileColumn(db, ds, table, c, filterModel) });
  } catch (e) {
    parentPort.postMessage({ id, error: e.message });
  }
});
