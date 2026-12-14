"""Registros gerenciais vinculados ao acompanhamento, separados dos registros QA."""
import json
from datetime import datetime, timezone

from fastapi import HTTPException

from app.core.database import conectar_banco
from app.services.management_storage import ensure_tables


def _now():
    return datetime.now(timezone.utc).isoformat(timespec='microseconds')


def _ensure(db):
    ensure_tables(db)
    db.executescript('''
        CREATE TABLE IF NOT EXISTS management_governance_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            followup_id TEXT NOT NULL REFERENCES management_followups(id),
            tipo TEXT NOT NULL, titulo TEXT NOT NULL, descricao TEXT NOT NULL,
            status TEXT NOT NULL, abertura TEXT NOT NULL, fechamento TEXT,
            motivo_bloqueio TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
        );
        CREATE TABLE IF NOT EXISTS management_governance_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            followup_id TEXT NOT NULL REFERENCES management_followups(id),
            record_id INTEGER NOT NULL REFERENCES management_governance_records(id),
            kind TEXT NOT NULL, occurred_at TEXT NOT NULL, before_json TEXT, after_json TEXT
        );
    ''')
    columns = {column['name'] for column in db.execute('PRAGMA table_info(management_governance_records)')}
    for name, definition in {
        'impacto': "TEXT NOT NULL DEFAULT ''",
        'decisao_solicitada': "TEXT NOT NULL DEFAULT ''",
        'responsavel': "TEXT NOT NULL DEFAULT ''",
        'prazo': 'TEXT',
        'marco_afetado': "TEXT NOT NULL DEFAULT ''",
    }.items():
        if name not in columns:
            db.execute(f'ALTER TABLE management_governance_records ADD COLUMN {name} {definition}')


def _followup(db, identity, owner, write=False):
    row = db.execute('SELECT id,name,status FROM management_followups WHERE id=? AND owner=?', (identity, owner)).fetchone()
    if row is None:
        raise HTTPException(404, 'Acompanhamento não encontrado neste cliente.')
    if write and row['status'] != 'active':
        raise HTTPException(409, 'O acompanhamento precisa estar ativo para alterar registros gerenciais.')
    return row


def _state(row):
    item = dict(row)
    item['versao'] = item.pop('version')
    item['criado_em'] = item.pop('created_at')
    item['atualizado_em'] = item.pop('updated_at')
    item.pop('deleted_at', None); item.pop('followup_id', None)
    return item


def _event(db, identity, record_id, kind, before, after):
    db.execute('''INSERT INTO management_governance_events
        (followup_id,record_id,kind,occurred_at,before_json,after_json) VALUES (?,?,?,?,?,?)''',
        (identity, record_id, kind, _now(), json.dumps(before, ensure_ascii=False) if before else None,
         json.dumps(after, ensure_ascii=False) if after else None))


def list_records(identity, owner):
    with conectar_banco() as db:
        _ensure(db); followup = _followup(db, identity, owner)
        rows = db.execute('''SELECT * FROM management_governance_records
            WHERE followup_id=? AND deleted_at IS NULL ORDER BY abertura DESC,id DESC''', (identity,)).fetchall()
        return {'registros': [_state(row) for row in rows], 'editavel': followup['status'] == 'active',
                'acompanhamento': followup['name']}


def history(identity, owner):
    labels = {'created': 'criacao', 'updated': 'alteracao_gerencial', 'deleted': 'exclusao'}
    with conectar_banco() as db:
        _ensure(db); _followup(db, identity, owner)
        rows = db.execute('SELECT * FROM management_governance_events WHERE followup_id=? ORDER BY id DESC', (identity,)).fetchall()
        return {'eventos': [{'id': row['id'], 'registro_id': row['record_id'],
            'tipo': labels.get(row['kind'], row['kind']), 'ocorrida_em': row['occurred_at'], 'motivo': '',
            'antes': json.loads(row['before_json']) if row['before_json'] else None,
            'depois': json.loads(row['after_json']) if row['after_json'] else None,
            'sprint_origem': None, 'sprint_destino': None} for row in rows]}


def save(identity, owner, data, record_id=None):
    at = _now()
    with conectar_banco() as db:
        _ensure(db); _followup(db, identity, owner, write=True); db.execute('BEGIN IMMEDIATE')
        values = (data['tipo'], data['titulo'], data['descricao'], data['status'], data['abertura'].isoformat(),
                  data['fechamento'].isoformat() if data['fechamento'] else None, data.get('motivo_bloqueio', ''),
                  data.get('impacto', ''), data.get('decisao_solicitada', ''), data.get('responsavel', ''),
                  data['prazo'].isoformat() if data.get('prazo') else None, data.get('marco_afetado', ''))
        if record_id is None:
            cursor = db.execute('''INSERT INTO management_governance_records
                (followup_id,tipo,titulo,descricao,status,abertura,fechamento,motivo_bloqueio,
                 impacto,decisao_solicitada,responsavel,prazo,marco_afetado,created_at,updated_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''', (identity, *values, at, at))
            record_id = cursor.lastrowid
            after = _state(db.execute('SELECT * FROM management_governance_records WHERE id=?', (record_id,)).fetchone())
            _event(db, identity, record_id, 'created', None, after); return after
        row = db.execute('SELECT * FROM management_governance_records WHERE id=? AND followup_id=? AND deleted_at IS NULL', (record_id, identity)).fetchone()
        if row is None: raise HTTPException(404, 'Registro gerencial não encontrado.')
        before = _state(row)
        if data.get('versao') != before['versao']: raise HTTPException(409, 'O registro mudou. Reabra os dados antes de salvar.')
        db.execute('''UPDATE management_governance_records SET tipo=?,titulo=?,descricao=?,status=?,abertura=?,
            fechamento=?,motivo_bloqueio=?,impacto=?,decisao_solicitada=?,responsavel=?,prazo=?,marco_afetado=?,
            version=version+1,updated_at=? WHERE id=?''', (*values, at, record_id))
        after = _state(db.execute('SELECT * FROM management_governance_records WHERE id=?', (record_id,)).fetchone())
        _event(db, identity, record_id, 'updated', before, after); return after


def remove(identity, owner, record_id, version):
    with conectar_banco() as db:
        _ensure(db); _followup(db, identity, owner, write=True); db.execute('BEGIN IMMEDIATE')
        row = db.execute('SELECT * FROM management_governance_records WHERE id=? AND followup_id=? AND deleted_at IS NULL', (record_id, identity)).fetchone()
        if row is None: raise HTTPException(404, 'Registro gerencial não encontrado.')
        before = _state(row)
        if version != before['versao']: raise HTTPException(409, 'O registro mudou. Reabra os dados antes de remover.')
        db.execute('UPDATE management_governance_records SET deleted_at=?,version=version+1 WHERE id=?', (_now(), record_id))
        _event(db, identity, record_id, 'deleted', before, None); return {'removido': True}
