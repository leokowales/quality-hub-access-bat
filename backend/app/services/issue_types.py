"""Tipos sem participação no produto, inclusive ao ler snapshots antigos."""
import unicodedata
from app.core.integration_profile import active_profile, type_mapping, normalized_type, ROLE_NAMES
from fastapi import HTTPException


def tipo_ignorado(valor, source_id=None):
    if not active_profile()['legacy']:
        item = type_mapping(valor, source_id)
        return not item or not item['included']
    texto = ''.join(c for c in unicodedata.normalize('NFKD', str(valor or '').casefold()) if not unicodedata.combining(c))
    return ''.join(c for c in texto if c.isalnum()) in {'subtarefa', 'subtask', 'spike'}


def tipo_canonico_ignorado(valor):
    profile = active_profile()
    if profile['legacy']:
        return tipo_ignorado(valor)
    included = {ROLE_NAMES[item['role']].casefold() for item in profile['types'] if item['included']}
    return str(valor or '').strip().casefold() not in included


def demanda_util(demanda):
    if not isinstance(demanda, dict):
        return False
    if not active_profile()['legacy'] and 'qa_included' in demanda:
        return demanda['qa_included'] is True
    return not tipo_ignorado(demanda.get('issue_type'))


def filtrar_snapshot(dados):
    resultado = dict(dados)
    profile = active_profile()
    version = (dados.get('contexto') or {}).get('integration_version')
    if version is not None and version != profile['version']:
        raise HTTPException(409, 'A configuração mudou desde a coleta. Consulte os dados novamente antes de salvar.')
    if any(item.get('integration_version', profile['version']) != profile['version'] for item in dados.get('demandas', []) if isinstance(item, dict)):
        raise HTTPException(409, 'A configuração das demandas difere da revisão. Consulte os dados novamente antes de salvar.')
    if not profile['legacy']:
        def normalize(item):
            if not isinstance(item, dict):
                return item
            source = item.get('source_issue_type') or item.get('issue_type')
            mapping = type_mapping(source, item.get('source_issue_type_id'))
            return {**item, 'source_issue_type': source, 'issue_type': normalized_type(source, item.get('source_issue_type_id')),
                    'qa_included': bool(mapping and mapping['included']), 'integration_version': profile['version'],
                    'qa_required_fields': profile['required_fields']}
        resultado['demandas'] = [normalize(item) for item in dados.get('demandas', [])]
        if isinstance(dados.get('contexto'), dict):
            resultado['contexto'] = {**dados['contexto'], 'integration_version': profile['version']}
            if isinstance(dados['contexto'].get('demandas_originais'), list):
                resultado['contexto']['demandas_originais'] = [normalize(item) for item in dados['contexto']['demandas_originais']]
        dados = resultado
    originais = (dados.get('contexto') or {}).get('demandas_originais') or []
    ignoradas = {d.get('key') for d in dados.get('demandas', []) + originais if isinstance(d, dict) and not demanda_util(d)}
    resultado['demandas'] = [d for d in dados.get('demandas', []) if demanda_util(d)]
    if 'demandas_excluidas' in dados:
        resultado['demandas_excluidas'] = [key for key in dados['demandas_excluidas'] if key not in ignoradas]
    if isinstance(dados.get('contexto'), dict):
        contexto = dict(dados['contexto'])
        if isinstance(contexto.get('demandas_originais'), list):
            contexto['demandas_originais'] = [d for d in contexto['demandas_originais'] if demanda_util(d)]
        resultado['contexto'] = contexto
    return resultado
