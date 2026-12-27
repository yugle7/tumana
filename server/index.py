"""Облачная функция Yandex Cloud, точка входа index.handler."""
import base64
import json
import time

import api
import db


def handler(event, context):
    body = event.get('body') or ''
    if event.get('isBase64Encoded'):
        body = base64.b64decode(body)
    try:
        data = json.loads(body)
        code, res = 200, api.main(data, db.update, time.time())
    except (ValueError, KeyError, TypeError) as e:
        code, res = 400, {'error': repr(e)}
    return {
        'statusCode': code,
        'headers': {'Content-Type': 'application/json; charset=utf-8'},
        'body': json.dumps(res, ensure_ascii=False),
    }
