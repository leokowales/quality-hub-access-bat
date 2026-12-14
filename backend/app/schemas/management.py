from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)


class TeamScope(StrictModel):
    project_id: str = Field(min_length=1, max_length=80)
    team_id: str = Field(min_length=1, max_length=80)


class Search(StrictModel):
    name: str = Field(default='', max_length=160)
    mode: Literal['demand', 'teams']
    root_key: str | None = Field(default=None, pattern=r'^[A-Za-z][A-Za-z0-9_]*-\d+$', max_length=80)
    teams: list[TeamScope] = Field(default_factory=list, max_length=100)
    pattern_id: str = Field(default='initial', min_length=1, max_length=80)
    extent: Literal['project', 'sprint'] = 'project'
    sprint_id: str | None = Field(default=None, pattern=r'^\d+$', max_length=30)
    planned_start: date | None = None
    planned_end: date | None = None

    @model_validator(mode='after')
    def valid_scope(self):
        if self.mode == 'demand' and (not self.root_key or self.teams):
            raise ValueError('Informe a chave da demanda, sem cadastros de times.')
        if self.mode == 'teams' and (not self.teams or self.root_key):
            raise ValueError('Selecione pelo menos um time configurado e seu projeto.')
        if (self.extent == 'sprint') != (self.sprint_id is not None):
            raise ValueError('Informe uma sprint somente no recorte por sprint.')
        if self.mode == 'teams' and (self.planned_start or self.planned_end):
            raise ValueError('Datas planejadas são opcionais para demanda, não para busca por times.')
        if self.planned_start and self.planned_end and self.planned_start > self.planned_end:
            raise ValueError('O fim planejado não pode preceder o início.')
        if self.root_key:
            self.root_key = self.root_key.upper()
        return self


class Version(StrictModel):
    version: int = Field(ge=1)


class Selection(Version):
    team_ids: list[str] | None = Field(default=None, min_length=1, max_length=100)


class Consolidation(Version):
    acknowledge_partial: bool = False


class Period(Version):
    planned_start: date | None = None
    planned_end: date | None = None

    @model_validator(mode='after')
    def valid_period(self):
        if (self.planned_start is None) != (self.planned_end is None):
            raise ValueError('Informe inicio e fim ou deixe ambos vazios.')
        if self.planned_start and self.planned_end and self.planned_end < self.planned_start:
            raise ValueError('O fim planejado nao pode preceder o inicio.')
        return self


class GovernanceRecord(BaseModel):
    tipo: Literal['informativo', 'ponto_atencao', 'evolucao_futura', 'governanca']
    titulo: str = Field(min_length=1, max_length=160)
    descricao: str = Field(default='', max_length=4000)
    status: Literal['pendente', 'em_andamento', 'bloqueado', 'concluido']
    abertura: date
    fechamento: date | None = None
    motivo_bloqueio: str = Field(default='', max_length=2000)
    impacto: str = Field(default='', max_length=2000)
    decisao_solicitada: str = Field(default='', max_length=2000)
    responsavel: str = Field(default='', max_length=160)
    prazo: date | None = None
    marco_afetado: str = Field(default='', max_length=160)
    versao: int | None = Field(default=None, ge=1)
