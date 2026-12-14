"""Versioned, request-local Jira interpretation. Never writes to Jira."""
from contextvars import ContextVar
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import hmac
import json
import re
import secrets
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator

PROFILE = ContextVar('qualityhub_integration_profile', default=None)
PREVIEW_KEY = secrets.token_bytes(32)
CUSTOM_FIELDS = {
    'story_points': 'customfield_10105', 'developer': 'customfield_29043',
    'root_cause': 'customfield_24405', 'test_scenarios_count': 'customfield_24805',
    'quarter': 'customfield_33165', 'baseline_quarter': 'customfield_35321',
    'sprint': 'customfield_10700', 'team': 'customfield_17900', 'epic_tshirt': 'customfield_28693',
    'sla': 'customfield_21800', 'mapping_status': 'customfield_33113',
    'test_case_mapping_owner': 'customfield_33112',
}
STANDARD_FIELDS = ['summary', 'description', 'status', 'issuetype', 'priority', 'assignee', 'created',
                   'updated', 'duedate', 'parent', 'issuelinks', 'reporter', 'resolutiondate', 'labels']
ROLE_NAMES = {'initiative': 'Iniciativa', 'epic': 'Epic', 'story': 'História',
              'test_plan': 'AssertThat Test Plan', 'bug': 'Bug', 'task': 'Tarefa'}
Role = Literal['initiative', 'epic', 'story', 'test_plan', 'bug', 'task']


def initial_relations():
    def rule(source, target, meaning, mechanism, direction, link_type=''):
        return dict(source=source, target=target, meaning=meaning, mechanism=mechanism,
                    direction=direction, link_type=link_type)
    return [rule('*', '*', 'hierarchy', 'parent', 'ancestral'),
            rule('test_plan', 'story', 'coverage', 'parent', 'ancestral'),
            rule('test_plan', 'story', 'coverage', 'summary_qa', 'reference'),
            *[rule(source, target, meaning, 'issue_link', 'both', '*') for source, target, meaning in (
                ('test_plan', 'story', 'coverage'), ('story', 'test_plan', 'coverage'),
                ('story', 'bug', 'defect'), ('bug', 'story', 'defect'),
                ('test_plan', 'bug', 'defect'), ('bug', 'test_plan', 'defect'))]]


def executable_profile(profile):
    """Adapt immutable historical JSON without rewriting its version or data.

    The editor and new collections call this same adapter. Existing reviews keep
    their original runtime; only new collections use the executable rule model.
    """
    result = deepcopy(profile)
    if result.get('mapping_engine') == 2:
        return result
    legacy = bool(result.get('legacy'))
    result.update(mapping_engine=2, source_mode='current_jira' if legacy else 'mapped',
                  scope_policy={'stop_at_roles': ['epic'] if legacy else [],
                                'ancestor_continue_roles': ['epic', 'story', 'test_plan', 'bug'] if legacy else list(ROLE_NAMES),
                                'ancestor_limit': None if legacy else result['max_ancestors'],
                                'same_project_links': True, 'direct_roots_only': True,
                                'discover_test_plans': True, 'follow_plan_references': True,
                                'issue_limit': None if legacy else result['max_issues']})
    if legacy:
        result['relations'] = initial_relations()
    return result


def rule_engine():
    return active_profile().get('mapping_engine') == 2


def scope_policy():
    return executable_profile(active_profile())['scope_policy']


def collection_limit():
    profile = active_profile()
    if not rule_engine():
        return None if profile['legacy'] else profile['max_issues']
    limit = scope_policy()['issue_limit']
    return limit


def ancestor_limit():
    profile = active_profile()
    if not rule_engine():
        return None if profile['legacy'] else profile['max_ancestors']
    limit = scope_policy()['ancestor_limit']
    return limit


def role_for_name(name):
    item = type_mapping(name)
    return (item['role'] if item else None) or next((role for role, value in ROLE_NAMES.items()
        if value.casefold() == str(name or '').casefold()), None)


def baseline():
    groups = {'epic': ['Epic', 'Épico'], 'story': ['História', 'Historia', 'Story', 'User Story'],
              'test_plan': ['AssertThat Test Plan', 'Test Plan', 'TestPlan', 'TP'],
              'bug': ['Bug', 'Sub-Bug', 'Sub Bug', 'Subbug'], 'task': ['Spike', 'Sub-task', 'Subtarefa']}
    return {'version': 1, 'legacy': True,
            'types': [{'name': name, 'source_id': None, 'role': role, 'included': role != 'task'}
                      for role, names in groups.items() for name in names],
            'fields': {**{name: name for name in STANDARD_FIELDS}, **CUSTOM_FIELDS},
            'relations': [], 'test_source': {'provider': 'assertthat', 'property': 'assertthat-scenarios'},
            'required_fields': ['summary', 'status', 'issuetype', 'priority', 'assignee', 'categories',
                                'sprint', 'quarter', 'root_cause', 'developer', 'mapping_status', 'test_case_mapping_owner'],
            'max_issues': 1000, 'max_ancestors': 20}


def active_profile():
    return PROFILE.get() or baseline()


class StrictModel(BaseModel):
    model_config = ConfigDict(extra='forbid')


class ItemType(StrictModel):
    name: str = Field(min_length=1, max_length=120)
    source_id: str | None = Field(default=None, pattern=r'^\d{1,30}$')
    role: Role
    included: bool = True


class Relation(StrictModel):
    source: Role | Literal['*']
    target: Role | Literal['*']
    meaning: Literal['hierarchy', 'coverage', 'defect']
    mechanism: Literal['parent', 'issue_link', 'summary_qa']
    link_type: str = Field(default='', max_length=120)
    direction: Literal['outward', 'inward', 'ancestral', 'both', 'reference']


class ScopePolicy(StrictModel):
    stop_at_roles: list[Role] = Field(default_factory=list)
    ancestor_continue_roles: list[Role] = Field(default_factory=lambda: list(ROLE_NAMES))
    ancestor_limit: int | None = Field(default=20, ge=1, le=50)
    same_project_links: bool = True
    direct_roots_only: Literal[True] = True
    discover_test_plans: bool = True
    follow_plan_references: bool = True
    issue_limit: int | None = Field(default=1000, ge=1, le=5000)


class TestSource(StrictModel):
    provider: Literal['assertthat', 'none']
    property: str = Field(default='assertthat-scenarios', pattern=r'^[A-Za-z0-9_.-]{1,100}$')


class IntegrationConfig(StrictModel):
    mapping_engine: Literal[2] = 2
    source_mode: Literal['current_jira', 'mapped'] = 'mapped'
    scope_policy: ScopePolicy = Field(default_factory=ScopePolicy)
    types: list[ItemType] = Field(min_length=1, max_length=100)
    fields: dict[str, str | None]
    relations: list[Relation] = Field(max_length=100)
    test_source: TestSource
    required_fields: list[str] = Field(max_length=40)
    max_issues: int = Field(ge=1, le=5000)
    max_ancestors: int = Field(ge=1, le=50)

    @model_validator(mode='after')
    def check_consistency(self):
        allowed = set(STANDARD_FIELDS) | set(CUSTOM_FIELDS)
        if set(self.fields) != allowed:
            raise ValueError('Informe todos os campos semânticos; use vazio para campos opcionais indisponíveis.')
        if any(value is not None and not re.fullmatch(r'[A-Za-z][A-Za-z0-9_]{0,99}', value) for value in self.fields.values()):
            raise ValueError('Identificador de campo Jira inválido.')
        if any(not self.fields.get(name) for name in ('summary', 'status', 'issuetype', 'created')):
            raise ValueError('Resumo, status, tipo e data de criação precisam de um campo de origem.')
        if not self.fields.get('team') or not (self.fields.get('sprint') or self.fields.get('quarter')):
            raise ValueError('O fluxo QA atual exige um campo de time e pelo menos um campo de sprint ou quarter.')
        if not set(self.required_fields) <= allowed | {'categories'}:
            raise ValueError('Campo obrigatório desconhecido.')
        if any(not self.fields.get('labels' if name == 'categories' else name) for name in self.required_fields):
            raise ValueError('Um campo obrigatório não pode estar sem mapeamento.')
        names, ids = set(), set()
        for item in self.types:
            if item.name != item.name.strip() or any(ord(char) < 32 for char in item.name):
                raise ValueError('Nome de tipo inválido.')
            name = item.name.casefold()
            if name in names or (item.source_id and item.source_id in ids):
                raise ValueError('O mesmo tipo de origem não pode ter dois significados.')
            names.add(name)
            if item.source_id:
                ids.add(item.source_id)
        if not any(item.included for item in self.types):
            raise ValueError('Inclua pelo menos um tipo no acompanhamento.')
        if self.source_mode == 'current_jira' and (self.fields != baseline()['fields'] or [item.model_dump() for item in self.types] != baseline()['types']):
            raise ValueError('Ao alterar tipos ou campos, selecione o modo de campos explícitos. As relações atuais serão preservadas.')
        edges = {}
        included = {item.role for item in self.types if item.included}
        seen = set()
        for relation in self.relations:
            signature = tuple(relation.model_dump().values())
            if signature in seen:
                raise ValueError('Relação duplicada.')
            seen.add(signature)
            if (relation.source != '*' and relation.source not in included) or (relation.target != '*' and relation.target not in included):
                raise ValueError('Relações precisam de tipos incluídos nas duas pontas.')
            if relation.mechanism == 'parent' and relation.direction != 'ancestral':
                raise ValueError('A leitura de parent segue a direção ancestral.')
            if relation.mechanism == 'issue_link' and (relation.direction not in ('outward', 'inward', 'both') or not relation.link_type.strip()):
                raise ValueError('Informe o tipo de link e sua direção.')
            if (relation.source == '*' or relation.target == '*') and (relation.meaning != 'hierarchy' or relation.mechanism != 'parent'):
                raise ValueError('Qualquer item é permitido somente na subida de parent.')
            if relation.mechanism == 'summary_qa' and (relation.source != 'test_plan' or relation.target != 'story' or relation.meaning != 'coverage' or relation.direction != 'reference'):
                raise ValueError('Marcador QA liga o resumo do plano à história referenciada.')
            if relation.meaning == 'coverage' and {relation.source, relation.target} != {'story', 'test_plan'}:
                raise ValueError('Cobertura relaciona requisito e plano de testes.')
            if relation.meaning == 'defect' and 'bug' not in {relation.source, relation.target}:
                raise ValueError('Uma associação de defeito precisa incluir o papel Defeito.')
            if relation.meaning == 'hierarchy' and relation.source != '*' and relation.target != '*':
                edges.setdefault(relation.source, set()).add(relation.target)
        def walk(node, trail):
            if node in trail:
                raise ValueError('A hierarquia não pode conter ciclos.')
            for target in edges.get(node, ()):
                walk(target, trail | {node})
        for node in edges:
            walk(node, set())
        return self


def config_only(profile):
    profile = executable_profile(profile)
    return {key: deepcopy(profile[key]) for key in IntegrationConfig.model_fields}


def load_profile(version=None, db=None, pattern_id='initial'):
    from app.core.database import conectar_banco
    if db is None:
        with conectar_banco() as connection:
            return load_profile(version, connection, pattern_id)
    row = db.execute('''SELECT p.version,p.config_json,p.pattern_id,p.revision,n.name,n.layout_json,n.layout_revision
        FROM integration_profiles p JOIN integration_patterns n ON n.id=p.pattern_id WHERE ''' +
                     ('p.version=?' if version is not None else 'n.id=? AND p.version=n.head_version'),
                     (version if version is not None else pattern_id,)).fetchone()
    if row is None:
        raise HTTPException(409, 'Versão de configuração não encontrada. Preserve os dados da instalação.')
    return {**json.loads(row['config_json']), 'version': row['version'],
            'pattern_id': row['pattern_id'], 'revision': row['revision'], 'name': row['name'],
            'layout': json.loads(row['layout_json']), 'layout_revision': row['layout_revision']}


def profile_for_request(path):
    from app.core.database import conectar_banco
    with conectar_banco() as db:
        row = None
        match = re.match(r'^/iterations/([^/]+)(?:/|$)|^/sprint-ativa/iterations/([^/]+)(?:/|$)', path)
        if match and next((part for part in match.groups() if part), '') not in {'paginated', 'filter-options', 'with-snapshot'}:
            identity = next(part for part in match.groups() if part)
            row = db.execute('SELECT integration_version FROM iteracoes WHERE id=?', (identity,)).fetchone()
        else:
            cycle = re.match(r'^/sprint-ativa/cycles/([^/]+)(?:/|$)', path)
            if cycle:
                row = db.execute('SELECT i.integration_version FROM iteracoes i JOIN sprint_ativa_ciclos c ON c.iteracao_id=i.id WHERE c.id=?', (cycle[1],)).fetchone()
            elif path == '/sprint-ativa':
                row = db.execute("SELECT i.integration_version FROM iteracoes i JOIN sprint_ativa_ciclos c ON c.iteracao_id=i.id WHERE c.status='ativa' AND c.congelada_em IS NULL LIMIT 1").fetchone()
        profile = load_profile(row[0] if row else None, db)
        return profile if row else executable_profile(profile)


def _impact(db, candidate, pattern_id='initial'):
    current = executable_profile(load_profile(db=db, pattern_id=pattern_id))
    reviews = [dict(row) for row in db.execute('SELECT id,sprint_name,status,integration_version,atualizada_em FROM iteracoes ORDER BY id')]
    from app.core.database import caminho_banco
    content = json.dumps([str(caminho_banco().resolve()), pattern_id, current['version'], candidate, reviews], sort_keys=True, ensure_ascii=False)
    token = hmac.new(PREVIEW_KEY, content.encode('utf-8'), hashlib.sha256).hexdigest()
    return {'base_version': current['version'], 'preview_token': token,
            'changed_sections': [key for key in candidate if candidate[key] != current.get(key)],
            'preserved_reviews': reviews, 'existing_snapshots_changed': 0,
            'scope': 'new_reviews_only', 'pattern_id': pattern_id, 'next_revision': current['revision'] + 1,
            'next_version': db.execute('SELECT MAX(version)+1 FROM integration_profiles').fetchone()[0]}


def preview(config, pattern_id='initial'):
    from app.core.database import conectar_banco
    with conectar_banco() as db:
        return _impact(db, {**config.model_dump(), 'legacy': config.source_mode == 'current_jira'}, pattern_id)


def save_profile(config, base_version, token, pattern_id='initial'):
    from app.core.database import conectar_banco
    candidate = {**config.model_dump(), 'legacy': config.source_mode == 'current_jira'}
    with conectar_banco() as db:
        db.execute('BEGIN IMMEDIATE')
        impact = _impact(db, candidate, pattern_id)
        if base_version != impact['base_version'] or not hmac.compare_digest(token, impact['preview_token']):
            raise HTTPException(409, 'A configuração ou os acompanhamentos mudaram. Gere uma nova prévia antes de confirmar.')
        db.execute('INSERT INTO integration_profiles (version,config_json,created_at,pattern_id,revision) VALUES (?,?,?,?,?)', (
            impact['next_version'], json.dumps(candidate, ensure_ascii=False), datetime.now(timezone.utc).isoformat(), pattern_id, impact['next_revision']))
        db.execute('UPDATE integration_patterns SET head_version=? WHERE id=?', (impact['next_version'], pattern_id))
        saved = load_profile(impact['next_version'], db)
    return {**saved, 'config': config.model_dump()}


def type_mapping(name, source_id=None):
    profile = active_profile()
    matches = [item for item in profile['types'] if (item.get('source_id') and source_id is not None and str(source_id) == item['source_id'])
               or ((source_id is None or not item.get('source_id')) and item['name'].casefold() == str(name or '').strip().casefold())]
    return matches[0] if matches else None


def normalized_type(name, source_id=None):
    profile = active_profile()
    if profile['legacy']:
        return name
    item = type_mapping(name, source_id)
    return ROLE_NAMES[item['role']] if item and item['included'] else name


def mapped_fields(issue):
    raw = issue.get('fields') or {}
    profile = active_profile()
    if profile['legacy']:
        return raw
    return {**raw, **{name: raw.get(profile['fields'].get(name)) for name in STANDARD_FIELDS}}


def mapped_catalog_fields(catalog, semantic):
    profile = active_profile()
    if profile['legacy']:
        names = {'team': {'team'}, 'sprint': {'sprint'}, 'quarter': {'quarter', 'trimestre'}}[semantic]
        return [field for field in catalog if field.get('name', '').strip().casefold() in names
                and (semantic != 'team' or (field.get('schema') or {}).get('type') == 'team')]
    field_id = profile['fields'].get(semantic)
    return [field for field in catalog if field.get('id') == field_id] if field_id else []


def issue_jql(role=None):
    profile = active_profile()
    if profile['legacy']:
        return 'issuetype = "AssertThat Test Plan"' if role == 'test_plan' else 'issuetype in ("Epic", "História", "AssertThat Test Plan", "Bug", "Sub-Bug")'
    types = [item for item in profile['types'] if item['included'] and (role is None or item['role'] == role)]
    if not types:
        return 'issuetype is EMPTY'
    return 'issuetype in (' + ','.join(json.dumps(item.get('source_id') or item['name'], ensure_ascii=False) for item in types) + ')'


def test_property():
    return active_profile()['test_source']['property']


def test_properties():
    """Resumo QA e evidência de vínculos na mesma consulta Jira."""
    from app.services.test_data import ORDER_PROPERTY
    source = active_profile()['test_source']
    return ','.join(dict.fromkeys([source['property'], ORDER_PROPERTY])) if source['provider'] == 'assertthat' else source['property']


def test_metrics(issue):
    source = active_profile()['test_source']
    return (issue.get('properties') or {}).get(source['property']) if source['provider'] == 'assertthat' else None


def jql_field(semantic, legacy_name):
    profile = active_profile()
    if profile['legacy']:
        return legacy_name
    identifier = profile['fields'].get(semantic)
    if not identifier:
        raise HTTPException(422, f'Configure o campo {semantic} antes de usar esse filtro.')
    return f'cf[{identifier[12:]}]' if identifier.startswith('customfield_') else identifier


def relation_allowed(source_name, link_type, direction, *, target_name=None, meaning=None):
    profile = active_profile()
    if profile['legacy'] and not rule_engine():
        return True
    source = type_mapping(source_name)
    target = type_mapping(target_name) if target_name is not None else None
    # Names here may already be canonical normalized product types.
    source_role = next((r for r, name in ROLE_NAMES.items() if name.casefold() == str(source_name).casefold()), source['role'] if source else None)
    target_role = next((r for r, name in ROLE_NAMES.items() if name.casefold() == str(target_name).casefold()), target['role'] if target else None)
    return any((rule['source'] == '*' or rule['source'] == source_role) and (target_name is None or rule['target'] == '*' or rule['target'] == target_role)
               and (meaning is None or rule['meaning'] == meaning)
               and rule['mechanism'] == ('parent' if link_type == 'parent' else 'summary_qa' if link_type == 'summary_qa' else 'issue_link')
               and (rule['direction'] == direction or (rule['direction'] == 'both' and direction in ('inward', 'outward')))
               and (link_type in ('parent', 'summary_qa') or rule['link_type'] in ('*', str(link_type))) for rule in profile['relations'])


def configured_coverage(demands):
    by_key = {item['key']: item for item in demands if item.get('key')}
    pairs = {}
    for key, item in by_key.items():
        for relation in item.get('relationships') or []:
            target = by_key.get(relation.get('destino'))
            if target is None or not relation_allowed(item.get('issue_type'), relation.get('tipo'), relation.get('direcao'),
                                                      target_name=target.get('issue_type'), meaning='coverage'):
                continue
            if role_for_name(item.get('issue_type')) == 'story' and role_for_name(target.get('issue_type')) == 'test_plan':
                pair = (key, target['key'])
            elif role_for_name(item.get('issue_type')) == 'test_plan' and role_for_name(target.get('issue_type')) == 'story':
                pair = (target['key'], key)
            else:
                continue
            pairs.setdefault(pair, set()).add({'parent': 'parent', 'summary_qa': 'summary'}.get(relation.get('tipo'), 'issuelinks'))
    result = {key: [] for key in by_key}
    for (story, plan), sources in sorted(pairs.items()):
        result[story].append({'key': plan, 'relationship': 'test_plan', 'sources': sorted(sources)})
        result[plan].append({'key': story, 'relationship': 'tests_story', 'sources': sorted(sources)})
    return result
