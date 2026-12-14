"""Coleta gerencial por relações explícitas; nunca interpreta título como vínculo."""
from collections import deque
from datetime import datetime, timezone
import json

import httpx
from fastapi import HTTPException

from app.core.credentials import obter_credenciais_jira
from app.core.database import conectar_banco
from app.core.integration_profile import (active_profile, collection_limit, mapped_fields,
    mapped_catalog_fields, jql_field, relation_allowed, test_properties, scope_policy, role_for_name, ancestor_limit,
    executable_profile, load_profile)
from app.services.configuration_storage import resolver_id_local
from app.services.extraction import _formatar_issue, _relacoes, _tipo
from app.services.issue_lookup import _validar_url
from app.services.issue_types import tipo_ignorado
from app.services.jira_fields import campos_adicionais
from app.services.jira_http import get_jira_com_retry
from app.services.jira_pagination import proximo_token_seguro

UNASSIGNED = '__unassigned__'
TECHNICAL_LIMIT = 10000


def initial_management_profile():
    """Compatibilidade atual, acrescentando iniciativa sem editar o modelo QA salvo."""
    profile = executable_profile(load_profile(1))
    for name in ('Iniciativa', 'Initiative'):
        if not any(item['name'].casefold() == name.casefold() for item in profile['types']):
            profile['types'].append({'name': name, 'source_id': None, 'role': 'initiative', 'included': True})
    profile['scope_policy']['stop_at_roles'] = ['initiative']
    if 'epic' not in profile['scope_policy']['ancestor_continue_roles']:
        profile['scope_policy']['ancestor_continue_roles'].append('epic')
    return profile


def resolve_teams(scopes):
    result = []
    with conectar_banco() as db:
        for scope in scopes:
            try:
                project = resolver_id_local(db, 'projetos', scope['project_id'])
                team = resolver_id_local(db, 'times', scope['team_id'])
            except (ValueError, ArithmeticError):
                raise HTTPException(422, 'Identificador de projeto/time inválido.')
            row = db.execute('''SELECT p.chave,t.nome,t.jira_id FROM projetos p
                JOIN time_projetos tp ON tp.projeto_id=p.id JOIN times t ON t.id=tp.time_id
                WHERE p.id=? AND t.id=?''', (project, team)).fetchone()
            if row is None or not row['jira_id']:
                raise HTTPException(422, 'Configure o projeto e vincule o ID Jira do time antes da busca por times.')
            item = {'project_id': project, 'team_id': team, 'project_key': row['chave'],
                    'jira_id': row['jira_id'], 'name': row['nome']}
            if item not in result:
                result.append(item)
    return result


def team_value(issue, fields):
    raw = mapped_fields(issue)
    value = next((raw.get(field['id']) for field in fields if raw.get(field['id']) is not None), None)
    if isinstance(value, dict):
        identity = value.get('id') or value.get('value') or value.get('name')
        return str(identity or UNASSIGNED), str(value.get('name') or value.get('value') or identity or 'Sem time informado')
    if isinstance(value, (str, int)) and str(value).strip():
        return str(value), str(value)
    return UNASSIGNED, 'Sem time informado'


def included(issue):
    kind = mapped_fields(issue).get('issuetype') or {}
    return not tipo_ignorado(kind.get('name'), kind.get('id'))


def allowed_relation(source, relation, target):
    if relation['tipo'] == 'summary_qa':
        return False
    return relation_allowed(_tipo(source), relation['tipo'], relation['direcao'], target_name=_tipo(target)) or (
        relation['tipo'] != 'parent' and relation_allowed(_tipo(target), relation['tipo'],
            'inward' if relation['direcao'] == 'outward' else 'outward', target_name=_tipo(source)))


def relation_meanings(source, relation, target):
    return [meaning for meaning in ('hierarchy', 'coverage', 'defect') if
        relation_allowed(_tipo(source), relation['tipo'], relation['direcao'], target_name=_tipo(target), meaning=meaning)
        or (relation['tipo'] != 'parent' and relation_allowed(_tipo(target), relation['tipo'],
            'inward' if relation['direcao'] == 'outward' else 'outward', target_name=_tipo(source), meaning=meaning))]


async def collect(scope):
    url, email, secret = obter_credenciais_jira()
    url = url.rstrip('/')
    _validar_url(url)
    warnings, issues, origin, relationships = [], {}, {}, []
    limit = min(collection_limit() or TECHNICAL_LIMIT, TECHNICAL_LIMIT)
    configured_teams = (scope.get('resolved_teams') or resolve_teams(scope['teams'])) if scope['mode'] == 'teams' else []
    if configured_teams:
        scope['resolved_teams'] = configured_teams

    async def get(client, path, params=None):
        try:
            response = await get_jira_com_retry(client, url + path, params=params,
                auth=(email, secret), headers={'Accept': 'application/json'})
        except httpx.HTTPError as error:
            raise HTTPException(502, 'Não foi possível completar a consulta Jira.') from error
        if response.status_code in (401, 403):
            raise HTTPException(403, 'Sem autenticação ou permissão no Jira.')
        if response.status_code == 404:
            raise HTTPException(404, 'Demanda Jira não encontrada ou sem acesso.')
        if response.status_code != 200:
            raise HTTPException(502, f'Consulta Jira indisponível (HTTP {response.status_code}).')
        try:
            return response.json()
        except ValueError as error:
            raise HTTPException(502, 'Resposta Jira inválida.') from error

    def warning(part, error):
        entry = {'part': part, 'detail': str(error.detail) if isinstance(error, HTTPException) else str(error)}
        if entry not in warnings:
            warnings.append(entry)

    def add(issue, source):
        key = issue.get('key')
        if not key or not included(issue):
            return False
        if key in issues:
            if source == 'direct':
                origin[key] = source
            return False
        if len(issues) >= limit:
            warning('limite de coleta', f'Limite efetivo de {limit} itens atingido; parte do escopo não foi coletada.')
            return False
        issues[key], origin[key] = issue, source
        return True

    async with httpx.AsyncClient(timeout=30.0, follow_redirects=False) as client:
        catalog = await get(client, '/rest/api/3/field')
        if not isinstance(catalog, list):
            raise HTTPException(502, 'Catálogo de campos Jira inválido.')
        team_fields = mapped_catalog_fields(catalog, 'team')
        sprint_fields = mapped_catalog_fields(catalog, 'sprint')
        quarter_fields = mapped_catalog_fields(catalog, 'quarter')
        if configured_teams and not team_fields:
            raise HTTPException(422, 'Configure o campo de time para buscar por times.')
        if scope.get('sprint_id') and not sprint_fields:
            raise HTTPException(422, 'Configure o campo de sprint para usar esse recorte.')
        fields = list(dict.fromkeys(['summary', 'description', 'status', 'issuetype', 'parent', 'issuelinks', 'priority',
            'assignee', 'reporter', 'created', 'updated', 'duedate', *[v for v in active_profile()['fields'].values() if v],
            *campos_adicionais(catalog), *[f['id'] for f in team_fields + sprint_fields + quarter_fields]]))
        params = {'fields': ','.join(fields), 'properties': test_properties()}

        async def search(jql, part):
            found, tokens, next_token = [], set(), None
            try:
                while True:
                    query = {**params, 'jql': jql, 'maxResults': min(100, limit + 1)}
                    if next_token:
                        query['nextPageToken'] = next_token
                    page = await get(client, '/rest/api/3/search/jql', query)
                    if not isinstance(page, dict) or not isinstance(page.get('issues'), list):
                        raise HTTPException(502, 'Página de busca Jira inválida.')
                    found.extend(page['issues'])
                    if len(found) > limit:
                        warning(part, f'A busca excedeu {limit} itens; resultado parcial.')
                        return found[:limit]
                    token = page.get('nextPageToken')
                    if page.get('isLast') is True:
                        break
                    next_token = proximo_token_seguro(token, tokens, exigir_token=page.get('isLast') is False)
                    if not next_token:
                        break
            except HTTPException as error:
                warning(part, error)
            return found

        if scope['mode'] == 'demand':
            root = await get(client, '/rest/api/3/issue/' + scope['root_key'], params)
            if scope.get('initial_initiative_hierarchy') and role_for_name(_tipo(root)) != 'initiative':
                raise HTTPException(422, 'Informe a chave de uma iniciativa. O acompanhamento começa em Iniciativa → Épico → demais itens.')
            if not included(root):
                raise HTTPException(422, 'O tipo da demanda não participa do modelo escolhido. Revise a configuração de trabalho.')
            if not add(root, 'direct'):
                raise HTTPException(502, 'A demanda retornou sem chave Jira válida.')
            scope['root_key'] = root['key']
            frontier = [root['key']]
            while frontier and len(issues) < limit:
                following = []
                for start in range(0, len(frontier), 50):
                    parents = frontier[start:start + 50]
                    jql = jql_field('parent', 'parent') + ' in (' + ','.join(json.dumps(key) for key in parents) + ') ORDER BY key ASC'
                    for child in await search(jql, 'descendentes de ' + ', '.join(parents)):
                        parent = (mapped_fields(child).get('parent') or {}).get('key')
                        hierarchy = parent in issues and relation_allowed(_tipo(child), 'parent', 'ancestral',
                            target_name=_tipo(issues[parent]), meaning='hierarchy')
                        if parent in issues and relation_allowed(_tipo(child), 'parent', 'ancestral', target_name=_tipo(issues[parent])):
                            if add(child, 'direct' if hierarchy else 'related') and hierarchy:
                                following.append(child['key'])
                            if child.get('key') in issues:
                                relation = {'origem': child['key'], 'destino': parent, 'tipo': 'parent', 'direcao': 'ancestral'}
                                relation['meanings'] = relation_meanings(child, relation, issues[parent])
                                if relation not in relationships:
                                    relationships.append(relation)
                frontier = following
            if frontier:
                warning('hierarquia', 'A hierarquia não foi percorrida integralmente por limite de coleta.')
        else:
            for team in configured_teams:
                jql = f'project = {json.dumps(team["project_key"])} AND {jql_field("team", "Team")} = {json.dumps(team["jira_id"])}'
                if scope.get('sprint_id'):
                    jql += f' AND {jql_field("sprint", "Sprint")} = {scope["sprint_id"]}'
                for issue in await search(jql + ' ORDER BY key ASC', team['project_key'] + ' / ' + team['name']):
                    add(issue, 'direct')

        # Relações e hierarquia reaproveitam o parser do motor existente, sem marcador no resumo.
        direct = list(issues)
        queue = deque(direct)
        depths = {key: 0 for key in direct}
        visited = set()
        while queue:
            key = queue.popleft()
            if key in visited:
                continue
            visited.add(key)
            source = issues[key]
            for relation in _relacoes(source, configured_only=False):
                if any(all(existing.get(field) == relation[field] for field in ('origem', 'destino', 'tipo', 'direcao')) for existing in relationships):
                    continue
                if relation['tipo'] != 'parent' and origin[key] != 'direct':
                    continue
                if relation['tipo'] == 'parent':
                    if (scope['mode'] == 'demand' and key == scope['root_key']) or role_for_name(_tipo(source)) in scope_policy()['stop_at_roles']:
                        continue
                    if ancestor_limit() is not None and depths.get(key, 0) >= ancestor_limit():
                        warning('hierarquia', 'Limite de ancestrais atingido ao resolver ' + key)
                        continue
                target_key = relation['destino']
                if relation['tipo'] != 'parent' and scope_policy()['same_project_links'] and key.split('-')[0] != target_key.split('-')[0]:
                    continue
                # Não consultar vínculos que não possam corresponder a qualquer regra.
                if relation['tipo'] == 'parent':
                    possible = relation_allowed(_tipo(source), 'parent', 'ancestral')
                else:
                    opposite = 'inward' if relation['direcao'] == 'outward' else 'outward'
                    possible = relation_allowed(_tipo(source), relation['tipo'], relation['direcao']) or any(
                        rule['mechanism'] == 'issue_link' and rule['link_type'] in ('*', relation['tipo'])
                        and rule['direction'] in ('both', opposite) for rule in active_profile()['relations'])
                if not possible:
                    continue
                if target_key not in issues:
                    if len(issues) >= limit:
                        warning('vínculos', f'Limite de {limit} itens atingido ao resolver {target_key}.')
                        continue
                    try:
                        target = await get(client, '/rest/api/3/issue/' + target_key, params)
                    except HTTPException as error:
                        warning('vínculo ' + target_key, error)
                        continue
                    if not included(target) or not allowed_relation(source, relation, target):
                        continue
                    if add(target, 'related') and relation['tipo'] == 'parent':
                        depths[target['key']] = depths.get(key, 0) + 1
                        queue.append(target['key'])
                if target_key in issues and allowed_relation(source, relation, issues[target_key]):
                    relation['meanings'] = relation_meanings(source, relation, issues[target_key])
                    relationships.append(relation)

        formatted, teams = [], {}
        for key, issue in issues.items():
            item = _formatar_issue(issue, url, sprint_fields, quarter_fields)
            # O parser QA pode conter condições de resumo legadas; gestão só expõe relações explícitas coletadas.
            item['relationships'] = [r for r in relationships if r['origem'] == key]
            team_id, team_name = team_value(issue, team_fields)
            teams[team_id] = {'id': team_id, 'name': team_name}
            formatted.append({**item, 'team_id': team_id, 'team_name': team_name, 'origin': origin[key], 'role': role_for_name(item['issue_type'])})
        if not team_fields:
            warning('times', 'Campo de time indisponível: não é possível conferir ou filtrar os times desta coleta.')
        return {'issues': formatted, 'relationships': relationships,
                'teams': sorted(teams.values(), key=lambda team: team['name']),
                'complete': not warnings, 'warnings': warnings, 'limit': limit,
                'collected_at': datetime.now(timezone.utc).isoformat()}
