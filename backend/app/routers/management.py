"""Jornada gerencial, isolada por cliente e sem decisões manuais QA."""
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from app.core.sessions import require_profile, require_session
from app.core.integration_profile import PROFILE, executable_profile, load_profile
from app.schemas.management import Search, Version, Selection, Consolidation, Period, GovernanceRecord
from app.services import management_storage as storage
from app.services.management_search import collect, initial_management_profile
from app.routers.jira import executar_com_cancelamento

router = APIRouter(prefix='/management', tags=['Gestão'])


def require_manager(session=Depends(require_session)):
    return require_profile(session, 'gestor')


@router.get('/entry')
def entry(session=Depends(require_manager)):
    # Não consulta iterações, snapshots, indicadores ou registros pessoais QA.
    return {'profile': session.profile, 'state': 'empty'}


@router.get('/followups')
def list_followups(session=Depends(require_manager)):
    return storage.list_followups(session.email)


@router.post('/followups/search', status_code=201)
async def search(payload: Search, request: Request, session=Depends(require_manager)):
    initial = payload.pattern_id == 'initial'
    profile = initial_management_profile() if initial else executable_profile(load_profile(pattern_id=payload.pattern_id))
    scope = payload.model_dump(mode='json')
    scope['initial_initiative_hierarchy'] = initial
    scope['selected_team_ids'] = None
    token = PROFILE.set(profile)
    try:
        snapshot = await executar_com_cancelamento(request, collect(scope))
        if snapshot is None:
            raise HTTPException(499, 'A busca foi cancelada.')
    finally:
        PROFILE.reset(token)
    root = next((item for item in snapshot['issues'] if item['key'] == scope.get('root_key')), None)
    name = payload.name or (root['summary'] or root['key'] if root else ' / '.join(team['name'] for team in scope.get('resolved_teams', [])))
    scope['name'] = (name or 'Acompanhamento por times')[:160]
    return storage.create(session.email, scope['name'], scope, snapshot, profile['version'])


@router.get('/followups/{identity}')
def detail(identity: str, session=Depends(require_manager)):
    return storage.get(identity, session.email)


@router.get('/followups/{identity}/governance')
def governance(identity: str, session=Depends(require_manager)):
    from app.services.management_governance import list_records
    return list_records(identity, session.email)


@router.get('/followups/{identity}/governance/history')
def governance_history(identity: str, session=Depends(require_manager)):
    from app.services.management_governance import history
    return history(identity, session.email)


@router.post('/followups/{identity}/governance', status_code=201)
def create_governance(identity: str, payload: GovernanceRecord, session=Depends(require_manager)):
    from app.services.management_governance import save
    return save(identity, session.email, payload.model_dump(mode='python'))


@router.put('/followups/{identity}/governance/{record_id}')
def update_governance(identity: str, record_id: int, payload: GovernanceRecord, session=Depends(require_manager)):
    from app.services.management_governance import save
    return save(identity, session.email, payload.model_dump(mode='python'), record_id)


@router.delete('/followups/{identity}/governance/{record_id}')
def delete_governance(identity: str, record_id: int, version: int = Query(ge=1), session=Depends(require_manager)):
    from app.services.management_governance import remove
    return remove(identity, session.email, record_id, version)


@router.put('/followups/{identity}/period')
def period(identity: str, payload: Period, session=Depends(require_manager)):
    return storage.update_period(identity, session.email, payload.version, payload.planned_start, payload.planned_end)


@router.put('/followups/{identity}/selection')
def selection(identity: str, payload: Selection, session=Depends(require_manager)):
    return storage.select_teams(identity, session.email, payload.version, payload.team_ids)


@router.post('/followups/{identity}/consolidate')
def consolidate(identity: str, payload: Consolidation, session=Depends(require_manager)):
    return storage.transition(identity, session.email, payload.version, 'consolidate', payload.acknowledge_partial)


@router.post('/followups/{identity}/activate')
def activate(identity: str, payload: Version, session=Depends(require_manager)):
    return storage.transition(identity, session.email, payload.version, 'activate')


@router.post('/followups/{identity}/complete')
def complete(identity: str, payload: Version, session=Depends(require_manager)):
    return storage.transition(identity, session.email, payload.version, 'complete')


@router.post('/followups/{identity}/reopen')
def reopen(identity: str, payload: Version, session=Depends(require_manager)):
    return storage.transition(identity, session.email, payload.version, 'reopen')


@router.post('/followups/{identity}/updates/preview')
async def preview(identity: str, payload: Version, request: Request, session=Depends(require_manager)):
    current = storage.get(identity, session.email)
    storage.check_version(current, payload.version)
    if current['status'] != 'active':
        raise HTTPException(409, 'Ative o acompanhamento antes de atualizar.')
    profile = initial_management_profile() if current['scope'].get('initial_initiative_hierarchy') else executable_profile(load_profile(current['integration_version']))
    token = PROFILE.set(profile)
    try:
        snapshot = await executar_com_cancelamento(request, collect(current['scope']))
        if snapshot is None:
            raise HTTPException(499, 'A atualização foi cancelada.')
    finally:
        PROFILE.reset(token)
    return storage.preview_update(identity, session.email, payload.version, snapshot)


@router.post('/followups/{identity}/updates/{update_id}/apply')
def apply(identity: str, update_id: str, payload: Version, session=Depends(require_manager)):
    return storage.apply_update(identity, update_id, session.email, payload.version)
