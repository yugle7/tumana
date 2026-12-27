"""Комнаты в YDB. Таблица создаётся один раз запросом из README."""
import json
import os

import ydb
import ydb.iam

driver = ydb.Driver(
    endpoint=os.getenv('YDB_ENDPOINT'),
    database=os.getenv('YDB_DATABASE'),
    credentials=ydb.iam.MetadataUrlCredentials(),
)
driver.wait(fail_fast=True, timeout=10)
pool = ydb.SessionPool(driver)

SELECT = '''
    DECLARE $id AS Utf8;
    SELECT data FROM rooms WHERE id = $id;
'''
UPSERT = '''
    DECLARE $id AS Utf8;
    DECLARE $data AS Utf8;
    UPSERT INTO rooms (id, data, updated) VALUES ($id, $data, CurrentUtcTimestamp());
'''


def update(id, change):
    def run(session):
        tx = session.transaction(ydb.SerializableReadWrite()).begin()
        rows = tx.execute(session.prepare(SELECT), {'$id': id})[0].rows
        room = change(json.loads(rows[0].data) if rows else None)
        if room:
            data = json.dumps(room, ensure_ascii=False)
            tx.execute(session.prepare(UPSERT), {'$id': id, '$data': data}, commit_tx=True)
        else:
            tx.rollback()

    # Если два игрока сходили одновременно, YDB отменит одну транзакцию, и она повторится
    pool.retry_operation_sync(run)
