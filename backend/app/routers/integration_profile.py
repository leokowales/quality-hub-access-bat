import asyncio
import httpx
from fastapi import APIRouter, HTTPException
from pydantic import Field
from typing import Literal

from app.core.credentials import obter_credenciais_jira
from app.core.integration_profile import (IntegrationConfig, StrictModel, config_only,
    load_profile, preview, save_profile, PROFILE, Role)
from app.services.jira_http import get_jira_com_retry

router = APIRouter(prefix='/integration-profile', tags=['Configuração modular'])


class Draft(StrictModel):
    config: IntegrationConfig


class ConfirmedDraft(Draft):
    base_version: int = Field(ge=1)
    preview_token: str = Field(pattern=r'^[0-9a-f]{64}$')
    confirm: Literal[True]


@router.get('')
def get_configuration(pattern_id: str = 'initial'):
    profile = load_profile(pattern_id=pattern_id)
    return {**profile, 'config': config_only(profile)}


class PatternName(StrictModel):
    name: str = Field(min_length=1, max_length=80)


class NewPattern(PatternName):
    source_id: str = 'initial'


def checked_name(db, name, identity=None):
    name = name.strip()
    if not name:
        raise HTTPException(422, 'Informe um nome para a configuração.')
    if any(row['id'] != identity and row['name'].casefold() == name.casefold()
           for row in db.execute('SELECT id,name FROM integration_patterns')):
        raise HTTPException(409, 'Já existe uma configuração com esse nome neste cliente.')
    return name


@router.get('/patterns')
def list_patterns():
    from app.core.database import conectar_banco
    with conectar_banco() as db:
        return [dict(row) for row in db.execute('''SELECT n.id,n.name,p.version,p.revision,n.created_at
            FROM integration_patterns n JOIN integration_profiles p ON p.version=n.head_version
            ORDER BY n.created_at,n.id''')]


@router.post('/patterns', status_code=201)
def create_pattern(payload: NewPattern):
    import json
    from uuid import uuid4
    from datetime import datetime, timezone
    from app.core.database import conectar_banco
    with conectar_banco() as db:
        db.execute('BEGIN IMMEDIATE')
        name = checked_name(db, payload.name)
        original = load_profile(db=db, pattern_id=payload.source_id)
        identity, now = uuid4().hex, datetime.now(timezone.utc).isoformat()
        version = db.execute('SELECT MAX(version)+1 FROM integration_profiles').fetchone()[0]
        db.execute('INSERT INTO integration_profiles (version,config_json,created_at,pattern_id,revision) VALUES (?,?,?,?,1)',
                   (version, json.dumps({**config_only(original), 'legacy': original['legacy']}, ensure_ascii=False), now, identity))
        db.execute('INSERT INTO integration_patterns (id,name,head_version,created_at,layout_json) VALUES (?,?,?,?,?)',
                   (identity, name, version, now, json.dumps(original['layout'], ensure_ascii=False)))
    return {'id': identity, 'name': name, 'version': version, 'revision': 1, 'created_at': now}


@router.patch('/patterns/{identity}')
def rename_pattern(identity: str, payload: PatternName):
    from app.core.database import conectar_banco
    with conectar_banco() as db:
        db.execute('BEGIN IMMEDIATE')
        load_profile(db=db, pattern_id=identity)
        name = checked_name(db, payload.name, identity)
        db.execute('UPDATE integration_patterns SET name=? WHERE id=?', (name, identity))
    return {'id': identity, 'name': name}


class NodePosition(StrictModel):
    x: float = Field(ge=-10000, le=10000, allow_inf_nan=False)
    y: float = Field(ge=-10000, le=10000, allow_inf_nan=False)


class GraphLayout(StrictModel):
    positions: dict[Role, NodePosition] = Field(default_factory=dict)
    labels: dict[Role, str] = Field(default_factory=dict)
    base_revision: int = Field(ge=0)


@router.put('/patterns/{identity}/layout')
def save_layout(identity: str, payload: GraphLayout):
    import json
    from app.core.database import conectar_banco
    labels = {role: name.strip() for role, name in payload.labels.items()}
    if any(not value or len(value) > 80 for value in labels.values()):
        raise HTTPException(422, 'O nome de exibição deve ter entre 1 e 80 caracteres.')
    layout = {'positions': {role: value.model_dump() for role, value in payload.positions.items()}, 'labels': labels}
    with conectar_banco() as db:
        db.execute('BEGIN IMMEDIATE')
        current = load_profile(db=db, pattern_id=identity)
        if current['layout_revision'] != payload.base_revision:
            raise HTTPException(409, 'A organização do mapa mudou. Recarregue antes de salvar.')
        db.execute('UPDATE integration_patterns SET layout_json=?,layout_revision=layout_revision+1 WHERE id=?',
                   (json.dumps(layout, ensure_ascii=False), identity))
    return {'layout': layout, 'layout_revision': payload.base_revision + 1}


async def validate_catalog(config):
    # Current source discovery and aliases are inherited, not new Jira IDs.
    # Only a newly named link needs catalogue validation in this mode.
    named = [item for item in config.relations if item.mechanism == 'issue_link' and item.link_type != '*']
    if config.source_mode == 'current_jira' and not named:
        return
    catalog = await source_catalog()
    types = catalog['types']
    fields = {item['id']: item for item in catalog['fields']}
    links = {str(item.get(key)) for item in catalog['links'] for key in ('id', 'name')}
    if config.source_mode == 'current_jira':
        if any(item.link_type not in links for item in named):
            raise HTTPException(422, 'Tipo de vínculo não encontrado no catálogo Jira.')
        return
    for item in config.types:
        if item.included and not any((str(source['id']) == item.source_id if item.source_id else source['name'] == item.name) for source in types):
            raise HTTPException(422, f'Tipo não encontrado no catálogo acessível: {item.name}.')
    for name, identifier in config.fields.items():
        if identifier and identifier not in fields:
            raise HTTPException(422, f'Campo de origem não encontrado: {name} → {identifier}. Deixe vazio se não estiver disponível.')
    expected = {'summary': {'string'}, 'issuetype': {'issuetype'}, 'status': {'status'},
                'assignee': {'user'}, 'reporter': {'user'}, 'created': {'datetime', 'date'},
                'updated': {'datetime', 'date'}, 'resolutiondate': {'datetime', 'date'},
                'labels': {'array'}, 'issuelinks': {'array'}, 'parent': {'issuelink'}, 'team': {'team', 'array'}}
    for name, accepted in expected.items():
        identifier = config.fields.get(name)
        kind = ((fields.get(identifier) or {}).get('schema') or {}).get('type')
        if kind and kind not in accepted:
            raise HTTPException(422, f'O campo {identifier} tem formato incompatível com {name}.')
    for relation in config.relations:
        if relation.mechanism == 'issue_link' and relation.link_type != '*' and relation.link_type not in links:
            raise HTTPException(422, f'Tipo de vínculo não encontrado: {relation.link_type}.')


@router.post('/preview')
async def preview_configuration(payload: Draft, pattern_id: str = 'initial'):
    await validate_catalog(payload.config)
    return preview(payload.config, pattern_id)


@router.post('', status_code=201)
async def save_configuration(payload: ConfirmedDraft, pattern_id: str = 'initial'):
    await validate_catalog(payload.config)
    return save_profile(payload.config, payload.base_version, payload.preview_token, pattern_id)


class Sample(Draft):
    issue_key: str = Field(pattern=r'^[A-Z][A-Z0-9_]*-\d+$', max_length=80)


@router.post('/sample')
async def simulate_mapping(payload: Sample):
    await validate_catalog(payload.config)
    from app.services.issue_lookup import consultar_demanda_jira_service
    from app.services.review_governance import alertas_intervencao
    token = PROFILE.set({**payload.config.model_dump(), 'legacy': payload.config.source_mode == 'current_jira', 'version': 0})
    try:
        result = await consultar_demanda_jira_service(payload.issue_key, apenas_demanda=True)
        sample = result['issues'][0]
        return {'sample': sample, 'alerts': alertas_intervencao(sample), 'saved': False}
    finally:
        PROFILE.reset(token)


@router.get('/history')
def configuration_history():
    from app.core.database import conectar_banco
    with conectar_banco() as db:
        return [dict(row) for row in db.execute('SELECT version,created_at FROM integration_profiles ORDER BY version DESC')]


@router.get('/catalog')
async def source_catalog():
    url, email, token = obter_credenciais_jira()
    from app.services.issue_lookup import _validar_url
    _validar_url(url)
    async def read(client, path):
        result = await get_jira_com_retry(client, url.rstrip('/') + path, auth=(email, token), headers={'Accept': 'application/json'})
        if result.status_code in (401, 403):
            raise HTTPException(403, 'O Jira não permitiu consultar o catálogo deste cliente.')
        if result.status_code != 200:
            raise HTTPException(502, 'Não foi possível consultar o catálogo Jira. A configuração salva foi preservada.')
        try:
            return result.json()
        except ValueError:
            raise HTTPException(502, 'Catálogo Jira inválido.')
    try:
        async with httpx.AsyncClient(timeout=20, follow_redirects=False) as client:
            types, fields, links = await asyncio.gather(read(client, '/rest/api/3/issuetype'), read(client, '/rest/api/3/field'), read(client, '/rest/api/3/issueLinkType'))
        if not isinstance(types, list) or not isinstance(fields, list) or not isinstance(links, dict) or not isinstance(links.get('issueLinkTypes'), list):
            raise HTTPException(502, 'Catálogo Jira incompleto ou inválido.')
        return {'types': [{'id': item.get('id'), 'name': item.get('name')} for item in types],
                'fields': [{'id': item.get('id'), 'name': item.get('name'), 'schema': item.get('schema')} for item in fields],
                'links': links['issueLinkTypes']}
    except httpx.RequestError:
        raise HTTPException(502, 'Não foi possível acessar o catálogo Jira. Confira a rede e a conexão deste cliente.')
