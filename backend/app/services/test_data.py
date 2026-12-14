"""Evidências de testes recebidas pelo Jira, sem inferir execução pela ordem."""
ORDER_PROPERTY = 'at-issue-scenarios-order'


def describe_test_data(issue, source):
    if source['provider'] != 'assertthat':
        return {'state': 'unavailable', 'reason': 'Fonte de testes não habilitada.'}
    properties = issue.get('properties')
    if not isinstance(properties, dict):
        return {'state': 'unavailable', 'reason': 'Propriedades de teste não recebidas ou inválidas.'}
    if properties.get(source['property']) is not None:
        return {'state': 'results', 'source': source['property']}
    if source['property'] not in properties and ORDER_PROPERTY not in properties:
        return {'state': 'empty', 'source': ORDER_PROPERTY, 'scenario_count': 0,
                'reason': 'Sem cenários vinculados na informação recebida do Jira.'}
    order = properties.get(ORDER_PROPERTY)
    if isinstance(order, dict) and isinstance(order.get('scenariosOrder'), dict):
        groups = order['scenariosOrder'].values()
        if all(isinstance(group, list) and all(
                (isinstance(value, str) and value.strip()) or
                (isinstance(value, int) and not isinstance(value, bool) and value > 0)
                for value in group) for group in groups):
            identities = {str(value) for group in order['scenariosOrder'].values() for value in group}
            return {'state': 'linked' if identities else 'empty', 'source': ORDER_PROPERTY,
                    'scenario_count': len(identities),
                    'reason': 'Cenários vinculados sem resumo de execução.' if identities else 'Sem cenários vinculados na informação recebida do Jira.'}
    return {'state': 'unavailable', 'reason': 'Resumo e vínculos de cenários não recebidos ou inválidos.'}
