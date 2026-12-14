"""Mapeamento dos campos Jira utilizados pelo QualityHub.

Os IDs foram confirmados no catálogo /rest/api/3/field da instância.
"""

CUSTOM_FIELDS = {
    "story_points": "customfield_10105",
    "developer": "customfield_29043",
    "root_cause": "customfield_24405",
    "test_scenarios_count": "customfield_24805",
    "quarter": "customfield_33165",
    "baseline_quarter": "customfield_35321",
    "sprint": "customfield_10700",
    "team": "customfield_17900",
    "epic_tshirt": "customfield_28693",
    "sla": "customfield_21800",
    "mapping_status": "customfield_33113",
    "test_case_mapping_owner": "customfield_33112",
}

STANDARD_FIELDS = ("reporter", "resolutiondate", "labels")
from app.core.integration_profile import active_profile, mapped_fields


def campos_adicionais(catalogo):
    """Solicita somente campos que realmente existem no catálogo Jira."""
    disponiveis = {campo.get("id") for campo in catalogo}
    return [
        campo for campo in active_profile()['fields'].values()
        if campo and campo in disponiveis
    ]


def _normalizar(valor):
    if valor is None:
        return None
    if isinstance(valor, list):
        return [_normalizar(item) for item in valor]
    if isinstance(valor, dict):
        if "displayName" in valor or "accountId" in valor:
            return {
                "name": valor.get("displayName"),
                "account_id": valor.get("accountId"),
            }
        if "value" in valor:
            return valor["value"]
        return valor
    return valor


def detalhes_jira(issue):
    """Retorna metadados adicionais, sem inferir obrigatoriedade ou completude."""
    fields = mapped_fields(issue)
    return {
        "reporter": (fields.get("reporter") or {}).get("displayName"),
        "reporter_account_id": (fields.get("reporter") or {}).get("accountId"),
        "resolved": fields.get("resolutiondate"),
        "categories": fields.get("labels") or [],
        "description": fields.get("description"),
        "due_date": fields.get("duedate"),
        "jira_field_mappings": {
            **{nome: bool(active_profile()['fields'].get(nome)) for nome in CUSTOM_FIELDS},
            "description": True,
            "due_date": True,
            "start_date": False,
        },
        "jira_fields": {
            nome: _normalizar(fields.get(active_profile()['fields'].get(nome)))
            for nome in CUSTOM_FIELDS
        },
    }
