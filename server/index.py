"""Облачная функция Yandex Cloud, точка входа index.handler."""
import base64
import json

import api
import db

MAX_SIZE = 30000  # комната на десятерых занимает вдвое меньше


def handler(event, context):
    body = event.get('body') or ''
    if event.get('isBase64Encoded'):
        body = base64.b64decode(body)
    try:
        if len(body) > MAX_SIZE:
            raise ValueError('size')
        code, res = 200, api.main(json.loads(body), db.update)
    except (ValueError, KeyError, TypeError) as e:
        code, res = 400, {'error': repr(e)}
    return {
        'statusCode': code,
        'headers': {'Content-Type': 'application/json; charset=utf-8'},
        'body': json.dumps(res, ensure_ascii=False),
    }
