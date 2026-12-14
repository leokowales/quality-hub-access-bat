"""Acompanhamentos gerenciais no banco do cliente, separados das iterações QA."""
from copy import deepcopy
from datetime import datetime, timezone
import json
from uuid import uuid4

from fastapi import HTTPException
from app.core.database import conectar_banco


def now():
    return datetime.now(timezone.utc).isoformat()


def ensure_tables(db):
    db.executescript('''
        CREATE TABLE IF NOT EXISTS management_followups (
            id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('review','consolidated','active','completed')),
            integration_version INTEGER NOT NULL, scope_json TEXT NOT NULL,
            snapshot_json TEXT NOT NULL, version INTEGER NOT NULL,
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS management_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT, followup_id TEXT NOT NULL,
            kind TEXT NOT NULL, at TEXT NOT NULL, details_json TEXT NOT NULL,
            FOREIGN KEY(followup_id) REFERENCES management_followups(id)
        );
        CREATE TABLE IF NOT EXISTS management_updates (
            id TEXT PRIMARY KEY, followup_id TEXT NOT NULL, base_version INTEGER NOT NULL,
            snapshot_json TEXT NOT NULL, created_at TEXT NOT NULL,
            applied_at TEXT, FOREIGN KEY(followup_id) REFERENCES management_followups(id)
        );
    ''')


def _row(db, identity, owner):
    row = db.execute('SELECT * FROM management_followups WHERE id=? AND owner=?', (identity, owner)).fetchone()
    if row is None:
        raise HTTPException(404, 'Acompanhamento não encontrado neste cliente.')
    return dict(row)


def _event(db, identity, kind, details=None):
    db.execute('INSERT INTO management_events(followup_id,kind,at,details_json) VALUES (?,?,?,?)',
               (identity, kind, now(), json.dumps(details or {}, ensure_ascii=False)))


def selected_snapshot(snapshot, scope):
    """Filtra por time/sprint, conservando raiz e contexto explícito necessário."""
    result = deepcopy(snapshot)
    items = {item['key']: item for item in result['issues']}
    selected = scope.get('selected_team_ids')
    sprint = scope.get('sprint_id')
    keep = {key for key, item in items.items() if item['origin'] == 'direct'
            and (selected is None or item['team_id'] in selected)
            and (not sprint or any(str(s['id']) == sprint for s in item.get('sprints', [])))}
    if scope.get('root_key') in items:
        keep.add(scope['root_key'])
    changed = True
    while changed:
        changed = False
        for relation in result['relationships']:
            source, target = relation['origem'], relation['destino']
            def scoped_artifact(key):
                return items[key].get('role') in ('test_plan', 'bug') and bool(set(relation.get('meanings', [])) & {'coverage', 'defect'})
            if source in keep and target in items and target not in keep:
                if relation['tipo'] == 'parent' or items[target]['origin'] == 'related' or scoped_artifact(target):
                    keep.add(target)
                    changed = True
            if target in keep and source in items and source not in keep and (items[source]['origin'] == 'related' or scoped_artifact(source)):
                keep.add(source)
                changed = True
    result['issues'] = [item for key, item in items.items() if key in keep]
    result['relationships'] = [r for r in result['relationships'] if r['origem'] in keep and r['destino'] in keep]
    return result


def _detail(db, row, include_history=False):
    scope, snapshot = json.loads(row['scope_json']), json.loads(row['snapshot_json'])
    history = []
    if include_history:
        for event in db.execute(
                "SELECT details_json FROM management_events WHERE followup_id=? AND kind='updated' ORDER BY id",
                (row['id'],)):
            previous = json.loads(event['details_json']).get('previous_snapshot')
            if previous:
                history.append(selected_snapshot(previous, scope))
    return {key: row[key] for key in ('id', 'name', 'status', 'integration_version', 'version', 'created_at', 'updated_at')} | {
        'scope': scope, 'snapshot': selected_snapshot(snapshot, scope),
        'available_teams': snapshot['teams'],
        **({'history': history} if include_history else {}),
        'events': [dict(event) for event in db.execute(
            'SELECT kind,at FROM management_events WHERE followup_id=? ORDER BY id', (row['id'],))],
    }


def get(identity, owner):
    with conectar_banco() as db:
        ensure_tables(db)
        return _detail(db, _row(db, identity, owner), include_history=True)


def list_followups(owner):
    with conectar_banco() as db:
        ensure_tables(db)
        results = []
        for row in db.execute('SELECT * FROM management_followups WHERE owner=? ORDER BY updated_at DESC,id', (owner,)):
            detail = _detail(db, dict(row))
            results.append({k: v for k, v in detail.items() if k not in ('snapshot', 'events')} | {
                'total': len(detail['snapshot']['issues']), 'complete': detail['snapshot']['complete'],
                'collected_at': detail['snapshot']['collected_at'],
            })
        return results


def create(owner, name, scope, snapshot, integration_version):
    identity, at = str(uuid4()), now()
    with conectar_banco() as db:
        ensure_tables(db)
        db.execute('''INSERT INTO management_followups VALUES (?,?,?,'review',?,?,?,1,?,?)''',
                   (identity, owner, name, integration_version, json.dumps(scope, ensure_ascii=False),
                    json.dumps(snapshot, ensure_ascii=False), at, at))
        _event(db, identity, 'searched', {'complete': snapshot['complete']})
    return get(identity, owner)


def check_version(row, version):
    if row['version'] != version:
        raise HTTPException(409, 'O acompanhamento mudou. Reabra os dados antes de confirmar.')


def update_period(identity, owner, version, start, end):
    with conectar_banco() as db:
        ensure_tables(db)
        db.execute('BEGIN IMMEDIATE')
        row = _row(db, identity, owner)
        check_version(row, version)
        if row['status'] != 'active':
            raise HTTPException(409, 'O periodo so pode ser alterado em acompanhamento ativo.')
        scope = json.loads(row['scope_json'])
        before = {'planned_start': scope.get('planned_start'), 'planned_end': scope.get('planned_end')}
        after = {'planned_start': start.isoformat() if start else None, 'planned_end': end.isoformat() if end else None}
        if before != after:
            scope.update(after)
            db.execute('UPDATE management_followups SET scope_json=?,version=version+1,updated_at=? WHERE id=?',
                       (json.dumps(scope, ensure_ascii=False), now(), identity))
            _event(db, identity, 'period_updated', {'before': before, 'after': after})
    return get(identity, owner)


def select_teams(identity, owner, version, team_ids):
    with conectar_banco() as db:
        ensure_tables(db)
        db.execute('BEGIN IMMEDIATE')
        row = _row(db, identity, owner)
        check_version(row, version)
        if row['status'] != 'review':
            raise HTTPException(409, 'A revisão já foi consolidada; seu escopo está preservado.')
        scope, snapshot = json.loads(row['scope_json']), json.loads(row['snapshot_json'])
        if scope['mode'] != 'demand':
            raise HTTPException(409, 'A seleção de times já está definida na busca por times.')
        if team_ids is not None and not set(team_ids) <= {t['id'] for t in snapshot['teams']}:
            raise HTTPException(422, 'Selecione somente os times encontrados nesta demanda.')
        scope['selected_team_ids'] = sorted(set(team_ids)) if team_ids is not None else None
        db.execute('UPDATE management_followups SET scope_json=?,version=version+1,updated_at=? WHERE id=?',
                   (json.dumps(scope, ensure_ascii=False), now(), identity))
        _event(db, identity, 'scope_selected', {'team_ids': scope['selected_team_ids']})
    return get(identity, owner)


def transition(identity, owner, version, action, acknowledge_partial=False):
    targets = {'consolidate': ('review', 'consolidated'), 'activate': ('consolidated', 'active'),
               'complete': ('active', 'completed'), 'reopen': ('completed', 'active')}
    before, after = targets[action]
    with conectar_banco() as db:
        ensure_tables(db)
        db.execute('BEGIN IMMEDIATE')
        row = _row(db, identity, owner)
        check_version(row, version)
        if row['status'] != before:
            raise HTTPException(409, 'Esta ação não está disponível no estado atual do acompanhamento.')
        snapshot = json.loads(row['snapshot_json'])
        if action == 'consolidate' and not snapshot['complete'] and not acknowledge_partial:
            raise HTTPException(409, 'A coleta está parcial. Confira as falhas e confirme ciência para consolidar.')
        db.execute('UPDATE management_followups SET status=?,version=version+1,updated_at=? WHERE id=?', (after, now(), identity))
        _event(db, identity, action, {'acknowledged_partial': bool(action == 'consolidate' and not snapshot['complete'] and acknowledge_partial)})
    return get(identity, owner)


def changes(before, after):
    old, new = ({item['key']: item for item in snapshot['issues']} for snapshot in (before, after))
    result = []
    for key in sorted(old.keys() | new.keys()):
        if key not in old:
            result.append({'key': key, 'kind': 'added', 'before': None, 'after': new[key]})
        elif key not in new:
            result.append({'key': key, 'kind': 'removed', 'before': old[key], 'after': None})
        elif old[key] != new[key]:
            result.append({'key': key, 'kind': 'changed', 'before': old[key], 'after': new[key]})
    return result


def preview_update(identity, owner, version, snapshot):
    with conectar_banco() as db:
        ensure_tables(db)
        db.execute('BEGIN IMMEDIATE')
        row = _row(db, identity, owner)
        check_version(row, version)
        if row['status'] != 'active':
            raise HTTPException(409, 'Ative o acompanhamento antes de atualizar.')
        scope = json.loads(row['scope_json'])
        diff = changes(selected_snapshot(json.loads(row['snapshot_json']), scope), selected_snapshot(snapshot, scope))
        identity_update = None
        if snapshot['complete']:
            identity_update = str(uuid4())
            db.execute('INSERT INTO management_updates VALUES (?,?,?,?,?,NULL)',
                       (identity_update, identity, version, json.dumps(snapshot, ensure_ascii=False), now()))
        return {'id': identity_update, 'base_version': version, 'complete': snapshot['complete'],
                'warnings': snapshot['warnings'], 'changes': diff, 'collected_at': snapshot['collected_at']}


def apply_update(identity, update_id, owner, version):
    with conectar_banco() as db:
        ensure_tables(db)
        db.execute('BEGIN IMMEDIATE')
        row = _row(db, identity, owner)
        check_version(row, version)
        update = db.execute('SELECT * FROM management_updates WHERE id=? AND followup_id=?', (update_id, identity)).fetchone()
        if row['status'] != 'active' or not update or update['applied_at'] or update['base_version'] != version:
            raise HTTPException(409, 'Prévia indisponível ou obsoleta. Consulte novamente.')
        snapshot = json.loads(update['snapshot_json'])
        if not snapshot['complete']:
            raise HTTPException(409, 'Atualização parcial não pode ser aplicada.')
        # O evento conserva a fotografia anterior, inclusive as demandas retiradas.
        _event(db, identity, 'updated', {'previous_snapshot': json.loads(row['snapshot_json']), 'update_id': update_id})
        db.execute('UPDATE management_followups SET snapshot_json=?,version=version+1,updated_at=? WHERE id=?',
                   (update['snapshot_json'], now(), identity))
        db.execute('UPDATE management_updates SET applied_at=? WHERE id=?', (now(), update_id))
    return get(identity, owner)
